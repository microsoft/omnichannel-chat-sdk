import { AMSViewScanStatus } from "./AMSFileManager";
import type AMSViewStatusResponse from "@microsoft/omnichannel-amsclient/lib/AMSViewStatusResponse";
import FileMetadata from "@microsoft/omnichannel-amsclient/lib/FileMetadata";
import type { AmsClient } from "../../types/config";
import AttachmentOperations from "../../utils/AttachmentOperations";
import { ChatSDKError, ChatSDKErrorName } from "../../core/ChatSDKError";
import WebUtils from "../../utils/WebUtils";
import activityUtils from "./activityUtils";

interface FileScanResponse {
    status: string;
}

interface FileScanResult {
    fileMetadata: FileMetadata;
    scan: FileScanResponse;
    next?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    activity?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const defaultScanPollingInterval = 7 * 1000;
const defaultScanStatusRetrievalDelay = 1000;
const maxByteAttempts = 2;

interface AMSFileScannerOptions {
    pollingInterval?: number;
    scanStatusRetrievalDelay?: number;
    onByteRetriesExhausted?: () => void;
}

class AMSFileScanner {
    public amsClient: AmsClient;
    public scanResults: Map<string, FileScanResult> | null = null;
    private shouldQueueScan: boolean;
    private test: boolean;
    private options: AMSFileScannerOptions;
    private readonly pendingScans = new Set<string>();
    private readonly byteFailures = new Map<string, number>();

    constructor(amsClient: AmsClient, options: AMSFileScannerOptions = {}, private readonly operations = new AttachmentOperations()) {
        this.amsClient = amsClient;
        this.scanResults = new Map<string, FileScanResult>();
        this.shouldQueueScan = false;
        this.test = false;
        this.options = options;
        this.queueScan();
    }

    public async queueScan(): Promise<void> {
        if (this.operations.isRetired) return;
        this.shouldQueueScan = true;
        try {
            await this.scanFiles();
        } catch (e) {
            console.error(e);
        } finally {
            await WebUtils.sleep(this.options?.pollingInterval || defaultScanPollingInterval);
            this.shouldQueueScan && !this.test && !this.operations.isRetired && await this.queueScan();
        }
    }

    public retrieveFileScanResult(id: string): FileScanResult | undefined {
        return this.scanResults?.get(id);
    }

    public addOrUpdateFile(id: string, fileMetadata: FileMetadata, scan: FileScanResponse): void {
        const scanResult = this.retrieveFileScanResult(id);
        this.scanResults?.set(id, {
            ...(scanResult || {}),
            fileMetadata,
            scan
        });
    }

    public addNext(id: string, next: Function): void {
        const scanResult = this.scanResults?.get(id);
        if (scanResult) {
            this.scanResults?.set(id, { ...scanResult, next });
        }
    }

    public addActivity(id: string, activity: any): void {  // eslint-disable-line @typescript-eslint/no-explicit-any
        const scanResult = this.scanResults?.get(id);
        if (scanResult) {
            this.scanResults?.set(id, { ...scanResult, activity });
        }
    }

    private get stopped(): boolean {
        return !this.shouldQueueScan || this.operations.isRetired;
    }

    public async scanFileCallback(scanResult: FileScanResult, id: string): Promise<void> {
        if (this.stopped || (this.byteFailures.get(id) ?? 0) >= maxByteAttempts) return;
        // Keep one poll per file while its verdict and bytes are still pending.
        if (this.operations.isResetPending || this.pendingScans.has(id)) return;
        this.pendingScans.add(id);
        try {
            await this.operations.run(() => this.scanFile(scanResult, id));
        } finally {
            this.pendingScans.delete(id);
        }
    }

