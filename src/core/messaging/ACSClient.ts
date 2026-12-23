import { AzureCommunicationTokenCredential, CommunicationUserIdentifier } from "@azure/communication-common";
import type { CommunicationTokenCredential } from "@azure/communication-common";
import { ChatClient, ChatMessage, ChatParticipant, ChatThreadClient } from "@azure/communication-chat";
import { ChatMessageEditedEvent, ChatMessageReceivedEvent, ParticipantsRemovedEvent, StreamingChatMessageChunkReceivedEvent, StreamingChatMessageStartEvent, TypingIndicatorReceivedEvent } from '@azure/communication-signaling';
import { ChatTokenUnauthorizedRecoveryCredential, createChatTokenUnauthorizedRecoveryPolicy } from "../../utils/chatTokenUnauthorizedRecovery";
import { MessagePrinterFactory, PrinterType } from "../../utils/printers/MessagePrinterFactory";

import ACSChatMessageType from "./ACSChatMessageType";
import ACSClientConfig from "./ACSClientConfig";
import type { UploadOwner } from "./ACSClientConfig";
import { ACSClientLogger } from "../../utils/loggers";
import ACSGetMessagesOptionalParams from "./ACSClientGetMessagesOptionParams";
import ACSParticipantDisplayName from "./ACSParticipantDisplayName";
import ACSRegisterOnNewMessageOptionalParams from "./ACSRegisterOnNewMessageOptionalParams";
import ACSSessionInfo from "./ACSSessionInfo";
import ChatSDKMessage from "./ChatSDKMessage";
import DeliveryMode from "@microsoft/omnichannel-ic3core/lib/model/DeliveryMode";
import LiveChatVersion from "../LiveChatVersion";
import LogLevel from "../../telemetry/LogLevel";
import { MessageSource } from "../../telemetry/MessageSource";
import OmnichannelMessage, { Role } from "./OmnichannelMessage";
import OmnichannelStreamingMessage from "./OmnichannelStreamingMessage";
import OnStreamingMessageOptionalParams from "./OnStreamingMessageOptionalParams";
import TelemetryEvent from "../../telemetry/TelemetryEvent";
import createOmnichannelMessage from "../../utils/createOmnichannelMessage";
import createOmnichannelStreamingMessage from "../../utils/createOmnichannelStreamingMessage";
import { defaultMessageTags } from "./MessageTags";
import { getMessageRole } from "../../utils/utilities";
import { getMessageVersion, isMessageEdited, isNewerMessageVersion, MessageUpdateTracker } from "../../utils/messageUpdates";
import { getSendErrorDiagnostics } from "../../utils/sendErrorDiagnostics";
import { withTimeout } from "../../utils/authTokenPreflight";

enum ACSClientEvent {
    InitializeACSClient = 'InitializeACSClient',
    InitializeACSConversation = 'InitializeACSConversation',
    GetParticipants = 'GetParticipants',
    RegisterOnNewMessage = 'RegisterOnNewMessage',
    RegisterOnStreamingMessage = 'RegisterOnStreamingMessage',
    RegisterOnThreadUpdate = 'RegisterOnThreadUpdate',
    OnTypingEvent = 'OnTypingEvent',
    GetMessages = 'GetMessages',
    SendMessage = 'SendMessage',
    SendTyping = 'SendTyping',
    SendReadReceipt = 'SendReadReceipt',
    StartPolling = 'StartPolling',
    StopPolling = 'StopPolling',
    MessageProcessingError = 'MessageProcessingError',
    Disconnect = 'Disconnect'
}

interface EventListenersMapping {
    [key: string]: CallableFunction[];
}

export interface ParticipantMapping {
    [key: string]: ChatParticipant;
}

function* nextDelay() {
    yield* [1000, 1000, 2000, 3000, 5000, 8000, 10000];
}

async function releaseResources(credential: CommunicationTokenCredential | null, client: ChatClient | null, logger: ACSClientLogger | null): Promise<void> {
    try {
        credential?.dispose();
    } catch {
        logger?.logClientSdkTelemetryEvent(LogLevel.ERROR, { Event: "DisposeTokenCredentialFailed" });
    }
    try {
        await client?.stopRealtimeNotifications();
    } catch {
        logger?.logClientSdkTelemetryEvent(LogLevel.ERROR, { Event: "StopRealtimeNotificationsFailed" });
    }
}

export class ACSConversation {
    private logger: ACSClientLogger | null = null;
    private tokenCredential: CommunicationTokenCredential;
    private chatClient: ChatClient;
    private chatThreadClient?: ChatThreadClient;
    private sessionInfo?: ACSSessionInfo;
    private participantsMapping?: ParticipantMapping;
    private eventListeners: EventListenersMapping;
    private keepPolling = false;
    private disconnected = false;
    private pendingUploads = 0;
    private pollingTimer: NodeJS.Timeout | number | null = null;
    private streamSequenceCounters: Map<string, number> = new Map();
    private finalizedMessageIds: Set<string> = new Set();
    private streamingMessageCallback: ((message: OmnichannelStreamingMessage) => void) | null = null;

