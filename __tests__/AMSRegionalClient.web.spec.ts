/**
 * @jest-environment jsdom
 */

import createAMSClient from "@microsoft/omnichannel-amsclient";
import FramedClient from "@microsoft/omnichannel-amsclient/lib/FramedClient";
import { ChatSDKErrorName } from "../src/core/ChatSDKError";
import OmnichannelChatSDK from "../src/OmnichannelChatSDK";
import AriaTelemetry from "../src/telemetry/AriaTelemetry";
import { completeEvent, failEvent } from "../src/telemetry/EventMarker";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import { AMSClientLoadStates } from "../src/utils/AMSClientLoadStates";
import { createACSAdapter } from "../src/utils/chatAdapterCreators";
import platform from "../src/utils/platform";

jest.mock("@microsoft/omnichannel-amsclient", () => ({
    __esModule: true,
    default: jest.fn()
}));

jest.mock("../src/core/messaging/ACSClient", () => ({
    __esModule: true,
    default: jest.fn(() => ({ getChatClient: jest.fn(), initialize: jest.fn(), joinConversation: jest.fn() }))
}));
jest.mock("../src/utils/chatAdapterCreators", () => ({ createACSAdapter: jest.fn() }));

const config = { orgUrl: "https://example.omnichannelengagementhub.com", orgId: "org-id", widgetId: "widget-id" };

beforeEach(() => {
    jest.mocked(createAMSClient).mockReset().mockResolvedValue(new FramedClient());
    jest.mocked(createACSAdapter).mockClear();
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

it.each([
    ["https://oc-cdn-public.azureedge.net", false, "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient"],
    ["https://oc-cdn-fre.azureedge.net", false, "https://oc-cdn-fre.azureedge.net/livechatwidget/amsclient"],
    ["https://oc-cdn-gccfre.azureedge.us", false, "https://oc-cdn-gccfre.azureedge.us/livechatwidget/amsclient"],
    ["https://oc-cdn-ocprod.azureedge.us", false, "https://oc-cdn-ocprod.azureedge.us/livechatwidget/amsclient"],
    ["https://oc-cdn-ocprod.azureedge.us", true, ""],
    ["https://oc-cdn-public.azureedge.net", true, ""],
    ["https://unknown.azureedge.us", false, ""],
    ["", false, ""]
] as const)("passes the expected framed AMS base for '%s' when disableAMSRegionBasedUrl is %s", async (origin, disableAMSRegionBasedUrl, baseUrl) => {
    const sdk = new OmnichannelChatSDK(
        { ...config },
        { telemetry: { disable: true }, internalConfig: { disableAMSRegionBasedUrl } }
    );
    sdk["widgetSnippetBaseUrl"] = origin;
    sdk["isAMSClientAllowed"] = true;
    await sdk["loadAmsClient"]();
    expect(createAMSClient).toHaveBeenLastCalledWith(expect.objectContaining({
        framedMode: true,
        baseUrl
    }));
});

it("records a rejected background handshake without rejecting parallel initialization or retrying on another host", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["widgetSnippetBaseUrl"] = "https://oc-cdn-public.azureedge.net";
    sdk["isAMSClientAllowed"] = true;
    const failure = jest.spyOn(sdk["scenarioMarker"], "failScenario");
    let rejectHandshake!: (error: Error) => void;
    jest.mocked(createAMSClient).mockImplementationOnce(() => new Promise((_, reject) => {
        rejectHandshake = reject;
    }));

    await sdk.initialize({ useParallelLoad: true });
    expect(sdk["AMSClientLoadCurrentState"]).toBe(AMSClientLoadStates.LOADING);
    rejectHandshake(new Error("iframe handshake timed out"));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(sdk["AMSClientLoadCurrentState"]).toBe(AMSClientLoadStates.ERROR);
    expect(failure).toHaveBeenCalledTimes(1);
    expect(failure).toHaveBeenCalledWith(TelemetryEvent.InitializeMessagingClient, expect.objectContaining({
        ExceptionDetails: expect.stringContaining(ChatSDKErrorName.MessagingClientCreationFailure)
    }));
    expect(createAMSClient).toHaveBeenCalledTimes(1);
});

it("recovers the SDK and an existing adapter on the same origin after a background timeout", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["widgetSnippetBaseUrl"] = "https://oc-cdn-public.azureedge.net";
    sdk["isAMSClientAllowed"] = true;
    const client = new FramedClient();
    const blob = new Blob(["example"]);
    client.initialize = jest.fn().mockResolvedValue(undefined);
    client.getViewStatus = jest.fn().mockResolvedValue({ view_location: "view" });
    client.getView = jest.fn().mockResolvedValue(blob);
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("iframe handshake timed out")).mockResolvedValueOnce(client);

    await sdk.initialize({ useParallelLoad: true });
    sdk["chatToken"] = { chatId: "chat-id", token: "synthetic" };
    Object.assign(sdk, { conversation: { disconnect: jest.fn() } });
    jest.spyOn(platform, "isNode").mockReturnValueOnce(false);
    await sdk.createChatAdapter({ ACSAdapter: { fileScan: { disabled: false } } });
    const manager = jest.mocked(createACSAdapter).mock.calls[0][8];
    manager.fileScanner.end();
    expect(createAMSClient).toHaveBeenCalledTimes(1);

    const [files, download] = await Promise.all([
        manager.downloadFiles([{ fileId: "id", metadata: { fileName: "example.txt", contentType: "text/plain" } }]),
        sdk.downloadFileAttachment({ id: "id", type: "text/plain" })
    ]);
    expect(files[0]).toMatchObject({ name: "example.txt", size: blob.size });
    expect(download).toBe(blob);
    expect(manager.fileScanner.amsClient).toBe(client);
    expect(client.initialize).toHaveBeenCalledTimes(1);
    expect(client.initialize).toHaveBeenCalledWith({ chatToken: sdk["chatToken"] });
    expect(createAMSClient).toHaveBeenCalledTimes(2);
    expect(createAMSClient).toHaveBeenLastCalledWith(expect.objectContaining({
        baseUrl: "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient"
    }));
});