    private async scanFile(scanResult: FileScanResult, id: string): Promise<void> {
        const { fileMetadata, next, activity, scan } = scanResult;

        if (scan?.status === AMSViewScanStatus.INPROGRESS && this.amsClient) {
            try {
                const response = await this.operations.waitForResponse(this.amsClient, "AMSGetViewStatus",
                    this.amsClient.getViewStatus(fileMetadata)) as AMSViewStatusResponse & { scan: FileScanResponse };
                if (this.stopped) return;
                const { view_location, scan } = response;

                if (scan.status === AMSViewScanStatus.PASSED) {
                    // A retry must use a fresh verdict, never the previous view location.
                    if (next && activity) await this.renderAttachmentActivity(scanResult, view_location, response, id);
                } else {
                    this.addOrUpdateFile(id, fileMetadata, scan);
                    if (scan.status === AMSViewScanStatus.MALWARE && next && activity) {
                        await this.renderMalwareActivity(scanResult);
                    }
                }
            } catch (e) {
                console.error(e);
            }

            await WebUtils.sleep(this.options?.scanStatusRetrievalDelay || defaultScanStatusRetrievalDelay);
        }
    }

    public scanFiles(): Promise<void> {
        // eslint-disable-next-line no-async-promise-executor
        return new Promise(async (resolve) => {
            this.scanResults?.forEach(async (scanResult, id) => { await this.scanFileCallback(scanResult, id) });
            resolve();
        });
    }

    public end(): void {
        this.shouldQueueScan = false;
    }

    private async addAttachmentToActivity(activity: any, file: File) { // eslint-disable-line @typescript-eslint/no-explicit-any
        const attachmentData = await activityUtils.getAttachments([file]);
        if (this.stopped) return;
        const attachmentSizes = activityUtils.getAttachmentSizes([file]);
        const index = activity.attachments.findIndex((attachment: any) => (attachment.name === file.name)); // eslint-disable-line @typescript-eslint/no-explicit-any
        activity.attachments[index] = attachmentData[0];
        activity.channelData.attachmentSizes[index] = attachmentSizes[0];
    }

    public async renderAttachmentActivity(scanResult: FileScanResult, view_location: string,
        status?: AMSViewStatusResponse & { scan?: FileScanResponse }, id = scanResult.fileMetadata.id): Promise<void> {
        const { fileMetadata, next, activity } = scanResult;
        if (!this.amsClient) throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
        let blob: Blob;
        try {
            blob = await this.operations.waitForResponse(this.amsClient, "AMSGetView",
                this.amsClient.getView(fileMetadata, view_location), { size: fileMetadata.size, status }) as Blob;
        } catch (error) {
            // A download failure is not a scan verdict. Stop polling only this attachment.
            if (!this.stopped) {
                const failures = (this.byteFailures.get(id) ?? 0) + 1;
                this.byteFailures.set(id, failures);
                if (failures === maxByteAttempts) this.options.onByteRetriesExhausted?.();
            }
            throw error;
        }
        if (this.stopped) return;
        this.byteFailures.delete(id);
        const file = new File([blob], fileMetadata.name as string, { type: fileMetadata.type });

        await this.addAttachmentToActivity(activity, file);
        if (this.stopped) return;

        const index = activity.attachments.findIndex((attachment: any) => (attachment.name === file.name)); // eslint-disable-line @typescript-eslint/no-explicit-any
        activity.channelData.fileScan[index] = { status: AMSViewScanStatus.PASSED };

        const hasMultipleAttachments = index > 0;
        if (hasMultipleAttachments) {
            const { metadata: { amsreferences } } = activity.channelData;
            const fileIds = JSON.parse(amsreferences);
            fileIds.forEach((fileId: string) => {
                this.addActivity(fileId, activity);
            });
        }

        // Commit before notifying Web Chat so a throwing subscriber cannot repeat delivery.
        if (status?.scan) this.addOrUpdateFile(id, fileMetadata, status.scan);
        next(activity); // Send updated activity to webchat
    }

    public async renderMalwareActivity(scanResult: FileScanResult): Promise<void> {
        const { fileMetadata, next, activity } = scanResult;
        const index = activity.attachments.findIndex((attachment: any) => (attachment.name === fileMetadata.name)); // eslint-disable-line @typescript-eslint/no-explicit-any
        activity.channelData.fileScan[index] = { status: AMSViewScanStatus.MALWARE };
        next(activity);
    }
}

export default AMSFileScanner;