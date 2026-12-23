import { ACSAdapterLogger, IC3ClientLogger } from "./loggers";

import ACSParticipantDisplayName from "../core/messaging/ACSParticipantDisplayName";
import type { ACSConversation } from "../core/messaging/ACSClient";
import AMSFileManager from "../external/ACSAdapter/AMSFileManager";
import { AdapterErrorEvent } from "../external/ACSAdapter/AdapterErrorEvent";
import AriaTelemetry from "../telemetry/AriaTelemetry";
import ChatAdapterOptionalParams from "../core/messaging/ChatAdapterOptionalParams";
import { ChatClient } from "@azure/communication-chat";
import type { ChatThreadClient } from "@azure/communication-chat";
import ChatSDKConfig from "../core/ChatSDKConfig";
import IChatToken from "../external/IC3Adapter/IChatToken";
import IIC3AdapterOptions from "../external/IC3Adapter/IIC3AdapterOptions";
import LiveChatVersion from "../core/LiveChatVersion";
import LogLevel from "../telemetry/LogLevel";
import OmnichannelConfig from "../core/OmnichannelConfig";
import ScenarioMarker from "../telemetry/ScenarioMarker";
import TelemetryEvent from "../telemetry/TelemetryEvent";
import WebUtils from "./WebUtils";
import createChannelDataEgressMiddleware from "../external/ACSAdapter/createChannelDataEgressMiddleware";
import { createACSAdapter as createChatACSAdapter } from "@microsoft/botframework-webchat-adapter-azure-communication-chat";
import createFileScanIngressMiddleware from "../external/ACSAdapter/createFileScanIngressMiddleware";
import createFormatEgressTagsMiddleware from "../external/ACSAdapter/createFormatEgressTagsMiddleware";
import createFormatIngressTagsMiddleware from "../external/ACSAdapter/createFormatIngressTagsMiddleware";
import exceptionThrowers from "./exceptionThrowers";
import urlResolvers from "./urlResolvers";

const createDirectLine = async (optionalParams: ChatAdapterOptionalParams, chatSDKConfig: ChatSDKConfig, liveChatVersion: LiveChatVersion, protocol: string, telemetry: typeof AriaTelemetry, scenarioMarker: ScenarioMarker): Promise<unknown> => {
    const options = optionalParams.DirectLine ? optionalParams.DirectLine.options : {};
    const directLineCDNUrl = urlResolvers.resolveChatAdapterUrl(chatSDKConfig, liveChatVersion, protocol);

    telemetry?.setCDNPackages({
        DirectLine: directLineCDNUrl
    });

    scenarioMarker.startScenario(TelemetryEvent.CreateDirectLine);

    try {
        await WebUtils.loadScript(directLineCDNUrl);
    } catch (error) {
        exceptionThrowers.throwScriptLoadFailure(error, scenarioMarker, TelemetryEvent.CreateDirectLine);
    }

    try {
        const { DirectLine } = window as any; // eslint-disable-line @typescript-eslint/no-explicit-any
        const adapter = new DirectLine.DirectLine({ ...options });
        scenarioMarker.completeScenario(TelemetryEvent.CreateDirectLine);
        return adapter;
    } catch (error) {
        exceptionThrowers.throwChatAdapterInitializationFailure(error, scenarioMarker, TelemetryEvent.CreateDirectLine)
    }
};

type UploadActivity = {
    type: string;
    text?: string;
    timestamp?: string;
    attachments?: Parameters<AMSFileManager["uploadFiles"]>[0];
    channelData?: { uploadedFiles?: Awaited<ReturnType<AMSFileManager["uploadFiles"]>> };
};

interface UploadState {
    getState(key: "acs.eventManager"): { handleError(error: unknown): void };
    getState(key: "acs.chatThreadClient"): ChatThreadClient;
    setState(key: "acs.chatThreadClient", thread: ChatThreadClient): void;
}

function withAdapterMethod<T extends object, K extends keyof T>(client: T, name: K, method: T[K]): T {
    return new Proxy(client, {
        get(target, key) {
            if (key === name) return method;
            const value = Reflect.get(target, key);
            return typeof value === "function" ? value.bind(target) : value;
        }
    });
}

// ACS next() can fetch another page before it returns, even for an empty page.
// Stop at each page boundary before beta.8 can report a retired poll to its global subscriber.
async function* pollMessages(messages: ReturnType<ChatThreadClient["listMessages"]>, retired: () => boolean) {
    const pages = messages.byPage();
    while (!retired()) {
        let page;
        try {
            page = await pages.next();
        } catch (error) {
            if (retired()) return;
            throw error;
        }
        if (page.done) return;
        for (const message of page.value) {
            if (retired()) return;
            yield message;
        }
    }
}

