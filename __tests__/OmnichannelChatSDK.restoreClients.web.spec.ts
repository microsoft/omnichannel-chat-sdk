/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions":["node","node-addons"]}
 */
import { ChatClient, ChatThreadClient as Thread } from "@azure/communication-chat";
import { AzureCommunicationTokenCredential } from "@azure/communication-common";
import { createACSAdapter } from "@microsoft/botframework-webchat-adapter-azure-communication-chat";
import createAMSClient from "@microsoft/omnichannel-amsclient";
import FramedClient, { LoadIframeState } from "@microsoft/omnichannel-amsclient/lib/FramedClient";
import PostMessageEventName from "@microsoft/omnichannel-amsclient/lib/PostMessageEventName";
import PostMessageEventStatus from "@microsoft/omnichannel-amsclient/lib/PostMessageEventStatus";
import PostMessageEventType from "@microsoft/omnichannel-amsclient/lib/PostMessageEventType";
import OmnichannelChatSDK from "../src/OmnichannelChatSDK";
import OCSDK from "@microsoft/ocsdk/lib/SDK";
import FetchChatTokenResponse from "@microsoft/ocsdk/lib/Model/FetchChatTokenResponse";
import RenewChatTokenResponse from "@microsoft/ocsdk/lib/Model/RenewChatTokenResponse";
import axios from "axios";
import LiveChatVersion from "../src/core/LiveChatVersion";
import WebUtils from "../src/utils/WebUtils";
import platform from "../src/utils/platform";
import AMSFileScanner from "../src/external/ACSAdapter/AMSFileScanner";
import activityUtils from "../src/external/ACSAdapter/activityUtils";
import AttachmentOperations from "../src/utils/AttachmentOperations";
import { ACSConversation } from "../src/core/messaging/ACSClient";
import AriaTelemetry from "../src/telemetry/AriaTelemetry";
import { completeEvent, failEvent } from "../src/telemetry/EventMarker";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import { randomUUID } from "node:crypto";

jest.mock("@azure/communication-chat", () => ({ ChatClient: jest.fn(), ChatThreadClient: jest.fn() }));
jest.mock("@azure/communication-common", () => ({ AzureCommunicationTokenCredential: jest.fn() }));
jest.mock("@microsoft/botframework-webchat-adapter-azure-communication-chat", () => ({ createACSAdapter: jest.fn() }));
jest.mock("@microsoft/omnichannel-amsclient", () => ({ __esModule: true, default: jest.fn() }));

function gate() {
    let release!: () => void;
    const promise = new Promise<void>(resolve => { release = resolve; });
    return { promise, release };
}