    constructor(tokenCredential: CommunicationTokenCredential, chatClient: ChatClient, logger: ACSClientLogger | null = null, private resetFailedRealtimeStart = false, private config?: ACSClientConfig) {
        this.logger = logger;
        this.tokenCredential = tokenCredential;
        this.chatClient = chatClient;
        this.eventListeners = {};
    }

    public async startPolling(): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.StartPolling);
        this.keepPolling = true;
        this.logger?.completeScenario(ACSClientEvent.StartPolling);
    }

    public async stopPolling(): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.StopPolling);
        this.keepPolling = false;
        this.logger?.completeScenario(ACSClientEvent.StopPolling);
    }

    public async initialize(sessionInfo: ACSSessionInfo): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.InitializeACSConversation);

        this.sessionInfo = sessionInfo;
        this.disconnected = false;

        try {
            this.chatThreadClient = await this.chatClient?.getChatThreadClient(sessionInfo.threadId as string);
        } catch (error) {
            const exceptionDetails = {
                response: 'ChatClientGetChatThreadClientFailure',
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.InitializeACSConversation, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error(JSON.stringify(exceptionDetails));
        }

        try {
            await this.chatClient.startRealtimeNotifications();
        } catch (error) {
            if (this.resetFailedRealtimeStart) {
                try {
                    // Azure marks notifications started before awaiting signaling configuration.
                    await this.chatClient.stopRealtimeNotifications();
                } catch {
                    // Preserve the original startup failure if cleanup also fails.
                }
            }
            const exceptionDetails = {
                response: 'StartRealtimeNotificationsFailed',
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.InitializeACSConversation, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error(JSON.stringify(exceptionDetails));
        }

        this.logger?.completeScenario(ACSClientEvent.InitializeACSConversation);
    }

    public async getMessages(optionsParams: ACSGetMessagesOptionalParams = {}): Promise<OmnichannelMessage[] | ChatMessage[]> {
        this.logger?.startScenario(ACSClientEvent.GetMessages);

        const messages = [];

        try {
            const pagedAsyncIterableIterator = await (this.chatThreadClient as ChatThreadClient).listMessages();
            let nextMessage = await pagedAsyncIterableIterator.next();
            while (!nextMessage.done) {
                const chatMessage = nextMessage.value;

                // Filter text type messages only
                if (chatMessage.type !== ACSChatMessageType.Text) {
                    nextMessage = await pagedAsyncIterableIterator.next();
                    continue;
                }

                if (optionsParams?.skipConversion === true) {
                    messages.push(chatMessage as ChatMessage)
                } else {
                    messages.push(createOmnichannelMessage(chatMessage as ChatMessage, {
                        liveChatVersion: LiveChatVersion.V2,
                        customerId: this.sessionInfo?.id
                    }));
                }

                nextMessage = await pagedAsyncIterableIterator.next();
            }

            this.logger?.completeScenario(ACSClientEvent.GetMessages);
        } catch (error) {
            const exceptionDetails = {
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.GetMessages, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error(ACSClientEvent.GetMessages);
        }

        return (optionsParams?.skipConversion === true) ? messages as ChatMessage[] : messages as OmnichannelMessage[];
    }

    public async getParticipants(): Promise<ChatParticipant[]> {
        this.logger?.startScenario(ACSClientEvent.GetParticipants);

        const participants: ChatParticipant[] = [];

        try {
            const pagedAsyncIterableIterator = await (this.chatThreadClient as ChatThreadClient).listParticipants();
            let next = await pagedAsyncIterableIterator.next();
            while (!next.done) {
                const user = next.value;
                participants.push(user);
                next = await pagedAsyncIterableIterator.next();
            }

            this.logger?.completeScenario(ACSClientEvent.GetParticipants);
        } catch (error) {
            const exceptionDetails = {
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.GetParticipants, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error(ACSClientEvent.GetParticipants);
        }

        return participants;
    }

    public async registerOnNewMessage(onNewMessageCallback: CallableFunction, optionalParams: ACSRegisterOnNewMessageOptionalParams = { disablePolling: false }): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.RegisterOnNewMessage);
        const postedMessages = new Map<string, { polledVersion?: string; final?: boolean }>();
        const customerMessageUpdates = new MessageUpdateTracker();
        let initialPollPending = optionalParams.disablePolling === false;
        const pendingRealtimeMessages: {
            event: ChatMessageReceivedEvent | ChatMessageEditedEvent;
            isEditEvent: boolean;
        }[] = [];
        const isCustomer = ({ sender, senderDisplayName, metadata }: ChatMessage | ChatMessageReceivedEvent | ChatMessageEditedEvent): boolean => {
            const id = (sender as CommunicationUserIdentifier | undefined)?.communicationUserId;
            return getMessageRole({ sender: { id, displayName: senderDisplayName }, tags: metadata?.tags }, this.sessionInfo?.id) === Role.User;
        };
        const getNewCustomerVersion = (message: ChatMessage | ChatMessageReceivedEvent | ChatMessageEditedEvent): string | undefined => {
            const version = getMessageVersion(message);
            if (!isMessageEdited(message) || version === undefined) {
                this.logger?.failScenario(ACSClientEvent.MessageProcessingError, {
                    ExceptionDetails: "InvalidCustomerMessageEdit"
                });
                console.warn("[ACSClient][registerOnNewMessage] Invalid customer message edit");
                return undefined;
            }

            return customerMessageUpdates.shouldDeliver(message.id, version) ? version : undefined;
        };

        try {
            // Initial polls with exponential backoff then poll every 10 seconds by default
            const pollForMessages = async (delayGenerator: Generator<number, void, unknown>) => {
                if (this.keepPolling) {
                    try {
                        const messages = await this.getMessages({ skipConversion: true });
                        for (const message of messages.reverse()) {
                            if (this.disconnected) {
                                return;
                            }
                            if (!this.keepPolling) {
                                break;
                            }
                            try {
                                const { id, editedOn, createdOn } = message as ChatMessage;
                                const customerMessageCondition = isCustomer(message as ChatMessage);
                                let customerVersion: string | undefined;
                                if (customerMessageCondition) {
                                    if (editedOn == null) {
                                        continue;
                                    }
                                    customerVersion = getNewCustomerVersion(message as ChatMessage);
                                    if (customerVersion === undefined) {
                                        continue;
                                    }
                                }

                                // Filter out duplicate messages
                                if (customerMessageCondition || !postedMessages.has(id)) {
                                    const printableMessage = customerMessageCondition
                                        ? { id, bot: false, card: false, content: "", created: createdOn }
                                        : MessagePrinterFactory.printifyMessage(message, PrinterType.Polling);
                                    this.logger?.recordIndividualEvent(TelemetryEvent.MessageReceived, MessageSource.Polling, printableMessage);
                                    onNewMessageCallback(message);
                                    if (customerVersion !== undefined) {
                                        customerMessageUpdates.markDelivered(id, customerVersion);
                                    }
                                    postedMessages.set(id, { polledVersion: getMessageVersion(message) });
                                }
                            } catch (error) {
                                // Surface message-processing failures instead of
                                // swallowing them. Keep iterating so a single bad
                                // message does not stop the rest of the batch.
                                //
                                // Record only the error type (error.name), never the
                                // error message/object/stack or any service response.
                                // error.message can embed customer/conversation data
                                // (e.g. a consumer callback or the ACS SDK may include
                                // message content or identifiers), so we deliberately
                                // exclude it from both telemetry and the console.
                                const errorName = (error as Error)?.name ?? 'Error';
                                const errorMessage = `[ACSClient][registerOnNewMessage] Error occurred while processing messages: ${errorName}`;

                                this.logger?.failScenario(ACSClientEvent.MessageProcessingError, {
                                    ExceptionDetails: errorMessage
                                });

                                // Always emit a console warning so consumers without
                                // access to telemetry still know a message failed to
                                // process. The message is static apart from the safe
                                // error type, so no error content can leak.
                                console.warn(errorMessage);
                            }

                        }
                    } catch {
                        // Ignore polling failures
                    }
                }

                if (this.disconnected) {
                    return;
                }
                const defaultInterval = optionalParams.pollingInterval || 10000;
                const delay = delayGenerator.next();
                this.pollingTimer = setTimeout(() => {
                    pollForMessages(delayGenerator);
                }, delay.done === true ? defaultInterval : delay.value);
            };

            await this.startPolling();
            if (this.disconnected) {
                this.logger?.completeScenario(ACSClientEvent.RegisterOnNewMessage);
                return;
            }

            const listener = (event: ChatMessageReceivedEvent | ChatMessageEditedEvent, isEditEvent = false) => {
                if (this.disconnected) {
                    return;
                }
                const { id } = event;
                const customerMessageCondition = isCustomer(event);
                const isChatMessageEditedEvent = Object.keys(event).includes("editedOn");

                let customerVersion: string | undefined;
                if (customerMessageCondition) {
                    if (!isEditEvent || event.threadId !== this.sessionInfo?.threadId) {
                        return;
                    }
                    customerVersion = getNewCustomerVersion(event);
                    if (customerVersion === undefined) {
                        return;
                    }
                }

                if (initialPollPending) {
                    // Observe customer versions above before buffering so stale history cannot win.
                    pendingRealtimeMessages.push({ event, isEditEvent });
                    return;
                }

                // Route streaming finals that arrive on chatMessageReceived to the streaming callback.
                // ACS may deliver the final streaming message as event 200 (chatMessageReceived) instead
                // of event 251 (streamingChatMessageChunkReceived). Detect this by checking streamingMetadata.
                const streamingType = (event as ChatMessageReceivedEvent).streamingMetadata?.streamingMessageType;
                if (streamingType === 'final' && this.streamingMessageCallback) {
                    try {
                        const streamingMessage = createOmnichannelStreamingMessage(event as unknown as StreamingChatMessageChunkReceivedEvent, {
                            liveChatVersion: LiveChatVersion.V2,
                            eventName: 'streamingChatMessageChunkReceived',
                            sequenceCounters: this.streamSequenceCounters,
                            finalizedMessageIds: this.finalizedMessageIds,
                            logger: this.logger,
                        });
                        if (streamingMessage) {
                            this.streamingMessageCallback(streamingMessage);
                            this.logger?.recordIndividualEvent(
                                TelemetryEvent.StreamingMessageReceived,
                                MessageSource.WebSocketStreaming,
                                MessagePrinterFactory.printifyMessage(event, PrinterType.Streaming)
                            );
                        }
                    } catch (err) {
                        this.logger?.recordIndividualEvent(
                            TelemetryEvent.StreamingHandlerThrew,
                            MessageSource.WebSocketStreaming,
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            { messageId: event.id, error: `${err}`, source: 'chatMessageReceivedFinalRouting' } as any
                        );
                    }
                } else if (streamingType && streamingType !== 'final') {
                    // Unexpected: chatMessageReceived should only carry 'final' streaming metadata.
                    // Log for observability but still deliver to onNewMessage below.
                    this.logger?.recordIndividualEvent(
                        TelemetryEvent.StreamingUnexpectedTypeOnNewMessage,
                        MessageSource.WebSocketStreaming,
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        { messageId: event.id, streamingType } as any
                    );
                }

                // ACS can repeat a chunk final as a received message carrying editedOn, not an edit.
                const receivedFinal = streamingType === "final" && !isEditEvent;
                const previous = postedMessages.get(id);
                const duplicateFinal = receivedFinal && (previous?.final ||
                    (previous?.polledVersion !== undefined && previous.polledVersion === getMessageVersion(event)));
                if (!customerMessageCondition && previous && (!isChatMessageEditedEvent || duplicateFinal)) {
                    return;
                }
                // Always deliver to onNewMessage for backward compatibility
                onNewMessageCallback(event);
                if (customerVersion !== undefined) {
                    customerMessageUpdates.markDelivered(id, customerVersion);
                }
                postedMessages.set(id, receivedFinal ? { ...previous, final: true } : previous ?? {});
                const printableMessage = customerMessageCondition
                    ? { id, bot: false, card: false, content: "", created: event.createdOn }
                    : MessagePrinterFactory.printifyMessage(event, PrinterType.WebSocket);
                this.logger?.recordIndividualEvent(TelemetryEvent.MessageReceived, MessageSource.WebSocket, printableMessage);
            }

            const editListener = (event: ChatMessageEditedEvent): void => listener(event, true);
            this.chatClient?.on("chatMessageReceived", listener);
            this.chatClient?.on("chatMessageEdited", editListener);
            this.trackListener("chatMessageReceived", listener);
            this.trackListener("chatMessageEdited", editListener);
            // Subscribe before the first poll so edits racing with history retrieval are not lost.
            if (optionalParams.disablePolling === false) {
                const delayGenerator = nextDelay();
                await pollForMessages(delayGenerator);
            }
            initialPollPending = false;
            for (const { event, isEditEvent } of pendingRealtimeMessages) {
                if (this.disconnected) {
                    break;
                }
                const polledVersion = postedMessages.get(event.id)?.polledVersion;
                const eventVersion = getMessageVersion(event);
                if (isEditEvent && polledVersion !== undefined && eventVersion !== undefined
                    && !isNewerMessageVersion(eventVersion, polledVersion)) {
                    continue;
                }
                try {
                    listener(event, isEditEvent);
                } catch {
                    this.logger?.failScenario(ACSClientEvent.MessageProcessingError, {
                        ExceptionDetails: "BufferedMessageProcessingFailure"
                    });
                    console.warn("[ACSClient][registerOnNewMessage] Error processing a buffered message");
                }
            }
            pendingRealtimeMessages.length = 0;
            this.logger?.completeScenario(ACSClientEvent.RegisterOnNewMessage);
        } catch (error) {
            const exceptionDetails = {
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.RegisterOnNewMessage, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error(ACSClientEvent.RegisterOnNewMessage);
        }
    }

    public async registerOnStreamingMessage(
        onStreamingMessageCallback: (message: OmnichannelStreamingMessage) => void,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        optionalParams: OnStreamingMessageOptionalParams = {}
    ): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.RegisterOnStreamingMessage);

        // Guard against duplicate registration — remove previous listeners before adding new ones.
        // This prevents listener leaks if the consumer calls onStreamingMessage() multiple times.
        if (this.streamingMessageCallback) {
            this.logger?.recordIndividualEvent(
                TelemetryEvent.StreamingRegistrationReplaced,
                MessageSource.WebSocketStreaming,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                { reason: 'registerOnStreamingMessage called while already registered' } as any
            );
            const existingStartListeners = this.eventListeners['streamingChatMessageStarted'] ?? [];
            const existingChunkListeners = this.eventListeners['streamingChatMessageChunkReceived'] ?? [];
            for (const listener of existingStartListeners) {
                this.chatClient?.off('streamingChatMessageStarted' as any, listener as any); // eslint-disable-line @typescript-eslint/no-explicit-any
            }
            for (const listener of existingChunkListeners) {
                this.chatClient?.off('streamingChatMessageChunkReceived' as any, listener as any); // eslint-disable-line @typescript-eslint/no-explicit-any
            }
            this.eventListeners['streamingChatMessageStarted'] = [];
            this.eventListeners['streamingChatMessageChunkReceived'] = [];
        }

        // Store reference so chatMessageReceived listener can route streaming finals
        this.streamingMessageCallback = onStreamingMessageCallback;

        try {
            const invokeWithIsolation = (event: { id: string }, message: OmnichannelStreamingMessage) => {
                const result = onStreamingMessageCallback(message) as unknown;
                if (result && typeof (result as Promise<unknown>).catch === 'function') {
                    (result as Promise<unknown>).catch((rejected: unknown) => {
                        this.logger?.recordIndividualEvent(
                            TelemetryEvent.StreamingHandlerAsyncRejected,
                            MessageSource.WebSocketStreaming,
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            { messageId: event.id, error: `${rejected}` } as any
                        );
                    });
                }
            };

            const onStart = (event: StreamingChatMessageStartEvent) => {
                try {
                    const message = createOmnichannelStreamingMessage(event, {
                        liveChatVersion: LiveChatVersion.V2,
                        eventName: 'streamingChatMessageStarted',
                        sequenceCounters: this.streamSequenceCounters,
                        finalizedMessageIds: this.finalizedMessageIds,
                        logger: this.logger,
                    });
                    if (message === undefined) {
                        return;
                    }
                    this.logger?.recordIndividualEvent(
                        TelemetryEvent.StreamingMessageReceived,
                        MessageSource.WebSocketStreaming,
                        MessagePrinterFactory.printifyMessage(event, PrinterType.Streaming)
                    );
                    invokeWithIsolation(event, message);
                } catch (err) {
                    this.logger?.recordIndividualEvent(
                        TelemetryEvent.StreamingHandlerThrew,
                        MessageSource.WebSocketStreaming,
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        { messageId: event.id, error: `${err}` } as any
                    );
                }
            };

            const onChunk = (event: StreamingChatMessageChunkReceivedEvent) => {
                try {
                    const message = createOmnichannelStreamingMessage(event, {
                        liveChatVersion: LiveChatVersion.V2,
                        eventName: 'streamingChatMessageChunkReceived',
                        sequenceCounters: this.streamSequenceCounters,
                        finalizedMessageIds: this.finalizedMessageIds,
                        logger: this.logger,
                    });
                    if (message === undefined) {
                        return;
                    }
                    this.logger?.recordIndividualEvent(
                        TelemetryEvent.StreamingMessageReceived,
                        MessageSource.WebSocketStreaming,
                        MessagePrinterFactory.printifyMessage(event, PrinterType.Streaming)
                    );
                    invokeWithIsolation(event, message);

                    // Backwards-compat fire-through: when a streaming message reaches
                    // "final", also deliver it to chatMessageReceived listeners so
                    // consumers using only onNewMessage still see the complete message.
                    if (message.streamingMetadata.streamingMessageType === 'final') {
                        const newMessageListeners = this.eventListeners['chatMessageReceived'] ?? [];
                        for (const listener of newMessageListeners) {
                            try {
                                listener(event);
                            } catch (err) {
                                this.logger?.recordIndividualEvent(
                                    TelemetryEvent.StreamingHandlerThrew,
                                    MessageSource.WebSocketStreaming,
                                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                    { messageId: event.id, error: `${err}`, source: 'newMessageFireThrough' } as any
                                );
                            }
                        }
                    }
                } catch (err) {
                    this.logger?.recordIndividualEvent(
                        TelemetryEvent.StreamingHandlerThrew,
                        MessageSource.WebSocketStreaming,
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        { messageId: event.id, error: `${err}` } as any
                    );
                }
            };

            this.chatClient?.on('streamingChatMessageStarted', onStart);
            this.chatClient?.on('streamingChatMessageChunkReceived', onChunk);
            this.trackListener('streamingChatMessageStarted', onStart);
            this.trackListener('streamingChatMessageChunkReceived', onChunk);

            this.logger?.completeScenario(ACSClientEvent.RegisterOnStreamingMessage);
        } catch (error) {
            const exceptionDetails = { errorObject: `${error}` };
            this.logger?.failScenario(ACSClientEvent.RegisterOnStreamingMessage, {
                ExceptionDetails: JSON.stringify(exceptionDetails),
            });

            throw new Error(`${ACSClientEvent.RegisterOnStreamingMessage}: ${error}`);
        }
    }

    public async registerOnThreadUpdate(onThreadUpdateCallback: CallableFunction): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.RegisterOnThreadUpdate);

        try {
            const listener = (event: ParticipantsRemovedEvent) => {
                onThreadUpdateCallback(event);
            };

            this.chatClient?.on("participantsRemoved", listener);
            this.trackListener("participantsRemoved", listener);
            this.logger?.completeScenario(ACSClientEvent.RegisterOnThreadUpdate);
        } catch (error) {
            this.logger?.failScenario(ACSClientEvent.RegisterOnThreadUpdate);
        }
    }

    public async onTypingEvent(onTypingEventCallback: CallableFunction): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.OnTypingEvent);

        try {
            const listener = (event: TypingIndicatorReceivedEvent) => {
                const { sender, recipient } = event;

                // Ignore participant's own typing events
                if ((sender as any).communicationUserId === (recipient as any).communicationUserId) { // eslint-disable-line @typescript-eslint/no-explicit-any
                    return;
                }

                onTypingEventCallback(event);
            }

            this.chatClient?.on("typingIndicatorReceived", listener);
            this.trackListener("typingIndicatorReceived", listener);
            this.logger?.completeScenario(ACSClientEvent.OnTypingEvent);
        } catch (error) {
            this.logger?.failScenario(ACSClientEvent.OnTypingEvent);
        }
    }

    public async sendMessage(message: ChatSDKMessage, thread = this.chatThreadClient, timeoutMs?: number): Promise<OmnichannelMessage> {
        this.logger?.startScenario(ACSClientEvent.SendMessage);

        if (!message.metadata) {
            message.metadata = {};
        }

        const sendMessageRequest = {
            content: message.content,
        }

        const sendMessageOptions = {
            senderDisplayName: ACSParticipantDisplayName.Customer,
            metadata: {
                deliveryMode: DeliveryMode.Bridged,
                tags: defaultMessageTags.join(','),
                ...message.metadata
            }
        }

        const timeout = { code: "AttachmentSendTimeout" };
        let controller: AbortController | undefined;
        try {
            if (timeoutMs) {
                // A send waiting on credentials must remain cancellable until the deadline.
                if (!thread || typeof AbortController !== "function") {
                    throw Object.assign(new Error("Attachment send unavailable"), { code: "AttachmentSendUnavailable" });
                }
                controller = new AbortController();
            }
            const send = thread?.sendMessage(sendMessageRequest, controller ? { ...sendMessageOptions, abortSignal: controller.signal } : sendMessageOptions);
            const response = timeoutMs && send ? await withTimeout(send, timeoutMs, timeout) : await send;
            if (timeoutMs && (typeof response?.id !== "string" || !response.id.trim())) {
                throw Object.assign(new Error("Missing attachment message ID"), { code: "AttachmentSendUnconfirmed" });
            }
            this.logger?.completeScenario(ACSClientEvent.SendMessage);

            if (response?.id) {
                const chatMessage = {
                    id: response?.id,
                    content: message.content,
                    sender: { communicationUserId: this.sessionInfo?.id as string },
                    displayName: sendMessageOptions.senderDisplayName,
                    metadata: {
                        tags: defaultMessageTags.join(',')
                    },
                    createdOn: new Date(parseInt(response?.id)) || response?.id
                };

                return createOmnichannelMessage(chatMessage as any, { // eslint-disable-line @typescript-eslint/no-explicit-any
                    liveChatVersion: LiveChatVersion.V2
                });
            }
        } catch (error) {
            // Abort only after the timeout wins, so a synchronous AbortError cannot mask ambiguous delivery.
            if (error === timeout) controller?.abort();
            const diagnostics = getSendErrorDiagnostics(error);
            const exceptionDetails = {
                response: 'SendMessageFailed'
            };

            this.logger?.failScenario(ACSClientEvent.SendMessage, {
                HttpStatus: String(diagnostics.httpResponseStatusCode ?? "None"),
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw error;
        }

        return {} as OmnichannelMessage;
    }

    public async sendTyping(): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.SendTyping);

        try {
            await this.chatThreadClient?.sendTypingNotification();
            this.logger?.completeScenario(ACSClientEvent.SendTyping);
        } catch (error) {
            const exceptionDetails = {
                response: 'SendTypingFailed',
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.SendTyping, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error('SendTypingFailed');
        }
    }

    public async sendReadReceipt(messageId: string): Promise<void> {
        this.logger?.startScenario(ACSClientEvent.SendReadReceipt);

        try {
            await this.chatThreadClient?.sendReadReceipt({ chatMessageId: messageId });
            this.logger?.completeScenario(ACSClientEvent.SendReadReceipt);
        } catch (error) {
            const exceptionDetails = {
                response: 'SendReadReceiptFailed',
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.SendReadReceipt, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error('SendReadReceiptFailed');
        }
    }

    public async sendFileMessage(): Promise<void> {
        return undefined;
    }

    public async sendFileData(): Promise<void> {
        return undefined;
    }

    public async uploadFile(): Promise<void> {
        return undefined;
    }

    public async downloadFile(): Promise<void> {
        return undefined;
    }

    public async withUploadCredential<T>(upload: (owner?: UploadOwner, thread?: ChatThreadClient) => Promise<T>,
        { disableTransportRetries = false } = {}): Promise<T> {
        if (this.disconnected) throw new Error("Chat credential disposed");
        this.pendingUploads++;
        let frozen: AzureCommunicationTokenCredential | undefined;
        try {
            const owner = this.config?.captureUpload?.();
            const recovery = this.config?.unauthorizedRecovery;
            if (!owner || !this.config || !this.sessionInfo) return await upload(owner);
            const isolateCredential = this.config.tokenRefresher || owner.hasExplicitSignIn;
            if (!isolateCredential && !disableTransportRetries) return await upload(owner);

            // Give each upload its own bearer cache. A later sign-in must not replace the
            // credential between AMS acceptance and the final ACS request (including retries).
            const credential: CommunicationTokenCredential = !isolateCredential ? this.tokenCredential : {
                getToken: async options => {
                    if (recovery && owner.sameSignIn()) {
                        const token = await this.tokenCredential.getToken(options);
                        if (owner.sameSignIn()) return token;
                    }
                    frozen ??= new AzureCommunicationTokenCredential(owner.token().token);
                    return frozen.getToken(options);
                },
                dispose: () => frozen?.dispose()
            };
            // A lost response can follow a committed POST. Keep explicit 401 recovery separate
            // from transport retries without changing the shared thread or Web Chat behavior.
            const additionalPolicies = recovery && this.tokenCredential instanceof ChatTokenUnauthorizedRecoveryCredential
                ? [createChatTokenUnauthorizedRecoveryPolicy(recovery, this.tokenCredential, owner.sameSignIn)] : undefined;
            const thread = new ChatThreadClient(this.config.environmentUrl, this.sessionInfo.threadId, credential, {
                additionalPolicies, retryOptions: disableTransportRetries ? { maxRetries: 0 } : undefined
            });
            return await upload(owner, thread);
        } finally {
            if (frozen) void releaseResources(frozen, null, this.logger);
            this.pendingUploads--;
            if (this.disconnected && !this.pendingUploads) {
                void releaseResources(this.tokenCredential, null, this.logger);
            }
        }
    }

    public async disconnect(): Promise<void> {
        if (this.disconnected) return;
        this.logger?.startScenario(ACSClientEvent.Disconnect);
        this.disconnected = true;
        // Stop signaling now. An accepted upload still needs its original credential for the final ACS message.
        if (this.tokenCredential instanceof ChatTokenUnauthorizedRecoveryCredential) this.tokenCredential.stopRecovery();
        void releaseResources(this.pendingUploads ? null : this.tokenCredential, this.chatClient, this.logger);

        try {
            for (const [event, listeners] of Object.entries(this.eventListeners)) {
                listeners.forEach(listener => {
                    this.chatClient.off(event as any, listener as any);  // eslint-disable-line @typescript-eslint/no-explicit-any
                });
            }
            this.eventListeners = {};

            await this.stopPolling();
            if (this.pollingTimer) {
                clearTimeout(this.pollingTimer as number);
            }

            // Clear streaming state to prevent memory leaks across sessions
            this.streamSequenceCounters.clear();
            this.finalizedMessageIds.clear();
            this.streamingMessageCallback = null;

            this.logger?.completeScenario(ACSClientEvent.Disconnect);
        } catch {
            this.logger?.failScenario(ACSClientEvent.Disconnect);
        }
    }

    private async createParticipantsMapping() {
        const participants = await this.getParticipants();
        const participantsMapping = {};
        for (const participant of participants) {
            const { id } = participant;

            if (!Object.keys(participantsMapping).includes((id as CommunicationUserIdentifier).communicationUserId)) {
                Object.assign(participantsMapping, { [(id as CommunicationUserIdentifier).communicationUserId]: participant });
            }
        }

        return participantsMapping;
    }

    private trackListener(event: string, listener: CallableFunction) {
        if (!(event in this.eventListeners)) {
            this.eventListeners[event] = [];
        }

        this.eventListeners[event].push(listener);
    }

    public addListener(event: string, listener: CallableFunction): void {
        this.chatClient?.on(event as any, listener as any);  // eslint-disable-line @typescript-eslint/no-explicit-any
        this.trackListener(event, listener);
    }

    public removeListener(event: string, listener: CallableFunction): void {
        // Remove from tracked listeners
        if (event in this.eventListeners) {
            const index = this.eventListeners[event].indexOf(listener);
            if (index > -1) {
                this.eventListeners[event].splice(index, 1);
            }
        }

        // Unregister from ACS SDK
        try {
            this.chatClient?.off(event as any, listener as any);  // eslint-disable-line @typescript-eslint/no-explicit-any
        } catch (error) {
            // Silently ignore unregister failures
        }
    }
}

class ACSClient {
    private config?: ACSClientConfig;
    private logger: ACSClientLogger | null = null;
    private tokenCredential: CommunicationTokenCredential | null = null;
    private chatClient: ChatClient | null = null;
    private resetFailedRealtimeStart = false;

    public constructor(logger: ACSClientLogger | null = null) {
        this.logger = logger;
    }

    public async initialize(acsClientConfig: ACSClientConfig): Promise<void> {
        this.config = acsClientConfig;
        this.logger?.startScenario(ACSClientEvent.InitializeACSClient);

        const recovery = acsClientConfig.unauthorizedRecovery;
        let credential: ChatTokenUnauthorizedRecoveryCredential | undefined;
        const tokenRefresher = async () => {
            if (acsClientConfig.tokenRefresher) {
                const signIn = recovery?.signIn;
                try {
                    const token = await acsClientConfig.tokenRefresher();
                    // A retired conversation can still have accepted uploads. Never republish a prior sign-in's fallback.
                    if (recovery?.getCurrentToken && (credential?.isRecoveryStopped || signIn !== recovery.signIn)) {
                        const current = recovery.getCurrentToken();
                        if (credential?.isRecoveryStopped || token !== current) return current;
                    }
                    if (token) {
                        recovery?.observeToken(token);
                        return token;
                    }
                } catch {
                    // Fall back to the original token, which is the behavior without a refresher
                }
            }

            return acsClientConfig.token;
        };

        try {
            // Non-empty undecodable tokens are treated as opaque, so construction does not validate token format.
            this.tokenCredential = new AzureCommunicationTokenCredential({
                token: acsClientConfig.token,
                tokenRefresher, // Called when the credential needs a refreshed token.
                refreshProactively: true // Refresh the token before it expires.
            });
        } catch (error) {
            const exceptionDetails = {
                response: 'CreateTokenCredentialFailure',
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.InitializeACSClient, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error( JSON.stringify(exceptionDetails));
        }

        try {
            this.resetFailedRealtimeStart = !!recovery;
            credential = recovery ? new ChatTokenUnauthorizedRecoveryCredential(this.tokenCredential, recovery) : undefined;
            if (credential) this.tokenCredential = credential;
            const additionalPolicies = recovery ? [createChatTokenUnauthorizedRecoveryPolicy(recovery, credential)] : undefined;
            const recoveryOptions = recovery ? {
                additionalPolicies,
                // Internal option in @azure/communication-chat 1.6.0-beta.7, not public ChatClientOptions.
                // Keep its forwarding covered by the real ChatClient browser-build test when updating the pin.
                signalingClientOptions: {
                    additionalPolicies
                }
            } : undefined;
            this.chatClient = recovery
                ? new ChatClient(acsClientConfig.environmentUrl, this.tokenCredential, recoveryOptions)
                : new ChatClient(acsClientConfig.environmentUrl, this.tokenCredential);
        } catch (error) {
            void releaseResources(this.tokenCredential, null, this.logger);
            const exceptionDetails = {
                response: 'CreateChatClientFailure',
                errorObject: `${error}`
            };

            this.logger?.failScenario(ACSClientEvent.InitializeACSClient, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new Error(JSON.stringify(exceptionDetails));
        }

        this.logger?.completeScenario(ACSClientEvent.InitializeACSClient);
    }

    public async joinConversation(sessionInfo: ACSSessionInfo): Promise<ACSConversation> {
        const conversation = new ACSConversation(this.tokenCredential as CommunicationTokenCredential, this.chatClient as ChatClient, this.logger, this.resetFailedRealtimeStart, this.config);
        await conversation.initialize(sessionInfo);
        return conversation;
    }

    public getChatClient(): ChatClient | null {
        return this.chatClient;
    }

    /** Release the resources of an unsuccessful join that the SDK will not retry. */
    public discardFailedJoin(): void {
        // Recovery already stops notifications when signaling fails to start.
        void releaseResources(this.tokenCredential, this.resetFailedRealtimeStart ? null : this.chatClient, this.logger);
    }
}

export default ACSClient;
