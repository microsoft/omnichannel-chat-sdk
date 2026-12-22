import { ChatSDKError, ChatSDKErrorName } from "../core/ChatSDKError";
import type { AmsClient } from "../types/config";

// FramedClient.dispose clears response callbacks. Keep the frame until its last transfer settles.
export default class AttachmentOperations {
    private pending = 0;
    private retired = false;
    private client: AmsClient = null;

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

    public retire(client: AmsClient): void {
        this.retired = true;
        this.client = client;
        this.disposeIfIdle();
    }

    public get isRetired(): boolean {
        return this.retired;
    }

    private disposeIfIdle(): void {
        if (this.pending || !this.client) return;
        if ("dispose" in this.client) this.client.dispose();
        this.client = null;
    }
}
