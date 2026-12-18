/**
 * @jest-environment jsdom
 */
import { ChatClient } from "@azure/communication-chat";
import { createACSAdapter } from "@microsoft/botframework-webchat-adapter-azure-communication-chat";
import createAMSClient from "@microsoft/omnichannel-amsclient";
import FramedClient from "@microsoft/omnichannel-amsclient/lib/FramedClient";
import OmnichannelChatSDK from "../src/OmnichannelChatSDK";
import platform from "../src/utils/platform";

jest.mock("@azure/communication-chat", () => ({ ChatClient: jest.fn() }));
jest.mock("@azure/communication-common", () => ({ AzureCommunicationTokenCredential: jest.fn() }));
jest.mock("@microsoft/botframework-webchat-adapter-azure-communication-chat", () => ({ createACSAdapter: jest.fn() }));
jest.mock("@microsoft/omnichannel-amsclient", () => ({ __esModule: true, default: jest.fn() }));

function gate() {
    let release!: () => void;
    const promise = new Promise<void>(resolve => { release = resolve; });
    return { promise, release };
}

afterEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();
});

function attachmentClient(uploads: string[][], beforeInitialize?: (token: string) => Promise<void>) {
    const client = new FramedClient();
    let credential = "";
    client.initialize = jest.fn(async ({ chatToken }) => {
        await beforeInitialize?.(chatToken.token);
        credential = chatToken.token;
    });
    client.createObject = jest.fn().mockImplementation(async (id: string) => {
        uploads.push([id, credential]);
        return { id: "file" };
    });
    client.uploadDocument = jest.fn().mockResolvedValue({ id: "file" });
    client.dispose = jest.fn();
    return client;
}

async function startChatA(useParallelLoad = false) {
    const sdk = new OmnichannelChatSDK({ orgUrl: "https://org.test", orgId: "org", widgetId: "widget" }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    await sdk.initialize({ useParallelLoad });
    sdk.OCClient.createConversation = jest.fn().mockResolvedValue({
        ChatId: "chat-A", Token: "token-A", ACSEndpoint: "https://a.test", RegionGtms: "{}"
    });
    sdk.OCClient.getLWIDetails = jest.fn().mockResolvedValue({ State: "Active" });
    await sdk.startChat();
    return sdk;
}

it.each([true, false])("can upload after a failed same-chat restore (recovery finishes first: %s)", async (recoveryFirst) => {
    const joinStarted = gate();
    const join = gate();
    const recovery = gate();
    const sendMessage = jest.fn();
    let joins = 0;
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
        this.getChatThreadClient = jest.fn().mockReturnValue({ sendMessage });
        this.startRealtimeNotifications = async () => {
            if (++joins === 1) return;
            joinStarted.release();
            await join.promise;
            throw new Error("Join failed");
        };
        return this;
    });
    const uploads: string[][] = [];
    const pendingClient = attachmentClient(uploads);
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("Initial handshake failed"))
        .mockImplementationOnce(async () => { await recovery.promise; return pendingClient; })
        .mockImplementation(async () => attachmentClient(uploads));
    const sdk = await startChatA(true);
    const load = sdk["getAMSClient"]();
    const restore = expect(sdk.startChat({ liveChatContext: {
        requestId: "request-B", sessionId: "session-B",
        chatToken: { chatId: "chat-A", token: "token-B", acsEndpoint: "https://a.test" }
    } })).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
    await joinStarted.promise;
    if (recoveryFirst) {
        recovery.release();
        await load;
    }
    join.release();
    await restore;
    const upload = sdk.uploadFileAttachment(new File(["data"], "example.txt"));
    recovery.release();
    const [, message] = await Promise.all([load, upload]);
    expect(message).toMatchObject({ fileMetadata: { id: "file" } });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(uploads).toEqual([["chat-A", "token-A"]]);
    expect(pendingClient.dispose).not.toHaveBeenCalled();
    expect(createAMSClient).toHaveBeenCalledTimes(2);
});

it("discards the old recovery when a new session reuses the chat ID", async () => {
    const recovery = gate();
    const uploads: string[][] = [];
    const oldClient = attachmentClient(uploads);
    const newClient = attachmentClient(uploads);
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
        this.getChatThreadClient = jest.fn().mockReturnValue({ sendMessage: jest.fn() });
        this.startRealtimeNotifications = jest.fn();
        return this;
    });
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("Initial handshake failed"))
        .mockImplementationOnce(async () => { await recovery.promise; return oldClient; })
        .mockResolvedValueOnce(newClient);
    const sdk = await startChatA(true);
    const load = sdk["getAMSClient"]();
    await sdk.startChat({ liveChatContext: {
        requestId: sdk.requestId, sessionId: "session-B",
        chatToken: { chatId: "chat-A", token: "token-B", acsEndpoint: "https://a.test" }
    } });
    const upload = sdk.uploadFileAttachment(new File(["data"], "new.txt"));
    recovery.release();
    await Promise.all([load, upload]);
    await sdk.uploadFileAttachment(new File(["data"], "after.txt"));
    expect(uploads).toEqual([["chat-A", "token-B"], ["chat-A", "token-B"]]);
    expect(oldClient.dispose).toHaveBeenCalledTimes(1);
    expect(newClient.dispose).not.toHaveBeenCalled();
    expect(createAMSClient).toHaveBeenCalledTimes(3);
});