it("keeps the upload error and does not block a new chat on the previous chat's retry", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    const timeout = new Error("iframe handshake timed out");
    const client = new FramedClient();
    client.dispose = jest.fn();
    client.initialize = jest.fn();
    let finishRetry!: (client: FramedClient) => void;
    jest.mocked(createAMSClient).mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout)
        .mockImplementationOnce(() => new Promise(resolve => { finishRetry = resolve; }));
    await sdk.initialize({ useParallelLoad: true });
    sdk["chatToken"] = { chatId: "chat-a", token: "synthetic-a" };
    Object.assign(sdk, { conversation: { disconnect: jest.fn() } });
    const file = new File(["example"], "example.txt");
    await expect(sdk.uploadFileAttachment(file)).rejects.toMatchObject({ message: ChatSDKErrorName.AttachmentClientNotLoaded });
    expect(createAMSClient).toHaveBeenCalledTimes(2);

    const upload = expect(sdk.uploadFileAttachment(file)).rejects.toMatchObject({ message: ChatSDKErrorName.AttachmentClientNotLoaded });
    sdk["chatToken"] = {};
    sdk["conversation"] = null;
    sdk.OCClient.createConversation = jest.fn().mockResolvedValue({ ChatId: "chat-b", Token: "synthetic-b", RegionGtms: "{}" });
    let started = false;
    const start = sdk.startChat().then(() => { started = true; });
    await new Promise(resolve => setTimeout(resolve, 0));
    const startedBeforeRetry = started;
    finishRetry(client);
    await Promise.all([start, upload]);
    expect(startedBeforeRetry).toBe(true);
    expect(client.initialize).not.toHaveBeenCalled();
    expect(client.dispose).toHaveBeenCalledTimes(1);
    expect(sdk.AMSClient).toBeNull();
});

