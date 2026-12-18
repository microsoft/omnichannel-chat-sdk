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
    jest.clearAllMocks();
});

it.each([
    { attachmentFirst: true, joinFails: true },
    { attachmentFirst: false, joinFails: true },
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
        const client = new FramedClient();
        clients.push(client);
        let credential = "";
        client.initialize = jest.fn(async ({ chatToken }) => {
            if (chatToken.token === "token-B") {
                attachmentStarted.release();
                await attachment.promise;
            }
            credential = chatToken.token;
        });
        client.createObject = jest.fn().mockImplementation(async (id: string) => {
            uploads.push([id, credential]);
            return { id: "file" };
        });
        client.uploadDocument = jest.fn();
        client.dispose = jest.fn();
        return client;
    });
    const sdk = new OmnichannelChatSDK({ orgUrl: "https://org.test", orgId: "org", widgetId: "widget" }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    await sdk.initialize();
    sdk.OCClient.createConversation = jest.fn().mockResolvedValue({
        ChatId: "chat-A", Token: "token-A", ACSEndpoint: "https://a.test", RegionGtms: "{}"
    });
    sdk.OCClient.getLWIDetails = jest.fn().mockResolvedValue({ State: "Active" });
    await sdk.startChat();
    const original = sdk.ACSClient?.getChatClient();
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
    (attachmentFirst ? attachment : join).release();
    await new Promise(resolve => setTimeout(resolve, 0));
    const settledEarly = settled;
    (attachmentFirst ? join : attachment).release();
    await result;

    jest.spyOn(platform, "isNode").mockReturnValue(false);
    await sdk.createChatAdapter();
    const [token, , chatId, , , , , , client] = jest.mocked(createACSAdapter).mock.calls[0];
    await sdk.uploadFileAttachment(new File(["data"], "example.txt"));
    const expected = joinFails ? "A" : "B";
    expect({ chatId, token, originalClient: client === original, uploads, sent, settledEarly }).toEqual({
        chatId: `chat-${expected}`, token: `token-${expected}`, originalClient: joinFails,
        uploads: [[`chat-${expected}`, `token-${expected}`]], sent: [`chat-${expected}`], settledEarly: false
    });
    expect(client).toBe(jest.mocked(ChatClient).mock.instances[joinFails ? 0 : 1]);
    expect(clients[joinFails ? 1 : 0].dispose).toHaveBeenCalledTimes(1);
    expect(clients[joinFails ? 0 : 1].dispose).not.toHaveBeenCalled();
});