function adapterPollingClient(client: ChatClient, retired: () => boolean): ChatClient {
    return withAdapterMethod(client, "getChatThreadClient", id => {
        const thread = client.getChatThreadClient(id);
        return withAdapterMethod(thread, "listMessages", options => {
            const messages = thread.listMessages(options);
            const poll = pollMessages(messages, retired);
            return {
                next: () => poll.next(),
                [Symbol.asyncIterator]() { return this; },
                byPage: settings => messages.byPage(settings)
            };
        });
    });
}

const createACSAdapter = async (optionalParams: ChatAdapterOptionalParams, chatSDKConfig: ChatSDKConfig, liveChatVersion: LiveChatVersion, protocol: string, telemetry: typeof AriaTelemetry, scenarioMarker: ScenarioMarker, omnichannelConfig: OmnichannelConfig, chatToken: IChatToken, fileManager: AMSFileManager, chatClient: ChatClient, logger: ACSAdapterLogger, conversation?: ACSConversation, isConversationRetired?: () => boolean): Promise<unknown> => {
    const adapterParams = optionalParams.ACSAdapter;
    const options = adapterParams ? adapterParams.options : {};

    // Tags formatting middlewares are required to be the last in the pipeline to ensure tags are converted to the right format
    const defaultEgressMiddlewares = [createChannelDataEgressMiddleware({ widgetId: omnichannelConfig.widgetId }), createFormatEgressTagsMiddleware()];
    let defaultIngressMiddlewares = [createFormatIngressTagsMiddleware()];

    if (adapterParams?.fileScan?.disabled === false) {
        defaultIngressMiddlewares = [createFileScanIngressMiddleware(), ...defaultIngressMiddlewares];
    }

    const errorEventSubscriber = {
        notifyErrorEvent: (adapterErrorEvent: AdapterErrorEvent) => {
            const { ErrorType, StatusCode, Timestamp, AcsChatDetails, correlationVector } = adapterErrorEvent;
            logger.logEvent(LogLevel.ERROR, { ErrorType, StatusCode, Timestamp, AcsChatDetails, correlationVector });
            if (adapterParams?.errorEventSubscriber) {
                adapterParams?.errorEventSubscriber?.notifyErrorEvent(adapterErrorEvent);
            }
        }
    };

    if (conversation) {
        // beta.8 starts the send without awaiting it after an upload. Pass uploaded files directly
        // to its message middleware so the credential stays live until the send actually settles.
        defaultEgressMiddlewares.push(({ getState, setState }: UploadState) =>
            (next: (activity: UploadActivity) => Promise<void>) => async (activity: UploadActivity) => {
                const { attachments } = activity;
                if (activity.type !== "message" || !attachments?.length) return next(activity);
                const reportFailure = (error: unknown) => {
                    errorEventSubscriber.notifyErrorEvent({
                        ErrorType: "EGRESS_ATTACHMENT_UPLOAD_FAILED",
                        ErrorMessage: error instanceof Error ? error.message : String(error),
                        ErrorStack: error instanceof Error ? error.stack : undefined,
                        ErrorDetails: (error as { details?: object })?.details,
                        Timestamp: activity.timestamp || new Date().toISOString(),
                        AcsChatDetails: { ThreadId: chatToken.chatId, RequesterUserId: chatToken.visitorId || "teamsvisitor" },
                        AdditionalParams: { activity }
                    });
                    getState("acs.eventManager").handleError(error);
                };
                try {
                    await conversation.withUploadCredential(async (owner, thread) => {
                        let uploadedFiles;
                        try {
                            uploadedFiles = await fileManager.uploadFiles(attachments, owner?.token);
                        } catch (error) {
                            reportFailure(error);
                            if (!activity.text) return;
                        }
                        const message = { ...activity, attachments: [], channelData: { ...activity.channelData, uploadedFiles } };
                        if (!thread) return next(message);
                        // beta.8 reads the thread synchronously. Restore it before any other activity can run.
                        const previous = getState("acs.chatThreadClient");
                        setState("acs.chatThreadClient", thread);
                        try {
                            return next(message);
                        } finally {
                            setState("acs.chatThreadClient", previous);
                        }
                    });
                } catch (error) {
                    reportFailure(error);
                }
            });
    }
    const egressMiddleware = options?.egressMiddleware ? [...options.egressMiddleware, ...defaultEgressMiddlewares] : [...defaultEgressMiddlewares];
    const ingressMiddleware = options?.ingressMiddleware ? [...options.ingressMiddleware, ...defaultIngressMiddlewares] : [...defaultIngressMiddlewares];
    let ended = false;
    const retired = () => ended || isConversationRetired?.() === true;
    const polling: { getIsPollingEnabled(): boolean; stopPolling(): boolean } | undefined = options?.messagePollingHandle;
    const featuresOption = {
        enableAdaptiveCards: true, // Whether to enable adaptive card payload in adapter (payload in JSON string)
        enableThreadMemberUpdateNotification: true, // Whether to enable chat thread member join/leave notification
        enableLeaveThreadOnWindowClosed: false, // Whether to remove user on browser close event
        enableSenderDisplayNameInTypingNotification: true, // Whether to send sender display name in typing notification
        ...options, // overrides
        // beta.8 checks the pending tick and the next timer separately, even after end().
        messagePollingHandle: {
            getIsPollingEnabled: () => !retired() && (polling?.getIsPollingEnabled() ?? true),
            stopPolling: () => retired() || (polling?.stopPolling() ?? false)
        },
        ingressMiddleware,
        egressMiddleware
    };
    scenarioMarker.startScenario(TelemetryEvent.CreateACSAdapter);
    try {
        const adapter = createChatACSAdapter(
            chatToken.token as string,
            chatToken.visitorId || 'teamsvisitor',
            chatToken.chatId as string,
            chatToken.acsEndpoint as string,
            fileManager,
            30000,

            errorEventSubscriber,
            ACSParticipantDisplayName.Customer,
            chatClient && adapterPollingClient(chatClient, retired),
            logger,
            featuresOption,
        );
        scenarioMarker.completeScenario(TelemetryEvent.CreateACSAdapter);
        const scanFiles = adapterParams?.fileScan?.disabled === false;
        for (const method of ["end", "close"]) {
            const close = adapter[method];
            if (!close) continue;
            adapter[method] = () => {
                ended = true;
                // The adapter getter is empty until realtime initialization finishes.
                if (scanFiles) fileManager.fileScanner.end();
                return close.call(adapter);
            };
        }
        if (scanFiles) {
            (window as any).chatAdapter = adapter;  // eslint-disable-line @typescript-eslint/no-explicit-any
        }
        return adapter;
    } catch (error) {
        exceptionThrowers.throwChatAdapterInitializationFailure(error, scenarioMarker, TelemetryEvent.CreateACSAdapter)
    }
};