it.each([
    { nextChatId: "chat-a", oldFirst: true },
    { nextChatId: "chat-a", oldFirst: false },
    { nextChatId: "chat-b", oldFirst: true },
    { nextChatId: "chat-b", oldFirst: false }
])("isolates an in-flight recovery from the next session for $nextChatId (old first: $oldFirst)", async ({ nextChatId, oldFirst }) => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    let finishOldLoad!: (client: FramedClient) => void;
    let finishNewLoad!: (client: FramedClient) => void;
    const oldClient = new FramedClient();
    oldClient.initialize = jest.fn();
    oldClient.dispose = jest.fn();
    oldClient.getViewStatus = jest.fn().mockResolvedValue({ view_location: "old" });
    oldClient.getView = jest.fn().mockResolvedValue(new Blob(["previous session"]));
    const newClient = new FramedClient();
    newClient.initialize = jest.fn();
    const blob = new Blob(["new session"]);
    newClient.getViewStatus = jest.fn().mockResolvedValue({ view_location: "view" });
    newClient.getView = jest.fn().mockResolvedValue(blob);
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("timeout"))
        .mockImplementationOnce(() => new Promise(resolve => { finishOldLoad = resolve; }))
        .mockImplementationOnce(() => new Promise(resolve => { finishNewLoad = resolve; }));
    await sdk.initialize({ useParallelLoad: true });
    sdk["chatToken"] = { chatId: "chat-a", token: "old" };
    jest.spyOn(platform, "isNode").mockReturnValueOnce(false);
    await sdk.createChatAdapter();
    const oldManager = jest.mocked(createACSAdapter).mock.calls[0][8];
    const info = jest.spyOn(AriaTelemetry, "info");
    const error = jest.spyOn(AriaTelemetry, "error");
    jest.useFakeTimers({ now: 0 });
    const oldLoad = sdk["getAMSClient"]();
    sdk["releaseEndedChat"]();
    sdk["chatToken"] = { chatId: nextChatId, token: "new" };
    Object.assign(sdk, { conversation: { disconnect: jest.fn() } });
    jest.setSystemTime(100);
    const download = sdk.downloadFileAttachment({ id: "id", type: "text/plain" });
    jest.setSystemTime(110);
    if (oldFirst) {
        finishOldLoad(oldClient);
        await oldLoad;
        finishNewLoad(newClient);
    } else {
        finishNewLoad(newClient);
        await download;
        finishOldLoad(oldClient);
    }
    const [previous, current] = await Promise.all([oldLoad, download]);
    const event = TelemetryEvent.InitializeMessagingClient;
    expect(info.mock.calls.map(([data]) => data).filter(data => data?.Event === completeEvent(event))).toEqual([
        expect.objectContaining({ ChatSDKRuntimeId: sdk["runtimeId"], ElapsedTimeInMilliseconds: 10 })
    ]);
    expect(error.mock.calls.map(([data]) => data).filter(data => data?.Event === failEvent(event))).toEqual([
        expect.objectContaining({ ElapsedTimeInMilliseconds: 110 })
    ]);
    expect(previous).toBeNull();
    expect(oldClient.initialize).not.toHaveBeenCalled();
    expect(oldClient.dispose).toHaveBeenCalledTimes(1);
    expect(current).toBe(blob);
    expect(newClient.initialize).toHaveBeenCalledWith({ chatToken: sdk["chatToken"] });
    expect(sdk["AMSClientLoadCurrentState"]).toBe(AMSClientLoadStates.LOADED);
    await oldManager.downloadFiles([{ fileId: "id", metadata: { fileName: "old.txt", contentType: "text/plain" } }]);
    expect(newClient.getView).toHaveBeenCalledTimes(1);
});

it("lets a new chat use a parallel retry that started before the chat", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    const client = new FramedClient();
    client.initialize = jest.fn();
    let finishRetry!: (client: FramedClient) => void;
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("iframe handshake timed out"))
        .mockImplementationOnce(() => new Promise(resolve => { finishRetry = resolve; }));
    await expect(sdk.initialize()).rejects.toMatchObject({ message: ChatSDKErrorName.MessagingClientCreationFailure });
    await sdk.initialize({ useParallelLoad: true });
    sdk.OCClient.createConversation = jest.fn().mockResolvedValue({ ChatId: "chat-id", Token: "synthetic", RegionGtms: "{}" });
    const start = sdk.startChat();
    await new Promise(resolve => setTimeout(resolve, 0));
    finishRetry(client);
    await start;
    expect(sdk.AMSClient).toBe(client);
    expect(client.initialize).toHaveBeenCalledTimes(1);
    expect(client.initialize).toHaveBeenCalledWith({ chatToken: expect.objectContaining({ chatId: "chat-id" }) });
});