afterEach(() => {
    jest.useRealTimers();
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
    const sdk = new OmnichannelChatSDK({ orgUrl: "https://m-org.us.omnichannelengagementhub.com", orgId: "org", widgetId: "widget" }, { telemetry: { disable: true } });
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

async function setupAttachmentRestore(parallel: boolean, onJoin: () => Promise<void>) {
    // Direct uploads use a separate thread with transport retries disabled.
    jest.mocked(Thread).mockImplementation(function (this: Thread) {
        this.sendMessage = jest.fn().mockResolvedValue({ id: "123" });
        return this;
    });
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
        this.getChatThreadClient = jest.fn().mockReturnValue({ sendMessage: jest.fn().mockResolvedValue({ id: "123" }) });
        this.startRealtimeNotifications = onJoin;
        this.stopRealtimeNotifications = jest.fn();
        return this;
    });
    const sdk = new OmnichannelChatSDK({ orgUrl: "https://m-org.us.omnichannelengagementhub.com", orgId: "org", widgetId: "widget" }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    await sdk.initialize({ useParallelLoad: parallel });
    sdk.OCClient.getLWIDetails = jest.fn().mockResolvedValue({ State: "Active" });
    return sdk;
}

const savedChat = (id: string) => ({
    requestId: `request-${id}`, sessionId: `session-${id}`,
    chatToken: { chatId: `chat-${id}`, token: `token-${id}`, acsEndpoint: "https://a.test" }
});

it.each(["joined", "stop fails", "join fails"])("releases only retired ACS resources on replacement: %s", async outcome => {
    jest.mocked(AzureCommunicationTokenCredential).mockImplementation(function (this: AzureCommunicationTokenCredential) {
        this.dispose = jest.fn();
        return this;
    });
    const join = jest.fn().mockResolvedValue(undefined);
    const sdk = await setupAttachmentRestore(false, join);
    await sdk.startChat({ liveChatContext: savedChat("A") });
    const clients = jest.mocked(ChatClient).mock.instances;
    const credentials = jest.mocked(AzureCommunicationTokenCredential).mock.instances;
    if (outcome === "stop fails") jest.mocked(clients[0].stopRealtimeNotifications).mockRejectedValueOnce(new Error("stop failed"));
    if (outcome === "join fails") {
        join.mockRejectedValueOnce(new Error("join failed"));
        await expect(sdk.startChat({ liveChatContext: savedChat("B") })).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
    } else {
        await sdk.startChat({ liveChatContext: savedChat("B") });
    }
    const active = outcome === "join fails" ? 0 : 1;
    expect(clients[1 - active].stopRealtimeNotifications).toHaveBeenCalledTimes(1);
    expect(credentials[1 - active].dispose).toHaveBeenCalledTimes(1);
    expect(credentials[active].dispose).not.toHaveBeenCalled();
    expect(clients[active].stopRealtimeNotifications).not.toHaveBeenCalled();
    expect(sdk.ACSClient?.getChatClient()).toBe(clients[active]);
    await sdk.endChat({ isSessionEnded: true });
    expect(credentials[active].dispose).toHaveBeenCalledTimes(1);
    expect(clients[active].stopRealtimeNotifications).toHaveBeenCalledTimes(1);
});

async function refreshFirstCredential() {
    const [credential] = jest.mocked(AzureCommunicationTokenCredential).mock.calls[0];
    if (typeof credential === "string" || !("tokenRefresher" in credential) || typeof credential.tokenRefresher !== "function") throw new Error("Missing refresher");
    return credential.tokenRefresher();
}

function adapterChat(id: string) {
    const context = savedChat(id);
    context.chatToken.token = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, id }))}.signature`;
    return context;
}

function emptyMessages() {
    const next = async () => ({ done: true });
    return { next, byPage: () => ({ next }) };
}

it.each(["end", "replace same thread"])("retires an in-flight beta.8 poll without interrupting active paging: %s", async transition => {
    jest.useFakeTimers();
    jest.spyOn(window, "crypto", "get").mockReturnValue({ ...window.crypto, randomUUID });
    jest.spyOn(platform, "isNode").mockReturnValue(false);
    const { ChatThreadClient } = jest.requireActual<typeof import("@azure/communication-chat")>("@azure/communication-chat");
    const { createHttpHeaders } = jest.requireActual<typeof import("@azure/core-rest-pipeline")>("@azure/core-rest-pipeline");
    const { AzureCommunicationTokenCredential: Credential } = jest.requireActual<typeof import("@azure/communication-common")>("@azure/communication-common");
    jest.mocked(AzureCommunicationTokenCredential).mockImplementation(options => new Credential(options));
    jest.mocked(createACSAdapter).mockImplementation(jest.requireActual("@microsoft/botframework-webchat-adapter-azure-communication-chat").createACSAdapter);
    jest.mocked(createAMSClient).mockImplementation(async () => attachmentClient([]));
    const sdk = await setupAttachmentRestore(false, jest.fn());
    sdk["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: "true" } };
    sdk.OCClient.sessionClose = jest.fn().mockResolvedValue(undefined);
    const resume = gate();
    const dispatches: string[] = [];
    const delivered: string[] = [];
    const errors = [jest.fn(), jest.fn()];
    let current = 0;
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient, endpoint, credential, options) {
        const owner = current === 0 ? "A" : "B";
        this.on = jest.fn();
        this.off = jest.fn();
        this.startRealtimeNotifications = jest.fn().mockResolvedValue(undefined);
        this.stopRealtimeNotifications = jest.fn().mockResolvedValue(undefined);
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => new ChatThreadClient(endpoint, thread, credential, {
            additionalPolicies: options?.additionalPolicies,
            retryOptions: { maxRetries: 0 },
            httpClient: { sendRequest: async request => {
                const page = request.url.includes("continuation=two") ? 2 : 1;
                dispatches.push(`${owner}:${page}`);
                if (owner === "A") {
                    await resume.promise;
                    if (transition === "end") throw new Error("Late transport failure");
                }
                const status = owner === "B" && dispatches.length === 2 ? 503 : 200;
                const message = { id: `${page}`, sequenceId: `${page}`, type: "text", version: "1", createdOn: new Date().toISOString(),
                    sender: { rawId: "8:acs:other", communicationUser: { id: "8:acs:other" } }, content: { message: `page-${page}` } };
                return { request, status, headers: createHttpHeaders({ "content-type": "application/json" }),
                    bodyAsText: JSON.stringify(status === 503 ? { error: { code: "Unavailable", message: "Retry" } } : {
                        value: owner === "A" ? [] : [message],
                        nextLink: page === 1 ? `${endpoint}/chat/threads/${thread}/messages?continuation=two` : undefined
                    }) };
            } }
        }));
        return this;
    });
    const start = async (id: string) => {
        const context = adapterChat(id);
        if (transition === "replace same thread") context.chatToken.chatId = "chat-A";
        await sdk.startChat({ liveChatContext: context });
        const adapter = await sdk.createChatAdapter({ ACSAdapter: { errorEventSubscriber: { notifyErrorEvent: errors[current] } } }) as {
            connectionStatus$: { subscribe(next: (status: number) => void): { unsubscribe(): void } };
            activity$: { subscribe(next: (activity: { type: string; text: string }) => void): { unsubscribe(): void } };
            end(): void;
        };
        const connection = adapter.connectionStatus$.subscribe(jest.fn());
        const activity = adapter.activity$.subscribe(event => { if (event.type === "message") delivered.push(event.text); });
        await jest.advanceTimersByTimeAsync(10);
        return () => { adapter.end(); connection.unsubscribe(); activity.unsubscribe(); };
    };
    const closeA = await start("A");
    expect(dispatches).toEqual(["A:1"]);
    if (transition === "end") await sdk.endChat({ isSessionEnded: false });
    current = 1;
    const closeB = await start("B");
    expect(errors[1]).toHaveBeenCalledWith(expect.objectContaining({ ErrorType: "MESSAGE_POLLING_FAILED", StatusCode: 503 }));
    resume.release();
    await jest.advanceTimersByTimeAsync(1100);
    expect(dispatches).toEqual(["A:1", "B:1", "B:1", "B:2"]);
    expect(delivered).toEqual(["page-1", "page-2"]);
    expect(errors[0]).not.toHaveBeenCalled();
    expect(errors[1]).toHaveBeenCalledTimes(1);
    closeA();
    closeB();
    await sdk.endChat({ isSessionEnded: true });
});

it.each(["end chat", "replace same thread", "end adapter", "close adapter"])("stops only the retired beta.8 poller: %s", async transition => {
    jest.useFakeTimers();
    jest.spyOn(platform, "isNode").mockReturnValue(false);
    jest.mocked(createACSAdapter).mockImplementation(jest.requireActual("@microsoft/botframework-webchat-adapter-azure-communication-chat").createACSAdapter);
    jest.mocked(createAMSClient).mockImplementation(async () => attachmentClient([]));
    const sdk = await setupAttachmentRestore(false, jest.fn());
    sdk.OCClient.sessionClose = jest.fn().mockResolvedValue(undefined);
    const polls = [0, 1].map(() => jest.fn().mockImplementation(emptyMessages));
    let current = 0;
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
        this.on = jest.fn();
        this.off = jest.fn();
        this.startRealtimeNotifications = jest.fn().mockResolvedValue(undefined);
        this.stopRealtimeNotifications = jest.fn().mockResolvedValue(undefined);
        this.getChatThreadClient = jest.fn().mockImplementation(() => ({ listMessages: polls[current] }));
        return this;
    });
    const errors = [jest.fn(), jest.fn()];
    const handle = { getIsPollingEnabled: jest.fn(() => true), stopPolling: jest.fn(() => false) };
    const create = async () => {
        const adapter = await sdk.createChatAdapter({ ACSAdapter: {
            options: current ? { messagePollingHandle: handle } : {},
            errorEventSubscriber: { notifyErrorEvent: errors[current] }
        } }) as {
            connectionStatus$: { subscribe(next: (status: number) => void): { unsubscribe(): void } };
            end(): void;
            close(): void;
            readyState: number;
        };
        const subscription = adapter.connectionStatus$.subscribe(jest.fn());
        await jest.advanceTimersByTimeAsync(10);
        expect(polls[current]).toHaveBeenCalledTimes(1);
        return { adapter, subscription };
    };

    await sdk.startChat({ liveChatContext: adapterChat("A") });
    const a = await create();
    if (transition === "end chat") await sdk.endChat({ isSessionEnded: false });
    if (transition === "close adapter") a.adapter.close();
    else if (transition !== "replace same thread") a.adapter.end();
    a.subscription.unsubscribe();
    current = 1;
    const replacement = adapterChat("B");
    if (transition === "replace same thread") replacement.chatToken.chatId = "chat-A";
    if (transition === "end chat" || transition === "replace same thread") await sdk.startChat({ liveChatContext: replacement });
    const b = await create();
    polls[0].mockImplementation(() => { throw new Error("Retired poll"); });
    polls[1].mockImplementationOnce(() => { throw Object.assign(new Error("Active poll"), { response: { status: 503 } }); });
    await jest.advanceTimersByTimeAsync(2000);
    expect(polls[0]).toHaveBeenCalledTimes(1);
    expect(a.adapter.readyState).toBe(2); // beta.8 CLOSED: the scheduler stopped, not just the current request.
    expect(errors[0]).not.toHaveBeenCalled();
    expect(errors[1]).toHaveBeenCalledTimes(1);
    expect(errors[1]).toHaveBeenCalledWith(expect.objectContaining({ ErrorType: "MESSAGE_POLLING_FAILED", StatusCode: 503 }));
    expect(polls[1]).toHaveBeenCalledTimes(3);
    handle.getIsPollingEnabled.mockReturnValueOnce(false);
    await jest.advanceTimersByTimeAsync(1000);
    expect(polls[1]).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(1000);
    expect(polls[1]).toHaveBeenCalledTimes(4);
    if (transition === "close adapter") {
        handle.stopPolling.mockReturnValue(true);
        await jest.advanceTimersByTimeAsync(2000);
        expect(polls[1]).toHaveBeenCalledTimes(5);
    }
    await sdk.endChat({ isSessionEnded: true });
    b.subscription.unsubscribe();
    await jest.advanceTimersByTimeAsync(2000);
    expect(polls[1]).toHaveBeenCalledTimes(transition === "close adapter" ? 5 : 4);
    expect(b.adapter.readyState).toBe(2);
    expect(errors[1]).toHaveBeenCalledTimes(1);
});

it.each([false, true])("protects the replacement from a late initial AMS handshake (load fails: %s)", async fail => {
    const pending = gate();
    const uploads: string[][] = [];
    const initial = attachmentClient(uploads);
    const replacement = attachmentClient(uploads);
    jest.mocked(createAMSClient).mockImplementationOnce(async () => {
        await pending.promise;
        if (fail) throw new Error("Handshake failed");
        return initial;
    }).mockResolvedValueOnce(replacement).mockImplementation(async () => attachmentClient(uploads));
    const sdk = await setupAttachmentRestore(true, jest.fn().mockRejectedValueOnce(new Error("Join failed")).mockResolvedValue(undefined));
    const firstLoad = sdk["amsClientLoadPromise"];
    await expect(sdk.startChat({ liveChatContext: savedChat("A") })).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
    let committed = false;
    const second = sdk.startChat({ liveChatContext: savedChat("B") }).then(() => { committed = true; });
    await new Promise(resolve => setTimeout(resolve, 0));
    const switchedBeforeHandshake = committed;
    pending.release();
    await Promise.allSettled([firstLoad]);
    await second;
    await sdk.uploadFileAttachment(new File(["data"], "after.txt"));
    expect(uploads).toEqual([["chat-B", "token-B"]]);
    expect(switchedBeforeHandshake).toBe(true);
    expect(createAMSClient).toHaveBeenCalledTimes(2);
    expect(sdk.AMSClient).toBe(replacement);
    expect(initial.dispose).toHaveBeenCalledTimes(fail ? 0 : 1);
    expect(replacement.dispose).not.toHaveBeenCalled();
});

it.each([false, true])("uses the latest token when fresh chat awaits initial AMS (renewal fails: %s)", async fail => {
    const pending = gate();
    const uploads: string[][] = [];
    const renewed = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    jest.mocked(createAMSClient).mockImplementationOnce(async () => { await pending.promise; return attachmentClient(uploads); });
    const sdk = await setupAttachmentRestore(true, async () => {
        await refreshFirstCredential();
        pending.release();
    });
    sdk["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: "true" } };
    sdk.OCClient.createConversation = jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: "token-A", ACSEndpoint: "https://a.test", RegionGtms: "{}" });
    const renew = jest.spyOn(OCSDK.prototype, "renewChatToken").mockImplementation(fail ? jest.fn().mockRejectedValue(new Error("Renewal failed"))
        : jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: renewed }));
    await sdk.startChat();
    await sdk.uploadFileAttachment(new File(["data"], "fresh.txt"));
    expect(renew).toHaveBeenCalledTimes(1);
    expect(await sdk.getChatToken()).toMatchObject({ token: fail ? "token-A" : renewed });
    expect(uploads).toEqual([["chat-A", fail ? "token-A" : renewed]]);
});

it.each(["initial", "catch-up", "failed join"])("retires the failed shared AMS client only on restore commit (%s)", async outcome => {
    const uploads: string[][] = [];
    const shared = attachmentClient(uploads);
    const initialized = gate();
    const renewed = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    if (outcome === "catch-up") {
        jest.mocked(shared.initialize).mockImplementationOnce(async () => { initialized.release(); });
    }
    jest.mocked(shared.initialize).mockRejectedValueOnce(new Error("Initialization failed"));
    jest.mocked(createAMSClient).mockResolvedValueOnce(shared).mockResolvedValueOnce(attachmentClient(uploads));
    const sdk = await setupAttachmentRestore(false, async () => {
        if (outcome === "failed join") throw new Error("Join failed");
        if (outcome === "catch-up") {
            await initialized.promise;
            await refreshFirstCredential();
        }
    });
    sdk["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: "true" } };
    jest.spyOn(OCSDK.prototype, "renewChatToken").mockImplementation(jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: renewed }));
    const restore = sdk.startChat({ liveChatContext: savedChat("A") });
    if (outcome === "failed join") {
        await expect(restore).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
        expect(sdk.AMSClient).toBe(shared);
        expect(shared.dispose).not.toHaveBeenCalled();
    } else {
        await restore;
        await sdk.uploadFileAttachment(new File(["data"], "retry.txt"));
        expect(uploads).toEqual([["chat-A", outcome === "catch-up" ? renewed : "token-A"]]);
        expect(shared.dispose).toHaveBeenCalledTimes(1);
    }
});

it.each(["validation", "join", "success"])("keeps the V1 adapter token paired with the in-place IC3 client (%s)", async outcome => {
    const sdk = new OmnichannelChatSDK({ orgUrl: "https://m-org.us.omnichannelengagementhub.com", orgId: "org", widgetId: "widget" }, { telemetry: { disable: true } });
    sdk["liveChatVersion"] = LiveChatVersion.V1;
    sdk["getChatConfig"] = jest.fn();
    await sdk.initialize();
    const ic3 = sdk.IC3Client;
    const conversationA = { disconnect: jest.fn() };
    const conversationB = { disconnect: jest.fn() };
    ic3.initialize = jest.fn(async ({ token }) => { ic3.currentToken = token; });
    ic3.joinConversation = jest.fn().mockResolvedValueOnce(conversationA);
    sdk.OCClient.createConversation = jest.fn(async () => {
        sdk.OCClient.sessionId = "session-A";
        return { ChatId: "chat-A", Token: "token-A", RegionGtms: "{}" };
    });
    await sdk.startChat();
    const active = await sdk.getCurrentLiveChatContext();
    const saved = { requestId: "request-B", sessionId: "session-B", chatToken: { chatId: "chat-B", token: "token-B", regionGTMS: {} } };
    jest.spyOn(platform, "isNode").mockReturnValue(false);
    jest.spyOn(WebUtils, "loadScript").mockResolvedValue(undefined);
    const IC3Adapter = jest.fn();
    const original = Object.getOwnPropertyDescriptor(window, "Microsoft");
    Object.defineProperty(window, "Microsoft", { configurable: true, value: { BotFramework: { WebChat: { IC3Adapter } } } });
    const observe = async () => {
        await sdk.createChatAdapter();
        const [{ chatToken, sdk: client }] = IC3Adapter.mock.calls[IC3Adapter.mock.calls.length - 1];
        return {
            context: await sdk.getCurrentLiveChatContext(), key: sdk.OCClient.sessionId,
            token: chatToken.token, credential: client.currentToken, original: client === ic3
        };
    };
    let duringValidation, duringJoin;
    sdk.OCClient.getLWIDetails = jest.fn(async () => {
        await Promise.resolve();
        duringValidation = await observe();
        if (outcome === "validation") throw new Error("Rejected");
        return { State: "Active" };
    });
    ic3.joinConversation.mockImplementationOnce(async () => {
        duringJoin = await observe();
        if (outcome === "join") throw new Error("Join failed");
        return conversationB;
    });
    try {
        const restore = sdk.startChat({ liveChatContext: saved });
        if (outcome === "success") await restore;
        else await expect(restore).rejects.toMatchObject({ message: outcome === "join" ? "MessagingClientConversationJoinFailure" : "ConversationDetailsRetrievalFailure" });
        const before = { context: active, key: "session-A", token: "token-A", credential: "token-A", original: true };
        const expected = outcome === "validation" ? before
            : { context: saved, key: "session-B", token: "token-B", credential: "token-B", original: true };
        expect(duringValidation).toEqual(before);
        if (outcome !== "validation") expect(duringJoin).toEqual(expected);
        expect(await observe()).toEqual(expected);
        expect(sdk["conversation"]).toBe(outcome === "success" ? conversationB : conversationA);
    } finally {
        if (original) Object.defineProperty(window, "Microsoft", original);
        else Reflect.deleteProperty(window, "Microsoft");
    }
});

it.each([true, false])("can upload after a failed same-chat restore (recovery finishes first: %s)", async (recoveryFirst) => {
    const joinStarted = gate();
    const join = gate();
    const recovery = gate();
    const sendMessage = jest.fn().mockResolvedValue({ id: "123" });
    jest.mocked(Thread).mockImplementation(function (this: Thread) {
        this.sendMessage = sendMessage;
        return this;
    });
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

it("does not dispatch an upload through a replacement while the original AMS client recovers", async () => {
    const recovering = gate();
    const release = gate();
    const uploads: string[][] = [];
    const oldClient = attachmentClient(uploads);
    const newClient = attachmentClient(uploads);
    const sent: string[] = [];
    jest.mocked(Thread).mockImplementation(function (this: Thread, _endpoint, thread) {
        this.sendMessage = async () => { sent.push(thread); return { id: "123" }; };
        return this;
    });
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => ({ sendMessage: async () => { sent.push(thread); return { id: "123" }; } }));
        this.startRealtimeNotifications = jest.fn();
        return this;
    });
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("Initial handshake failed"))
        .mockImplementationOnce(async () => { recovering.release(); await release.promise; return oldClient; })
        .mockResolvedValueOnce(newClient);
    const sdk = await startChatA(true);
    const upload = sdk.uploadFileAttachment(new File(["old"], "old.txt"));
    await recovering.promise;
    await sdk.startChat({ liveChatContext: savedChat("B") });
    await sdk.uploadFileAttachment(new File(["new"], "new.txt"));
    release.release();
    await expect(upload).rejects.toMatchObject({ message: "AttachmentClientNotLoaded" });
    expect(oldClient.dispose).toHaveBeenCalledTimes(1);
    expect(uploads).toEqual([["chat-B", "token-B"]]);
    expect(sent).toEqual(["chat-B"]);
});

it("discards the old recovery when a new session reuses the chat ID", async () => {
    const recovery = gate();
    const uploads: string[][] = [];
    const oldClient = attachmentClient(uploads);
    const newClient = attachmentClient(uploads);
    jest.mocked(Thread).mockImplementation(function (this: Thread) {
        this.sendMessage = jest.fn().mockResolvedValue({ id: "123" });
        return this;
    });
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
        this.getChatThreadClient = jest.fn().mockReturnValue({ sendMessage: jest.fn().mockResolvedValue({ id: "123" }) });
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

it.each([false, true])("stops the retired scanner even with no files (removed last file: %s)", async remove => {
    jest.useFakeTimers();
    const operations = new AttachmentOperations();
    const scanner = new AMSFileScanner(null, { pollingInterval: 100 }, operations);
    const poll = jest.spyOn(scanner, "scanFiles");
    if (remove) scanner.addOrUpdateFile("file", { id: "file", type: "text/plain" }, { status: "passed" });
    await jest.advanceTimersByTimeAsync(101);
    expect(poll).toHaveBeenCalledTimes(1);
    if (remove) scanner.scanResults?.delete("file");
    operations.retire(null);
    await jest.advanceTimersByTimeAsync(500);
    expect(poll).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
});

it.each(["joined", "keyless response", "failed join"])(
    "creates a fresh V2 replacement without the active session key (%s)", async mode => {
        const adapter = axios.defaults.adapter;
        const calls: string[] = [];
        axios.defaults.adapter = async config => {
            const create = config.url?.endsWith("/conversation");
            if (!create && !config.url?.includes("/sessionclose/")) throw new Error(`Unexpected request: ${config.url}`);
            const suffix = calls.length === 0 ? "A" : "B";
            const keyless = suffix === "B" && mode === "keyless response";
            calls.push(`${create ? "create" : "close"}:${config.headers.get("oc-sessionid") ?? "none"}`);
            return {
                config, status: 200, statusText: "OK",
                headers: create && !keyless ? { "oc-sessionid": `key-${suffix}` } : {},
                data: create ? { ChatId: `chat-${suffix}`, Token: `token-${suffix}`, ACSEndpoint: "https://a.test", RegionGtms: "{}" } : {}
            };
        };
        try {
            jest.mocked(createAMSClient).mockImplementation(async () => attachmentClient([]));
            const join = jest.fn().mockResolvedValueOnce(undefined);
            if (mode === "failed join") join.mockRejectedValueOnce(new Error("Join failed"));
            const sdk = await setupAttachmentRestore(false, join);
            await sdk.startChat();
            expect(sdk.OCClient.sessionId).toBe("key-A");
            if (mode === "failed join") {
                await expect(sdk.startChat()).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
                expect(await sdk.getCurrentLiveChatContext()).toEqual({});
            } else {
                await sdk.startChat();
                expect(await sdk.getCurrentLiveChatContext()).toMatchObject({ chatToken: { chatId: "chat-B", token: "token-B" } });
                expect(sdk.OCClient.sessionId).toBe(mode === "keyless response" ? null : "key-B");
                await sdk.endChat();
            }
            expect(calls).toEqual(["create:none", "create:none", mode === "keyless response" ? "close:none" : "close:key-B"]);
        } finally {
            axios.defaults.adapter = adapter;
        }
    });

it.each(["direct", "reconnect", "failed join", "empty token response", "saved restore"])(
    "joins with the selected sessionInit credential on a second start (%s)", async mode => {
        const adapter = axios.defaults.adapter;
        const calls: string[] = [];
        let tokens = 0;
        axios.defaults.adapter = async config => {
            const getToken = config.url?.includes("/getchattoken/");
            if (getToken) tokens++;
            const suffix = tokens === 1 ? "A" : "B";
            const route = config.url?.endsWith("/reconnect-B") ? "reconnect-B" : "direct";
            const operation = getToken ? "token" : config.url?.includes("/sessioninit/") ? "init" : config.url;
            calls.push(`${operation}:${route}:${config.headers.get("oc-sessionid") ?? "none"}`);
            const token = { ChatId: `chat-${suffix}`, Token: `token-${suffix}`, ACSEndpoint: "https://a.test", RegionGtms: "{}" };
            return {
                config, status: 200, statusText: "OK",
                headers: getToken ? { "oc-sessionid": `key-${suffix}` } : {},
                data: getToken && tokens === 2 && mode === "empty token response" ? "" : getToken ? token : {}
            };
        };
        try {
            jest.mocked(createAMSClient).mockImplementation(async () => attachmentClient([]));
            const join = jest.fn().mockResolvedValueOnce(undefined);
            if (mode === "failed join") join.mockRejectedValueOnce(new Error("Join failed"));
            const sdk = await setupAttachmentRestore(false, join);
            sdk.chatSDKConfig.useCreateConversation = { disable: true };
            sdk["isChatReconnect"] = true;
            sdk.chatSDKConfig.chatReconnect = { disable: false };
            await sdk.getChatToken(false);
            await sdk.startChat();
            const active = await sdk.getCurrentLiveChatContext();
            expect(calls).toEqual(["token:direct:none", "init:direct:key-A"]);
            calls.length = 0;
            const saved = mode === "saved restore";
            const params = saved ? { liveChatContext: savedChat("B") } : mode === "reconnect" ? { reconnectId: "reconnect-B" } : {};
            const start = sdk.startChat(params);
            if (mode === "empty token response") {
                await expect(start).rejects.toMatchObject({ message: "ChatTokenRetrievalFailure" });
                expect(calls).toEqual(["token:direct:none"]);
                expect(ChatClient).toHaveBeenCalledTimes(1);
                expect(await sdk.getCurrentLiveChatContext()).toEqual(active);
                expect(sdk.OCClient.sessionId).toBe("key-A");
                return;
            }
            if (mode === "failed join") await expect(start).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
            else await start;
            const route = mode === "reconnect" ? "reconnect-B" : "direct";
            const credentials = jest.mocked(AzureCommunicationTokenCredential).mock;
            const clients = jest.mocked(ChatClient).mock;
            expect({
                calls, credential: credentials.calls[1][0], thread: jest.mocked(clients.instances[1].getChatThreadClient).mock.calls[0][0]
            }).toEqual({
                calls: saved ? [] : [`token:${route}:none`, `init:${route}:key-B`],
                credential: expect.objectContaining({ token: "token-B" }), thread: "chat-B"
            });
            expect(clients.calls[1][1]).toBe(credentials.instances[1]);
            if (mode === "failed join") expect(await sdk.getCurrentLiveChatContext()).toEqual(active);
            else expect(await sdk.getCurrentLiveChatContext()).toMatchObject({
                chatToken: { chatId: "chat-B", token: "token-B" }, sessionId: saved ? "session-B" : "key-B"
            });
        } finally {
            axios.defaults.adapter = adapter;
        }
    });

it("discards a pending agent-end check after a direct start with the same IDs", async () => {
    jest.mocked(createAMSClient).mockImplementation(async () => attachmentClient([]));
    const sdk = await setupAttachmentRestore(false, async () => {});
    const response = { ChatId: "chat-A", ACSEndpoint: "https://a.test", RegionGtms: "{}" };
    jest.spyOn(OCSDK.prototype, "createConversation").mockImplementation(jest.fn()
        .mockResolvedValueOnce({ ...response, Token: "token-A" }).mockResolvedValueOnce({ ...response, Token: "token-B" }));
    await sdk.startChat();
    const token = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    sdk["authenticatedUserToken"] = token;
    sdk.chatSDKConfig.getAuthToken = async () => token;
    const update = jest.spyOn(ACSConversation.prototype, "registerOnThreadUpdate").mockResolvedValue(undefined);
    const end = jest.fn();
    await sdk.onAgentEndSession(end);
    const listener = update.mock.calls[0][0];
    if (typeof listener !== "function") throw new Error("Missing agent-end listener");
    jest.useFakeTimers();
    sdk.OCClient.getLWIDetails = jest.fn().mockRejectedValue({ response: { status: 401 } });
    const agent = listener({});
    await jest.advanceTimersByTimeAsync(5000);
    await agent;
    expect(sdk["pendingAgentEndCheck"]).not.toBeNull();
    await sdk.startChat();
    sdk.OCClient.getLWIDetails.mockResolvedValue({ State: "Closed" });
    await expect(sdk.getConversationDetails()).resolves.toMatchObject({ state: "Closed" });
    expect(end).not.toHaveBeenCalled();
});

it.each(["during success", "during error", "after success", "after error", "failed join", "failed reconnect"])(
    "isolates direct starts with the same IDs (%s)", async outcome => {
        const uploads: string[][] = [];
        const first = attachmentClient(uploads);
        const second = attachmentClient(uploads);
        jest.mocked(createAMSClient).mockResolvedValueOnce(first).mockResolvedValueOnce(second);
        const join = gate();
        const joining = gate();
        const failed = outcome.startsWith("failed");
        const reconnect = outcome === "failed reconnect";
        let joins = 0;
        const sdk = await setupAttachmentRestore(false, async () => {
            if (++joins === 1) return;
            joining.release();
            await join.promise;
            if (failed) throw new Error("Join failed");
        });
        sdk["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: "true" } };
        sdk["isChatReconnect"] = reconnect;
        sdk.chatSDKConfig.chatReconnect = { disable: false };
        const response = { ChatId: "chat-A", ACSEndpoint: "https://a.test", RegionGtms: "{}" };
        jest.spyOn(OCSDK.prototype, "createConversation").mockImplementation(jest.fn()
            .mockResolvedValueOnce({ ...response, Token: "token-A" }).mockResolvedValueOnce({ ...response, Token: "token-B" }));
        sdk.OCClient.sessionClose = jest.fn();
        await sdk.startChat();
        const active = await sdk.getCurrentLiveChatContext();
        const called = gate();
        const finish = gate();
        const notify = jest.fn();
        sdk.onChatTokenRenewed(notify);
        sdk.onChatTokenRenewalStopped(notify);
        const renewed = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
        const result = outcome.endsWith("error") ? jest.fn().mockRejectedValue({ response: { status: 403 } })
            : jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: renewed });
        jest.spyOn(OCSDK.prototype, "renewChatToken").mockImplementation(async () => {
            called.release();
            await finish.promise;
            return result();
        });
        const renewal = refreshFirstCredential();
        await called.promise;
        const lookup = gate();
        const started = gate();
        sdk.OCClient.getLWIDetails = jest.fn(async () => {
            started.release();
            await lookup.promise;
            return { State: "Closed" };
        });
        const end = jest.fn();
        const update = jest.spyOn(ACSConversation.prototype, "registerOnThreadUpdate").mockResolvedValue(undefined);
        await sdk.onAgentEndSession(end);
        const listener = update.mock.calls[0][0];
        if (typeof listener !== "function") throw new Error("Missing agent-end listener");
        const agent = listener({});
        await started.promise;
        const replacement = sdk.startChat(reconnect ? { reconnectId: "reconnect" } : {});
        await joining.promise;
        const complete = async () => {
            lookup.release();
            finish.release();
            await Promise.all([renewal, agent]);
        };
        if (outcome.startsWith("during")) await complete();
        const during = await sdk.getCurrentLiveChatContext();
        const disposed = jest.mocked(first.dispose).mock.calls.length;
        join.release();
        if (failed) await expect(replacement).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
        else await replacement;
        if (!outcome.startsWith("during")) await complete();
        expect(disposed).toBe(0);
        expect(during).toEqual(active);
        expect(end).toHaveBeenCalledTimes(reconnect ? 1 : 0);
        expect(notify).toHaveBeenCalledTimes(reconnect ? 1 : 0);
        expect(sdk.OCClient.sessionClose).toHaveBeenCalledTimes(outcome === "failed join" ? 1 : 0);
        if (outcome === "failed join") {
            expect(await sdk.getCurrentLiveChatContext()).toEqual({});
            await expect(sdk.downloadFileAttachment({ id: "file", type: "text/plain" })).rejects.toThrow("DownloadFileAttachmentFailed");
            expect(createAMSClient).toHaveBeenCalledTimes(2);
            return;
        }
        const expected = reconnect ? renewed : "token-B";
        expect(await sdk.getChatToken()).toMatchObject({ chatId: "chat-A", token: expected });
        await sdk.uploadFileAttachment(new File(["data"], "new.txt"));
        expect(uploads).toEqual([["chat-A", expected]]);
        expect(first.dispose).toHaveBeenCalledTimes(reconnect ? 0 : 1);
    });

it.each([
    { duringJoin: true, issuerLifetime: 120000 },
    { duringJoin: false, issuerLifetime: 120000 },
    { duringJoin: false, issuerLifetime: 7200000 },
    { duringJoin: false, issuerLifetime: 0 }
])("keeps the renewed AMS credential until the earlier cutoff (during join: $duringJoin, issuer lifetime: $issuerLifetime)", async ({ duringJoin, issuerLifetime }) => {
    jest.useFakeTimers({ now: 1700000000000 });
    const download = attachmentClient([]);
    const blob = new Blob(["file"]);
    download.getViewStatus = jest.fn().mockResolvedValue({ view_location: "view" });
    download.getView = jest.fn().mockResolvedValue(blob);
    jest.mocked(createAMSClient).mockResolvedValueOnce(attachmentClient([])).mockResolvedValueOnce(download);
    const sdk = await setupAttachmentRestore(false, async () => {
        if (duringJoin) await refreshFirstCredential();
    });
    sdk["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: "true" } };
    const renewed = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    const expiresOn = new Date(Date.now() + issuerLifetime).toISOString();
    jest.spyOn(OCSDK.prototype, "renewChatToken").mockImplementation(jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: renewed, ExpiresOn: expiresOn }));
    await sdk.startChat({ liveChatContext: savedChat("A") });
    if (!duringJoin) await refreshFirstCredential();
    sdk.OCClient.getChatToken = jest.fn().mockResolvedValue({ ChatId: "chat-B", Token: "token-B", RegionGtms: "{}" });
    await sdk.getChatToken(false);
    await sdk.endChat({ isSessionEnded: true });
    const file = { id: "file", type: "text/plain" };
    if (!issuerLifetime) {
        expect(sdk["joinedDownloadToken"]).toBeUndefined();
        await expect(sdk.downloadFileAttachment(file)).rejects.toThrow("DownloadFileAttachmentFailed");
        expect(createAMSClient).toHaveBeenCalledTimes(1);
        return;
    }
    await expect(sdk.downloadFileAttachment(file)).resolves.toBe(blob);
    const expected = expect.objectContaining({ chatId: "chat-A", token: renewed });
    expect(download.getViewStatus).toHaveBeenCalledWith(file, expected);
    expect(download.getView).toHaveBeenCalledWith(file, "view", expected);
    expect(download.dispose).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(Math.min(issuerLifetime, 3600000));
    expect(sdk["joinedDownloadToken"]).toBeUndefined();
    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow("DownloadFileAttachmentFailed");
    expect(createAMSClient).toHaveBeenCalledTimes(2);
    expect(OCSDK.prototype.renewChatToken).toHaveBeenCalledTimes(1);
});

it("waits for a new AMS iframe handshake before downloading from an ended chat", async () => {
    const factory = jest.requireActual<typeof import("@microsoft/omnichannel-amsclient")>("@microsoft/omnichannel-amsclient").default;
    jest.mocked(createAMSClient).mockResolvedValueOnce(attachmentClient([])).mockImplementationOnce(factory);
    const sdk = await setupAttachmentRestore(false, async () => {});
    const saved = savedChat("A");
    saved.chatToken.token = `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    await sdk.startChat({ liveChatContext: saved });
    await sdk.endChat({ isSessionEnded: true });

    const download = sdk.downloadFileAttachment({ id: "file", type: "text/plain" });
    const iframe = document.head.querySelector("iframe");
    if (!iframe?.contentWindow) throw new Error("Missing AMS iframe");
    const source = iframe.contentWindow;
    const url = new URL(iframe.src);
    const blob = new Blob(["file"]);
    const respond = (data: object) => window.dispatchEvent(new MessageEvent("message", {
        source, origin: url.origin, data: { ...data, eventType: PostMessageEventType.Response, eventStatus: PostMessageEventStatus.Success }
    }));
    const requests: string[][] = [];
    jest.spyOn(source, "postMessage").mockImplementation(data => {
        requests.push([data.eventName, data.chatToken.token]);
        respond({ ...data, response: data.eventName === PostMessageEventName.GetViewStatus ? { view_location: "view" } : blob });
    });
    await Promise.resolve();
    expect(requests).toEqual([]);
    respond({ clientId: url.searchParams.get("clientId"), eventName: PostMessageEventName.IframeLoaded });
    await expect(download).resolves.toBe(blob);
    expect(requests).toEqual([
        [PostMessageEventName.GetViewStatus, saved.chatToken.token],
        [PostMessageEventName.GetView, saved.chatToken.token]
    ]);
    expect(iframe.isConnected).toBe(false);
});

