import { ChatSDKError, ChatSDKErrorName } from "../core/ChatSDKError";
import type AMSViewStatusResponse from "@microsoft/omnichannel-amsclient/lib/AMSViewStatusResponse";
import type { AmsClient } from "../types/config";
import { withTimeout } from "./authTokenPreflight";

// Allow a minute for credential renewal plus a minute for a control request.
export const attachmentRequestTimeoutMs = 120000;
const maxAttachmentBytes = 128 * 1024 * 1024;
const minimumBytesPerSecond = 20 * 1024;
type FramedRequest = "AMSCreateObject" | "AMSUploadDocument" | "AMSGetViewStatus" | "AMSGetView";

interface ResponseOptions {
    shared?: boolean;
    size?: number;
    dataBytes?: number;
    status?: Partial<AMSViewStatusResponse>;
}

// AMS reports no progress. Incoming ACS metadata often has size 0; use the largest
// valid byte count, or budget for the supported maximum if none is available.
function transferTimeoutMs({ size, dataBytes, status }: ResponseOptions): number {
    const sizes = [size, dataBytes, status?.view_length, status?.content_full_length, status?.content_length];
    const reported = Math.max(0, ...sizes.filter((value): value is number =>
        typeof value === "number" && Number.isSafeInteger(value) && value > 0));
    const bytes = Math.min(reported || maxAttachmentBytes, maxAttachmentBytes);
    return Math.max(600000, attachmentRequestTimeoutMs + Math.ceil(bytes * 1000 / minimumBytesPerSecond));
}

// FramedClient.dispose clears response callbacks. Keep the frame until its last transfer settles.
export default class AttachmentOperations {
    private pending = 0;
    private retired = false;
    private disposeWhenIdle: AmsClient = null;

    public async run<T>(operation: () => Promise<T>): Promise<T> {
        if (this.retired) throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
        this.pending++;
        try {
            return await operation();
        } finally {
            this.pending--;
            this.disposeIfIdle();
        }
    }

    // FramedClient declares Promise<void> for the same payloads returned by FramedlessClient.
    public waitForResponse<T>(client: NonNullable<AmsClient>, stage: FramedRequest, response: Promise<T> | Promise<void>, options: ResponseOptions = {}): Promise<T | void> {
        if (!("dispose" in client)) return response;
        const bytes = stage === "AMSUploadDocument" || stage === "AMSGetView";
        const timeout = new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded, undefined, {
            response: stage, cancellationReason: "timeout"
        });
        return withTimeout<T | void>(response, bytes ? transferTimeoutMs(options) : attachmentRequestTimeoutMs, timeout).catch(error => {
            // AMS 1.0.0 has no per-request cancellation. Once idle, dispose clears
            // lost callbacks; the same client handshakes again on its next request.
            if (error === timeout && options.shared !== false && !this.retired) this.disposeWhenIdle = client;
            throw error;
        });
    }

    public retire(client: AmsClient): void {
        this.retired = true;
        this.disposeWhenIdle = client;
        this.disposeIfIdle();
    }

    public get isRetired(): boolean {
        return this.retired;
    }

    public get isResetPending(): boolean {
        return this.disposeWhenIdle !== null;
    }

    private disposeIfIdle(): void {
        if (this.pending || !this.disposeWhenIdle) return;
        if ("dispose" in this.disposeWhenIdle) this.disposeWhenIdle.dispose();
        this.disposeWhenIdle = null;
    }
}