it.each([true, false])("does not deliver a pending upload to the replacement chat (failed join: %s)", async failJoin => {
    const started = gate();
    const finish = gate();
    const uploads: string[][] = [];
    const sent: string[] = [];
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient, endpoint) {
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => ({ sendMessage: async () => { sent.push(thread); } }));
        this.startRealtimeNotifications = async () => {
            if (endpoint === "https://b.test" && failJoin) throw new Error("Join failed");
        };
        return this;
    });
    const first = attachmentClient(uploads);
    first.uploadDocument = jest.fn().mockImplementation(async () => {
        started.release();
        await finish.promise;
        return { id: "file" };
    });
    jest.mocked(createAMSClient).mockResolvedValueOnce(first).mockResolvedValueOnce(attachmentClient(uploads));
    const sdk = await startChatA();
    const upload = sdk.uploadFileAttachment(new File(["data"], "original.txt"));
    await started.promise;
    const restore = sdk.startChat({ liveChatContext: {
        requestId: "request-B", sessionId: "session-B",
        chatToken: { chatId: "chat-B", token: "token-B", acsEndpoint: "https://b.test" }
    } });
    if (failJoin) await expect(restore).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
    else await restore;
    finish.release();
    await upload;
    await sdk.uploadFileAttachment(new File(["data"], "current.txt"));
    expect(uploads).toEqual([["chat-A", "token-A"], failJoin ? ["chat-A", "token-A"] : ["chat-B", "token-B"]]);
    expect(sent).toEqual(["chat-A", failJoin ? "chat-A" : "chat-B"]);
});

it.each([
    { attachmentFirst: true, joinFails: true },
    { attachmentFirst: false, joinFails: true },
    { attachmentFirst: true, joinFails: false },
    { attachmentFirst: false, joinFails: false }
])("keeps adapter and upload credentials together (attachment first: $attachmentFirst, failed join: $joinFails)", async ({ attachmentFirst, joinFails }) => {
    const joinStarted = gate();
    const join = gate();
    const attachmentStarted = gate();
    const attachment = gate();
    const uploads: string[][] = [];
    const sent: string[] = [];
    const clients: FramedClient[] = [];
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient, endpoint) {
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => ({ sendMessage: async () => { sent.push(thread); } }));
        this.startRealtimeNotifications = async () => {
            if (endpoint === "https://b.test") {
                joinStarted.release();
                await join.promise;
                if (joinFails) throw new Error("Join failed");
            }
        };
        return this;
    });
    jest.mocked(createAMSClient).mockImplementation(async () => {
        const client = attachmentClient(uploads, async token => {
            if (token === "token-B") {
                attachmentStarted.release();
                await attachment.promise;
            }
        });
        clients.push(client);
        return client;
    });
    const sdk = await startChatA();
    const original = sdk.ACSClient?.getChatClient();
    const active = await sdk.getCurrentLiveChatContext();
    const restore = sdk.startChat({ liveChatContext: {
        requestId: "request-B", sessionId: "session-B",
        chatToken: { chatId: "chat-B", token: "token-B", acsEndpoint: "https://b.test" }
    } });
    let settled = false;
    void restore.then(() => { settled = true; }, () => { settled = true; });
    const result = joinFails
        ? expect(restore).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" })
        : expect(restore).resolves.toBeUndefined();
    await Promise.all([joinStarted.promise, attachmentStarted.promise]);
    const duringJoin = await sdk.getCurrentLiveChatContext();
    const clientDuringJoin = sdk.ACSClient?.getChatClient();
    (attachmentFirst ? attachment : join).release();
    await new Promise(resolve => setTimeout(resolve, 0));
    const settledEarly = settled;
    const duringSecondOperation = await sdk.getCurrentLiveChatContext();
    if (attachmentFirst) await sdk.uploadFileAttachment(new File(["pending"], "pending.txt"));
    (attachmentFirst ? join : attachment).release();
    await result;

    jest.spyOn(platform, "isNode").mockReturnValue(false);
    await sdk.createChatAdapter();
    const [token, , chatId, , , , , , client] = jest.mocked(createACSAdapter).mock.calls[0];
    await sdk.uploadFileAttachment(new File(["data"], "example.txt"));
    const expected = joinFails ? "A" : "B";
    expect(duringJoin).toEqual(active);
    expect(clientDuringJoin).toBe(original);
    expect(duringSecondOperation).toEqual(active);
    expect({ chatId, token, originalClient: client === original, uploads, sent, settledEarly }).toEqual({
        chatId: `chat-${expected}`, token: `token-${expected}`, originalClient: joinFails,
        uploads: [...(attachmentFirst ? [["chat-A", "token-A"]] : []), [`chat-${expected}`, `token-${expected}`]],
        sent: [...(attachmentFirst ? ["chat-A"] : []), `chat-${expected}`], settledEarly: false
    });
    expect(client).toBe(jest.mocked(ChatClient).mock.instances[joinFails ? 0 : 1]);
    expect(clients[joinFails ? 1 : 0].dispose).toHaveBeenCalledTimes(1);
    expect(clients[joinFails ? 0 : 1].dispose).not.toHaveBeenCalled();
});