const createIC3Adapter = async (optionalParams: ChatAdapterOptionalParams, chatSDKConfig: ChatSDKConfig, liveChatVersion: LiveChatVersion, protocol: string, telemetry: typeof AriaTelemetry, scenarioMarker: ScenarioMarker, chatToken: IChatToken, ic3Client: any, logger: IC3ClientLogger): Promise<unknown> => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const options = optionalParams.IC3Adapter ? optionalParams.IC3Adapter.options : {};
    const ic3AdapterCDNUrl = urlResolvers.resolveChatAdapterUrl(chatSDKConfig, liveChatVersion, protocol);

    telemetry?.setCDNPackages({
        IC3Adapter: ic3AdapterCDNUrl
    });

    scenarioMarker.startScenario(TelemetryEvent.CreateIC3Adapter);

    try {
        await WebUtils.loadScript(ic3AdapterCDNUrl);
    } catch (error) {
        exceptionThrowers.throwScriptLoadFailure(error, scenarioMarker, TelemetryEvent.CreateACSAdapter);
    }

    const adapterConfig: IIC3AdapterOptions = {
        chatToken: chatToken,
        userDisplayName: 'Customer',
        userId: chatToken.visitorId || 'teamsvisitor',
        sdkURL: urlResolvers.resolveIC3ClientUrl(chatSDKConfig),
        sdk: ic3Client,
        ...options // overrides
    };

    try {
        const adapter = new window.Microsoft.BotFramework.WebChat.IC3Adapter(adapterConfig);
        adapter.logger = logger;
        scenarioMarker.completeScenario(TelemetryEvent.CreateIC3Adapter);
        return adapter;
    } catch (error) {
        exceptionThrowers.throwChatAdapterInitializationFailure(error, scenarioMarker, TelemetryEvent.CreateIC3Adapter)
    }
};

export default {
    createDirectLine,
    createACSAdapter,
    createIC3Adapter
};

export {
    createDirectLine,
    createACSAdapter,
    createIC3Adapter
};