it("waits for one sequential handshake before a second initialize starts chat", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    const info = jest.spyOn(AriaTelemetry, "info");
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    const client = new FramedClient();
    client.initialize = jest.fn();
    let finishHandshake!: (client: FramedClient) => void;
    jest.mocked(createAMSClient).mockImplementationOnce(() => new Promise(resolve => { finishHandshake = resolve; }));

    const first = sdk.initialize();
    const second = sdk.initialize().then(() => {
        sdk.OCClient.createConversation = jest.fn().mockResolvedValue({ ChatId: "chat-id", Token: "synthetic", RegionGtms: "{}" });
        return sdk.startChat();
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    const initializedBeforeHandshake = sdk["isInitialized"];
    finishHandshake(client);
    await Promise.all([first, second]);

    expect(createAMSClient).toHaveBeenCalledTimes(1);
    expect(client.initialize).toHaveBeenCalledTimes(1);
    expect(client.initialize).toHaveBeenCalledWith({ chatToken: expect.objectContaining({ chatId: "chat-id", token: "synthetic" }) });
    expect(initializedBeforeHandshake).toBe(false);
    expect(info.mock.calls.filter(([data]) => data?.Event === completeEvent(TelemetryEvent.InitializeChatSDK))).toHaveLength(2);
});

it("records the sequential failure when a parallel load owns the shared handshake", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    const error = jest.spyOn(AriaTelemetry, "error");
    sdk["isAMSClientAllowed"] = true;
    let releaseConfig!: () => void;
    const configReady = new Promise<void>(resolve => { releaseConfig = resolve; });
    sdk["getChatConfig"] = jest.fn().mockResolvedValueOnce(undefined).mockReturnValueOnce(configReady);
    let rejectHandshake!: (error: Error) => void;
    jest.mocked(createAMSClient).mockImplementationOnce(() => new Promise((_, reject) => { rejectHandshake = reject; }));

    const parallel = sdk.initialize({ useParallelLoad: true });
    const sequential = sdk.initialize();
    await parallel;
    releaseConfig();
    await configReady;
    rejectHandshake(new Error("iframe handshake timed out"));
    await expect(sequential).rejects.toMatchObject({ message: ChatSDKErrorName.MessagingClientCreationFailure });

    expect(createAMSClient).toHaveBeenCalledTimes(1);
    expect(error.mock.calls.map(([data]) => data?.Event)).toEqual([
        failEvent(TelemetryEvent.InitializeMessagingClient),
        failEvent(TelemetryEvent.InitializeChatSDK)
    ]);
});

it("rejects both sequential callers on a shared handshake failure and allows a retry", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    const error = jest.spyOn(AriaTelemetry, "error");
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    let rejectHandshake!: (error: Error) => void;
    jest.mocked(createAMSClient).mockImplementationOnce(() => new Promise((_, reject) => { rejectHandshake = reject; }));

    const callers = Promise.allSettled([sdk.initialize(), sdk.initialize()]);
    await new Promise(resolve => setTimeout(resolve, 0));
    rejectHandshake(new Error("iframe handshake timed out"));
    const results = await callers;
    for (const result of results) {
        expect(result).toMatchObject({ status: "rejected", reason: { message: ChatSDKErrorName.MessagingClientCreationFailure } });
    }
    expect(error.mock.calls.filter(([data]) => data?.Event === failEvent(TelemetryEvent.InitializeChatSDK))).toHaveLength(2);
    expect(createAMSClient).toHaveBeenCalledTimes(1);
    await sdk.initialize();
    expect(createAMSClient).toHaveBeenCalledTimes(2);
    expect(sdk.AMSClient).not.toBeNull();
});

it("rejects a failed default handshake and retries on the next sequential initialization", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("iframe handshake timed out"));

    await expect(sdk.initialize()).rejects.toMatchObject({ message: ChatSDKErrorName.MessagingClientCreationFailure });
    expect(createAMSClient).toHaveBeenCalledWith(expect.objectContaining({ framedMode: true, baseUrl: "" }));
    expect(createAMSClient).toHaveBeenCalledTimes(1);

    const client = new FramedClient();
    jest.mocked(createAMSClient).mockResolvedValueOnce(client);
    await sdk.initialize();
    expect(sdk.AMSClient).toBe(client);
    expect(createAMSClient).toHaveBeenCalledTimes(2);
    expect(createAMSClient).toHaveBeenLastCalledWith(expect.objectContaining({ framedMode: true, baseUrl: "" }));
});