describe("direct attachments after the AMS handshake", () => {
    const file = new File(["data"], "private.txt");
    const metadata = { id: "file", type: "text/plain" };
    const blob = new Blob(["download"]);
    const { CreateObject, UploadDocument, GetViewStatus, GetView } = PostMessageEventName;
    let client: FramedClient;

    afterEach(() => client?.dispose());

    async function setup(lengths: Record<string, number | undefined> = { view_length: blob.size }) {
        jest.useFakeTimers();
        const send = jest.fn().mockResolvedValue({ id: "123" });
        jest.mocked(Thread).mockImplementation(function (this: Thread) {
            this.sendMessage = send;
            return this;
        });
        jest.mocked(ChatClient).mockImplementation(function (this: ChatClient) {
            this.getChatThreadClient = jest.fn().mockReturnValue({ sendMessage: send });
            this.startRealtimeNotifications = jest.fn();
            this.stopRealtimeNotifications = jest.fn();
            return this;
        });
        jest.mocked(createAMSClient).mockImplementation(
            jest.requireActual<typeof import("@microsoft/omnichannel-amsclient")>("@microsoft/omnichannel-amsclient").default
        );
        const requests: PostMessageEventName[] = [];
        const replies: Array<(success?: boolean, verdict?: string) => void> = [];
        const handshake = () => {
            const iframe = document.head.querySelector("iframe");
            if (!iframe?.contentWindow) throw new Error("Missing AMS iframe");
            const source = iframe.contentWindow;
            const url = new URL(iframe.src);
            const respond = (data: object, success = true) => window.dispatchEvent(new MessageEvent("message", {
                source, origin: url.origin, data: { ...data, eventType: PostMessageEventType.Response,
                    eventStatus: success ? PostMessageEventStatus.Success : PostMessageEventStatus.Failure }
            }));
            jest.spyOn(source, "postMessage").mockImplementation(data => {
                if (data.eventName === PostMessageEventName.SkypeTokenAuth) return void respond(data);
                requests.push(data.eventName);
                replies.push((success = true, verdict = "passed") => {
                    const response = data.eventName === GetView ? blob : data.eventName === GetViewStatus
                        ? { view_location: "view", scan: { status: verdict }, ...lengths } : metadata;
                    respond({ ...data, response, error: { status: 403 } }, success);
                });
            });
            respond({ clientId: url.searchParams.get("clientId"), eventName: PostMessageEventName.IframeLoaded });
            return iframe;
        };
        const starting = startChatA();
        await jest.advanceTimersByTimeAsync(0);
        const frame = handshake();
        const sdk = await starting;
        client = sdk.AMSClient as FramedClient;
        const failure = jest.spyOn(AriaTelemetry, "error");
        const completion = jest.spyOn(AriaTelemetry, "info");
        const upload = () => sdk.uploadFileAttachment(file);
        const download = () => sdk.downloadFileAttachment(metadata, { requireScanVerdict: true });
        return { sdk, upload, download, frame, handshake, requests, replies, send, failure, completion };
    }

    it.each([CreateObject, UploadDocument, GetViewStatus, GetView])("bounds a lost %s response and recovers on the next request", async stage => {
        const { sdk, upload, download, frame, handshake, requests, replies, send, failure, completion } = await setup();
        const uploading = stage === CreateObject || stage === UploadDocument;
        const bytes = stage === UploadDocument || stage === GetView;
        const event = uploading ? TelemetryEvent.UploadFileAttachment : TelemetryEvent.DownloadFileAttachment;
        const timers = jest.getTimerCount();
        const rejected = jest.fn();
        const transfer = uploading ? upload : download;
        const pending = transfer().catch(rejected);
        await jest.advanceTimersByTimeAsync(0);
        if (bytes) replies[0]();
        await jest.advanceTimersByTimeAsync((bytes ? 600000 : 120000) - 1);
        expect(requests[requests.length - 1]).toBe(stage);
        expect(rejected).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);
        if (uploading) {
            expect(rejected).toHaveBeenCalledWith(expect.objectContaining({
                message: "AttachmentClientNotLoaded", exceptionDetails: { response: stage, cancellationReason: "timeout" }
            }));
        } else {
            expect(rejected).toHaveBeenCalledWith(new Error("DownloadFileAttachmentFailed"));
            expect(rejected.mock.calls[0][0]).not.toHaveProperty("reason");
        }
        await pending;
        expect(frame.isConnected).toBe(false);
        expect(sdk["conversation"]).toHaveProperty("pendingUploads", 0);
        expect(failure.mock.calls.filter(([data]) => data?.Event === failEvent(event))).toEqual([
            expect.arrayContaining([expect.objectContaining({ ExceptionDetails: expect.stringContaining(stage) })])
        ]);
        expect(completion.mock.calls.some(([data]) => data?.Event === completeEvent(event))).toBe(false);
        const late = replies[replies.length - 1];
        const retry = transfer();
        await jest.advanceTimersByTimeAsync(0);
        handshake();
        await jest.advanceTimersByTimeAsync(0);
        late();
        await jest.advanceTimersByTimeAsync(0);
        expect(send).not.toHaveBeenCalled();
        expect(requests).toHaveLength(bytes ? 3 : 2);
        replies[replies.length - 1]();
        await jest.advanceTimersByTimeAsync(0);
        replies[replies.length - 1]();
        if (uploading) await expect(retry).resolves.toMatchObject({ fileMetadata: metadata });
        else await expect(retry).resolves.toBe(blob);
        expect(send).toHaveBeenCalledTimes(uploading ? 1 : 0);
        expect(jest.getTimerCount()).toBe(timers);
        await sdk.endChat({ isSessionEnded: true });
    });

    const maxBytes = 128 * 1024 * 1024;
    const maxWaitMs = 6673600; // 128 MiB at 20 KiB/s plus two minutes.

    it("lets a 128 MiB upload complete after ten minutes without allocating the payload", async () => {
        const { sdk, frame, replies, send } = await setup();
        const large = new File(["data"], "large.bin");
        Object.defineProperty(large, "size", { value: maxBytes });
        const result = sdk.uploadFileAttachment(large).catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(6553600);
        expect(frame.isConnected).toBe(true);
        expect(send).not.toHaveBeenCalled();
        replies[1]();
        await expect(result).resolves.toMatchObject({ fileMetadata: metadata });
        expect(send).toHaveBeenCalledTimes(1);
        await sdk.endChat({ isSessionEnded: true });
    });

    it("uses the upload buffer length even with a stale size and ignores late success at the cap", async () => {
        const { sdk, frame, replies, send } = await setup();
        const data = new ArrayBuffer(1);
        Object.defineProperty(data, "byteLength", { value: maxBytes });
        const failed = jest.fn();
        const pending = sdk.uploadFileAttachment({ name: "data.bin", type: "application/octet-stream", size: 1, data }).catch(failed);
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(maxWaitMs - 1);
        expect(failed).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);
        expect(failed).toHaveBeenCalledWith(expect.objectContaining({ message: "AttachmentClientNotLoaded" }));
        await pending;
        replies[1]();
        await jest.advanceTimersByTimeAsync(0);
        expect(send).not.toHaveBeenCalled();
        expect(frame.isConnected).toBe(false);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([
        { size: maxBytes, lengths: { view_length: 10 } },
        { size: 0, lengths: { view_length: maxBytes } },
        { size: undefined, lengths: { content_full_length: maxBytes, content_length: 1 } },
        { size: 0, lengths: {} }
    ])("allows a slow large or unknown download without trusting a zero size (%#)", async ({ size, lengths }) => {
        const { sdk, frame, replies } = await setup(lengths);
        const result = sdk.downloadFileAttachment({ ...metadata, size }).catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(6553600);
        expect(frame.isConnected).toBe(true);
        replies[1]();
        await expect(result).resolves.toBe(blob);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([
        { size: 0, lengths: { content_length: 20 * 1024 * 1024 }, deadline: 1144000 },
        { size: undefined, lengths: {}, deadline: maxWaitMs },
        { size: -1, lengths: { view_length: Infinity, content_length: NaN }, deadline: maxWaitMs },
        { size: Number.MAX_VALUE, lengths: {}, deadline: maxWaitMs }
    ])("keeps lost byte replies bounded even with incomplete or oversized hints (%#)", async ({ size, lengths, deadline }) => {
        const { sdk, frame, replies } = await setup(lengths);
        const failed = jest.fn();
        const pending = sdk.downloadFileAttachment({ ...metadata, size }).catch(failed);
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(deadline - 1);
        expect(failed).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);
        expect(failed).toHaveBeenCalledWith(new Error("DownloadFileAttachmentFailed"));
        await pending;
        expect(frame.isConnected).toBe(false);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([CreateObject, UploadDocument])("ignores late %s without interrupting a slow upload on the same retired frame", async stage => {
        const { sdk, upload, frame, requests, replies, send, failure, completion } = await setup();
        const first = expect(upload()).rejects.toMatchObject({ message: "AttachmentClientNotLoaded" });
        await jest.advanceTimersByTimeAsync(0);
        if (stage === UploadDocument) {
            replies[0]();
            await jest.advanceTimersByTimeAsync(480000);
        }
        const late = replies[replies.length - 1];
        const second = upload();
        await jest.advanceTimersByTimeAsync(110000);
        replies[replies.length - 1]();
        await jest.advanceTimersByTimeAsync(0);
        const finish = replies[replies.length - 1];
        const beforeTimeout = requests.slice();
        await sdk.endChat({ isSessionEnded: true });
        await jest.advanceTimersByTimeAsync(10000);
        await first;
        expect(frame.isConnected).toBe(true);
        late();
        await jest.advanceTimersByTimeAsync(580000);
        expect(requests).toEqual(beforeTimeout);
        expect(send).not.toHaveBeenCalled();
        finish();
        await expect(second).resolves.toMatchObject({ fileMetadata: metadata });
        expect(send).toHaveBeenCalledTimes(1);
        expect(frame.isConnected).toBe(false);
        expect(failure.mock.calls.filter(([data]) => data?.Event === failEvent(TelemetryEvent.UploadFileAttachment))).toHaveLength(1);
        expect(completion.mock.calls.filter(([data]) => data?.Event === completeEvent(TelemetryEvent.UploadFileAttachment))).toHaveLength(1);
    });

    it("keeps the adapter's download alive when a direct status request times out", async () => {
        const { sdk, frame, requests, replies, download } = await setup();
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        jest.mocked(createACSAdapter).mockReturnValueOnce({ end: jest.fn() });
        await sdk.createChatAdapter();
        const manager = jest.mocked(createACSAdapter).mock.calls[0][4];
        const direct = expect(download()).rejects.toThrow("DownloadFileAttachmentFailed");
        await jest.advanceTimersByTimeAsync(0);
        const files = manager.downloadFiles([{ fileId: "other", metadata: { fileName: "other.txt", contentType: "text/plain" } }]);
        await jest.advanceTimersByTimeAsync(0);
        replies[1]();
        await jest.advanceTimersByTimeAsync(120000);
        await direct;
        expect(frame.isConnected).toBe(true);
        replies[0]();
        await jest.advanceTimersByTimeAsync(0);
        expect(requests).toEqual([GetViewStatus, GetViewStatus, GetView]);
        replies[2]();
        await expect(files).resolves.toMatchObject([{ name: "other.txt", size: blob.size }]);
        expect(frame.isConnected).toBe(false);
        await sdk.endChat({ isSessionEnded: true });
    });

    it("recovers after shared adapter and scanner replies are both lost", async () => {
        const { sdk, frame, requests, replies, download, handshake } = await setup();
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        const end = jest.fn();
        jest.mocked(createACSAdapter).mockReturnValueOnce({ end });
        await sdk.createChatAdapter({ ACSAdapter: { fileScan: { disabled: false } } });
        const manager = jest.mocked(createACSAdapter).mock.calls[0][4];
        const scanner: AMSFileScanner = manager.fileScanner;
        const render = jest.fn();
        scanner.addOrUpdateFile("scan", { ...metadata, id: "scan" }, { status: "in progress" });
        scanner.addNext("scan", render);
        scanner.addActivity("scan", { attachments: [] });
        const direct = expect(download()).rejects.toThrow("DownloadFileAttachmentFailed");
        const files = manager.downloadFiles([{ fileId: "other", metadata: { fileName: "other.txt", contentType: "text/plain" } }]);
        await jest.advanceTimersByTimeAsync(120000);
        await direct;
        expect(frame.isConnected).toBe(true);
        await jest.advanceTimersByTimeAsync(8000);
        scanner.end();
        expect(frame.isConnected).toBe(false);
        expect(requests).toEqual([GetViewStatus, GetViewStatus, GetViewStatus]);
        expect(scanner.retrieveFileScanResult("scan")?.scan.status).toBe("in progress");
        expect(render).not.toHaveBeenCalled();
        await expect(files).resolves.toEqual([undefined]);
        const retry = download();
        await jest.advanceTimersByTimeAsync(0);
        handshake();
        await jest.advanceTimersByTimeAsync(0);
        replies[3]();
        await jest.advanceTimersByTimeAsync(0);
        replies[4]();
        await expect(retry).resolves.toBe(blob);
        await sdk.endChat({ isSessionEnded: true });
    });

    it("bounds refused bytes per file without stopping another scan or publishing a false verdict", async () => {
        const { sdk, requests, replies } = await setup();
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        jest.mocked(createACSAdapter).mockReturnValueOnce({ end: jest.fn() });
        const rejected = jest.spyOn(sdk["acsAdapterLogger"]!, "recordRejectedOperation");
        await sdk.createChatAdapter({ ACSAdapter: { fileScan: { disabled: false } } });
        const scanner: AMSFileScanner = jest.mocked(createACSAdapter).mock.calls[0][4].fileScanner;
        const add = (id: string) => {
            const name = `${id}.txt`;
            const next = jest.fn();
            const activity = { attachments: [{ name }], channelData: { fileScan: [{ status: "in progress" }], attachmentSizes: [0] } };
            scanner.addOrUpdateFile(id, { ...metadata, id, name }, { status: "in progress" });
            scanner.addNext(id, next);
            scanner.addActivity(id, activity);
            return { next, activity };
        };
        const refused = add("refused");
        const reply = async (index: number, success: boolean, status = "passed") => {
            replies[index](success, status);
            await jest.advanceTimersByTimeAsync(0);
        };
        await jest.advanceTimersByTimeAsync(7000);
        await reply(0, true);
        await reply(1, false);
        await jest.advanceTimersByTimeAsync(7000);
        await reply(2, true, "in progress");
        await jest.advanceTimersByTimeAsync(7000);
        await reply(3, true);
        expect(rejected).not.toHaveBeenCalled();
        await reply(4, false);
        const other = add("other");
        jest.spyOn(activityUtils, "getAttachments").mockResolvedValue([{ name: "other.txt", contentUrl: "data:text/plain,test" }]);
        await jest.advanceTimersByTimeAsync(7000);
        expect(requests).toEqual([GetViewStatus, GetView, GetViewStatus, GetViewStatus, GetView, GetViewStatus]);
        await reply(5, true);
        await reply(6, true);
        await jest.advanceTimersByTimeAsync(21000);
        expect(requests).toHaveLength(7);
        expect(rejected.mock.calls).toEqual([["AMSDownload", "FileScanByteRetriesExhausted"]]);
        expect(refused.next).not.toHaveBeenCalled();
        expect(refused.activity.channelData.fileScan).toEqual([{ status: "in progress" }]);
        expect(other.next).toHaveBeenCalledTimes(1);
        expect(other.activity.channelData.fileScan).toEqual([{ status: "passed" }]);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([
        ["end", "status"], ["close", "status"], ["end", "bytes"], ["close", "bytes"], ["end", "render"], ["close", "render"]
    ] as const)("stops adapter %s during %s without retiring the shared chat", async (method, stage) => {
        const { sdk, requests, replies } = await setup();
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        const teardown = jest.fn();
        jest.mocked(createACSAdapter).mockReturnValueOnce({
            get fileManager() { return undefined; },
            end: teardown, close: teardown
        });
        const adapter = await sdk.createChatAdapter({ ACSAdapter: { fileScan: { disabled: false } } }) as { end(): void; close(): void };
        const scanner: AMSFileScanner = jest.mocked(createACSAdapter).mock.calls[0][4].fileScanner;
        const poll = jest.spyOn(scanner, "scanFiles");
        const next = jest.fn();
        const activity = { attachments: [{ name: "scan.txt" }], channelData: { fileScan: [{ status: "in progress" }], attachmentSizes: [0] } };
        const original = JSON.stringify(activity);
        scanner.addOrUpdateFile("file", { ...metadata, name: "scan.txt" }, { status: "in progress" });
        scanner.addNext("file", next);
        scanner.addActivity("file", activity);
        const render = gate();
        const read = jest.spyOn(activityUtils, "getAttachments").mockImplementation(async () => {
            await render.promise;
            return [{ name: "scan.txt", contentUrl: "data:text/plain,test" }];
        });
        await jest.advanceTimersByTimeAsync(7000);
        if (stage !== "status") {
            replies[0]();
            await jest.advanceTimersByTimeAsync(0);
        }
        if (stage === "render") {
            replies[1]();
            await jest.advanceTimersByTimeAsync(0);
            expect(read).toHaveBeenCalledTimes(1);
        }
        adapter[method]();
        expect(teardown).toHaveBeenCalledTimes(1);
        if (stage !== "render") replies[stage === "status" ? 0 : 1]();
        render.release();
        await jest.advanceTimersByTimeAsync(14000);
        expect(poll).toHaveBeenCalledTimes(1);
        expect(requests).toEqual(stage === "status" ? [GetViewStatus] : [GetViewStatus, GetView]);
        expect(next).not.toHaveBeenCalled();
        expect(JSON.stringify(activity)).toBe(original);
        expect(sdk["attachmentOperations"].isRetired).toBe(false);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each(["status", "bytes", "render"])("discards late scanner work after retirement during %s", async stage => {
        const { sdk, requests, replies } = await setup();
        const scanner = new AMSFileScanner(client, {}, sdk["attachmentOperations"]);
        const next = jest.fn();
        const activity = { attachments: [{ name: "scan.txt" }], channelData: { fileScan: [{ status: "in progress" }], attachmentSizes: [0] } };
        scanner.addOrUpdateFile("file", { ...metadata, name: "scan.txt" }, { status: "in progress" });
        scanner.addNext("file", next);
        scanner.addActivity("file", activity);
        const render = gate();
        jest.spyOn(activityUtils, "getAttachments").mockImplementation(async () => {
            await render.promise;
            return [{ name: "scan.txt", contentUrl: "data:text/plain,test" }];
        });
        await jest.advanceTimersByTimeAsync(7000);
        if (stage !== "status") {
            replies[0]();
            await jest.advanceTimersByTimeAsync(0);
        }
        if (stage === "render") {
            replies[1]();
            await jest.advanceTimersByTimeAsync(0);
        }
        await sdk.endChat({ isSessionEnded: true });
        if (stage !== "render") replies[stage === "status" ? 0 : 1]();
        render.release();
        await jest.advanceTimersByTimeAsync(14000);
        expect(requests).toEqual(stage === "status" ? [GetViewStatus] : [GetViewStatus, GetView]);
        expect(next).not.toHaveBeenCalled();
        expect(activity.channelData.fileScan).toEqual([{ status: "in progress" }]);
        expect(activity.channelData.attachmentSizes).toEqual([0]);
    });

    it.each(["timeout", "rejection", "malware on retry"])("rechecks the verdict after a failed byte request and renders once (%s)", async outcome => {
        const { sdk, requests, frame, replies, handshake, send } = await setup();
        const scanner = new AMSFileScanner(client, { pollingInterval: 700000 }, sdk["attachmentOperations"]);
        const next = jest.fn();
        const activity = { attachments: [{ name: "scan.txt" }], channelData: { fileScan: [{ status: "in progress" }], attachmentSizes: [0] } };
        const render = jest.spyOn(activityUtils, "getAttachments").mockResolvedValue([{ name: "scan.txt", contentUrl: "data:text/plain,test" }]);
        scanner.addOrUpdateFile("file", { ...metadata, name: "scan.txt" }, { status: "in progress" });
        scanner.addActivity("file", activity);
        scanner.addNext("file", next);
        await scanner.scanFiles();
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(0);
        if (outcome !== "timeout") replies[1](false);
        await jest.advanceTimersByTimeAsync(outcome === "timeout" ? 601000 : 1000);
        expect(requests).toEqual([GetViewStatus, GetView]);
        expect(frame.isConnected).toBe(outcome !== "timeout");
        expect(scanner.retrieveFileScanResult("file")?.scan.status).toBe("in progress");
        replies[1]();
        await jest.advanceTimersByTimeAsync(0);
        expect(next).not.toHaveBeenCalled();
        expect(activity.channelData.fileScan[0].status).toBe("in progress");
        await scanner.scanFiles();
        await jest.advanceTimersByTimeAsync(0);
        if (outcome === "timeout") handshake();
        await jest.advanceTimersByTimeAsync(0);
        expect(requests).toEqual([GetViewStatus, GetView, GetViewStatus]);
        const malware = outcome === "malware on retry";
        const verdict = malware ? "malware" : "passed";
        replies[2](true, verdict);
        await jest.advanceTimersByTimeAsync(0);
        if (!malware) {
            await scanner.scanFiles();
            expect(next).not.toHaveBeenCalled();
            replies[3]();
        }
        await jest.advanceTimersByTimeAsync(1000);
        await scanner.scanFiles();
        await jest.advanceTimersByTimeAsync(0);
        expect(requests.filter(stage => stage === GetView)).toHaveLength(malware ? 1 : 2);
        expect(requests.filter(stage => stage === GetViewStatus)).toHaveLength(2);
        expect(scanner.retrieveFileScanResult("file")?.scan.status).toBe(verdict);
        expect(activity.channelData.fileScan[0].status).toBe(verdict);
        expect(activity.channelData.attachmentSizes[0]).toBe(malware ? 0 : blob.size);
        expect(render).toHaveBeenCalledTimes(malware ? 0 : 1);
        expect(next).toHaveBeenCalledTimes(1);
        expect(next).toHaveBeenCalledWith(activity);
        expect(send).not.toHaveBeenCalled();
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([CreateObject, UploadDocument])("releases a stalled adapter %s without advancing on a late reply", async stage => {
        const { sdk, frame, requests, replies } = await setup();
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        jest.mocked(createACSAdapter).mockReturnValueOnce({ end: jest.fn() });
        await sdk.createChatAdapter();
        const manager = jest.mocked(createACSAdapter).mock.calls[0][4];
        jest.spyOn(client, "fetchBlob").mockResolvedValue(blob);
        const failed = jest.fn();
        const pending = manager.uploadFiles([{ name: "file.txt", contentUrl: "blob:test", contentType: "text/plain" }]).catch(failed);
        await jest.advanceTimersByTimeAsync(0);
        if (stage === UploadDocument) replies[0]();
        await jest.advanceTimersByTimeAsync(stage === UploadDocument ? 600000 : 120000);
        expect(failed).toHaveBeenCalledWith(expect.objectContaining({ message: "AttachmentClientNotLoaded" }));
        await pending;
        expect(frame.isConnected).toBe(false);
        replies[replies.length - 1]();
        await jest.advanceTimersByTimeAsync(0);
        expect(requests).toEqual(stage === UploadDocument ? [CreateObject, UploadDocument] : [CreateObject]);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([undefined, {}, { id: "   " }, { id: 123 }])("does not report upload success without a usable ACS message ID (%#)", async response => {
        const { sdk, upload, replies, send, failure, completion } = await setup();
        send.mockResolvedValueOnce(response);
        const pending = expect(upload()).rejects.toMatchObject({
            message: "ChatSDKSendMessageFailed", code: "AttachmentSendUnconfirmed", exceptionDetails: { deliveryUnknown: true }
        });
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(0);
        replies[1]();
        await pending;
        expect(send).toHaveBeenCalledTimes(1);
        expect(failure.mock.calls.filter(([data]) => data?.Event === failEvent(TelemetryEvent.UploadFileAttachment))).toHaveLength(1);
        expect(completion.mock.calls.some(([data]) => data?.Event === completeEvent(TelemetryEvent.UploadFileAttachment))).toBe(false);
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each(["ECONNRESET", "HTTP 503"])("does not replay the attachment POST on %s in the ACS pipeline", async fault => {
        jest.spyOn(window, "crypto", "get").mockReturnValue({ ...window.crypto, randomUUID });
        const { ChatThreadClient } = jest.requireActual<typeof import("@azure/communication-chat")>("@azure/communication-chat");
        const { createHttpHeaders, RestError } = jest.requireActual<typeof import("@azure/core-rest-pipeline")>("@azure/core-rest-pipeline");
        const { sdk, upload, replies } = await setup();
        const attempts = { attachment: [] as string[], ordinary: [] as string[] };
        const makeThread = (options?: ConstructorParameters<typeof ChatThreadClient>[3]) => new ChatThreadClient("https://acs.test", "chat-A", {
            getToken: async () => ({ token: "synthetic", expiresOnTimestamp: Date.now() + 3600000 }),
            dispose: jest.fn()
        }, {
            ...options,
            httpClient: { sendRequest: async request => {
                const body = JSON.parse(String(request.body));
                const kind = body.metadata.amsReferences ? "attachment" : "ordinary";
                attempts[kind].push(request.method);
                if (fault === "ECONNRESET") throw new RestError("connection lost", { code: fault, request });
                return { request, status: 503, headers: createHttpHeaders(), bodyAsText: "{}" };
            } }
        });
        Object.assign(sdk["conversation"]!, { chatThreadClient: makeThread() });
        jest.mocked(Thread).mockImplementation((_endpoint, _thread, _credential, options) => makeThread(options));
        const rejected = jest.fn();
        const result = upload().catch(rejected);
        const control = expect(sdk.sendMessage({ content: "control" })).rejects.toMatchObject({ message: "ChatSDKSendMessageFailed" });
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(0);
        replies[1]();
        await jest.advanceTimersByTimeAsync(120000);
        await Promise.all([result, control]);
        expect(attempts.attachment).toEqual(["POST"]);
        expect(attempts.ordinary).toEqual(["POST", "POST", "POST", "POST"]);
        expect(rejected).toHaveBeenCalledWith(expect.objectContaining({
            message: "ChatSDKSendMessageFailed", exceptionDetails: expect.objectContaining({ deliveryUnknown: true })
        }));
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each([
        { error: { code: "ERR_NETWORK", retryAfterMs: 500 }, diagnostics: { code: "ERR_NETWORK", retryAfterMs: 500 } },
        { error: new Error("connection closed"), diagnostics: {} },
        { error: { statusCode: 504 }, diagnostics: { httpResponseStatusCode: 504 } },
        { error: { statusCode: 408 }, diagnostics: { httpResponseStatusCode: 408 } }
    ])("flags ambiguous delivery and preserves transport diagnostics (%#)", async ({ error, diagnostics }) => {
        const { sdk, upload, replies, send, failure } = await setup();
        send.mockRejectedValueOnce(error);
        const pending = expect(upload()).rejects.toMatchObject({
            message: "ChatSDKSendMessageFailed", exceptionDetails: { deliveryUnknown: true }, ...diagnostics
        });
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(0);
        replies[1]();
        await pending;
        expect(send).toHaveBeenCalledTimes(1);
        const errors = failure.mock.calls.filter(([data]) => data?.Event === failEvent(TelemetryEvent.UploadFileAttachment));
        expect(errors).toHaveLength(1);
        expect(JSON.stringify(errors)).not.toMatch(/ERR_NETWORK|connection closed/);
        await sdk.endChat({ isSessionEnded: true });
    });

    it("does not dispatch an uncancellable send without AbortController", async () => {
        const { sdk, upload, replies, send } = await setup();
        const controller = Object.getOwnPropertyDescriptor(globalThis, "AbortController");
        Object.defineProperty(globalThis, "AbortController", { value: undefined, configurable: true });
        try {
            const pending = expect(upload()).rejects.toMatchObject({
                message: "ChatSDKSendMessageFailed", code: "AttachmentSendUnavailable", exceptionDetails: { deliveryUnknown: false }
            });
            await jest.advanceTimersByTimeAsync(0);
            replies[0]();
            await jest.advanceTimersByTimeAsync(0);
            replies[1]();
            await pending;
            expect(send).not.toHaveBeenCalled();
            expect(sdk["conversation"]).toHaveProperty("pendingUploads", 0);
        } finally {
            if (controller) Object.defineProperty(globalThis, "AbortController", controller);
            else Reflect.deleteProperty(globalThis, "AbortController");
            await sdk.endChat({ isSessionEnded: true });
        }
    });

    it.each(["AMS failure", "ACS 400", "ACS timeout", "ACS abort"])("rejects %s once without retrying a send", async outcome => {
        const { sdk, upload, frame, replies, send, failure, completion } = await setup();
        const late = gate();
        const timeout = outcome === "ACS timeout" || outcome === "ACS abort";
        if (outcome === "ACS 400") send.mockRejectedValueOnce({ statusCode: 400, message: "private.txt" });
        if (outcome === "ACS timeout") send.mockReturnValueOnce(late.promise);
        if (outcome === "ACS abort") send.mockImplementationOnce((_, { abortSignal }) => new Promise((_, reject) => {
            abortSignal.addEventListener("abort", () => reject(new Error("AbortError")));
        }));
        const rejected = jest.fn();
        const pending = upload().catch(rejected);
        await jest.advanceTimersByTimeAsync(0);
        replies[0]();
        await jest.advanceTimersByTimeAsync(0);
        replies[1](outcome !== "AMS failure");
        await jest.advanceTimersByTimeAsync(timeout ? 120000 : 0);
        const expected = outcome === "AMS failure" ? { message: "uploadDocument", status: 403 }
            : { message: "ChatSDKSendMessageFailed", ...(outcome === "ACS 400" ? { httpResponseStatusCode: 400 } : { code: "AttachmentSendTimeout" }) };
        expect(rejected).toHaveBeenCalledWith(expect.objectContaining(expected));
        await pending;
        if (outcome !== "AMS failure") expect(rejected.mock.calls[0][0].exceptionDetails.deliveryUnknown).toBe(timeout);
        if (timeout) expect(send.mock.calls[0][1].abortSignal.aborted).toBe(true);
        late.release();
        await jest.advanceTimersByTimeAsync(0);
        expect(send).toHaveBeenCalledTimes(outcome === "AMS failure" ? 0 : 1);
        expect(frame.isConnected).toBe(true);
        expect(sdk["conversation"]).toHaveProperty("pendingUploads", 0);
        const errors = failure.mock.calls.filter(([data]) => data?.Event === failEvent(TelemetryEvent.UploadFileAttachment));
        expect(errors).toHaveLength(1);
        expect(JSON.stringify(errors)).not.toContain(file.name);
        expect(completion.mock.calls.some(([data]) => data?.Event === completeEvent(TelemetryEvent.UploadFileAttachment))).toBe(false);
        await sdk.endChat({ isSessionEnded: true });
    });
});

it.each(["replace", "failed restore", "end then start", "adapter ended", "send fails", "upload fails", "text after failure",
    "sign-in adapter create", "sign-in adapter upload", "sign-in adapter 401", "sign-in direct create", "sign-in direct upload", "sign-in direct 401",
    "renew adapter create", "renew direct create", "sign-in adapter without recovery",
    "renew adapter end without recovery", "renew direct end without recovery", "sign-in during replacement",
    "sign-in adapter then end", "sign-in direct then replace"
])("keeps attachment delivery on the original sign-in (%s)", async transition => {
    const renew = transition.startsWith("renew");
    const endAfterRenewal = transition.includes("end without recovery");
    const sameChat = transition.startsWith("sign-in") || renew;
    const direct = transition.includes("direct");
    const withText = transition === "text after failure";
    jest.spyOn(window, "crypto", "get").mockReturnValue({ ...window.crypto, randomUUID });
    const { createACSAdapter: createAdapter } = jest.requireActual<typeof import("@microsoft/botframework-webchat-adapter-azure-communication-chat")>("@microsoft/botframework-webchat-adapter-azure-communication-chat");
    const { ChatThreadClient } = jest.requireActual<typeof import("@azure/communication-chat")>("@azure/communication-chat");
    const { createHttpHeaders } = jest.requireActual<typeof import("@azure/core-rest-pipeline")>("@azure/core-rest-pipeline");
    jest.mocked(createACSAdapter).mockImplementation(createAdapter);
    const { AzureCommunicationTokenCredential: Credential } = jest.requireActual<typeof import("@azure/communication-common")>("@azure/communication-common");
    const frozenDisposals: string[] = [];
    jest.mocked(AzureCommunicationTokenCredential).mockImplementation(options => {
        const credential = new Credential(options);
        if (typeof options === "string") {
            const dispose = credential.dispose.bind(credential);
            jest.spyOn(credential, "dispose").mockImplementation(() => {
                frozenDisposals.push(identity(options));
                dispose();
            });
        }
        return credential;
    });
    jest.spyOn(platform, "isNode").mockReturnValue(false);
    const started = gate(), resume = gate(), sending = gate(), finish = gate();
    const retireAfterSignIn = transition.endsWith("then end") || transition.endsWith("then replace");
    const reads: string[] = [];
    const sent: { path: string; identity: string; status: number; files?: string; text?: string }[] = [];
    const uploads: string[][] = [];
    const errors = jest.fn();
    const chatA = adapterChat("A"), chatB = adapterChat("B"), renewedA = adapterChat("A1");
    const identity = (token: string) => token === chatA.chatToken.token ? "A" : token === chatB.chatToken.token ? "B"
        : token === renewedA.chatToken.token ? "A1" : "unknown";
    const first = attachmentClient(uploads);
    Object.assign(first, { chatToken: chatA.chatToken, fetchBlob: jest.fn().mockResolvedValue(new Blob(["data"])) });
    const hold = async () => {
        started.release();
        await resume.promise;
        if (transition === "upload fails" || withText) throw new Error("AMS failed");
    };
    const transfers: string[] = [];
    if (sameChat) {
        first.initialize = jest.fn(async ({ chatToken }) => { Object.assign(first, { chatToken }); });
        first.createObject = jest.fn().mockImplementation(async (id, file, token) => {
            const owner = identity((token || first["chatToken"]).token);
            transfers.push(`create:${owner}`);
            if (owner === "A" && transition.endsWith("create")) await hold();
            return { id: `file-${owner}` };
        });
    }
    first.uploadDocument = jest.fn().mockImplementation(async (id, file, token) => {
        if (sameChat) transfers.push(`upload:${id}:${identity((token || first["chatToken"]).token)}`);
        if (retireAfterSignIn && id === "file-B") {
            sending.release();
            await finish.promise;
        } else if (!transition.endsWith("create") && id !== "file-B") await hold();
        return { id: "file" };
    });
    const second = attachmentClient(uploads);
    Object.assign(second, { chatToken: chatB.chatToken, fetchBlob: first.fetchBlob });
    jest.mocked(createAMSClient).mockResolvedValueOnce(first);
    if (transition === "failed restore") jest.mocked(createAMSClient).mockResolvedValueOnce(attachmentClient(uploads));
    jest.mocked(createAMSClient).mockResolvedValueOnce(second);
    const sdk = await setupAttachmentRestore(false, jest.fn());
    sdk["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: "true" } };
    if (transition.endsWith("without recovery")) sdk["chatSDKConfig"].chatTokenRenewal = { disable: false, disableUnauthorizedRecovery: true };
    const log = jest.spyOn(sdk["acsAdapterLogger"]!, "logEvent");
    let debugSend = false, debugContent = false;
    if (withText) {
        jest.spyOn(console, "log").mockImplementation(event => {
            if (event?.CustomProperties) {
                debugSend ||= event.Event === "ACS_ADAPTER_SEND_MESSAGE_SUCCESS";
                debugContent ||= JSON.stringify(event.CustomProperties).includes("accompanying text");
            }
        });
        sdk["acsAdapterLogger"]!.setDebug(true);
    }
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient, _endpoint, credential, options) {
        this.on = jest.fn();
        this.off = jest.fn();
        this.startRealtimeNotifications = jest.fn().mockResolvedValue(undefined);
        if (_endpoint === "https://failed.test") jest.mocked(this.startRealtimeNotifications).mockRejectedValueOnce(new Error("Join failed"));
        this.stopRealtimeNotifications = jest.fn().mockResolvedValue(undefined);
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => new Thread(_endpoint, thread, credential, options));
        return this;
    });
    jest.mocked(Thread).mockImplementation((_endpoint, thread, credential, options) => {
        // History cannot populate the send pipeline's bearer cache.
        const client = new ChatThreadClient("https://acs.test", thread, {
            dispose: () => credential.dispose(),
            getToken: async options => {
                if (thread === "chat-A" && (!sameChat || sent.length || endAfterRenewal)) {
                    sending.release();
                    await finish.promise;
                }
                const token = await credential.getToken(options);
                reads.push(`${thread}:${identity(token.token)}`);
                return token;
            }
        }, {
            additionalPolicies: options?.additionalPolicies,
            retryOptions: { maxRetries: 0 },
            httpClient: { sendRequest: async request => {
                const body = JSON.parse(String(request.body));
                const status = transition.endsWith("401") && body.metadata.amsReferences === '["file-A"]' ? 401
                    : thread === "chat-A" && transition === "send fails" ? 403 : 201;
                sent.push({
                    path: new URL(request.url).pathname,
                    identity: identity((request.headers.get("authorization") || "").slice(7)),
                    files: body.metadata.amsReferences,
                    ...(withText && thread === "chat-A" ? { text: body.content } : {}),
                    status
                });
                return { request, status, headers: createHttpHeaders({ "content-type": "application/json" }),
                    bodyAsText: JSON.stringify(status === 201 ? { id: "message" } : { error: { code: "Forbidden", message: "Send failed" } }) };
            } }
        });
        client.listMessages = jest.fn().mockImplementation(emptyMessages);
        return client;
    });
    await sdk.startChat({ liveChatContext: chatA });
    const credential = jest.mocked(ChatClient).mock.calls[0][1];
    const dispose = jest.spyOn(credential, "dispose");
    const create = async () => {
        const adapter = await sdk.createChatAdapter({ ACSAdapter: { errorEventSubscriber: { notifyErrorEvent: errors } } }) as {
            connectionStatus$: { subscribe: (next: (status: number) => void) => { unsubscribe(): void } };
            postActivity: (activity: object) => { subscribe(observer: { complete(): void; error(error: Error): void }): void };
            end(): void;
        };
        const connected = gate();
        const subscription = adapter.connectionStatus$.subscribe(status => { if (status === 2) connected.release(); });
        await connected.promise;
        return {
            upload: () => new Promise<void>((resolve, reject) => adapter.postActivity({
                type: "message", text: withText && !startedB ? "accompanying text" : "", channelData: { clientActivityID: "upload" },
                attachments: [{ name: "file.txt", contentType: "text/plain", contentUrl: "blob:test" }]
            }).subscribe({ complete: resolve, error: reject })),
            end: () => { subscription.unsubscribe(); adapter.end(); }
        };
    };
    let startedB = false;
    if (sameChat) {
        jest.spyOn(OCSDK.prototype, "renewChatToken").mockRejectedValue(new Error("Unexpected renewal"));
        sdk.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(undefined);
        sdk.OCClient.getChatToken = jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: chatB.chatToken.token, ACSEndpoint: chatA.chatToken.acsEndpoint, RegionGtms: "{}" });
        await sdk.authenticateChat("auth-A");
    }
    if (transition === "sign-in during replacement") {
        const renewing = gate(), staged = gate();
        jest.mocked(OCSDK.prototype.renewChatToken).mockImplementationOnce(async () => {
            renewing.release();
            await resume.promise;
            return Object.assign(new RenewChatTokenResponse(), { ChatId: "chat-A", Token: renewedA.chatToken.token });
        });
        const renewal = refreshFirstCredential();
        await renewing.promise;
        jest.spyOn(OCSDK.prototype, "createConversation").mockImplementationOnce(async () => {
            staged.release();
            await finish.promise;
            return Object.assign(new FetchChatTokenResponse(), { ChatId: "chat-C", Token: adapterChat("C").chatToken.token, ACSEndpoint: "https://c.test", RegionGtms: "{}" });
        });
        const replacement = sdk.startChat();
        await staged.promise;
        await sdk.authenticateChat("auth-B", { refreshChatToken: true });
        const recovery = sdk["chatTokenUnauthorizedRecovery"]!;
        const observe = jest.spyOn(recovery, "observeToken");
        resume.release();
        const fallback = identity(await renewal);
        finish.release();
        await expect(replacement).rejects.toBeDefined();
        await sdk.sendMessage({ content: "control" });
        await sdk.endChat({ isSessionEnded: true });
        expect({ fallback, observed: observe.mock.calls.map(([token]) => identity(token)), reads, sent }).toEqual({
            fallback: "B", observed: ["B"], reads: ["chat-A:B"],
            sent: [{ path: "/chat/threads/chat-A/messages", identity: "B", status: 201 }]
        });
        return;
    }
    const a = direct ? { upload: () => sdk.uploadFileAttachment(new File(["data"], "file.txt")), end: jest.fn() } : await create();
    const pending = a.upload();
    await started.promise;
    startedB = true;
    if (retireAfterSignIn) {
        const renewing = gate(), renewed = gate();
        jest.mocked(OCSDK.prototype.renewChatToken).mockImplementationOnce(async () => {
            renewing.release();
            await renewed.promise;
            return Object.assign(new RenewChatTokenResponse(), { ChatId: "chat-A", Token: renewedA.chatToken.token });
        });
        const renewal = refreshFirstCredential();
        await renewing.promise;
        await sdk.authenticateChat("auth-B", { refreshChatToken: true });
        const pendingB = a.upload();
        await sending.promise;
        if (transition.endsWith("then end")) await sdk.endChat({ isSessionEnded: true });
        else {
            jest.spyOn(OCSDK.prototype, "getLWIDetails").mockImplementation(sdk.OCClient.getLWIDetails);
            await sdk.startChat({ liveChatContext: adapterChat("C") });
        }
        expect(dispose).not.toHaveBeenCalled();
        renewed.release();
        const fallback = identity(await renewal);
        finish.release();
        await pendingB;
        resume.release();
        await pending;
        a.end();
        if (transition.endsWith("then replace")) await sdk.endChat({ isSessionEnded: true });
        expect(transfers).toEqual(["create:A", "upload:file-A:A", "create:B", "upload:file-B:B"]);
        expect({ fallback, reads, sent }).toEqual({
            fallback: "B", reads: ["chat-A:B", "chat-A:A"], sent: [
                { path: "/chat/threads/chat-A/messages", identity: "B", files: '["file-B"]', status: 201 },
                { path: "/chat/threads/chat-A/messages", identity: "A", files: '["file-A"]', status: 201 }
            ]
        });
        expect(dispose).toHaveBeenCalledTimes(1);
        return;
    }
    if (sameChat) {
        if (renew) {
            jest.mocked(OCSDK.prototype.renewChatToken).mockImplementationOnce(jest.fn().mockResolvedValue({ ChatId: "chat-A", Token: endAfterRenewal ? renewedA.chatToken.token : chatB.chatToken.token }));
            await refreshFirstCredential();
            if (endAfterRenewal) {
                expect(identity((await sdk.getChatToken()).token!)).toBe("A1");
                await sdk.endChat({ isSessionEnded: true });
                resume.release();
                await sending.promise;
                expect(dispose).not.toHaveBeenCalled();
                expect(frozenDisposals).toEqual([]);
                finish.release();
                await pending;
                a.end();
                expect(transfers).toEqual(["create:A", "upload:file-A:A"]);
                expect({ reads, sent }).toEqual({ reads: ["chat-A:A1"], sent: [
                    { path: "/chat/threads/chat-A/messages", identity: "A1", files: '["file-A"]', status: 201 }
                ] });
                expect(dispose).toHaveBeenCalledTimes(1);
                expect(frozenDisposals).toEqual(["A1"]);
                expect(first.dispose).toHaveBeenCalledTimes(1);
                return;
            }
        } else {
            await sdk.authenticateChat("auth-B", { refreshChatToken: true });
        }
        await a.upload();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(sent).toEqual([{ path: "/chat/threads/chat-A/messages", identity: "B", files: '["file-B"]', status: 201 }]);
        resume.release();
        await sending.promise;
        const beforeSend = reads.length;
        expect(sdk["conversation"]).toHaveProperty("pendingUploads", 1);
        finish.release();
        if (direct && transition.endsWith("401")) {
            await expect(pending).rejects.toMatchObject({ message: "ChatSDKSendMessageFailed", httpResponseStatusCode: 401 });
        } else await pending;
        await new Promise(resolve => setTimeout(resolve, 0));
        const expected = renew ? "B" : "A";
        expect(reads.slice(beforeSend)).toEqual([`chat-A:${expected}`]);
        expect(transfers.filter(t => t.startsWith("upload:")).sort()).toEqual([`upload:file-A:${expected}`, "upload:file-B:B"]);
        expect(sent.slice(1)).toEqual([{ path: "/chat/threads/chat-A/messages", identity: expected, files: '["file-A"]', status: transition.endsWith("401") ? 401 : 201 }]);
        expect(sdk["conversation"]).toHaveProperty("pendingUploads", 0);
        expect(OCSDK.prototype.renewChatToken).toHaveBeenCalledTimes(renew ? 1 : 0);
        if (transition.endsWith("401")) {
            if (!direct) expect(errors).toHaveBeenCalledWith(expect.objectContaining({ ErrorType: "EGRESS_SEND_MESSAGE_FAILED", StatusCode: 401 }));
        } else expect(errors).not.toHaveBeenCalled();
        expect(dispose).not.toHaveBeenCalled();
        a.end();
        await sdk.endChat({ isSessionEnded: true });
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(first.dispose).toHaveBeenCalledTimes(1);
        return;
    }
    if (transition === "failed restore") {
        const failed = adapterChat("failed");
        failed.chatToken.acsEndpoint = "https://failed.test";
        await expect(sdk.startChat({ liveChatContext: failed })).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
        await expect(sdk.getCurrentLiveChatContext()).resolves.toMatchObject({ chatToken: { chatId: "chat-A" } });
        expect(dispose).not.toHaveBeenCalled();
    }
    if (transition === "adapter ended") a.end();
    if (transition === "end then start" || transition === "adapter ended") await sdk.endChat({ isSessionEnded: true });
    await sdk.startChat({ liveChatContext: chatB });
    const b = await create();
    await b.upload();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(errors).not.toHaveBeenCalled();
    expect(sent).toEqual([{ path: "/chat/threads/chat-B/messages", identity: "B", files: '["file"]', status: 201 }]);
    resume.release();
    if (transition !== "upload fails" && !withText) await sending.promise;
    await new Promise(resolve => setTimeout(resolve, 0));
    const disposedDuringSend = dispose.mock.calls.length;
    finish.release();
    await pending;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(jest.mocked(ChatClient).mock.instances[0].stopRealtimeNotifications).toHaveBeenCalledTimes(1);
    expect(credential).toHaveProperty("isRecoveryStopped", true);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(uploads.map(([thread, token]) => [thread, identity(token)])).toEqual([["chat-A", "A"], ["chat-B", "B"]]);
    if (transition === "end then start") {
        await a.upload();
        expect(errors).toHaveBeenCalledWith(expect.objectContaining({ ErrorType: "EGRESS_ATTACHMENT_UPLOAD_FAILED" }));
        expect(uploads).toHaveLength(2);
        errors.mockClear();
    }
    if (transition !== "adapter ended") a.end();
    b.end();
    await sdk.endChat({ isSessionEnded: true });
    if (transition === "upload fails" || withText) {
        expect(errors).toHaveBeenCalledWith(expect.objectContaining({ ErrorType: "EGRESS_ATTACHMENT_UPLOAD_FAILED" }));
        expect(log.mock.calls.some(([, event]) => event.AdditionalParams?.activity)).toBe(false);
        if (withText) {
            expect({ debugSend, debugContent }).toEqual({ debugSend: true, debugContent: false });
            expect(sent.slice(1)).toEqual([{ path: "/chat/threads/chat-A/messages", identity: "A", text: "accompanying text", status: 201 }]);
            return;
        }
        expect(reads).toEqual(["chat-B:B"]);
        expect(sent).toHaveLength(1);
    } else {
        expect(disposedDuringSend).toBe(0);
        expect(reads).toEqual(["chat-B:B", "chat-A:A"]);
        expect(sent).toHaveLength(2);
        expect(sent[1]).toEqual({ path: "/chat/threads/chat-A/messages", identity: "A", files: '["file"]', status: transition === "send fails" ? 403 : 201 });
        if (transition === "send fails") expect(errors).toHaveBeenCalledWith(expect.objectContaining({ ErrorType: "EGRESS_SEND_MESSAGE_FAILED", StatusCode: 403 }));
        else expect(errors).not.toHaveBeenCalled();
    }
});

it.each(["failed restore", "restore", "end then start", "fresh start", "send fails"])("settles framed transfers once on the original chat (%s)", async transition => {
    const failJoin = transition === "failed restore";
    const fresh = transition === "end then start" || transition === "fresh start";
    const uploadStarted = gate();
    const downloadStarted = gate();
    const created = gate();
    const checked = gate();
    const resume = gate();
    const transfers: string[][] = [];
    const uploads: string[][] = [];
    const sent: string[][] = [];
    const { AzureCommunicationTokenCredential: Credential } = jest.requireActual<typeof import("@azure/communication-common")>("@azure/communication-common");
    jest.mocked(AzureCommunicationTokenCredential).mockImplementation(options => new Credential(options));
    jest.mocked(Thread).mockImplementation(function (this: Thread, _endpoint, thread, credential) {
        this.sendMessage = async () => {
            sent.push([thread, (await credential.getToken()).token]);
            if (transition === "send fails" && thread === "chat-A") throw new Error("Send failed");
            return { id: "123" };
        };
        return this;
    });
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient, endpoint, credential) {
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => new Thread(endpoint, thread, credential));
        this.stopRealtimeNotifications = jest.fn();
        this.startRealtimeNotifications = async () => {
            if (endpoint === "https://b.test" && failJoin) throw new Error("Join failed");
        };
        return this;
    });
    const origin = "https://iframe.test";
    const first = new FramedClient(undefined, { baseUrl: origin });
    first.initialize = jest.fn(async ({ chatToken }) => { Object.assign(first, { chatToken }); });
    const dispose = jest.spyOn(first, "dispose");
    const replies = new Map<PostMessageEventName, () => Promise<void>>();
    const blob = new Blob(["download"]);
    const frame = {
        async postMessage(data: { eventName: PostMessageEventName; id: string; documentId: string; fileMetadata: { id: string }; chatToken: { chatId: string; token: string } }) {
            const reply = async (response: unknown) => {
                const message = new MessageEvent("message", { origin, data: {
                    ...data, response, eventType: PostMessageEventType.Response, eventStatus: PostMessageEventStatus.Success
                } });
                await first.handleEvent(Object.defineProperty(message, "source", { value: frame }));
            };
            if (data.eventName === PostMessageEventName.CreateObject) {
                uploads.push([data.id, data.chatToken.token]);
                created.release();
                await resume.promise;
                void reply({ id: "file" });
            } else if (data.eventName === PostMessageEventName.GetViewStatus) {
                checked.release();
                await resume.promise;
                void reply({ view_location: "view" });
            } else if (data.eventName === PostMessageEventName.UploadDocument) {
                transfers.push([data.documentId, data.chatToken.chatId, data.chatToken.token]);
                if (replies.has(data.eventName)) return void reply({ id: "file" });
                replies.set(data.eventName, () => reply({ id: "file" }));
                uploadStarted.release();
            } else if (data.eventName === PostMessageEventName.GetView) {
                transfers.push([data.fileMetadata.id, data.chatToken.chatId, data.chatToken.token]);
                replies.set(data.eventName, () => reply(blob));
                downloadStarted.release();
            }
        }
    };
    Object.assign(first, { loadIframeState: LoadIframeState.Loaded, targetWindow: frame });
    jest.mocked(createAMSClient).mockResolvedValueOnce(first).mockResolvedValueOnce(attachmentClient(uploads));
    const sdk = await startChatA();
    const original = jest.mocked(ChatClient).mock.calls[0][1];
    const disposeCredential = jest.spyOn(original, "dispose");
    const stop = jest.mocked(ChatClient).mock.instances[0].stopRealtimeNotifications;
    const upload = sdk.uploadFileAttachment(new File(["data"], "original.txt"));
    const download = sdk.downloadFileAttachment({ id: "file", name: "original.txt", type: "text/plain" });
    await Promise.all([created.promise, checked.promise]);
    if (fresh) {
        if (transition === "end then start") {
            await sdk.endChat({ isSessionEnded: true });
            await expect(sdk.uploadFileAttachment(new File(["data"], "late.txt"))).rejects.toMatchObject({ message: "AttachmentClientNotLoaded" });
        }
        jest.spyOn(OCSDK.prototype, "createConversation").mockImplementation(jest.fn().mockResolvedValue({
            ChatId: "chat-B", Token: "token-B", ACSEndpoint: "https://b.test", RegionGtms: "{}"
        }));
        sdk.OCClient.createConversation = OCSDK.prototype.createConversation;
        await sdk.startChat();
        expect(dispose).not.toHaveBeenCalled();
        resume.release();
        await Promise.all([uploadStarted.promise, downloadStarted.promise]);
    } else {
        resume.release();
        await Promise.all([uploadStarted.promise, downloadStarted.promise]);
        const restore = sdk.startChat({ liveChatContext: {
            requestId: "request-B", sessionId: "session-B",
            chatToken: { chatId: "chat-B", token: "token-B", acsEndpoint: "https://b.test" }
        } });
        if (failJoin) await expect(restore).rejects.toMatchObject({ message: "MessagingClientConversationJoinFailure" });
        else await restore;
    }
    expect(transfers).toEqual([["file", "chat-A", "token-A"], ["file", "chat-A", "token-A"]]);
    expect(stop).toHaveBeenCalledTimes(failJoin ? 0 : 1);
    expect(dispose).not.toHaveBeenCalled();
    const finishUpload = replies.get(PostMessageEventName.UploadDocument)!;
    await finishUpload();
    await finishUpload();
    if (transition === "send fails") await expect(upload).rejects.toMatchObject({ message: "ChatSDKSendMessageFailed" });
    else await expect(upload).resolves.toMatchObject({ fileMetadata: { id: "file" } });
    expect(sent).toEqual([["chat-A", "token-A"]]);
    expect(disposeCredential).toHaveBeenCalledTimes(failJoin ? 0 : 1);
    expect(dispose).not.toHaveBeenCalled();
    await replies.get(PostMessageEventName.GetView)!();
    await expect(download).resolves.toBe(blob);
    expect(dispose).toHaveBeenCalledTimes(failJoin ? 0 : 1);
    await sdk.uploadFileAttachment(new File(["data"], "current.txt"));
    expect(uploads).toEqual([["chat-A", "token-A"], failJoin ? ["chat-A", "token-A"] : ["chat-B", "token-B"]]);
    expect(sent).toEqual([["chat-A", "token-A"], failJoin ? ["chat-A", "token-A"] : ["chat-B", "token-B"]]);
    await sdk.endChat({ isSessionEnded: true });
    expect(disposeCredential).toHaveBeenCalledTimes(1);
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
    jest.mocked(Thread).mockImplementation(function (this: Thread, _endpoint, thread) {
        this.sendMessage = async () => { sent.push(thread); return { id: "123" }; };
        return this;
    });
    jest.mocked(ChatClient).mockImplementation(function (this: ChatClient, endpoint) {
        this.getChatThreadClient = jest.fn().mockImplementation((thread: string) => ({ sendMessage: async () => { sent.push(thread); return { id: "123" }; } }));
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
    const settledBeforeSecondOperation = settled;
    const lockReleased = !sdk["chatOperationInProgress"];
    const duringSecondOperation = await sdk.getCurrentLiveChatContext();
    if (attachmentFirst) await sdk.uploadFileAttachment(new File(["pending"], "pending.txt"));
    (attachmentFirst ? join : attachment).release();
    await result;

    jest.spyOn(platform, "isNode").mockReturnValue(false);
    jest.mocked(createACSAdapter).mockReturnValueOnce({ end: jest.fn(), close: jest.fn() });
    await sdk.createChatAdapter();
    const [token, , chatId, , , , , , client] = jest.mocked(createACSAdapter).mock.calls[0];
    await sdk.uploadFileAttachment(new File(["data"], "example.txt"));
    const expected = joinFails ? "A" : "B";
    expect(duringJoin).toEqual(active);
    expect(clientDuringJoin).toBe(original);
    expect(duringSecondOperation).toEqual(active);
    expect(settledBeforeSecondOperation).toBe(joinFails && !attachmentFirst);
    expect(lockReleased).toBe(joinFails && !attachmentFirst);
    expect({ chatId, token, originalClient: sdk.ACSClient?.getChatClient() === original, uploads, sent }).toEqual({
        chatId: `chat-${expected}`, token: `token-${expected}`, originalClient: joinFails,
        uploads: [...(attachmentFirst ? [["chat-A", "token-A"]] : []), [`chat-${expected}`, `token-${expected}`]],
        sent: [...(attachmentFirst ? ["chat-A"] : []), `chat-${expected}`]
    });
    const activeClient = jest.mocked(ChatClient).mock.instances[joinFails ? 0 : 1];
    expect(sdk.ACSClient?.getChatClient()).toBe(activeClient);
    client?.getChatThreadClient("adapter-thread");
    expect(activeClient.getChatThreadClient).toHaveBeenCalledWith("adapter-thread");
    expect(clients[joinFails ? 1 : 0].dispose).toHaveBeenCalledTimes(1);
    expect(clients[joinFails ? 0 : 1].dispose).not.toHaveBeenCalled();
});
