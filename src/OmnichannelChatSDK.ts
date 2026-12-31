
import { ACSAdapterLogger, ACSClientLogger, AMSClientLogger, CallingSDKLogger, IC3ClientLogger, OCSDKLogger, createACSAdapterLogger, createACSClientLogger, createAMSClientLogger, createCallingSDKLogger, createIC3ClientLogger, createOCSDKLogger } from "./utils/loggers";
import ACSClient, { ACSConversation } from "./core/messaging/ACSClient";
import { AmsClient, ChatWidgetLanguage, DataMaskingInfo, LiveWSAndLiveChatEngJoin, VoiceVideoCallingOptionalParams } from "./types/config";
import { ChatAdapter, GetAgentAvailabilityResponse, GetCurrentLiveChatContextResponse, GetLiveChatTranscriptResponse, GetMessagesResponse, GetPersistentChatHistoryResponse, GetPreChatSurveyResponse, GetVoiceVideoCallingResponse, MaskingRule, MaskingRules, UploadFileAttachmentResponse } from "./types/response";
import type { GetUnreadMessageCountResponse } from "./types/response";
import { ChatClient, ChatMessage } from "@azure/communication-chat";
import type { ChatThreadClient } from "@azure/communication-chat";
import { ChatMessageEditedEvent, ChatMessageReceivedEvent, ParticipantsRemovedEvent } from '@azure/communication-signaling';
import { ChatSDKError, ChatSDKErrorName } from "./core/ChatSDKError";
import { MessagePrinterFactory, PrinterType } from "./utils/printers/MessagePrinterFactory";
import { SDKProvider as OCSDKProvider, uuidv4 } from "@microsoft/ocsdk";
import { createACSAdapter, createDirectLine, createIC3Adapter } from "./utils/chatAdapterCreators";
import { createCoreServicesOrgUrl, getCoreServicesGeoName, isCoreServicesOrgUrl, unqOrgUrlPattern } from "./utils/CoreServicesUtils";
import { defaultLocaleId, getLocaleStringFromId, getRegionalLocaleStringFromId } from "./utils/locale";
import exceptionThrowers, { throwAMSLoadFailure } from "./utils/exceptionThrowers";
import { classifyNetworkError } from "./utils/errorClassifier";
import { getMessageRole, getRuntimeId, isClientIdNotFoundErrorMessage, isCustomerMessage } from "./utils/utilities";
import { getMessageVersion, isMessageEdited, MessageUpdateTracker } from "./utils/messageUpdates";
import { loadScript, removeElementById } from "./utils/WebUtils";
import { getTrustedCallingOrigin, isTrustedOrgUrl } from "./utils/trustedHosts";
import { retrieveRegionBasedUrl, shouldUseFramedMode } from "./utils/AMSClientUtils";
import validateSDKConfig, { defaultChatSDKConfig } from "./validators/SDKConfigValidators";

import ACSParticipantDisplayName from "./core/messaging/ACSParticipantDisplayName";
import ACSRegisterOnNewMessageOptionalParams from "./core/messaging/ACSRegisterOnNewMessageOptionalParams";
import { AMSClientLoadStates } from "./utils/AMSClientLoadStates";
import type AMSViewStatusResponse from "@microsoft/omnichannel-amsclient/lib/AMSViewStatusResponse";
import AttachmentOperations, { attachmentRequestTimeoutMs } from "./utils/AttachmentOperations";
import AMSFileManager, { AMSViewScanStatus } from "./external/ACSAdapter/AMSFileManager";
import AriaTelemetry from "./telemetry/AriaTelemetry";
import AuthSettings from "./core/AuthSettings";
import CallingOptionsOptionSetNumber from "./core/CallingOptionsOptionSetNumber";
import ChatAdapterOptionalParams from "./core/messaging/ChatAdapterOptionalParams";
import ChatAdapterProtocols from "./core/messaging/ChatAdapterProtocols";
import ChatConfig from "./core/ChatConfig";
import ChatReconnectContext from "./core/ChatReconnectContext";
import ChatReconnectOptionalParams from "./core/ChatReconnectOptionalParams";
import ChatSDKConfig from "./core/ChatSDKConfig";
import ChatSDKExceptionDetails from "./core/ChatSDKExceptionDetails";
import ChatSDKMessage from "./core/messaging/ChatSDKMessage";
import ChatTranscriptBody from "./core/ChatTranscriptBody";
import ConversationMode from "./core/ConversationMode";
import DebugOptionalParams from "./core/DebugOptionalParams";
import DeliveryMode from "@microsoft/omnichannel-ic3core/lib/model/DeliveryMode";
import EmailLiveChatTranscriptOptionaParams from "./core/EmailLiveChatTranscriptOptionalParams";
import EndChatOptionalParams from "./core/EndChatOptionalParams";
import FetchChatTokenResponse from "@microsoft/ocsdk/lib/Model/FetchChatTokenResponse";
import FileMetadata from "@microsoft/omnichannel-amsclient/lib/FileMetadata";
import { FileScanFailureReason } from "./core/FileAttachmentDownload";
import type { DownloadFileAttachmentOptions, FileAttachmentDownloadError, FileScanFailureReasonValue } from "./core/FileAttachmentDownload";
import FileSharingProtocolType from "@microsoft/omnichannel-ic3core/lib/model/FileSharingProtocolType";
import FramedClient from "@microsoft/omnichannel-amsclient/lib/FramedClient";
import FramedlessClient from "@microsoft/omnichannel-amsclient/lib/FramedlessClient";
import GetAgentAvailabilityOptionalParams from "./core/GetAgentAvailabilityOptionalParams";
import GetChatTokenOptionalParams from "./core/GetChatTokenOptionalParams";
import GetConversationDetailsOptionalParams from "./core/GetConversationDetailsOptionalParams";
import GetLiveChatConfigOptionalParams, { InternalPrefetchedConfigParams } from "./core/GetLiveChatConfigOptionalParams";
import GetLiveChatTranscriptOptionalParams from "./core/GetLiveChatTranscriptOptionalParams";
import GetPersistentChatHistoryOptionalParams from "./core/GetPersistentChatHistoryOptionalParams";
import HostType from "@microsoft/omnichannel-ic3core/lib/interfaces/HostType";
import { SDKProvider as IC3SDKProvider } from '@microsoft/omnichannel-ic3core';
import IChatToken from "./external/IC3Adapter/IChatToken";
import IConversation from "@microsoft/omnichannel-ic3core/lib/model/IConversation";
import IEmailTranscriptOptionalParams from "@microsoft/ocsdk/lib/Interfaces/IEmailTranscriptOptionalParams";
import IFileInfo from "@microsoft/omnichannel-ic3core/lib/interfaces/IFileInfo";
import IFileMetadata from "@microsoft/omnichannel-ic3core/lib/model/IFileMetadata";
import IGetChatTokenOptionalParams from "@microsoft/ocsdk/lib/Interfaces/IGetChatTokenOptionalParams";
import IGetChatTranscriptsOptionalParams from "@microsoft/ocsdk/lib/Interfaces/IGetChatTranscriptsOptionalParams";
import IGetLWIDetailsOptionalParams from "@microsoft/ocsdk/lib/Interfaces/IGetLWIDetailsOptionalParams";
import IGetQueueAvailabilityOptionalParams from "@microsoft/ocsdk/lib/Interfaces/IGetQueueAvailabilityOptionalParams";
import IInitializationInfo from "@microsoft/omnichannel-ic3core/lib/model/IInitializationInfo";
import IMessage from "@microsoft/omnichannel-ic3core/lib/model/IMessage";
import IOmnichannelConfiguration from "@microsoft/ocsdk/lib/Interfaces/IOmnichannelConfiguration";
import type OCSDK from "@microsoft/ocsdk/lib/SDK";
import IRawMessage from "@microsoft/omnichannel-ic3core/lib/model/IRawMessage";
import IRawThread from "@microsoft/omnichannel-ic3core/lib/interfaces/IRawThread";
import IReconnectableChatsParams from "@microsoft/ocsdk/lib/Interfaces/IReconnectableChatsParams";
import IRegionGtms from "@microsoft/omnichannel-ic3core/lib/model/IRegionGtms";
import ISDKConfiguration from "@microsoft/ocsdk/lib/Interfaces/ISDKConfiguration";
import ISessionCloseOptionalParams from "@microsoft/ocsdk/lib/Interfaces/ISessionCloseOptionalParams";
import ISessionInitOptionalParams from "@microsoft/ocsdk/lib/Interfaces/ISessionInitOptionalParams";
import InitializeOptionalParams from "./core/InitializeOptionalParams";
import LiveChatContext from "./core/LiveChatContext";
import LiveChatVersion from "./core/LiveChatVersion";
import LiveWorkItemDetails from "./core/LiveWorkItemDetails";
import LiveWorkItemState from "./core/LiveWorkItemState";
import MessageContentType from "@microsoft/omnichannel-ic3core/lib/model/MessageContentType";
import { MessageSource } from "./telemetry/MessageSource";
import MessageType from "@microsoft/omnichannel-ic3core/lib/model/MessageType";
import OmnichannelChatToken from "@microsoft/omnichannel-amsclient/lib/OmnichannelChatToken";
import OmnichannelConfig from "./core/OmnichannelConfig";
import OmnichannelErrorCodes from "./core/OmnichannelErrorCodes";
import OmnichannelMessage, { Role } from "./core/messaging/OmnichannelMessage";
import OmnichannelStreamingMessage from "./core/messaging/OmnichannelStreamingMessage";
import OnNewMessageOptionalParams from "./core/messaging/OnNewMessageOptionalParams";
import OnStreamingMessageOptionalParams from "./core/messaging/OnStreamingMessageOptionalParams";
import PersonType from "@microsoft/omnichannel-ic3core/lib/model/PersonType";
import PluggableLogger from "@microsoft/omnichannel-amsclient/lib/PluggableLogger";
import PostChatContext from "./core/PostChatContext";
import ProtocolType from "@microsoft/omnichannel-ic3core/lib/interfaces/ProtocoleType";
import ScenarioMarker from "./telemetry/ScenarioMarker";
import ScenarioType from "./telemetry/ScenarioType";
import SetAuthTokenProviderOptionalParams from "./core/SetAuthTokenProviderOptionalParams";
import StartChatOptionalParams from "./core/StartChatOptionalParams";
import { SurveyProvider } from "./core/SurveyProvider";
import TelemetryEvent from "./telemetry/TelemetryEvent";
import { callingBundleVersion } from "./config/settings";
import createAMSClient from "@microsoft/omnichannel-amsclient";
import createOcSDKConfiguration from "./utils/createOcSDKConfiguration";
import createOmnichannelMessage from "./utils/createOmnichannelMessage";
import createTelemetry from "./utils/createTelemetry";
import createVoiceVideoCalling from "./api/createVoiceVideoCalling";
import { defaultMessageTags } from "./core/messaging/MessageTags";
import exceptionSuppressors from "./utils/exceptionSuppressors";
import { getLocationInfo } from "./utils/location";
import { isCoreServicesOrgUrlDNSError } from "./utils/internalUtils";
import loggerUtils from "./utils/loggerUtils";
import { parseLowerCaseString } from "./utils/parsers";
import { ChatTokenUnauthorizedRecovery, createChatTokenUnauthorizedRecovery, UnauthorizedRecoveryFailureReason, UnauthorizedRecoverySource } from "./utils/chatTokenUnauthorizedRecovery";
import { authenticatedNonRetriableStatusCodes, ChatTokenRenewalStoppedDetails, createChatTokenRefresher, defaultNonRetriableStatusCodes, getChatTokenExpiresOnInMs, RenewedChatToken } from "./utils/chatTokenRenewal";
import type { ChatTokenRefresher, ChatTokenRenewalStopReason } from "./utils/chatTokenRenewal";
import { authTokenRefreshExpired, defaultAuthTokenRefreshMarginInMs, defaultAuthTokenRefreshTimeoutInMs, getAuthTokenRefreshFailureReason, getHttpStatusForTelemetry, getReturnedAuthTokenTelemetry, getSecondsToExpiryBucket, isAuthTokenNearExpiry, isRetryableCloseError, isUnauthorizedError, positiveOrDefault, withTimeout } from "./utils/authTokenPreflight";
import { getSendErrorDiagnostics } from "./utils/sendErrorDiagnostics";
import platform from "./utils/platform";
import retrieveCollectorUri from "./telemetry/retrieveCollectorUri";
import startPolling from "./commands/startPolling";
import stopPolling from "./commands/stopPolling";
import urlResolvers from "./utils/urlResolvers";
import validateOmnichannelConfig from "./validators/OmnichannelConfigValidator";
import validatePrefetchedLiveChatConfig from "./validators/prefetchedConfigValidator";

const maxPendingAgentEndReconcileAttempts = 3;
const dinersMaskingPattern = '(?<![Rr][Ee][Ff])(?<![Pp][Oo][Ll][Ii][Cc][Yy])(?<![Cc][Aa][Ss][Ee])(?<![Ii][Nn][Vv][Oo][Ii][Cc][Ee])(?<![Oo][Rr][Dd][Ee][Rr])(?<![Tt][Ii][Cc][Kk][Ee][Tt])\\d(?=\\d{0,9}(?<=\\b3(?:0[0-5]|6|8|9)\\d{0,9})\\d{4}\\b)';
const phoneMaskingPattern = '\\b(?<!\\+)(?<!\\+\\d\\s)(?<!\\+\\d{2}\\s)(?<!\\+\\d{3}\\s)(?<!\\(0\\)\\s)[1-9]\\d{2}(?:[-\\s.]?\\d{3}){2}\\b';

interface LiveWorkItemDetailsResponse {
    State: LiveWorkItemState;
    ConversationId: string;
    AgentAcceptedOn?: string;
    CanRenderPostChat?: string;
    ParticipantType?: string;
}

interface ChatRestore extends LiveChatContext {
    state: "pending" | "committed" | "failed";
    signIn: number;
    stoppedReason?: ChatTokenRenewalStopReason;
    stagedNonce?: string;
}

class OmnichannelChatSDK {
    private debug: boolean;
    public runtimeId: string;
    public OCSDKProvider: unknown;
    public IC3SDKProvider: unknown;
    public OCClient: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    public IC3Client: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    public ACSClient: ACSClient | null = null;
    public AMSClient: FramedClient | FramedlessClient | null = null;
    public omnichannelConfig: OmnichannelConfig;
    public chatSDKConfig: ChatSDKConfig;
    public isInitialized: boolean;
    public localeId: string;
    public requestId: string;
    public sessionId: string | null = null;

    // Operation queue for serializing chat operations
    private chatOperationInProgress = false;
    private pendingOperations: Array<() => Promise<void>> = [];
    private deferInitialAuth = false;
    private unqServicesOrgUrl: string | null = null;
    private coreServicesOrgUrl: string | null = null;
    private dynamicsLocationCode: string | null = null;
    private chatToken: IChatToken;
    private chatTokenUnauthorizedRecovery: ChatTokenUnauthorizedRecovery | null = null;
    private chatTokenRenewedListeners: Set<() => void> = new Set();
    private chatTokenRenewalStoppedListeners: Set<(details: { reason: ChatTokenRenewalStopReason }) => void> = new Set();
    private liveChatConfig: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    private widgetSnippetBaseUrl = '';
    private liveChatVersion: number;
    private dataMaskingRules: MaskingRules = { rules: [] };
    private authSettings: AuthSettings | null = null;
    private authenticatedUserToken: string | null = null;
    private authTokenRefreshPromise: Promise<string | undefined> | null = null;
    // Agent-end check whose status lookups all failed; settled by a later successful lookup for the same chat
    private pendingAgentEndCheck: { requestId: string; chatId: string | undefined; reconcileAttempts: number; settle: (state: string | undefined) => void } | null = null;
    private pendingAgentEndReconcilePromise: Promise<void> | null = null;
    private deferredAgentEndSession: { chatId: string | undefined; fire: () => void } | null = null;
    private preChatSurvey: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    private conversation: IConversation | ACSConversation | null = null;
    private callingOption: CallingOptionsOptionSetNumber = CallingOptionsOptionSetNumber.NoCalling;
    private readonly telemetry: typeof AriaTelemetry;
    private scenarioMarker: ScenarioMarker;
    private ic3ClientLogger: IC3ClientLogger | null = null;
    private ocSdkLogger: OCSDKLogger | null = null;
    private acsClientLogger: ACSClientLogger | null = null;
    private acsAdapterLogger: ACSAdapterLogger | null = null;
    private callingSdkLogger: CallingSDKLogger | null = null;
    private amsClientLogger: AMSClientLogger | null = null;
    private isPersistentChat = false;
    private isChatReconnect = false;
    private reconnectId: null | string = null;
    // Session key of the most recently ended chat. MRT validates it on transcript calls made after endChat.
    private endedChatSessionKey: { chatId: string; requestId: string; token: string; sessionId: string } | null = null;
    private joinedDownloadToken?: { credential: OmnichannelChatToken; expiresOn?: number };
    private uploadCredential?: { current: IChatToken };
    private downloadExpiryTimer?: ReturnType<typeof setTimeout>;
    private readonly renewalExpiries = new WeakMap<IChatToken, number>();
    private attachmentOperations = new AttachmentOperations();
    private refreshTokenTimer: NodeJS.Timeout | string | number | null = null;
    private ocConfiguration!: ISDKConfiguration;
    private AMSClientLoadCurrentState: AMSClientLoadStates = AMSClientLoadStates.NOT_LOADED;
    private amsClientLoadPromise: Promise<void> | null = null;
    private isMaskingDisabled = false;
    private maskingCharacter = "#";
    private botCSPId: string | null = null;
    private isAMSClientAllowed = false;
    private debugSDK = false;
    private debugAMS = false;
    private debugACS = false;
    private detailedDebugEnabled = false;
    private regexCompiledForDataMasking: RegExp[] = [];
    private maskingRegexFilters = new Map<RegExp, (content: string, match: RegExpExecArray) => boolean>();
    private isEndingChat = false;
    // A release or successful replacement invalidates work from the previous session, even when IDs match.
    private chatSessionGeneration = 0;
    // An explicit sign-in can change the caller without replacing the chat. Provider refreshes do not.
    private signInGeneration = 0;
    private authenticationAttempt = 0;
    private pendingDirectJoin?: ChatRestore;

    constructor(omnichannelConfig: OmnichannelConfig, chatSDKConfig: ChatSDKConfig = defaultChatSDKConfig) {
        this.debug = false;
        this.debugSDK = false;
        this.debugAMS = false;
        this.debugACS = false;
        this.detailedDebugEnabled = false;
        this.runtimeId = getRuntimeId(chatSDKConfig?.telemetry?.runtimeId ?? null);
        this.omnichannelConfig = omnichannelConfig;
        this.chatSDKConfig = {
            ...defaultChatSDKConfig,
            ...chatSDKConfig // overrides
        };
        this.isInitialized = false;
        this.liveChatVersion = LiveChatVersion.V2;
        this.localeId = defaultLocaleId;

        this.requestId = uuidv4();
        this.chatToken = {};
        this.liveChatConfig = {};
        this.authSettings = null;
        this.preChatSurvey = null;
        this.telemetry = createTelemetry(this.debug);
        this.scenarioMarker = this.createScenarioMarker();
        this.ic3ClientLogger = createIC3ClientLogger(this.omnichannelConfig);
        this.ocSdkLogger = createOCSDKLogger(this.omnichannelConfig);
        this.acsClientLogger = createACSClientLogger(this.omnichannelConfig);
        this.acsAdapterLogger = createACSAdapterLogger(this.omnichannelConfig);
        this.callingSdkLogger = createCallingSDKLogger(this.omnichannelConfig);
        this.amsClientLogger = createAMSClientLogger(this.omnichannelConfig);

        loggerUtils.useTelemetry(this.telemetry, this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);

        loggerUtils.setRuntimeId(this.runtimeId, this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);

        validateOmnichannelConfig(omnichannelConfig);
        validateSDKConfig(chatSDKConfig);

        this.chatSDKConfig.telemetry?.disable && this.telemetry?.disable();

        const collectorUri = retrieveCollectorUri(this.omnichannelConfig.orgUrl);

        if (this.chatSDKConfig.telemetry?.ariaCollectorUri) {
            this.telemetry.setCollectorUri(this.chatSDKConfig.telemetry?.ariaCollectorUri);
        } else {
            this.telemetry.setCollectorUri(collectorUri);
        }

        if (this.chatSDKConfig.telemetry?.ariaTelemetryKey) {
            this.telemetry.initialize(this.chatSDKConfig.telemetry.ariaTelemetryKey);
        }

        if (this.chatSDKConfig.dataMasking) {
            this.isMaskingDisabled = this.chatSDKConfig.dataMasking.disable;
            this.maskingCharacter = this.chatSDKConfig.dataMasking.maskingCharacter;
        }

        if (omnichannelConfig.cpsBotId) {
            this.botCSPId = omnichannelConfig.cpsBotId;
        }

        loggerUtils.setRequestId(this.requestId, this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);
    }

    /**
     * Executes an operation with mutual exclusion to prevent race conditions
     * between startChat and endChat operations
     */
    private async executeWithLock<T>(operation: () => Promise<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            const wrappedOperation = async () => {
                try {
                    const result = await operation();
                    resolve(result);
                } catch (error) {
                    reject(error);
                } finally {
                    this.chatOperationInProgress = false;
                    this.processNextOperation();
                }
            };

            if (this.chatOperationInProgress) {
                this.pendingOperations.push(wrappedOperation);
            } else {
                this.chatOperationInProgress = true;
                wrappedOperation();
            }
        });
    }

    /**
     * Processes the next pending operation in the queue
     */
    private processNextOperation(): void {
        if (this.pendingOperations.length > 0) {
            this.chatOperationInProgress = true;
            const nextOperation = this.pendingOperations.shift()!;
            nextOperation();
        }
    }

    /**
     *
     * @param flag Flag to enable/disable debug log telemetry, will be applied to all components
     * @description Set the debug flag to enable/disable debug log telemetry
     */
    /* istanbul ignore next */
    public setDebug(flag: boolean): void {

        this.detailedDebugEnabled = false;
        this.debug = flag;
        this.telemetry?.setDebug(flag);
        this.scenarioMarker.setDebug(flag);

        if (this.AMSClient) {
            this.AMSClient.setDebug(flag);
        }

        loggerUtils.setDebug(flag, this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);
    }

    /**
     * @description Allow to target specific components to enable/disable debug log telemetry, reducing the noise in the logs.
     * @param flagSDK Flag to enable disable SDK debug log telemetry
     * @param flagAcs Flag to enable/disable debugg log telemetry for Acs components (ACSClient and ACSAdapter)
     * @param flagAttachment Flag to enable/disable debug log telemetry for Attachment components)
     */
    /* istanbul ignore next */
    public setDebugDetailed(optionalParams: DebugOptionalParams): void {
        this.detailedDebugEnabled = true;
        this.debug = optionalParams?.flagSDK === true;
        this.debugACS = optionalParams?.flagACS === true
        this.debugAMS = optionalParams?.flagAttachment === true;

        this.telemetry?.setDebug(this.debug);
        this.scenarioMarker.setDebug(this.debug);

        if (this.AMSClient) {
            this.AMSClient.setDebug(this.debugAMS);
        }

        loggerUtils.setDebugDetailed(this.debug, this.debugACS, this.debugAMS, this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger);
    }

    private async getAMSClient(): Promise<AmsClient> {

        //return null to do not break promise creation
        if (this.isAMSClientAllowed === false) {
            return null;
        }

        if (this.AMSClientLoadCurrentState === AMSClientLoadStates.NOT_LOADED && this.liveChatVersion === LiveChatVersion.V1) {
            return null;
        }
        if (this.AMSClientLoadCurrentState !== AMSClientLoadStates.LOADED) {
            const generation = this.chatSessionGeneration;
            try {
                await this.loadAmsClient();
                if (generation !== this.chatSessionGeneration) return null;
            } catch (error) {
                // The loader records the failure. Attachment callers report their own operation-specific errors.
                if (error instanceof ChatSDKError && error.message === ChatSDKErrorName.MessagingClientCreationFailure) {
                    return null;
                }
                throw error;
            }
        }
        return this.AMSClient;
    }

    private async loadInitComponents(): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.InitializeComponents);

        const supportedLiveChatVersions = [LiveChatVersion.V1, LiveChatVersion.V2];
        if (!supportedLiveChatVersions.includes(this.liveChatVersion)) {
            exceptionThrowers.throwUnsupportedLiveChatVersionFailure(new Error(ChatSDKErrorName.UnsupportedLiveChatVersion), this.scenarioMarker, TelemetryEvent.InitializeComponents);
        }
        // we need this version validation, until we remove all v1 code, pending task.
        if (this.liveChatVersion === LiveChatVersion.V2) {
            this.ACSClient = new ACSClient(this.acsClientLogger);
        } else {
            this.IC3Client = await this.getIC3Client();
        }
        this.scenarioMarker.completeScenario(TelemetryEvent.InitializeComponents);
    }

    private evaluateAMSAvailability(): boolean {

        // it will load AMS only if enabled for Customer or Agent support for attachments, based on configuration
        if (this.liveChatConfig?.LiveWSAndLiveChatEngJoin?.msdyn_enablefileattachmentsforcustomers === "true" ||
            this.liveChatConfig?.LiveWSAndLiveChatEngJoin?.msdyn_enablefileattachmentsforagents === "true") {
            if (this.liveChatVersion === LiveChatVersion.V2) {
                //override of this value, since it will be needed to control access to attachment operations
                this.isAMSClientAllowed = true;
                return this.isAMSClientAllowed;
            }
        }
        return this.isAMSClientAllowed;
    }

    private createScenarioMarker(): ScenarioMarker {
        const marker = new ScenarioMarker(this.omnichannelConfig);
        marker.setDebug(this.debug);
        marker.useTelemetry(this.telemetry);
        marker.setRuntimeId(this.runtimeId);
        return marker;
    }

    private loadAmsClient(sequentialMarker?: ScenarioMarker): Promise<void> {
        if (!this.amsClientLoadPromise) {
            const load = this.createAttachmentClient(sequentialMarker).finally(() => {
                if (this.amsClientLoadPromise === load) this.amsClientLoadPromise = null;
            });
            this.amsClientLoadPromise = load;
        } else if (sequentialMarker) {
            // The shared load records its owner's failure, not this caller's InitializeChatSDK.
            return this.amsClientLoadPromise.catch(error => {
                sequentialMarker.failScenario(TelemetryEvent.InitializeChatSDK, {
                    ExceptionDetails: error instanceof ChatSDKError ? JSON.stringify(error.exceptionDetails) : String(error)
                });
                throw error;
            });
        }
        return this.amsClientLoadPromise;
    }

    private isCurrentAttachmentSession(chatId: string | undefined, generation: number): boolean {
        return !this.isEndingChat && generation === this.chatSessionGeneration && chatId === this.chatToken.chatId;
    }

    // A prefetched token or a failed join must not change the last joined chat's AMS credential.
    private rememberDownloadToken(chatToken: IChatToken): void {
        const { chatId, token, amsEndpoint, regionGTMS } = chatToken;
        // ExpiresIn is the original lifetime, not the time remaining at restore or end.
        const issuerExpiry = this.renewalExpiries.get(chatToken);
        const exp = getChatTokenExpiresOnInMs(token);
        const jwtExpiry = exp !== undefined && Number.isFinite(new Date(exp).getTime()) ? exp : undefined;
        const expiresOn = issuerExpiry === undefined ? jwtExpiry : Math.min(issuerExpiry, jwtExpiry ?? issuerExpiry);
        this.joinedDownloadToken = chatId && token ? {
            credential: { chatId, token, amsEndpoint: amsEndpoint || regionGTMS?.ams },
            expiresOn
        } : undefined;
    }

    private clearDownloadToken(): void {
        if (this.downloadExpiryTimer !== undefined) clearTimeout(this.downloadExpiryTimer);
        this.downloadExpiryTimer = undefined;
        this.joinedDownloadToken = undefined;
    }

    private scheduleDownloadExpiry(): void {
        const download = this.joinedDownloadToken;
        if (!download || this.downloadExpiryTimer !== undefined) return;
        const remaining = (download.expiresOn ?? 0) - Date.now();
        if (!Number.isFinite(remaining) || remaining <= 0) {
            this.clearDownloadToken();
            return;
        }
        // Timer delays have a signed 32-bit limit. Recheck absolute time after each wake.
        this.downloadExpiryTimer = setTimeout(() => {
            if (this.joinedDownloadToken !== download) return;
            this.downloadExpiryTimer = undefined;
            this.scheduleDownloadExpiry();
        }, Math.min(Math.ceil(remaining), 2147483647));
        this.downloadExpiryTimer.unref?.();
    }

    private createConfiguredAMSClient() {
        const framedMode = shouldUseFramedMode(this.chatSDKConfig?.internalConfig?.disableAMSWhitelistedUrls !== false);
        const regional = this.chatSDKConfig?.internalConfig?.disableAMSRegionBasedUrl !== true;
        return createAMSClient({
            framedMode,
            multiClient: true,
            debug: this.detailedDebugEnabled ? this.debugAMS : this.debug,
            logger: this.amsClientLogger as PluggableLogger,
            baseUrl: framedMode && regional ? retrieveRegionBasedUrl(this.widgetSnippetBaseUrl) : ''
        });
    }

    private async createAttachmentClient(sequentialMarker?: ScenarioMarker): Promise<void> {
        // Sequential initialization already owns the InitializeChatSDK scenario.
        const scenario = sequentialMarker ? TelemetryEvent.InitializeChatSDK : TelemetryEvent.InitializeMessagingClient;
        const generation = this.chatSessionGeneration;
        const owner = this.attachmentOperations;
        const { chatId } = this.chatToken;
        const retry = this.AMSClientLoadCurrentState === AMSClientLoadStates.ERROR;
        const recoveringForChat = retry && !!chatId;
        // A released chat's recovery can outlive its session and overlap the next load.
        const marker = sequentialMarker ?? (recoveringForChat ? this.createScenarioMarker() : this.scenarioMarker);
        if (!sequentialMarker) marker.startScenario(scenario);
        let client: AmsClient = null;
        try {
            if (this.isAMSClientAllowed) {
                if (retry || this.AMSClientLoadCurrentState === AMSClientLoadStates.NOT_LOADED) {
                    const isCurrentChat = () => this.isCurrentAttachmentSession(chatId, generation);
                    this.AMSClientLoadCurrentState = recoveringForChat ? AMSClientLoadStates.RECOVERING : AMSClientLoadStates.LOADING;
                    this.debug && console.time("ams_creation");
                    client = await this.createConfiguredAMSClient();
                    // Renewal only updates LOADED clients. Catch up before publishing this one.
                    let initializedToken: string | undefined;
                    while (recoveringForChat && isCurrentChat() && this.chatToken.token && this.chatToken.token !== initializedToken) {
                        initializedToken = this.chatToken.token;
                        await client.initialize({ chatToken: this.chatToken as OmnichannelChatToken });
                    }
                    if (owner !== this.attachmentOperations || (recoveringForChat && !isCurrentChat())) {
                        throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
                    }
                    this.AMSClient = client;
                    if (recoveringForChat && this.conversation && this.joinedDownloadToken?.credential.chatId === chatId) {
                        this.rememberDownloadToken(this.chatToken);
                    }
                    this.debug && console.timeEnd("ams_creation");
                    this.AMSClientLoadCurrentState = AMSClientLoadStates.LOADED;
                }
            }

            if (!sequentialMarker) marker.completeScenario(scenario);
        } catch (e) {
            if (client && "dispose" in client) client.dispose();
            if (owner === this.attachmentOperations && (!recoveringForChat || generation === this.chatSessionGeneration)) {
                this.AMSClientLoadCurrentState = AMSClientLoadStates.ERROR;
            }
            exceptionThrowers.throwMessagingClientCreationFailure(e, marker, scenario);
        }
    }

    private createOCClient(useCoreServices: boolean) {
        // OCSDK updates the supplied configuration with defaults and the latest authentication nonce.
        this.ocConfiguration = createOcSDKConfiguration(useCoreServices, this.chatSDKConfig?.ocUserAgent) as ISDKConfiguration;
        return OCSDKProvider.getSDK(this.omnichannelConfig as IOmnichannelConfiguration, this.ocConfiguration, this.ocSdkLogger as OCSDKLogger);
    }

    private async parallelInitialization(optionalParams: InitializeOptionalParams = {}) {
        try {
            this.scenarioMarker.startScenario(TelemetryEvent.InitializeChatSDKParallel);

            if (this.isInitialized) {
                this.scenarioMarker.completeScenario(TelemetryEvent.InitializeChatSDKParallel);
                return this.liveChatConfig;
            }

            this.useCoreServicesOrgUrlIfNotSet();
            await Promise.all([this.loadInitComponents(), this.loadChatConfig(optionalParams)]);
            void this.loadAmsClient().catch(() => {
                // The background load already recorded the failure and set the attachment client state to ERROR.
            });
            this.isInitialized = true;
            this.scenarioMarker.completeScenario(TelemetryEvent.InitializeChatSDKParallel);
        } catch (error) {
            // Handle the error appropriately
            const telemetryData = {
                RequestId: this.requestId,
                ExceptionDetails: (error instanceof ChatSDKError) ? JSON.stringify(error.exceptionDetails) : `${error}`
            }
            this.scenarioMarker.failScenario(TelemetryEvent.InitializeChatSDKParallel, telemetryData);
            throw error;
        }

        return this.liveChatConfig;
    }

    // We will keep this logic for backward compatibility for customers with unknown implementation, so they can test before fully adoption
    private async sequentialInitialization(optionalParams: InitializeOptionalParams = {}) {

        const marker = this.createScenarioMarker();
        marker.startScenario(TelemetryEvent.InitializeChatSDK);

        if (this.isInitialized) {
            marker.completeScenario(TelemetryEvent.InitializeChatSDK);
            return this.liveChatConfig;
        }

        try {
            this.useCoreServicesOrgUrlIfNotSet();
        } catch (error) {
            this.scenarioMarker.failScenario(TelemetryEvent.InitializeChatSDK, {
                ExceptionDetails: JSON.stringify({ response: "InvalidOrganizationOrigin" })
            });
            throw error;
        }

        const useCoreServices = isCoreServicesOrgUrl(this.omnichannelConfig.orgUrl);
        try {
            this.OCSDKProvider = OCSDKProvider;
            this.OCClient = await this.createOCClient(useCoreServices);
        } catch (e) {
            exceptionThrowers.throwOmnichannelClientInitializationFailure(e, marker, TelemetryEvent.InitializeChatSDK);
        }

        try {
            const { getLiveChatConfigOptionalParams } = optionalParams;
            await this.getChatConfig(getLiveChatConfigOptionalParams || {});
        } catch (e) {
            // Extract elapsed time attached by getChatConfig
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const clientElapsedMs = (e as any).__chatConfigElapsedMs;
            const diagnosticData = this.createGetChatConfigDiagnosticData(e, clientElapsedMs);
            exceptionThrowers.throwChatConfigRetrievalFailure(e, marker, TelemetryEvent.InitializeChatSDK, diagnosticData);
        }

        const supportedLiveChatVersions = [LiveChatVersion.V1, LiveChatVersion.V2];
        if (!supportedLiveChatVersions.includes(this.liveChatVersion)) {
            exceptionThrowers.throwUnsupportedLiveChatVersionFailure(new Error(ChatSDKErrorName.UnsupportedLiveChatVersion), marker, TelemetryEvent.InitializeChatSDK);
        }

        try {
            if (this.liveChatVersion === LiveChatVersion.V2) {
                this.ACSClient = new ACSClient(this.acsClientLogger);
            } else if (this.liveChatVersion === LiveChatVersion.V1) {
                this.IC3Client = await this.getIC3Client();
            }
        } catch (e) {
            this.AMSClientLoadCurrentState = AMSClientLoadStates.ERROR;
            exceptionThrowers.throwMessagingClientCreationFailure(e, marker, TelemetryEvent.InitializeChatSDK);
        }

        if (this.liveChatVersion === LiveChatVersion.V2 && this.isAMSClientAllowed) {
            await this.loadAmsClient(marker);
        }
        this.isInitialized = true;
        marker.completeScenario(TelemetryEvent.InitializeChatSDK);
        return this.liveChatConfig;
    }

    /**
     *
     * @param optionalParams
     * @param parallel if true , it will run in parallel (fastest version) with components loaded in the background
     * @returns livechatConfig
     */
    public async initialize(optionalParams: InitializeOptionalParams = {}): Promise<ChatConfig> {

        const { useParallelLoad } = optionalParams;

        if (useParallelLoad === true) {
            return await this.parallelInitialization(optionalParams)
        }
        return await this.sequentialInitialization(optionalParams);
    }

    private async loadChatConfig(optionalParams: InitializeOptionalParams = {}): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.InitializeLoadChatConfig);
        const useCoreServices = isCoreServicesOrgUrl(this.omnichannelConfig.orgUrl);

        try {
            this.OCSDKProvider = OCSDKProvider;
            this.OCClient = this.createOCClient(useCoreServices);
        } catch (e) {
            exceptionThrowers.throwOmnichannelClientInitializationFailure(e, this.scenarioMarker, TelemetryEvent.InitializeLoadChatConfig);
        }

        try {
            const { getLiveChatConfigOptionalParams } = optionalParams;
            await this.getChatConfig(getLiveChatConfigOptionalParams || {});
            // once we have the config, we can check if we need to load AMS
        } catch (e) {
            // Extract elapsed time attached by getChatConfig
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const clientElapsedMs = (e as any).__chatConfigElapsedMs;
            const diagnosticData = this.createGetChatConfigDiagnosticData(e, clientElapsedMs);
            exceptionThrowers.throwChatConfigRetrievalFailure(e, this.scenarioMarker, TelemetryEvent.InitializeLoadChatConfig, diagnosticData);
        }

        this.scenarioMarker.completeScenario(TelemetryEvent.InitializeLoadChatConfig);
    }

    private async getChatReconnectContextWithAuthToken(): Promise<ChatReconnectContext> {

        this.scenarioMarker.startScenario(TelemetryEvent.GetChatReconnectContextWithAuthToken, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        })

        const context: ChatReconnectContext = {
            reconnectId: null,
            redirectURL: null
        }

        try {
            const reconnectableChatsParams: IReconnectableChatsParams = {
                authenticatedUserToken: this.authenticatedUserToken as string,
                requestId: this.requestId as string
            }

            const owner = this.captureRequestOwner();
            const reconnectableChatsResponse = await this.withAuthTokenRetry("GetReconnectableChats", authenticatedUserToken =>
                owner.send(owner.shared.sessionId, client => owner.shared.getReconnectableChats.call(client, {
                    ...reconnectableChatsParams, authenticatedUserToken: authenticatedUserToken as string
                })), owner.isCurrent);

            if (reconnectableChatsResponse && reconnectableChatsResponse.reconnectid) {
                context.reconnectId = reconnectableChatsResponse.reconnectid as string
            }

            this.scenarioMarker.completeScenario(TelemetryEvent.GetChatReconnectContextWithAuthToken, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            })

        } catch (error) {
            const exceptionDetails = {
                response: "OCClientGetReconnectableChatsFailed"
            }
            const telemetryData = {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string,
                ExceptionDetails: JSON.stringify(exceptionDetails)
            }
            if (isClientIdNotFoundErrorMessage(error)) {
                exceptionThrowers.throwAuthContactIdNotFoundFailure(error, this.scenarioMarker, TelemetryEvent.GetChatReconnectContextWithAuthToken, telemetryData);
            }

            this.scenarioMarker.failScenario(TelemetryEvent.GetChatReconnectContextWithAuthToken, telemetryData);
            console.error(`OmnichannelChatSDK/GetChatReconnectContextWithAuthToken/error ${error}`);
        }

        return context;
    }

    private async getChatReconnectContextWithReconnectId(optionalParams: ChatReconnectOptionalParams = {}): Promise<ChatReconnectContext> {
        this.scenarioMarker.startScenario(TelemetryEvent.GetChatReconnectContextWithReconnectId, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        })

        const context: ChatReconnectContext = {
            reconnectId: null,
            redirectURL: null
        }
        //Only when exist a recconectId as part of the URL params
        if (optionalParams.reconnectId) {
            try {
                const reconnectAvailabilityResponse = await this.OCClient.getReconnectAvailability(optionalParams.reconnectId, { requestId: this.requestId });
                // isReconnectAvailable , indicates if the chat is still valid, or the token has expired
                if (reconnectAvailabilityResponse && !reconnectAvailabilityResponse.isReconnectAvailable) {
                    if (reconnectAvailabilityResponse.reconnectRedirectionURL) {
                        context.redirectURL = reconnectAvailabilityResponse.reconnectRedirectionURL as string;
                    }
                } else {
                    context.reconnectId = optionalParams.reconnectId as string;
                }

                this.scenarioMarker.completeScenario(TelemetryEvent.GetChatReconnectContextWithReconnectId, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                })
            } catch (error) {
                const exceptionDetails = {
                    response: "OCClientGetReconnectAvailabilityFailed"
                }

                this.scenarioMarker.failScenario(TelemetryEvent.GetChatReconnectContextWithReconnectId, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string,
                    ExceptionDetails: JSON.stringify(exceptionDetails)
                });

                console.error(`OmnichannelChatSDK/GetChatReconnectContextWithReconnectId/error ${error}`);
            }
        }
        //here the context contains recconnectionId if valid, or redirectionURL if not valid
        return context;
    }

    public async getChatReconnectContext(optionalParams: ChatReconnectOptionalParams = {}): Promise<ChatReconnectContext> {

        this.scenarioMarker.startScenario(TelemetryEvent.GetChatReconnectContext, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        })

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetChatReconnectContext);
        }

        if (!this.requestId) {
            this.requestId = uuidv4();
        }

        let context: ChatReconnectContext = {
            reconnectId: null,
            redirectURL: null
        }

        const owner = this.captureRequestOwner();
        // if necessary to make this call, to validate if the token is valid.
        context = await this.getChatReconnectContextWithReconnectId(optionalParams);

        // if redirectURL is present, it means the token is not longer valid.
        if (context.redirectURL && context.redirectURL.length > 0) {
            return context;
        }

        // at this point the token is valid and we can check for active session for auth sessions
        if (this.authenticatedUserToken && owner.isCurrent()) {
            context = await this.getChatReconnectContextWithAuthToken();
        }

        this.scenarioMarker.completeScenario(TelemetryEvent.GetChatReconnectContext, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        })

        return context;
    }

    public async startChat(optionalParams: StartChatOptionalParams = {}): Promise<void> {
        return this.executeWithLock(() => this.internalStartChat(optionalParams));
    }

    private async internalStartChat(optionalParams: StartChatOptionalParams = {}): Promise<void> {
        const signIn = this.signInGeneration;
        const sameSignIn = () => signIn === this.signInGeneration;
        if (!this.conversation) this.clearDownloadToken();
        this.isEndingChat = false;

        this.scenarioMarker.startScenario(TelemetryEvent.StartChat, {
            RequestId: this.requestId
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.StartChat);
        }

        if (!this.requestId) {
            this.requestId = uuidv4();
        }

        const shouldReinitIC3Client = !platform.isNode() && !platform.isReactNative() && !this.IC3Client && this.liveChatVersion === LiveChatVersion.V1;
        if (shouldReinitIC3Client) {
            this.IC3Client = await this.getIC3Client();
        }

        const context = optionalParams.liveChatContext;
        const chatReconnectEnabled = this.isChatReconnect && !this.chatSDKConfig.chatReconnect?.disable && !this.isPersistentChat;
        const savedChat: ChatRestore | undefined = context && Object.keys(context).length > 0 ? {
            signIn,
            requestId: context.requestId || uuidv4(),
            chatToken: { ...context.chatToken },
            reconnectId: chatReconnectEnabled ? context.reconnectId || optionalParams.reconnectId : undefined,
            sessionId: context.sessionId,
            state: "pending"
        } : undefined;
        // OCSDK rotates the nonce even if a successful HTTP response denies ownership.
        let validation = savedChat && (this.authSettings || this.authenticatedUserToken)
            ? this.createTokenClient(undefined, savedChat) : undefined;
        // A saved chat owns its lookup ID. Only a fresh persistent-chat result can replace it.
        let reconnectId = savedChat ? null : this.reconnectId;
        if (!savedChat && chatReconnectEnabled && optionalParams.reconnectId) {
            reconnectId = optionalParams.reconnectId;
        }

        if (this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable) {
            try {
                const owner = this.captureRequestOwner();
                const reconnectableChatsResponse = await this.withAuthTokenRetry("GetReconnectableChats", authenticatedUserToken => {
                    const params = { requestId: owner.requestId, authenticatedUserToken: authenticatedUserToken as string };
                    if (validation) return validation.client.getReconnectableChats(params);
                    return owner.send(owner.shared.sessionId, client => owner.shared.getReconnectableChats.call(client, params));
                }, sameSignIn);

                if (reconnectableChatsResponse && reconnectableChatsResponse.reconnectid) {
                    reconnectId = reconnectableChatsResponse.reconnectid;
                }
            } catch (e) {
                const telemetryData = {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string,
                };

                exceptionThrowers.throwPersistentChatConversationRetrievalFailure(e, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
            }
        }

        let validated = false;
        if (savedChat && !reconnectId) {
            if (validation) validation.client.sessionId = savedChat.sessionId || undefined;
            const telemetryData = {
                RequestId: savedChat.requestId,
                ChatId: savedChat.chatToken.chatId as string,
            };

            // Validate conversation
            let conversationDetails: LiveWorkItemDetails;
            try {
                conversationDetails = await this.fetchConversationDetails({ liveChatContext: savedChat }, true, validation?.client);
            } catch (error) {
                if (error instanceof ChatSDKError && error.message === ChatSDKErrorName.AuthContactIdNotFoundFailure) {
                    throw error;
                }

                const statusCode = (error as { response?: { status?: number } })?.response?.status;
                exceptionThrowers.throwChatSDKError(
                    statusCode === 404 ? ChatSDKErrorName.InvalidConversation : ChatSDKErrorName.ConversationDetailsRetrievalFailure,
                    error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData
                );
                return;
            }
            if (Object.keys(conversationDetails).length === 0) {
                exceptionThrowers.throwInvalidConversation(this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
            }

            if (conversationDetails.state === LiveWorkItemState.WrapUp || conversationDetails.state === LiveWorkItemState.Closed) {
                console.error(`Unable to join conversation that's in '${conversationDetails.state}' state`);
                exceptionThrowers.throwClosedConversation(this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
            }
            validated = true;
        }

        // Mid-auth: capture and reset deferInitialAuth flag (set by FacadeChatSDK)
        const deferInitialAuth = this.deferInitialAuth;
        this.deferInitialAuth = false;

        // Mid-auth: check if mid-conversation auth is enabled in admin config
        const isMidAuthEnabled = this.liveChatConfig?.LiveWSAndLiveChatEngJoin
            ?.msdyn_authenticatedsigninoptional?.toString()?.toLowerCase() === "true";

        this.scenarioMarker.singleRecord(TelemetryEvent.StartChat, {
            RequestId: this.requestId || "",
            ChatId: this.chatToken?.chatId as string || "",
            CustomProperties: JSON.stringify({
                authSettings: !!this.authSettings,
                isMidAuthEnabled: String(isMidAuthEnabled),
                deferInitialAuth: String(deferInitialAuth),
                hasAuthToken: String(!!this.authenticatedUserToken)
            })
        });

        if (this.authSettings) {
            if (isMidAuthEnabled && (deferInitialAuth || !this.authenticatedUserToken)) {
                this.scenarioMarker.singleRecord(TelemetryEvent.StartChat, {
                    RequestId: this.requestId || "",
                    ChatId: this.chatToken?.chatId as string || "",
                    CustomProperties: JSON.stringify({
                        action: "DeferredInitialAuth",
                        deferInitialAuth: String(deferInitialAuth),
                        hasAuthToken: String(!!this.authenticatedUserToken)
                    })
                });
            }  else {
                if (!this.authenticatedUserToken) {
                    await this.setAuthTokenProvider(this.chatSDKConfig.getAuthToken, { throwError: true });
                }

                if (savedChat) {
                    // A reconnect skips the details lookup and checks ownership without a session key.
                    validation ??= this.createTokenClient(reconnectId ? undefined : savedChat.sessionId, savedChat);
                    const { client } = validation;
                    try {
                        await this.withAuthTokenRetry("ValidateAuthChatRecord", (authenticatedUserToken: string | null) =>
                            client.validateAuthChatRecord(savedChat.requestId, {
                                authenticatedUserToken: authenticatedUserToken ?? undefined,
                                chatId: savedChat.chatToken.chatId
                            }), sameSignIn);
                    } catch (e) {
                        const telemetryData = {
                            RequestId: savedChat.requestId,
                            ChatId: savedChat.chatToken.chatId as string,
                        };

                        exceptionThrowers.throwAuthenticatedChatConversationRetrievalFailure(e, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                    }
                    validated = true;
                }
            }
        }

        const restore = validated ? savedChat : undefined;
        if (restore) {
            restore.reconnectId = reconnectId || restore.reconnectId;
            validation?.commitNonce();
        }
        // A second start can return the same chat and request IDs with new credentials.
        const replacement: ChatRestore | undefined = !context && this.liveChatVersion === LiveChatVersion.V2 && this.conversation ? {
            signIn, requestId: this.requestId, reconnectId: reconnectId || undefined, chatToken: {}, state: "pending"
        } : undefined;
        if (!restore && !replacement) this.reconnectId = reconnectId;
        const useSessionInit = this.chatSDKConfig.useCreateConversation?.disable;
        if (!restore && !replacement && useSessionInit && this.chatToken && Object.keys(this.chatToken).length === 0) {
            await this.getChatToken(false);
        }
        if (this.chatToken?.chatId) {
            loggerUtils.setChatId(this.chatToken.chatId || '', this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);
        }

        let sessionInitOptionalParams: ISessionInitOptionalParams = {
            initContext: { locale: this.getSessionLocale() }
        };

        sessionInitOptionalParams = this.populateInitChatOptionalParam(sessionInitOptionalParams, optionalParams, TelemetryEvent.StartChat);
        sessionInitOptionalParams.initContext!.isProactiveChat = !!optionalParams.isProactiveChat;

        if (optionalParams.platform) {
            sessionInitOptionalParams.initContext!.platform = optionalParams.platform;
        }

        if (optionalParams.handle) {
            sessionInitOptionalParams.initContext!.handle = optionalParams.handle;
        }

        if (this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable) {
            sessionInitOptionalParams.reconnectId = reconnectId as string;
        } else if (this.isChatReconnect && !this.chatSDKConfig.chatReconnect?.disable && !this.isPersistentChat) {
            sessionInitOptionalParams.reconnectId = reconnectId as string;
        }

        if (parseLowerCaseString(this.liveChatConfig?.LiveWSAndLiveChatEngJoin?.msdyn_requestvisitorlocation) === "true") {
            const location = await getLocationInfo(this.scenarioMarker, this.chatToken.chatId as string, this.requestId);
            sessionInitOptionalParams.initContext!.latitude = location.latitude;
            sessionInitOptionalParams.initContext!.longitude = location.longitude;
        }

        const staged = replacement && this.createTokenClient(undefined, replacement);
        const client = staged?.client ?? this.OCClient;
        const paramsForAttempt = (authenticatedUserToken: string | null): ISessionInitOptionalParams => {
            // OCSDK redacts answers and custom context values in place when logging. Never reuse those objects on a retry.
            const initContext = { ...sessionInitOptionalParams.initContext };
            const { preChatResponse, customContextData } = initContext;
            if (preChatResponse && typeof preChatResponse === "object") {
                initContext.preChatResponse = Array.isArray(preChatResponse) ? [...preChatResponse] : { ...preChatResponse };
            }
            if (customContextData) {
                initContext.customContextData = { ...customContextData };
                for (const [key, entry] of Object.entries(customContextData)) {
                    if (entry && typeof entry === "object") {
                        initContext.customContextData[key] = { ...entry };
                    }
                }
            }
            return this.withAuthenticatedUserToken({ ...sessionInitOptionalParams, initContext }, authenticatedUserToken);
        };
        const sessionInitPromise = async () => {
            // Skip session init when there's a valid live chat context
            if (!optionalParams.liveChatContext) {
                try {
                    await this.withAuthTokenRetry("SessionInit", token => client.sessionInit(this.requestId, paramsForAttempt(token)), sameSignIn);
                } catch (error) {
                    const telemetryData = {
                        RequestId: this.requestId,
                        ChatId: this.chatToken.chatId as string,
                    };

                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    if ((error as any)?.isAxiosError && (error as any).response?.headers?.errorcode?.toString() === OmnichannelErrorCodes.WidgetUseOutsideOperatingHour.toString()) {
                        exceptionThrowers.throwWidgetUseOutsideOperatingHour(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                    }

                    exceptionThrowers.throwConversationInitializationFailure(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                }
            }
        };

        const createConversationPromise = async () => {
            // Skip session init when there's a valid live chat context
            if (!optionalParams.liveChatContext) {
                try {
                    const chatToken = await this.withAuthTokenRetry("CreateConversation", token => client.createConversation(this.requestId, paramsForAttempt(token)), sameSignIn);
                    if (chatToken && replacement) {
                        replacement.chatToken = this.toChatToken(chatToken);
                    } else if (chatToken) {
                        this.setChatToken(chatToken);
                        loggerUtils.setChatId(this.chatToken.chatId || '', this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);
                    }
                } catch (error) {
                    const telemetryData = {
                        RequestId: this.requestId,
                        ChatId: this.chatToken.chatId as string,
                    };

                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    if ((error as any)?.isAxiosError && (error as any).response?.headers?.errorcode?.toString() === OmnichannelErrorCodes.WidgetUseOutsideOperatingHour.toString()) {
                        exceptionThrowers.throwWidgetUseOutsideOperatingHour(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                    }

                    exceptionThrowers.throwConversationInitializationFailure(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                }
            }
        };

        this.pendingDirectJoin = replacement;
        try {
            const assertSignIn = () => {
                if (!sameSignIn()) {
                    exceptionThrowers.throwConversationInitializationFailure(new Error("Sign-in changed"), this.scenarioMarker, TelemetryEvent.StartChat, { RequestId: this.requestId });
                }
            };
            assertSignIn();
            if (!useSessionInit) {
                await createConversationPromise();
            } else {
                if (replacement && staged) {
                    await this.internalGetChatToken(false, undefined, { client: staged.client, replacement });
                }
                await sessionInitPromise();
            }
            assertSignIn();
            if (replacement && staged) {
                replacement.sessionId = staged.client.sessionId;
                staged.commitNonce();
            } else if (!restore) {
                this.endedChatSessionKey = null;
            }
            return await this.joinChat(optionalParams, restore ?? replacement);
        } finally {
            this.pendingDirectJoin = undefined;
        }
    }

    private commitRestoreIdentity(restore: ChatRestore): void {
        this.chatSessionGeneration++;
        this.uploadCredential = undefined;
        this.authTokenRefreshPromise = null;
        this.pendingAgentEndCheck = null;
        this.deferredAgentEndSession = null;
        this.chatToken = restore.chatToken;
        this.requestId = restore.requestId;
        this.reconnectId = restore.reconnectId || null;
        this.sessionId = restore.sessionId || null;
        this.OCClient.sessionId = this.sessionId;
        if (restore.stagedNonce) this.ocConfiguration.authCodeNonce = restore.stagedNonce;
        this.endedChatSessionKey = null;
        restore.state = "committed";
    }

    private async joinChat(optionalParams: StartChatOptionalParams, restore?: ChatRestore): Promise<void> {
        const chatToken = restore?.chatToken ?? this.chatToken;
        const requestId = restore?.requestId ?? this.requestId;
        const telemetryData = { RequestId: requestId, ChatId: chatToken.chatId as string };
        const switchingChat = !!restore && this.liveChatVersion === LiveChatVersion.V2 && !!(this.conversation || this.ACSClient?.getChatClient());
        const acsClient = switchingChat ? new ACSClient(this.acsClientLogger) : this.ACSClient;
        let conversation: IConversation | ACSConversation | null = null;
        let recovery: ChatTokenUnauthorizedRecovery | null = null;
        const messagingClientPromise = async () => {
            if (this.liveChatVersion === LiveChatVersion.V2) {
                const chatAdapterConfig = {
                    token: chatToken.token,
                    id: chatToken.visitorId || 'teamsvisitor',
                    threadId: chatToken.chatId,
                    environmentUrl: chatToken.acsEndpoint as string,
                    pollingInterval: 30000
                };

                try {
                    const tokenRefresher = this.createChatTokenRefresher(chatAdapterConfig.token as string, restore);
                    recovery = this.createChatTokenUnauthorizedRecovery(chatAdapterConfig.token as string, tokenRefresher, telemetryData);
                    await acsClient?.initialize({
                        token: chatAdapterConfig.token as string,
                        environmentUrl: chatAdapterConfig.environmentUrl,
                        tokenRefresher,
                        captureUpload: () => {
                            const owner = this.captureRequestOwner();
                            // Accepted uploads retain the last renewal of their own sign-in after retirement.
                            const credential = this.uploadCredential ??= { current: this.chatToken };
                            return {
                                token: () => credential.current as OmnichannelChatToken,
                                sameSignIn: owner.sameSignIn,
                                hasExplicitSignIn: owner.signIn !== 0
                            };
                        },
                        unauthorizedRecovery: recovery ?? undefined
                    });
                } catch (error) {
                    exceptionThrowers.throwMessagingClientInitializationFailure(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                }

                try {
                    conversation = await acsClient?.joinConversation({
                        id: chatAdapterConfig.id,
                        threadId: chatAdapterConfig.threadId as string,
                        pollingInterval: chatAdapterConfig.pollingInterval
                    }) as ACSConversation;
                } catch (error) {
                    acsClient?.discardFailedJoin();
                    exceptionThrowers.throwMessagingClientConversationJoinFailure(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                }
            } else {
                // V1 changes the shared IC3 client in place. Its previous conversation survives a failed join.
                if (restore) this.commitRestoreIdentity(restore);
                try {
                    await this.IC3Client.initialize({
                        token: chatToken.token,
                        regionGtms: chatToken.regionGTMS,
                        visitor: true
                    });
                } catch (error) {
                    exceptionThrowers.throwMessagingClientInitializationFailure(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                }

                try {
                    conversation = await this.IC3Client.joinConversation(chatToken.chatId);
                } catch (error) {
                    exceptionThrowers.throwMessagingClientConversationJoinFailure(error, this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
                }
            }
        };

        let initializedToken = chatToken;
        const attachmentClientPromise = async (): Promise<AmsClient> => {
            let client: AmsClient = null;
            try {
                // An in-flight recovery belongs to the current session, not the candidate.
                if (this.liveChatVersion !== LiveChatVersion.V2 || !this.isAMSClientAllowed ||
                    this.AMSClientLoadCurrentState === AMSClientLoadStates.ERROR ||
                    this.AMSClientLoadCurrentState === AMSClientLoadStates.RECOVERING) return null;
                this.debug && console.time("ams_promise_initialization");
                client = switchingChat ? await this.createConfiguredAMSClient() : await this.getAMSClient();
                if (restore?.state !== "failed") {
                    initializedToken = restore?.chatToken ?? this.chatToken;
                    await client?.initialize({ chatToken: initializedToken as OmnichannelChatToken });
                }
                this.debug && console.timeEnd("ams_promise_initialization");
                return client;
            } catch {
                if (switchingChat && client && "dispose" in client) client.dispose();
                this.scenarioMarker.singleRecord("AMSLoadError", telemetryData);
                return null;
            }
        };

        const messaging = messagingClientPromise();
        const attachments = attachmentClientPromise();
        let attachmentClient: AmsClient;
        try {
            [, attachmentClient] = await Promise.all([messaging, attachments]);
            // Signaling can renew the token while the attachment client initializes.
            while (attachmentClient && initializedToken !== (restore?.chatToken ?? this.chatToken)) {
                initializedToken = restore?.chatToken ?? this.chatToken;
                try {
                    await attachmentClient.initialize({ chatToken: initializedToken as OmnichannelChatToken });
                } catch {
                    if (switchingChat && "dispose" in attachmentClient) attachmentClient.dispose();
                    attachmentClient = null;
                    this.scenarioMarker.singleRecord("AMSLoadError", telemetryData);
                }
            }
        } catch (error) {
            if (restore) {
                if (restore.state === "pending") restore.state = "failed";
                // A failed join must release the start/end lock even if AMS is still waiting for auth.
                if (switchingChat) {
                    void attachments.then(unused => {
                        if (unused && "dispose" in unused) unused.dispose();
                    }).catch(() => this.scenarioMarker.singleRecord("AMSLoadError", telemetryData));
                }
            }
            if (!restore || (restore === this.pendingDirectJoin && restore.signIn === this.signInGeneration)) {
                await this.handleConversationJoinFailure(error as Error, optionalParams, restore);
            }
            throw error;
        }

        if (restore && restore.signIn !== this.signInGeneration && this.liveChatVersion === LiveChatVersion.V2) {
            restore.state = "failed";
            if (switchingChat && attachmentClient && "dispose" in attachmentClient) attachmentClient.dispose();
            await (conversation as ACSConversation | null)?.disconnect();
            exceptionThrowers.throwConversationInitializationFailure(new Error("Sign-in changed"), this.scenarioMarker, TelemetryEvent.StartChat, telemetryData);
        }

        // startChat and endChat share a lock. Publish the joined session without an intervening await.
        const previousConversation = this.conversation;
        const previousAttachment = this.AMSClient;
        const previousOperations = this.attachmentOperations;
        if (restore && this.liveChatVersion === LiveChatVersion.V2) {
            this.commitRestoreIdentity(restore);
            if (this.isAMSClientAllowed) {
                if (switchingChat || previousAttachment !== attachmentClient) this.attachmentOperations = new AttachmentOperations();
                this.amsClientLoadPromise = null;
                this.AMSClient = attachmentClient;
                this.AMSClientLoadCurrentState = attachmentClient ? AMSClientLoadStates.LOADED : AMSClientLoadStates.ERROR;
            }
        }
        this.ACSClient = acsClient;
        this.conversation = conversation;
        if (this.liveChatVersion === LiveChatVersion.V2 && this.isAMSClientAllowed) {
            this.rememberDownloadToken(restore?.chatToken ?? initializedToken);
        }
        this.chatTokenUnauthorizedRecovery = recovery;
        if (previousOperations !== this.attachmentOperations) previousOperations.retire(previousAttachment);
        if (restore) {
            loggerUtils.setChatId(chatToken.chatId || '', this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);
            if (restore.chatToken !== chatToken && chatToken.chatId) {
                this.notifyChatTokenRenewed(requestId, chatToken.chatId);
            }
            if (restore.stoppedReason && chatToken.chatId) {
                this.notifyChatTokenRenewalStopped(requestId, chatToken.chatId, restore.stoppedReason);
            }
        }
        this.scenarioMarker.completeScenario(TelemetryEvent.StartChat, telemetryData);
        if (switchingChat) {
            await previousConversation?.disconnect();
        }
        if (this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable) {
            this.startPersistentTokenRefresh();
        }
    }

    // A saved read can outlive the active session. Only the current session can publish response headers.
    private captureRequestOwner() {
        const shared: OCSDK = this.OCClient;
        const generation = this.chatSessionGeneration;
        const signIn = this.signInGeneration;
        const requestId = this.requestId;
        const chatId = this.chatToken?.chatId;
        const sameSignIn = () => shared === this.OCClient && signIn === this.signInGeneration;
        const isCurrent = () => sameSignIn() && generation === this.chatSessionGeneration
            && requestId === this.requestId && chatId === this.chatToken?.chatId;
        const send = async <T>(key: string | null | undefined, request: (client: OCSDK) => Promise<T>, targetId = requestId, targetChat = chatId): Promise<T> => {
            const { client, commitNonce } = this.createTokenClient(key || undefined);
            const result = await request(client);
            if (isCurrent() && targetId === requestId && targetChat === chatId && (key || null) === (shared.sessionId || null)) {
                commitNonce();
            }
            return result;
        };
        return { shared, requestId, chatId, signIn, sameSignIn, isCurrent, send };
    }

    // OCSDK writes response headers before the caller can verify ownership, even on a bodyless response.
    private createTokenClient(sessionId: string | undefined, restore?: ChatRestore) {
        const shared: OCSDK = this.OCClient;
        const previous = (restore?.state === "pending" && restore.stagedNonce) || this.ocConfiguration.authCodeNonce;
        const configuration = {
            ...this.ocConfiguration,
            ocUserAgent: shared.ocUserAgent,
            authCodeNonce: previous
        };
        const client = OCSDKProvider.getSDK(this.omnichannelConfig as IOmnichannelConfiguration, configuration, this.ocSdkLogger as OCSDKLogger) as OCSDK;
        client.liveChatVersion = shared.liveChatVersion;
        client.sessionId = sessionId;
        const commitNonce = () => {
            if (shared !== this.OCClient || configuration.authCodeNonce === previous) return;
            if (restore?.state === "pending") {
                restore.stagedNonce = configuration.authCodeNonce;
            } else if (this.ocConfiguration.authCodeNonce === previous) {
                this.ocConfiguration.authCodeNonce = configuration.authCodeNonce;
            }
        };
        return { client, configuration, commitNonce };
    }

    private startPersistentTokenRefresh(): void {
        if (this.refreshTokenTimer !== null) clearInterval(this.refreshTokenTimer);
        const generation = this.chatSessionGeneration;
        let refreshing: number | undefined;
        const isCurrent = () => generation === this.chatSessionGeneration && this.refreshTokenTimer === timer;
        const timer = setInterval(async () => {
            const signIn = this.signInGeneration;
            if (refreshing === signIn || !isCurrent()) return;
            refreshing = signIn;
            const shared: OCSDK = this.OCClient;
            const key = shared.sessionId;
            const token = this.chatToken;
            const ownsRequest = () => isCurrent() && signIn === this.signInGeneration && shared === this.OCClient
                && token === this.chatToken && key === shared.sessionId;
            const marker = this.createScenarioMarker();
            const telemetry = { RequestId: this.requestId, ChatId: this.chatToken.chatId as string };
            marker.startScenario(TelemetryEvent.GetChatToken, telemetry);
            try {
                await this.ensureFreshAuthToken("GetChatToken");
                // Serialize only dispatch and publication, never the network wait.
                const request = await this.executeWithLock(async () => {
                    if (!ownsRequest()) return;
                    const { client, commitNonce } = this.createTokenClient(key);
                    const response = client.getChatToken(this.requestId, this.getChatTokenParams());
                    return { client, commitNonce, response };
                });
                if (request) {
                    const result = await request.response;
                    await this.executeWithLock(async () => {
                        if (!ownsRequest()) return;
                        const { client, commitNonce } = request;
                        this.setChatToken(result);
                        shared.sessionId = client.sessionId;
                        this.sessionId = client.sessionId || null;
                        commitNonce();
                        void this.updateChatToken(this.chatToken.token as string, this.chatToken.regionGTMS);
                    });
                }
                marker.completeScenario(TelemetryEvent.GetChatToken, telemetry);
            } catch (error) {
                // OCSDK 1.0 rejects an empty success with an Error, but a reconnect 204 with the response itself.
                const status = (error as { response?: { status?: number } })?.response?.status;
                const emptyResponse = error instanceof Error && error.message === "Empty data received from getChatToken"
                    && typeof status === "number" && status >= 200 && status < 300;
                if (ownsRequest() && !emptyResponse) {
                    clearInterval(timer);
                    this.refreshTokenTimer = null;
                }
                marker.failScenario(TelemetryEvent.GetChatToken, { ...telemetry, ExceptionDetails: ChatSDKErrorName.ChatTokenRetrievalFailure });
            } finally {
                if (refreshing === signIn) refreshing = undefined;
            }
        }, this.chatSDKConfig.persistentChat?.tokenUpdateTime);
        this.refreshTokenTimer = timer;
    }

    private async closeChat(endChatOptionalParams: EndChatOptionalParams): Promise<void> {

        const cleanupMetadata = {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string,
            isSessionEnded: !endChatOptionalParams?.isSessionEnded
        };

        // in case a session was ended by agent or disconnected, there is no need to close the session
        this.scenarioMarker.startScenario(TelemetryEvent.CloseChatSession, cleanupMetadata);

        if (!endChatOptionalParams?.isSessionEnded) {
            try {

                const sessionCloseOptionalParams: ISessionCloseOptionalParams = {};
                let sessionCloseRequestId = this.requestId;

                if (this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable) {
                    const isReconnectChat = this.reconnectId !== null ? true : false;

                    sessionCloseOptionalParams.isPersistentChat = this.isPersistentChat;
                    sessionCloseOptionalParams.isReconnectChat = isReconnectChat;

                    if (parseLowerCaseString(this.liveChatConfig?.LiveWSAndLiveChatEngJoin?.msdyn_enablecustomerclosepersistentchat) === "true" &&
                        isReconnectChat &&
                        typeof this.reconnectId === "string" &&
                        this.reconnectId.length > 0 &&
                        parseLowerCaseString(this.liveChatConfig?.LcwFcbConfiguration?.lcwPersistentChatCustomerEndEnabled) === "true") {
                        sessionCloseRequestId = this.reconnectId;
                    }
                }

                if (this.isChatReconnect && !this.chatSDKConfig.chatReconnect?.disable && !this.isPersistentChat) {
                    const isChatReconnect = this.reconnectId !== null ? true : false;
                    this.requestId = isChatReconnect ? (this.reconnectId as string) : this.requestId; // Chat Reconnect session to close
                    sessionCloseRequestId = this.requestId;
                    sessionCloseOptionalParams.isReconnectChat = isChatReconnect;
                }

                await this.withAuthTokenRetry("SessionClose", async (authenticatedUserToken: string | null) => {
                    if (authenticatedUserToken) {
                        sessionCloseOptionalParams.authenticatedUserToken = authenticatedUserToken;
                    }

                    await this.OCClient.sessionClose(sessionCloseRequestId, sessionCloseOptionalParams);
                });

            } catch (error) {
                const closureTelemetryData = {
                    ...cleanupMetadata,
                    isSessionEnded: String(!endChatOptionalParams?.isSessionEnded),
                    HttpStatus: getHttpStatusForTelemetry(error)
                };
                this.throwIfAuthenticationExpired(error, TelemetryEvent.CloseChatSession, closureTelemetryData);
                this.throwIfClosureRetryable(error, TelemetryEvent.CloseChatSession, closureTelemetryData);
                exceptionThrowers.throwConversationClosureFailure(error, this.scenarioMarker, TelemetryEvent.CloseChatSession, closureTelemetryData);
            }
            this.scenarioMarker.completeScenario(TelemetryEvent.CloseChatSession, cleanupMetadata);
        }
    }

    /**
     * Ends the chat by closing the session and disconnecting from the conversation.
     *
     * On React Native, automatically waits for conversational survey completion if enabled.
     * On Web, disconnects immediately as the widget handles surveys independently.
     *
     * @param endChatOptionalParams - Optional parameters
     * @param endChatOptionalParams.isSessionEnded - Skip survey wait if session already ended
     * @example
     * await chatSDK.endChat();
     * await chatSDK.endChat({ isSessionEnded: true });
     */
    public async endChat(endChatOptionalParams: EndChatOptionalParams = {}): Promise<void> {
        return this.executeWithLock(() => this.internalEndChat(endChatOptionalParams));
    }

    private async internalEndChat(endChatOptionalParams: EndChatOptionalParams = {}, alwaysRelease = false): Promise<void> {

        const cleanupMetadata = {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        };

        this.scenarioMarker.startScenario(TelemetryEvent.EndChat, cleanupMetadata);

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.EndChat);
        }

        this.isEndingChat = true;
        let keepSessionForRetry = false;
        // closeChat() may swap requestId for reconnectId; restore it if the session is kept.
        const requestIdBeforeClose = this.requestId;

        try {
            await this.closeChat(endChatOptionalParams);

            const isReactNative = platform.isReactNative();
            const isConversationalSurveyEnabled = this.liveChatConfig.LiveWSAndLiveChatEngJoin?.msdyn_isConversationalPostChatSurveyEnabled?.toString().toLowerCase() === 'true';
            const shouldWaitForSurvey = isReactNative && isConversationalSurveyEnabled && !endChatOptionalParams.isSessionEnded;

            const telemetryData = {
                ...cleanupMetadata,
                IsReactNative: isReactNative,
                SurveyEnabled: isConversationalSurveyEnabled,
                IsSessionEnded: endChatOptionalParams.isSessionEnded || false,
                WaitingForSurvey: shouldWaitForSurvey
            };

            // React Native only: Wait for conversational survey to complete
            if (shouldWaitForSurvey) {
                this.scenarioMarker.startScenario(TelemetryEvent.WaitForConversationalSurvey, telemetryData);

                try {
                    const surveyStarted = await this.waitForSurveyStart();

                    if (surveyStarted) {
                        await this.waitForConversationalSurveyEnd();
                    }

                    this.scenarioMarker.completeScenario(TelemetryEvent.WaitForConversationalSurvey, telemetryData);
                } catch (error) {
                    // Survey timeout or error - log but continue with chat cleanup
                    // The failure telemetry is already logged in waitForMessageTags
                    // Don't let survey failures prevent chat from closing
                }
            }

            this.scenarioMarker.completeScenario(TelemetryEvent.EndChat, cleanupMetadata);

        } catch (error) {
            const telemetryData = {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            };
            if (error instanceof ChatSDKError && (error.message === ChatSDKErrorName.AuthenticationExpired || error.message === ChatSDKErrorName.ConversationClosureRetryable)) {
                // The server session is still open. Keep it so endChat() can be retried with the same request id.
                keepSessionForRetry = !alwaysRelease;
                this.scenarioMarker.failScenario(TelemetryEvent.EndChat, {
                    ...telemetryData,
                    ExceptionDetails: JSON.stringify(error.exceptionDetails)
                });
                throw error;
            }
            if (error instanceof ChatSDKError) {
                exceptionThrowers.throwConversationClosureFailure(new Error(JSON.stringify(error.exceptionDetails)), this.scenarioMarker, TelemetryEvent.EndChat, telemetryData);
            }
            exceptionThrowers.throwConversationClosureFailure(error, this.scenarioMarker, TelemetryEvent.EndChat, telemetryData);
        } finally {
            if (keepSessionForRetry) {
                this.requestId = requestIdBeforeClose;
                this.isEndingChat = false;
                this.deliverDeferredAgentEndSession();
            } else {
                if (alwaysRelease) this.clearDownloadToken();
                else this.scheduleDownloadExpiry();
                this.releaseEndedChat(requestIdBeforeClose);
            }
        }
    }

    /**
     * Releases the chat session after endChat(). Runs whether or not closing succeeded, except when the session is
     * kept for a retry (AuthenticationExpired or ConversationClosureRetryable), so resources are freed even if
     * closeChat or survey waiting throws.
     */
    private releaseEndedChat(requestId = this.requestId): void {
        const endedChatId = this.chatToken.chatId as string | undefined;
        const endedSessionId = this.OCClient.sessionId || this.sessionId;
        // Keep the previous chat's key when this call had no chat to end (for example a second endChat).
        if (endedChatId && endedSessionId && this.chatToken.token) {
            this.endedChatSessionKey = { chatId: endedChatId, requestId, token: this.chatToken.token, sessionId: endedSessionId };
        }

        this.chatSessionGeneration++;
        this.uploadCredential = undefined;
        this.authTokenRefreshPromise = null;
        if (this.liveChatVersion === LiveChatVersion.V2) {
            this.attachmentOperations.retire(this.AMSClient);
            this.attachmentOperations = new AttachmentOperations();
            this.AMSClient = null;
            this.amsClientLoadPromise = null;
            this.AMSClientLoadCurrentState = this.AMSClientLoadCurrentState === AMSClientLoadStates.ERROR ||
                this.AMSClientLoadCurrentState === AMSClientLoadStates.RECOVERING ? AMSClientLoadStates.ERROR : AMSClientLoadStates.NOT_LOADED;
        }
        this.conversation?.disconnect();
        this.conversation = null;
        this.pendingAgentEndCheck = null;
        this.deferredAgentEndSession = null;
        this.requestId = uuidv4();
        this.chatToken = {};
        this.chatTokenUnauthorizedRecovery = null;
        this.reconnectId = null;

        if (this.IC3Client) {
            this.IC3Client.dispose();
            !platform.isNode() && !platform.isReactNative() && removeElementById(this.IC3Client.id);
            this.IC3Client = null;
        }

        if (this.OCClient.sessionId) {
            this.OCClient.sessionId = null;
            this.sessionId = null;
        }

        loggerUtils.setRequestId(this.requestId, this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);
        loggerUtils.setChatId('', this.ocSdkLogger, this.acsClientLogger, this.acsAdapterLogger, this.callingSdkLogger, this.amsClientLogger, this.ic3ClientLogger);

        if (this.refreshTokenTimer !== null) {
            clearInterval(this.refreshTokenTimer);
            this.refreshTokenTimer = null;
        }
        this.isEndingChat = false;
    }

    /**
     * Waits for a message with specific tags. Used for conversational survey detection.
     * Automatically unregisters the listener after the promise resolves to prevent memory leaks.
     * Includes timeout to prevent indefinite hanging if messages never arrive.
     */
    private waitForMessageTags(requiredTags: string[], timeoutMs = 60000): Promise<boolean> {
        return new Promise((resolve, reject) => {
            let resolved = false;
            let timeoutHandle: NodeJS.Timeout | null = null;

            const checkForTags = (event: any) => {  // eslint-disable-line @typescript-eslint/no-explicit-any
                if (resolved) return;

                try {
                    const tagsString = event?.metadata?.tags || '';
                    const tags = tagsString.replace(/\"/g, "").split(",").filter((tag: string) => tag.length > 0);  // eslint-disable-line no-useless-escape
                    const hasTags = requiredTags.every(tag => tags.includes(tag));
                    if (hasTags) {
                        resolved = true;
                        cleanup();
                        resolve(true);
                    }
                } catch (error) {
                    // Silently continue listening on message processing errors
                }
            };

            const cleanup = (clearTimer = true) => {
                // Clear timeout if still active
                if (clearTimer && timeoutHandle) {
                    clearTimeout(timeoutHandle);
                    timeoutHandle = null;
                }

                // Remove listener to prevent memory leak
                if (this.conversation && this.liveChatVersion === LiveChatVersion.V2) {
                    const acsConversation = this.conversation as ACSConversation;
                    acsConversation.removeListener("chatMessageReceived", checkForTags);
                    acsConversation.removeListener("chatMessageEdited", checkForTags);
                }
            };

            // Set timeout to prevent indefinite hang
            timeoutHandle = setTimeout(() => {
                if (!resolved) {
                    resolved = true;
                    cleanup(false); // Don't clear timeout since we're in the timeout handler

                    // Log telemetry for timeout
                    this.scenarioMarker?.failScenario(TelemetryEvent.WaitForConversationalSurvey, {
                        RequestId: this.requestId,
                        ChatId: this.chatToken?.chatId as string,
                        Reason: 'Timeout',
                        ExpectedTags: requiredTags.join(','),
                        TimeoutMs: timeoutMs
                    });

                    reject(new Error(`Timeout waiting for message with tags: ${requiredTags.join(', ')}`));
                }
            }, timeoutMs);

            try {
                if (this.conversation && this.liveChatVersion === LiveChatVersion.V2) {
                    const acsConversation = this.conversation as ACSConversation;
                    acsConversation.addListener("chatMessageReceived", checkForTags);
                    acsConversation.addListener("chatMessageEdited", checkForTags);
                }
            } catch (error) {
                if (!resolved) {
                    resolved = true;
                    cleanup();
                    reject(error);
                }
            }
        });
    }

    private async waitForSurveyStart(): Promise<boolean> {
        return this.waitForMessageTags(['system', 'startconversationalsurvey']);
    }

    private async waitForConversationalSurveyEnd(): Promise<void> {
        await this.waitForMessageTags(['system', 'endconversationalsurvey']);
    }

    /**
     * Subscribes to usable chat token renewals after the current SDK context has been updated.
     * No token or other payload is passed. Read getCurrentLiveChatContext() to persist the updated context.
     * Returns an idempotent unsubscribe function. Listener failures never affect renewal.
     * Subscriptions belong to this SDK instance and survive endChat()/startChat().
     * Subscribe before startChat() to observe restoration renewals; past notifications are not replayed.
     * Unsubscribe on host teardown or before replacing a per-chat subscription.
     */
    public onChatTokenRenewed(listener: () => void): () => void {
        const subscription = () => listener();
        this.chatTokenRenewedListeners.add(subscription);
        return () => { this.chatTokenRenewedListeners.delete(subscription); };
    }

    /**
     * Subscribes to a stop of automatic chat token renewal. Renewal stops when the renew API returns a
     * status that cannot succeed (reason "NonRetriableStatus"), after repeated HTTP 400/401/403 for an authenticated
     * chat ("AuthRejected"), or after repeated failures of any kind ("MaxFailures"). Renewal keeps the last token;
     * it may already have expired when MaxFailures is reported. This event does not end the chat.
     * After a failure-limit stop, request recovery for ACS 401 or expired-token access may attempt renewal up to three
     * more times in total. A different
     * usable token resets the counters and resumes automatic renewal. Non-retriable status stops cannot be bypassed.
     * Called at most once per chat, and never for an ended or replaced chat. No token is passed.
     * Returns an idempotent unsubscribe function. Listener failures never affect the chat.
     * Subscriptions belong to this SDK instance and survive endChat()/startChat().
     */
    public onChatTokenRenewalStopped(listener: (details: { reason: ChatTokenRenewalStopReason }) => void): () => void {
        const subscription = (details: { reason: ChatTokenRenewalStopReason }) => listener(details);
        this.chatTokenRenewalStoppedListeners.add(subscription);
        return () => { this.chatTokenRenewalStoppedListeners.delete(subscription); };
    }

    public async getCurrentLiveChatContext(): Promise<GetCurrentLiveChatContextResponse> {
        const { requestId, reconnectId, sessionId } = this;
        const chatToken = await this.getChatToken();

        this.scenarioMarker.startScenario(TelemetryEvent.GetCurrentLiveChatContext, {
            RequestId: requestId,
            ChatId: chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetCurrentLiveChatContext);
        }

        const chatSession: LiveChatContext = {
            chatToken,
            requestId
        }

        if (Object.keys(chatSession.chatToken).length === 0) {
            return {};
        }

        if (reconnectId) {
            chatSession.reconnectId = reconnectId;
        }

        if (sessionId) {
            chatSession.sessionId = sessionId;
        }

        this.scenarioMarker.completeScenario(TelemetryEvent.GetCurrentLiveChatContext, {
            RequestId: requestId,
            ChatId: chatToken.chatId as string
        });

        return chatSession;
    }

    public async getConversationDetails(optionalParams: GetConversationDetailsOptionalParams = {}): Promise<LiveWorkItemDetails> {
        return this.fetchConversationDetails(optionalParams, false);
    }

    /**
     * @param throwOnLookupFailure Rethrows lookup failures instead of returning empty details, so that callers can
     * tell a failed lookup apart from a conversation that no longer exists.
     */
    private async fetchConversationDetails(optionalParams: GetConversationDetailsOptionalParams, throwOnLookupFailure: boolean, validationClient?: OCSDK): Promise<LiveWorkItemDetails> {
        const pendingAgentEndCheckAtStart = this.pendingAgentEndCheck;
        let requestId = this.requestId;
        let chatToken = this.chatToken;
        let chatId = chatToken.chatId as string;
        const reconnectId = optionalParams.liveChatContext
            ? optionalParams.liveChatContext.reconnectId
            : this.reconnectId;
        const requestSessionKey: string | null = (optionalParams.liveChatContext
            ? optionalParams.liveChatContext.sessionId
            : this.OCClient?.sessionId) || null;

        if (!this.requestId) {
            this.requestId = uuidv4();
            requestId = this.requestId;
        }

        if (optionalParams.liveChatContext) {
            requestId = optionalParams.liveChatContext.requestId;
            chatToken = optionalParams.liveChatContext.chatToken;
            chatId = chatToken.chatId as string;
        }

        this.scenarioMarker.startScenario(TelemetryEvent.GetConversationDetails, {
            RequestId: requestId,
            ChatId: chatId || '',
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetConversationDetails);
        }

        const getLWIDetailsOptionalParams: IGetLWIDetailsOptionalParams = {};

        if (this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable && reconnectId) {
            getLWIDetailsOptionalParams.reconnectId = reconnectId as string;
        }

        if (this.isChatReconnect && !this.chatSDKConfig.chatReconnect?.disable && !this.isPersistentChat && reconnectId) {
            getLWIDetailsOptionalParams.reconnectId = reconnectId as string;
        }

        try {
            const owner = this.captureRequestOwner();
            const savedLookup = !!optionalParams.liveChatContext && !validationClient;
            const canDispatch = savedLookup ? owner.sameSignIn : owner.isCurrent;
            const lwiDetails = await this.withAuthTokenRetry("GetConversationDetails", async authenticatedUserToken => {
                const params = this.withAuthenticatedUserToken(getLWIDetailsOptionalParams, authenticatedUserToken);
                if (validationClient) return validationClient.getLWIDetails(requestId, params) as Promise<LiveWorkItemDetailsResponse>;

                // Each attempt needs the nonce at dispatch, not the one from before authentication.
                return owner.send(requestSessionKey, client =>
                    owner.shared.getLWIDetails.call(client, requestId, params) as Promise<LiveWorkItemDetailsResponse>, requestId, chatId);
            }, canDispatch);
            const { State: state, ConversationId: conversationId, AgentAcceptedOn: agentAcceptedOn, CanRenderPostChat: canRenderPostChat, ParticipantType: participantType } = lwiDetails;

            const liveWorkItemDetails: LiveWorkItemDetails = {
                state,
                conversationId
            };

            if (agentAcceptedOn) {
                liveWorkItemDetails.agentAcceptedOn = agentAcceptedOn;
            }

            if (canRenderPostChat) {
                liveWorkItemDetails.canRenderPostChat = canRenderPostChat;
            }

            if (participantType) {
                liveWorkItemDetails.participantType = participantType;
            }

            this.scenarioMarker.completeScenario(TelemetryEvent.GetConversationDetails, {
                RequestId: requestId,
                ChatId: chatId || '',
            });

            // A read that started before the check was added may be stale, so it can only confirm a closed chat.
            const isClosedState = state === LiveWorkItemState.WrapUp || state === LiveWorkItemState.Closed;
            if (owner.isCurrent() && this.pendingAgentEndCheck
                && this.isPendingAgentEndCheckFor(requestId, chatId) && (isClosedState || this.pendingAgentEndCheck === pendingAgentEndCheckAtStart)) {
                this.pendingAgentEndCheck.settle(state);
            }

            return liveWorkItemDetails;
        } catch (error) {
            const telemetryData = {
                RequestId: requestId,
                ChatId: chatId
            };

            if (isClientIdNotFoundErrorMessage(error)) {
                exceptionThrowers.throwAuthContactIdNotFoundFailure(error, this.scenarioMarker, TelemetryEvent.GetConversationDetails, telemetryData);
            }

            exceptionSuppressors.suppressConversationDetailsRetrievalFailure(error, this.scenarioMarker, TelemetryEvent.GetConversationDetails, telemetryData);

            if (throwOnLookupFailure) {
                throw error;
            }
        }

        return {} as LiveWorkItemDetails;
    }

    /**
     * Gets PreChat Survey.
     * @param parse Whether to parse PreChatSurvey to JSON or not.
     */
    public async getPreChatSurvey(parse = true): Promise<GetPreChatSurveyResponse> {
        this.scenarioMarker.startScenario(TelemetryEvent.GetPreChatSurvey);
        try {
            const result = parse ? JSON.parse(this.preChatSurvey) : this.preChatSurvey;
            this.scenarioMarker.completeScenario(TelemetryEvent.GetPreChatSurvey);
            return result;
        } catch {
            this.scenarioMarker.failScenario(TelemetryEvent.GetPreChatSurvey);
        }
    }

    public async getLiveChatConfig(optionalParams?: GetLiveChatConfigOptionalParams): Promise<ChatConfig> {
        if (!optionalParams || optionalParams.useRuntimeCache === true) {
            return this.liveChatConfig;
        }

        return this.getChatConfig({ sendCacheHeaders: optionalParams?.sendCacheHeaders || false });
    }

    private getChatTokenParams(optionalParams?: GetChatTokenOptionalParams, reconnectId = this.reconnectId): IGetChatTokenOptionalParams {
        const params: IGetChatTokenOptionalParams = {};
        if (this.authenticatedUserToken) params.authenticatedUserToken = this.authenticatedUserToken;
        if ((this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable) ||
            (this.isChatReconnect && !this.chatSDKConfig.chatReconnect?.disable && !this.isPersistentChat)) {
            params.reconnectId = reconnectId as string;
        }
        if (optionalParams?.refreshToken === true) params.refreshToken = true;
        if (this.botCSPId) params.MsOcBotApplicationId = this.botCSPId;
        return params;
    }

    public async getChatToken(cached = true, optionalParams?: GetChatTokenOptionalParams): Promise<IChatToken> {
        return this.internalGetChatToken(cached, optionalParams);
    }

    private async internalGetChatToken(cached: boolean, optionalParams?: GetChatTokenOptionalParams, staged?: { client: OCSDK; replacement: ChatRestore }): Promise<IChatToken> {
        const requestId = this.requestId;
        const marker = cached ? this.scenarioMarker : this.createScenarioMarker();
        marker.startScenario(TelemetryEvent.GetChatToken, { RequestId: requestId });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(marker, TelemetryEvent.GetChatToken);
        }

        if (!cached) {
            const originalToken = this.chatToken;
            try {
                const generation = this.chatSessionGeneration;
                const signIn = this.signInGeneration;
                const shared: OCSDK = this.OCClient;
                const key = shared.sessionId;
                const ownsCredentials = () => originalToken === this.chatToken && key === shared.sessionId;
                const assertOwner = () => {
                    if (generation !== this.chatSessionGeneration || signIn !== this.signInGeneration ||
                        requestId !== this.requestId || shared !== this.OCClient ||
                        (!staged && originalToken.chatId && originalToken.chatId !== this.chatToken.chatId)) {
                        throw new Error("Chat token request no longer belongs to the current session");
                    }
                };
                await this.ensureFreshAuthToken("GetChatToken");
                assertOwner();
                const reconnectId = staged ? staged.replacement.reconnectId || null : this.reconnectId;
                const params = this.getChatTokenParams(optionalParams, reconnectId);
                if (staged) {
                    staged.replacement.chatToken = this.toChatToken(await staged.client.getChatToken(requestId, params));
                    assertOwner();
                } else if (ownsCredentials()) {
                    const { client, commitNonce } = this.createTokenClient(key);
                    const chatToken = await shared.getChatToken.call(client, requestId, params);
                    assertOwner();
                    // The auth-code nonce can advance independently of the chat token and session key.
                    if (ownsCredentials()) {
                        this.setChatToken(chatToken);
                        shared.sessionId = client.sessionId;
                        this.sessionId = client.sessionId || null;
                        commitNonce();
                    }
                }
            } catch (error) {
                const telemetryData = {
                    RequestId: requestId,
                    ChatId: originalToken?.chatId as string,
                };

                if (isClientIdNotFoundErrorMessage(error)) {
                    exceptionThrowers.throwAuthContactIdNotFoundFailure(error, marker, TelemetryEvent.GetChatToken, telemetryData);
                } else {
                    exceptionThrowers.throwChatTokenRetrievalFailure(error, marker, TelemetryEvent.GetChatToken, telemetryData);
                }
            }
        }

        const token = staged?.replacement.chatToken ?? this.chatToken;
        marker.completeScenario(TelemetryEvent.GetChatToken, {
            RequestId: requestId,
            ChatId: token.chatId as string
        });
        return token;
    }

    public setChatToken(chatToken: FetchChatTokenResponse): void {
        this.chatToken = this.toChatToken(chatToken);
        if (this.uploadCredential) {
            if (this.uploadCredential.current.chatId === this.chatToken.chatId) this.uploadCredential.current = this.chatToken;
            else this.uploadCredential = undefined;
        }
        if (this.OCClient.sessionId) {
            this.sessionId = this.OCClient.sessionId;
        }
    }

    private toChatToken(chatToken: FetchChatTokenResponse): IChatToken {
        const { ChatId: chatId, Token: token, RegionGtms: regionGtms, ExpiresIn: expiresIn, VisitorId: visitorId, VoiceVideoCallToken: voiceVideoCallToken, ACSEndpoint: acsEndpoint, AttachmentConfiguration: attachmentConfiguration } = chatToken;
        const result: IChatToken = {
            chatId,
            regionGTMS: JSON.parse(regionGtms as string),
            requestId: this.requestId,
            token,
            expiresIn,
            visitorId,
            voiceVideoCallToken,
            acsEndpoint,
        };

        if (attachmentConfiguration && attachmentConfiguration.AttachmentServiceEndpoint) {
            result.amsEndpoint = attachmentConfiguration.AttachmentServiceEndpoint;
        }
        return result;
    }

    /**
     * Creates the ACS token refresher used to renew the chat token before it expires. Returns undefined, which keeps
     * the existing behavior, unless renewal is enabled in the chat config, not disabled in the SDK config and
     * supported by the installed OCSDK. The refresher never throws and falls back to the current token on failure.
     */
    private createChatTokenRefresher(initialToken: string, restore?: ChatRestore): ChatTokenRefresher | undefined {
        try {
            const requestId = restore ? restore.requestId : this.requestId;
            const reconnectId = restore ? restore.reconnectId : this.reconnectId;
            const chatId = restore ? restore.chatToken.chatId : this.chatToken?.chatId;
            if (this.liveChatVersion !== LiveChatVersion.V2
                || this.chatSDKConfig?.chatTokenRenewal?.disable === true
                || parseLowerCaseString(this.liveChatConfig?.LcwFcbConfiguration?.lcwChatTokenRenewalEnabled) !== "true"
                || typeof this.OCClient?.renewChatToken !== "function"
                || !initialToken
                || !chatId
                || !requestId) {
                return undefined;
            }

            const generation = this.chatSessionGeneration;
            const ownsChat = () => {
                if (this.isEndingChat || restore?.state === "failed") return false;
                if (restore?.state === "pending") return this.chatSessionGeneration === generation && restore.signIn === this.signInGeneration;
                return this.chatSessionGeneration === generation + (restore ? 1 : 0)
                    && this.requestId === requestId && this.chatToken?.chatId === chatId;
            };
            // Staging another join pauses renewal, but the current chat still owns its sign-in.
            const isChatActive = () => ownsChat() && (restore?.state === "pending" || this.pendingDirectJoin?.state !== "pending");
            // A reconnected chat is found by its reconnect id, not by the new request id
            const renewalId = reconnectId || requestId;
            const telemetryData = {
                RequestId: requestId,
                ChatId: chatId
            };

            // A timed-out attempt can still finish. Only the response accepted by the refresher owns its nonce.
            const nonceUpdates = new WeakMap<RenewedChatToken, () => void>();
            const forSignIn = (signIn: number, token: string, marker: ScenarioMarker) => createChatTokenRefresher({
                initialToken: token,
                chatId,
                isChatActive: () => isChatActive() && signIn === this.signInGeneration,
                renewChatToken: async () => {
                    const sessionKey = restore?.state === "pending" ? restore.sessionId || undefined : this.OCClient.sessionId;
                    const { client, commitNonce } = this.createTokenClient(sessionKey, restore);
                    const renewChatTokenOptionalParams: { authenticatedUserToken?: string } = {};
                    const authenticatedUserToken = await this.getAuthenticatedUserTokenForChatTokenRenewal();
                    if (authenticatedUserToken) {
                        renewChatTokenOptionalParams.authenticatedUserToken = authenticatedUserToken;
                    }

                    if (!isChatActive() || signIn !== this.signInGeneration) throw new Error("ChatNotActive");
                    const renewed = await client.renewChatToken(renewalId, renewChatTokenOptionalParams);
                    nonceUpdates.set(renewed, commitNonce);
                    return renewed;
                },
                isNonRetriableStatus: (statusCode: number) => (this.authenticatedUserToken ? authenticatedNonRetriableStatusCodes : defaultNonRetriableStatusCodes).includes(statusCode),
                maxConsecutiveFailures: this.chatSDKConfig?.chatTokenRenewal?.maxConsecutiveFailures,
                maxRetryCooldownInMs: this.chatSDKConfig?.chatTokenRenewal?.maxRetryCooldownInMs,
                maxConsecutiveAuthFailures: this.chatSDKConfig?.chatTokenRenewal?.maxConsecutiveAuthFailures,
                onRenewed: (renewed: RenewedChatToken) => {
                    nonceUpdates.get(renewed)?.();
                    const pending = restore?.state === "pending" ? restore : undefined;
                    const token = pending ? pending.chatToken : this.chatToken;
                    const updated = {
                        ...token,
                        token: renewed.Token,
                        expiresIn: renewed.ExpiresIn !== undefined && renewed.ExpiresIn !== null ? String(renewed.ExpiresIn) : token.expiresIn,
                        voiceVideoCallToken: renewed.VoiceVideoCallToken ?? token.voiceVideoCallToken
                    };
                    // Keep issuer metadata with this exact renewal, including while a join is pending.
                    if (typeof renewed.ExpiresOn === "string") {
                        const expiresOn = Date.parse(renewed.ExpiresOn);
                        if (Number.isFinite(expiresOn)) this.renewalExpiries.set(updated, expiresOn);
                    }
                    if (pending) {
                        pending.chatToken = updated;
                        return;
                    }
                    this.chatToken = updated;
                    if (this.uploadCredential) this.uploadCredential.current = updated;
                    if (this.conversation && this.joinedDownloadToken?.credential.chatId === chatId) this.rememberDownloadToken(updated);
                    this.refreshAttachmentClientToken(chatId);
                    this.notifyChatTokenRenewed(requestId, chatId);
                },
                onStart: () => marker.startScenario(TelemetryEvent.RenewChatToken, telemetryData),
                onSuccess: () => marker.completeScenario(TelemetryEvent.RenewChatToken, telemetryData),
                onSkipped: () => marker.completeScenario(TelemetryEvent.RenewChatToken, {
                    ...telemetryData,
                    CustomProperties: JSON.stringify({ reason: "ChatNotActive" })
                }),
                onFailure: (reason: string, error?: unknown) => {
                    const exceptionDetails = {
                        response: reason,
                        errorObject: error !== undefined ? `${error}` : undefined
                    };

                    marker.failScenario(TelemetryEvent.RenewChatToken, {
                        ...telemetryData,
                        ExceptionDetails: JSON.stringify(exceptionDetails)
                    });
                },
                onStopped: (details: ChatTokenRenewalStoppedDetails) => {
                    try {
                        this.scenarioMarker.singleRecord(TelemetryEvent.ChatTokenRenewalStopped, {
                            ...telemetryData,
                            CustomProperties: JSON.stringify({
                                reason: details.reason,
                                failures: details.failures,
                                lastFailure: details.lastFailure
                            })
                        });
                    } catch {
                        // Telemetry failures must not stop the notification
                    }

                    if (restore?.state === "pending") {
                        restore.stoppedReason = details.reason;
                    } else if (isChatActive()) {
                        this.notifyChatTokenRenewalStopped(requestId, chatId, details.reason);
                    }
                }
            });

            // A new sign-in must not join an old renewal or inherit its stop/cooldown state.
            let signIn = this.signInGeneration;
            let refresher = forSignIn(signIn, initialToken, this.scenarioMarker);
            const currentToken = () => (restore?.state === "pending" ? restore.chatToken : this.chatToken).token || initialToken;
            const refresh = async (recover: boolean) => {
                const owner = this.signInGeneration;
                if (signIn !== owner && ownsChat()) {
                    signIn = owner;
                    refresher = forSignIn(owner, currentToken(), this.scenarioMarker.createScope());
                }
                const token = await (recover ? refresher.recoverFromUnauthorized() : refresher());
                return owner !== this.signInGeneration && ownsChat() ? currentToken() : token;
            };
            return Object.assign(() => refresh(false), { recoverFromUnauthorized: () => refresh(true) });
        } catch {
            return undefined;
        }
    }

    private notifyChatTokenRenewalStopped(requestId: string, chatId: string, reason: ChatTokenRenewalStopReason): void {
        const reportFailure = (response: "ListenerThrew" | "ListenerRejected"): void => {
            try {
                const telemetryData = { RequestId: requestId, ChatId: chatId };
                this.scenarioMarker.startScenario(TelemetryEvent.ChatTokenRenewalStoppedListener, telemetryData);
                this.scenarioMarker.failScenario(TelemetryEvent.ChatTokenRenewalStoppedListener, {
                    ...telemetryData,
                    ExceptionDetails: JSON.stringify({ response })
                });
            } catch {
                // Subscriber telemetry must not affect the chat or become an unhandled rejection.
            }
        };

        Array.from(this.chatTokenRenewalStoppedListeners).forEach(listener => {
            if (this.isEndingChat || this.requestId !== requestId || this.chatToken?.chatId !== chatId
                || !this.chatTokenRenewalStoppedListeners.has(listener)) {
                return;
            }
            try {
                Promise.resolve(listener({ reason })).catch(() => reportFailure("ListenerRejected"));
            } catch {
                reportFailure("ListenerThrew");
            }
        });
    }

    private notifyChatTokenRenewed(requestId: string, chatId: string): void {
        const reportFailure = (response: "ListenerThrew" | "ListenerRejected"): void => {
            try {
                const telemetryData = { RequestId: requestId, ChatId: chatId };
                this.scenarioMarker.startScenario(TelemetryEvent.ChatTokenRenewedListener, telemetryData);
                this.scenarioMarker.failScenario(TelemetryEvent.ChatTokenRenewedListener, {
                    ...telemetryData,
                    ExceptionDetails: JSON.stringify({ response })
                });
            } catch {
                // Subscriber telemetry must not affect renewal or become an unhandled rejection.
            }
        };

        Array.from(this.chatTokenRenewedListeners).forEach(listener => {
            if (this.isEndingChat || this.requestId !== requestId || this.chatToken?.chatId !== chatId
                || !this.chatTokenRenewedListeners.has(listener)) {
                return;
            }
            try {
                Promise.resolve(listener()).catch(() => reportFailure("ListenerRejected"));
            } catch {
                reportFailure("ListenerThrew");
            }
        });
    }

    /**
     * Gives the renewed chat token to the attachment client, which keeps the token it was initialized with and uses
     * it for every upload and download. Runs in the background and never throws: on failure, attachments keep using
     * the previous token as they did before renewal existed.
     */
    private refreshAttachmentClientToken(chatId: string): void {
        try {
            const amsClient = this.AMSClient;
            const chatToken = this.chatToken;
            if (!this.isAMSClientAllowed
                || this.AMSClientLoadCurrentState !== AMSClientLoadStates.LOADED
                || !amsClient
                || typeof amsClient.initialize !== "function"
                || chatToken?.chatId !== chatId
                || !chatToken.token) {
                return;
            }

            const telemetryData = {
                RequestId: this.requestId,
                ChatId: chatId
            };

            this.scenarioMarker.startScenario(TelemetryEvent.RefreshAttachmentClientToken, telemetryData);
            Promise.resolve()
                .then(() => amsClient.initialize({ chatToken: chatToken as OmnichannelChatToken }))
                .then(() => {
                    this.scenarioMarker.completeScenario(TelemetryEvent.RefreshAttachmentClientToken, telemetryData);
                }, (error: unknown) => {
                    this.scenarioMarker.failScenario(TelemetryEvent.RefreshAttachmentClientToken, {
                        ...telemetryData,
                        ExceptionDetails: JSON.stringify({ errorObject: `${error}` })
                    });
                })
                .catch(() => {
                    // Telemetry failures must not surface
                });
        } catch {
            // Attachments keep using the previous token
        }
    }

    /**
     * Creates request recovery for HTTP 401 and on-demand expired-token access. Returns null, which keeps the
     * existing behavior, unless chat token renewal is enabled and recovery is
     * not disabled in the SDK config.
     */
    private createChatTokenUnauthorizedRecovery(initialToken: string, tokenRefresher: ChatTokenRefresher | undefined, telemetryData: { RequestId: string; ChatId: string }): ChatTokenUnauthorizedRecovery | null {
        try {
            if (!tokenRefresher
                || this.chatSDKConfig?.chatTokenRenewal?.disableUnauthorizedRecovery === true
                || !initialToken) {
                return null;
            }

            return createChatTokenUnauthorizedRecovery({
                initialToken,
                refreshToken: tokenRefresher.recoverFromUnauthorized,
                onStart: () => this.scenarioMarker.startScenario(TelemetryEvent.ChatTokenUnauthorizedRecovery, telemetryData),
                onSuccess: (_source: UnauthorizedRecoverySource, usedExistingToken: boolean) => {
                    if (!usedExistingToken) {
                        this.scenarioMarker.completeScenario(TelemetryEvent.ChatTokenUnauthorizedRecovery, telemetryData);
                    }
                },
                onFailure: (source: UnauthorizedRecoverySource, reason: UnauthorizedRecoveryFailureReason) => {
                    this.scenarioMarker.failScenario(TelemetryEvent.ChatTokenUnauthorizedRecovery, {
                        ...telemetryData,
                        ExceptionDetails: JSON.stringify({ response: reason, source })
                    });
                }
            });
        } catch {
            return null;
        }
    }

    /**
     * Returns the token of the authenticated user to renew the chat token with, refreshed from the auth token
     * provider when possible because the token used to start the chat may have expired. Returns undefined for
     * unauthenticated chats.
     */
    private async getAuthenticatedUserTokenForChatTokenRenewal(): Promise<string | undefined> {
        if (!this.authenticatedUserToken) {
            return undefined;
        }

        if (typeof this.chatSDKConfig?.getAuthToken === "function") {
            try {
                const token = await this.chatSDKConfig.getAuthToken();
                if (typeof token === "string" && token.trim().length > 0) {
                    return token;
                }
            } catch {
                // Fall back to the token the chat was authenticated with
            }
        }

        return this.authenticatedUserToken;
    }

    /**
     * Whether the authenticated user token is refreshed before authenticated requests. On for every
     * authenticated chat with a getAuthToken callback unless the host sets authTokenPreflight.disable.
     */
    private isAuthTokenPreflightEnabled(): boolean {
        if (!this.authenticatedUserToken || typeof this.chatSDKConfig?.getAuthToken !== "function") {
            return false;
        }

        return this.chatSDKConfig.authTokenPreflight?.disable !== true;
    }

    /**
     * Refreshes the authenticated user token from getAuthToken when it is about to expire, or always when forced.
     * Concurrent callers share one refresh. Never throws; on failure the current token is kept.
     */
    private async ensureFreshAuthToken(operation: string, force = false): Promise<string | undefined> {
        if (!this.isAuthTokenPreflightEnabled()) {
            return;
        }

        const marginInMs = positiveOrDefault(this.chatSDKConfig.authTokenPreflight?.refreshMarginInMs, defaultAuthTokenRefreshMarginInMs);
        if (!force && !this.authTokenRefreshPromise && !isAuthTokenNearExpiry(this.authenticatedUserToken, marginInMs)) {
            return;
        }

        if (!this.authTokenRefreshPromise) {
            const refresh = this.refreshAuthenticatedUserToken(operation, force ? "forced" : "nearExpiry")
                .finally(() => {
                    if (this.authTokenRefreshPromise === refresh) this.authTokenRefreshPromise = null;
                });
            this.authTokenRefreshPromise = refresh;
        }

        return this.authTokenRefreshPromise;
    }

    private async refreshAuthenticatedUserToken(operation: string, reason: string): Promise<string | undefined> {
        const startTime = Date.now();
        const owner = this.captureRequestOwner();
        const previousToken = this.authenticatedUserToken;
        const telemetryData = {
            RequestId: this.requestId || "",
            ChatId: this.chatToken?.chatId as string || "",
            Operation: operation,
            Reason: reason,
            SecondsToExpiryBucket: getSecondsToExpiryBucket(previousToken)
        };

        const marker = this.scenarioMarker.createScope();
        marker.startScenario(TelemetryEvent.EnsureFreshAuthToken, telemetryData);
        let returnedTokenData = {};

        try {
            const timeoutInMs = positiveOrDefault(this.chatSDKConfig.authTokenPreflight?.refreshTimeoutInMs, defaultAuthTokenRefreshTimeoutInMs);
            const token = await withTimeout(Promise.resolve(this.chatSDKConfig.getAuthToken!()), timeoutInMs);
            if (typeof token !== "string" || token.trim().length === 0) {
                throw new Error(ChatSDKErrorName.UndefinedAuthToken);
            }

            // Describes what the provider returned without logging the token, e.g. the same expired token again
            returnedTokenData = getReturnedAuthTokenTelemetry(previousToken, token);

            if (isAuthTokenNearExpiry(token, 0)) {
                throw new Error(authTokenRefreshExpired);
            }

            // The provider may resolve after the chat has ended or the token was replaced, e.g. by mid-conversation authentication
            if (owner.isCurrent() && this.authenticatedUserToken === previousToken) {
                this.authenticatedUserToken = token;
                if (token !== previousToken) {
                    this.reconcilePendingAgentEndCheck();
                }
            }

            marker.completeScenario(TelemetryEvent.EnsureFreshAuthToken, {
                ...telemetryData,
                ...returnedTokenData,
                ElapsedTimeInMilliseconds: Date.now() - startTime
            });
            // A saved request can still use its refresh after end or replacement, without updating the new chat.
            if (owner.sameSignIn() && this.authenticatedUserToken === previousToken) return token;
        } catch (error) {
            marker.failScenario(TelemetryEvent.EnsureFreshAuthToken, {
                ...telemetryData,
                TokenChanged: "false",
                ...returnedTokenData,
                ElapsedTimeInMilliseconds: Date.now() - startTime,
                ExceptionDetails: getAuthTokenRefreshFailureReason(error)
            });
        }
    }

    /**
     * Runs an idempotent request with a fresh authenticated user token. When the preflight is enabled and the request
     * is rejected with HTTP 401, the token is refreshed and the request is retried once with the new token.
     * Must not be used for requests that are not safe to replay, like sending a message.
     */
    private async withAuthTokenRetry<T>(operation: string, request: (authenticatedUserToken: string | null) => Promise<T> | T, isCurrent?: () => boolean): Promise<T> {
        const refreshed = await this.ensureFreshAuthToken(operation);
        if (isCurrent && !isCurrent()) throw new Error("Chat session changed before dispatch");
        const currentToken = this.authenticatedUserToken;
        const usedToken = refreshed ?? currentToken;

        try {
            return await request(usedToken);
        } catch (error) {
            if ((isCurrent && !isCurrent()) || !isUnauthorizedError(error) || !this.isAuthTokenPreflightEnabled()) {
                throw error;
            }

            this.scenarioMarker.singleRecord(TelemetryEvent.AuthTokenRejected, {
                RequestId: this.requestId || "",
                ChatId: this.chatToken?.chatId as string || "",
                Operation: operation,
                SecondsToExpiryBucket: getSecondsToExpiryBucket(usedToken)
            });

            let retryToken = this.authenticatedUserToken;
            if (retryToken === currentToken) {
                const fresh = await this.ensureFreshAuthToken(operation, true);
                retryToken = this.authenticatedUserToken === currentToken ? fresh ?? usedToken : this.authenticatedUserToken;
            }

            if ((isCurrent && !isCurrent()) || retryToken === usedToken) {
                throw error;
            }

            return await request(retryToken);
        }
    }

    /**
     * Retries a pending agent-end check after a new sign-in token arrives. Runs at most a few times per pending check
     * and never in parallel; fetchConversationDetails applies the result.
     */
    private reconcilePendingAgentEndCheck(): void {
        const pendingCheck = this.pendingAgentEndCheck;
        if (!pendingCheck || this.pendingAgentEndReconcilePromise || !this.isPendingAgentEndCheckFor(this.requestId, this.chatToken?.chatId)) {
            return;
        }

        if (pendingCheck.reconcileAttempts >= maxPendingAgentEndReconcileAttempts) {
            this.pendingAgentEndCheck = null;
            this.scenarioMarker.singleRecord(TelemetryEvent.PendingAgentEndCheckSettled, {
                RequestId: pendingCheck.requestId,
                ChatId: this.chatToken?.chatId as string || "",
                Outcome: "Abandoned"
            });
            return;
        }

        pendingCheck.reconcileAttempts++;
        this.pendingAgentEndReconcilePromise = Promise.resolve()
            .then(() => this.fetchConversationDetails({}, true))
            .then(() => undefined, error => {
                if (error?.response?.status === 404 && this.pendingAgentEndCheck === pendingCheck
                    && this.isPendingAgentEndCheckFor(this.requestId, this.chatToken?.chatId)) {
                    pendingCheck.settle(LiveWorkItemState.Closed);
                }
            })
            .finally(() => {
                this.pendingAgentEndReconcilePromise = null;
            });
    }

    /**
     * closeChat() may swap requestId for reconnectId on reconnect sessions, so the chat id also identifies the chat.
     * The pending check is dropped on teardown, so it never matches a later session.
     */
    private isPendingAgentEndCheckFor(requestId: string, chatId: string | undefined): boolean {
        const pendingCheck = this.pendingAgentEndCheck;
        if (!pendingCheck || this.pendingDirectJoin?.state === "pending") {
            return false;
        }

        return pendingCheck.requestId === requestId || (!!chatId && pendingCheck.chatId === chatId);
    }

    private withAuthenticatedUserToken<T extends { authenticatedUserToken?: string }>(params: T, authenticatedUserToken: string | null): T {
        return authenticatedUserToken ? { ...params, authenticatedUserToken } : params;
    }

    /**
     * Throws AuthenticationExpired when the host opted in with authTokenPreflight.retainSessionOnAuthExpired and the
     * error is an HTTP 401, so that callers can tell an expired sign-in apart from other failures.
     */
    private throwIfAuthenticationExpired(error: unknown, telemetryEvent: TelemetryEvent, telemetryData: { [key: string]: string } = {}): void {
        if (isUnauthorizedError(error) && this.isAuthTokenPreflightEnabled() && this.chatSDKConfig.authTokenPreflight?.retainSessionOnAuthExpired === true) {
            exceptionThrowers.throwChatSDKError(ChatSDKErrorName.AuthenticationExpired, error, this.scenarioMarker, telemetryEvent, telemetryData);
        }
    }

    /**
     * Throws ConversationClosureRetryable when the host opted in with
     * authTokenPreflight.retainSessionOnRetryableCloseFailure and closing the session may succeed if retried.
     */
    private throwIfClosureRetryable(error: unknown, telemetryEvent: TelemetryEvent, telemetryData: { [key: string]: string } = {}): void {
        if (this.isAuthTokenPreflightEnabled() && this.chatSDKConfig.authTokenPreflight?.retainSessionOnRetryableCloseFailure === true && isRetryableCloseError(error)) {
            exceptionThrowers.throwChatSDKError(ChatSDKErrorName.ConversationClosureRetryable, error, this.scenarioMarker, telemetryEvent, telemetryData);
        }
    }

    public async getCallingToken(): Promise<string> {
        if (this.chatToken && Object.keys(this.chatToken).length === 0) {
            return '';
        }

        if (this.chatToken.voiceVideoCallToken) {
            /* istanbul ignore next */
            this.debug && console.log(`calling:acs`);
            return this.chatToken.voiceVideoCallToken.Token;
        } else {
            /* istanbul ignore next */
            this.debug && console.log(`calling:skype`);
            return this.chatToken.token as string;
        }
    }

    private async recordMessages(messages: OmnichannelMessage[] | ChatMessage[] | IMessage[]): Promise<void> {

        const baseProperties = {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string,
        };

        if (!messages || messages?.length === 0) {
            this.scenarioMarker?.singleRecord(TelemetryEvent.MessageReceived, {
                ...baseProperties,
                CustomProperties: "No messages received",
                Source: MessageSource.GetRestCall
            });
            return;
        }

        try {
            const messageList = messages.map(m => MessagePrinterFactory.printifyMessage(m, PrinterType.Omnichannel));
            this.scenarioMarker?.singleRecord(TelemetryEvent.MessageReceived, {
                ...baseProperties,
                CustomProperties: JSON.stringify(messageList),
                Source: MessageSource.GetRestCall
            });
        } catch (error) {
            // this is reachable when the chat is ended before all messages are recorded in telemetry
            console.warn(`Error while recording messages: ${error}`);
        }

    }

    public async getMessages(): Promise<GetMessagesResponse> {
        this.scenarioMarker.startScenario(TelemetryEvent.GetMessages, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetMessages);
        }

        try {
            const messages = this.liveChatVersion === LiveChatVersion.V1
                ? (await (this.conversation as IConversation)?.getMessages())?.map(message =>
                    createOmnichannelMessage(message, { liveChatVersion: LiveChatVersion.V1 }))
                : await (this.conversation as ACSConversation)?.getMessages();
            this.recordMessages(messages);

            this.scenarioMarker.completeScenario(TelemetryEvent.GetMessages, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            });

            return messages as GetMessagesResponse;
        } catch {
            this.scenarioMarker.failScenario(TelemetryEvent.GetMessages, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            });
        }
    }

    public async getDataMaskingRules(): Promise<MaskingRules> {
        return this.dataMaskingRules;
    }

    private transformMessage(message: ChatSDKMessage): ChatSDKMessage {
        if (this.isMaskingDisabled) {
            return message;
        }
        let { content } = message;

        if(this.regexCompiledForDataMasking.length === 0) {
            return message;
        }

        for (const regex of this.regexCompiledForDataMasking) {
            try {
                const input = content;
                let maskedContent = "";
                let nextIndex = 0;
                let match: RegExpExecArray | null;
                let lastIndex = -1;
                regex.lastIndex = 0;
                while ((match = regex.exec(input)) !== null) {
                    const filter = this.maskingRegexFilters.get(regex);
                    if (filter && !filter(input, match)) {
                        regex.lastIndex = match.index + 1;
                        continue;
                    }
                    // Prevent infinite loop from zero-width matches
                    if (regex.lastIndex === lastIndex) {
                        this.debug && console.warn(`[OmnichannelChatSDK][transformMessage] Data masking regex caused zero-width match, skipping rule ${regex}`);
                        break;
                    }
                    lastIndex = regex.lastIndex;

                    maskedContent += input.slice(nextIndex, match.index) + match[0].replace(/./g, () => this.maskingCharacter);
                    nextIndex = match.index + match[0].length;
                }
                content = maskedContent + input.slice(nextIndex);
            } catch (error) {
                // Log error for invalid regex but continue processing other rules
                this.debug && console.error(`[OmnichannelChatSDK][transformMessage] Data masking regex failed for rule ${regex}: ${error}`);
            }
        }
        message.content = content;
        return message;
    }

    public async sendMessage(message: ChatSDKMessage): Promise<OmnichannelMessage | void> {
        this.scenarioMarker.startScenario(TelemetryEvent.SendMessages, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.SendMessages);
        }

        this.transformMessage(message);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sendMessageRequest: any = {
            content: message.content,
        }

        sendMessageRequest.metadata = {
            widgetId: this.omnichannelConfig.widgetId,
            clientMessageId: Date.now().toString()
        }

        if (message.metadata) {
            sendMessageRequest.metadata = { ...sendMessageRequest.metadata, ...message.metadata };
        }

        try {
            const chatMessage = await (this.conversation as ACSConversation)?.sendMessage(sendMessageRequest);

            this.scenarioMarker.completeScenario(TelemetryEvent.SendMessages, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            });

            return chatMessage;
        } catch (error) {
            const diagnostics = getSendErrorDiagnostics(error);
            const exceptionDetails: ChatSDKExceptionDetails = {
                response: ChatSDKErrorName.ChatSDKSendMessageFailed
            };
            this.scenarioMarker.failScenario(TelemetryEvent.SendMessages, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string,
                HttpStatus: String(diagnostics.httpResponseStatusCode ?? "None"),
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            throw new ChatSDKError(ChatSDKErrorName.ChatSDKSendMessageFailed,
                diagnostics.httpResponseStatusCode, exceptionDetails, diagnostics);
        }
    }

    public async onNewMessage(onNewMessageCallback: CallableFunction, optionalParams: OnNewMessageOptionalParams = {}): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.OnNewMessage, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.OnNewMessage);
        }

        if (this.liveChatVersion === LiveChatVersion.V2) {
            const postedMessages = new Set();
            const customerId = this.chatToken.visitorId || 'teamsvisitor';
            const customerMessageUpdates = new MessageUpdateTracker();
            const getNewCustomerVersion = (message: { id: string }): string | undefined => {
                const version = getMessageVersion(message);
                if (version === undefined) {
                    this.scenarioMarker.singleRecord(TelemetryEvent.OnNewMessage, {
                        RequestId: this.requestId,
                        ChatId: this.chatToken.chatId as string,
                        ExceptionDetails: "InvalidCustomerMessageVersion"
                    });
                    console.warn("[OmnichannelChatSDK][onNewMessage] Invalid customer message version");
                    return undefined;
                }
                return customerMessageUpdates.shouldDeliver(message.id, version) ? version : undefined;
            };

            if (optionalParams?.rehydrate) {
                this.debug && console.log('[OmnichannelChatSDK][onNewMessage] rehydrate');
                const messages = await this.getMessages() as OmnichannelMessage[];
                for (const message of messages.reverse()) {
                    const { id } = message;
                    if (postedMessages.has(id)) {
                        continue;
                    }
                    message.role ??= getMessageRole(message, customerId);
                    const customerVersion = message.role === Role.User ? getMessageVersion(message) : undefined;

                    postedMessages.add(id);
                    onNewMessageCallback(message);
                    if (customerVersion !== undefined) {
                        customerMessageUpdates.markDelivered(id, customerVersion);
                    }
                }
            }

            try {
                const registerOnNewMessageOptionalParams: ACSRegisterOnNewMessageOptionalParams = {
                    disablePolling: false
                };

                if (optionalParams?.pollingInterval) {
                    registerOnNewMessageOptionalParams.pollingInterval = optionalParams?.pollingInterval;
                }

                if (optionalParams?.disablePolling === true) {
                    registerOnNewMessageOptionalParams.disablePolling = optionalParams?.disablePolling;
                }

                (this.conversation as ACSConversation)?.registerOnNewMessage((event: ChatMessageReceivedEvent | ChatMessageEditedEvent) => {
                    const { id } = event;
                    const isChatMessageEditedEvent = Object.keys(event).includes("editedOn");

                    console.log("[OmnichannelChatSDK][onNewMessage] New message received");
                    console.log("[OmnichannelChatSDK][onNewMessage] isChatMessageEditedEvent=>", isChatMessageEditedEvent);

                    // Guard message transformation: createOmnichannelMessage() can throw
                    // (e.g. unexpected event shape). Without this, the throw became an
                    // unhandled rejection in the WebSocket callback, breaking the callback
                    // chain so the customer's onNewMessage never fired. Record telemetry
                    // and skip the bad message instead of letting it break reception.
                    //
                    // Use singleRecord (fire-and-forget) rather than failScenario: by the
                    // time this callback fires for an incoming message, the OnNewMessage
                    // scenario has already been completed (and removed from the telemetry
                    // map) further below, so failScenario would short-circuit on its
                    // "event has not started" guard and never emit.
                    let omnichannelMessage;
                    try {
                        omnichannelMessage = createOmnichannelMessage(event, {
                            liveChatVersion: this.liveChatVersion,
                            customerId,
                            debug: (this.detailedDebugEnabled ? this.debugACS : this.debug),
                        });
                    } catch (error) {
                        this.scenarioMarker.singleRecord(TelemetryEvent.OnNewMessage, {
                            RequestId: this.requestId,
                            ChatId: this.chatToken.chatId as string,
                            ExceptionDetails: JSON.stringify({ errorObject: `${error}` })
                        });
                        return;
                    }

                    const customerMessage = omnichannelMessage.role === Role.User;
                    if (customerMessage && !isMessageEdited(event)) {
                        return;
                    }
                    const customerVersion = customerMessage ? getNewCustomerVersion(event) : undefined;
                    if (customerMessage && customerVersion === undefined) {
                        return;
                    }
                    // send callback for new messages or edited existent messages
                    if (customerMessage || !postedMessages.has(id) || isChatMessageEditedEvent) {
                        onNewMessageCallback(omnichannelMessage);
                        if (customerVersion !== undefined) {
                            customerMessageUpdates.markDelivered(id, customerVersion);
                        }
                        console.log("[OmnichannelChatSDK][onNewMessage] Message posted");
                        postedMessages.add(id);
                    }
                }, registerOnNewMessageOptionalParams);

                this.scenarioMarker.completeScenario(TelemetryEvent.OnNewMessage, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            } catch {
                this.scenarioMarker.failScenario(TelemetryEvent.OnNewMessage, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            }
        }
    }

    public async sendTypingEvent(): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.SendTypingEvent, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.SendTypingEvent);
        }

        if (this.liveChatVersion === LiveChatVersion.V2) {
            try {
                // sendTyping fail for auth/persistent chat with stale token.
                // Fire & forget so ACS conversation.sendTyping() always runs regardless.
                void this.OCClient.sendTypingIndicator(this.requestId, LiveChatVersion.V2, {
                    customerDisplayName: ACSParticipantDisplayName.Customer
                }).catch(() => {});

                // when ACSClient.joinConversation() failed.
                if (!this.conversation) {
                    return;
                }

                await (this.conversation as ACSConversation).sendTyping();

                this.scenarioMarker.completeScenario(TelemetryEvent.SendTypingEvent, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            } catch (error) {
                this.scenarioMarker.failScenario(TelemetryEvent.SendTypingEvent, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
                throw new Error('SendTypingFailure');
            }
        }
    }

    /**
     * Fetches unread message count for the authenticated user.
     * Auth-only — does not require an active chat session.
     */
    public async getUnreadMessageCount(): Promise<GetUnreadMessageCountResponse> {
        const telemetryData = {
            RequestId: this.requestId || ""
        };

        this.scenarioMarker.startScenario(TelemetryEvent.GetUnreadMessageCount, telemetryData);

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetUnreadMessageCount);
        }

        if (!this.authenticatedUserToken) {
            exceptionThrowers.throwChatSDKError(
                ChatSDKErrorName.UndefinedAuthToken,
                undefined,
                this.scenarioMarker,
                TelemetryEvent.GetUnreadMessageCount,
                telemetryData,
                "getUnreadMessageCount is only supported for authenticated chats"
            );
        }

        try {
            const owner = this.captureRequestOwner();
            const result = await this.withAuthTokenRetry("GetUnreadMessageCount", authenticatedUserToken =>
                owner.send(owner.shared.sessionId, client =>
                    owner.shared.getUnreadMessageCount.call(client, authenticatedUserToken as string)), owner.sameSignIn);

            this.scenarioMarker.completeScenario(TelemetryEvent.GetUnreadMessageCount, telemetryData);
            return result as GetUnreadMessageCountResponse;
        } catch (error) {
            const httpError = error as {
                response?: {
                    status?: number;
                    data?: {
                        code?: string;
                    };
                };
            };
            const statusCode = httpError?.response?.status;
            const faultCode = httpError?.response?.data?.code;

            if (statusCode === 401 || statusCode === 403) {
                exceptionThrowers.throwChatSDKError(ChatSDKErrorName.AuthenticationFailure, error, this.scenarioMarker, TelemetryEvent.GetUnreadMessageCount, telemetryData);
            }
            if (statusCode === 404 && faultCode === "Unsupported") {
                exceptionThrowers.throwChatSDKError(ChatSDKErrorName.FeatureDisabled, error, this.scenarioMarker, TelemetryEvent.GetUnreadMessageCount, telemetryData);
            }
            if (statusCode === 404) {
                exceptionThrowers.throwChatSDKError(ChatSDKErrorName.InvalidConversation, error, this.scenarioMarker, TelemetryEvent.GetUnreadMessageCount, telemetryData, "Chat configuration or unread-count endpoint unavailable");
            }
            return exceptionThrowers.throwUnreadMessageCountRetrievalFailure(error, this.scenarioMarker, TelemetryEvent.GetUnreadMessageCount, telemetryData);
        }
    }

    /**
     * Sends a read receipt for a specific message.
     * Authenticated: calls MRT (updates NRD + forwards to ACS).
     * Unauthenticated: calls ACS directly.
     */
    public async sendReadReceipt(messageId: string): Promise<void> {
        const telemetryData = {
            RequestId: this.requestId,
            ChatId: this.chatToken?.chatId as string || ""
        };

        this.scenarioMarker.startScenario(TelemetryEvent.SendReadReceipt, telemetryData);

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.SendReadReceipt);
        }

        if (!messageId) {
            exceptionThrowers.throwSendReadReceiptInvalidParams(this.scenarioMarker, TelemetryEvent.SendReadReceipt, telemetryData);
        }

        try {
            if (this.authenticatedUserToken) {
                // Authenticated: call MRT which updates NRD and forwards to ACS
                const owner = this.captureRequestOwner();
                await this.withAuthTokenRetry("SendReadReceipt", authenticatedUserToken =>
                    owner.send(owner.shared.sessionId, client => owner.shared.sendReadReceipt.call(client, owner.requestId, messageId, authenticatedUserToken as string)),
                () => !this.isEndingChat && owner.isCurrent());
            } else {
                // Unauthenticated: call ACS directly (no MRT, no NRD)
                if (!this.conversation) {
                    exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.SendReadReceipt);
                }
                await (this.conversation as ACSConversation).sendReadReceipt(messageId);
            }

            this.scenarioMarker.completeScenario(TelemetryEvent.SendReadReceipt, telemetryData);
        } catch (error) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const statusCode = (error as any)?.response?.status;
            if (statusCode === 404) {
                exceptionThrowers.throwChatSDKError(ChatSDKErrorName.InvalidConversation, error, this.scenarioMarker, TelemetryEvent.SendReadReceipt, telemetryData, "Conversation not found");
            }
            if (statusCode === 400) {
                exceptionThrowers.throwChatSDKError(ChatSDKErrorName.SendReadReceiptInvalidParams, error, this.scenarioMarker, TelemetryEvent.SendReadReceipt, telemetryData, "Invalid parameters");
            }
            exceptionThrowers.throwSendReadReceiptFailure(error, this.scenarioMarker, TelemetryEvent.SendReadReceipt, telemetryData);
        }
    }

    public async onTypingEvent(onTypingEventCallback: CallableFunction): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.OnTypingEvent, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.OnTypingEvent);
        }

        if (this.liveChatVersion === LiveChatVersion.V2) {
            try {
                (this.conversation as ACSConversation).onTypingEvent(onTypingEventCallback);

                this.scenarioMarker.completeScenario(TelemetryEvent.OnTypingEvent, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            } catch {
                this.scenarioMarker.failScenario(TelemetryEvent.OnTypingEvent, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            }
        } else {
            try {
                this.conversation?.registerOnNewMessage((message: IRawMessage) => {
                    const { messageType } = message;

                    // Filter out customer messages
                    if (isCustomerMessage(message)) {
                        return;
                    }

                    if (messageType === MessageType.Typing) {
                        onTypingEventCallback(message);
                    }
                });

                this.scenarioMarker.completeScenario(TelemetryEvent.OnTypingEvent, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            } catch {
                this.scenarioMarker.failScenario(TelemetryEvent.OnTypingEvent, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                });
            }
        }
    }

    /**
     * Subscribes to ACS-driven streaming message chunks for progressive bot message rendering.
     * Each chunk contains the full assembled text so far (not just the delta).
     * Existing onNewMessage consumers continue receiving final messages without changes.
     *
     * Available only in LiveChatVersion.V2. Must call startChat() before registering.
     *
     * @param onStreamingMessageCallback - Called for each streaming chunk
     * @param optionalParams - Reserved for future configuration
     * @example
     * chatSDK.onStreamingMessage((message) => {
     *     switch (message.streamingMetadata.streamingMessageType) {
     *         case "streaming": // Update bubble with message.content
     *         case "final":     // Stream complete
     *     }
     * });
     */
    public async onStreamingMessage(
        onStreamingMessageCallback: (message: OmnichannelStreamingMessage) => void,
        optionalParams?: OnStreamingMessageOptionalParams
    ): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.OnStreamingMessage, {
            RequestId: this.requestId,
            ChatId: this.chatToken?.chatId as string ?? ""
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.OnStreamingMessage);
        }

        try {
            if (this.liveChatVersion !== LiveChatVersion.V2) {
                throw new ChatSDKError(ChatSDKErrorName.UnsupportedLiveChatVersion);
            }
            if (!this.conversation) {
                throw new ChatSDKError(ChatSDKErrorName.UninitializedConversation);
            }

            await (this.conversation as ACSConversation).registerOnStreamingMessage(
                onStreamingMessageCallback,
                optionalParams
            );

            this.scenarioMarker.completeScenario(TelemetryEvent.OnStreamingMessage, {
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string ?? ""
            });
        } catch (error) {
            const wrappedError = (error instanceof ChatSDKError)
                ? error
                : new ChatSDKError(
                    ChatSDKErrorName.StreamingSubscriptionFailure,
                    undefined,
                    { response: 'StreamingSubscriptionFailure', errorObject: `${error}` }
                );

            this.scenarioMarker.failScenario(TelemetryEvent.OnStreamingMessage, {
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string ?? "",
                ExceptionDetails: JSON.stringify(wrappedError.exceptionDetails ?? wrappedError.message)
            });

            throw wrappedError;
        }
    }

    public async onAgentEndSession(onAgentEndSessionCallback: (message: IRawThread | ParticipantsRemovedEvent) => void): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.OnAgentEndSession, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.OnAgentEndSession);
        }
        try {
            let agentEndSessionFired = false;
            const checkAgentEndSession = async (event: ParticipantsRemovedEvent, allowFollowUp = true): Promise<void> => {
                if (agentEndSessionFired) {
                    return;
                }

                if (this.isEndingChat) {
                    // Re-check only if endChat() keeps this session; a torn-down session drops it.
                    this.deferAgentEndRecheck(() => { void checkAgentEndSession(event, allowFollowUp); });
                    return;
                }

                const requestId = this.requestId;
                const sessionGeneration = this.chatSessionGeneration;
                const chatId = this.chatToken?.chatId;
                // A lookup can resolve after endChat() released this session; its result must be discarded.
                const isSessionReleased = () => this.pendingDirectJoin?.state === "pending" ||
                    sessionGeneration !== this.chatSessionGeneration || chatId !== this.chatToken?.chatId;
                // Retry: the backend conversation state may lag behind the ACS participantsRemoved event
                const maxRetries = 3;
                const retryDelayMs = 2000;
                const followUpDelayMs = 10000;
                for (let attempt = 1; attempt <= maxRetries; attempt++) {
                    if (isSessionReleased()) {
                        return;
                    }
                    if (this.isEndingChat && chatId === this.chatToken?.chatId) {
                        this.deferAgentEndRecheck(() => { void checkAgentEndSession(event, allowFollowUp); });
                    }
                    if (this.isEndingChat || requestId !== this.requestId) {
                        return;
                    }

                    let liveWorkItemDetails;
                    try {
                        liveWorkItemDetails = await this.fetchConversationDetails({}, true);
                    } catch (error) {
                        if (isSessionReleased()) {
                            return;
                        }

                        const statusCode = (error as { response?: { status?: number } })?.response?.status;
                        this.scenarioMarker.singleRecord(TelemetryEvent.ConversationDetailsLookupFailed, {
                            RequestId: this.requestId,
                            ChatId: this.chatToken?.chatId as string,
                            Attempt: String(attempt),
                            StatusCode: String(statusCode ?? ""),
                            IsFinalAttempt: String(attempt >= maxRetries),
                            IsFollowUp: String(!allowFollowUp)
                        });

                        if (this.isEndingChat && chatId === this.chatToken?.chatId) {
                            this.deferAgentEndRecheck(() => { void checkAgentEndSession(event, allowFollowUp); });
                        }
                        if (this.isEndingChat || requestId !== this.requestId) {
                            return;
                        }

                        if (statusCode !== 404 && attempt < maxRetries) {
                            await new Promise(resolve => setTimeout(resolve, retryDelayMs));

                            if (isSessionReleased()) {
                                return;
                            }

                            if (this.isEndingChat) {
                                this.deferAgentEndRecheck(() => { void checkAgentEndSession(event, allowFollowUp); });
                                return;
                            }
                            continue;
                        }

                        if (isUnauthorizedError(error) && this.isAuthTokenPreflightEnabled()) {
                            if (!this.isEndingChat && requestId === this.requestId) {
                                this.retainPendingAgentEndCheck(requestId, () => {
                                    if (agentEndSessionFired || this.isEndingChat || isSessionReleased()) {
                                        return;
                                    }
                                    agentEndSessionFired = true;
                                    onAgentEndSessionCallback(event);
                                    this.stopPolling();
                                });
                            }
                            return;
                        }

                        if (statusCode !== 404) {
                            if (allowFollowUp && (statusCode === undefined || statusCode === 408 || statusCode === 429 || statusCode >= 500)) {
                                setTimeout(() => {
                                    if (!isSessionReleased() && requestId === this.requestId && !agentEndSessionFired) {
                                        void checkAgentEndSession(event, false);
                                    }
                                }, followUpDelayMs);
                            }
                            return;
                        }

                        liveWorkItemDetails = { state: LiveWorkItemState.Closed };
                    }

                    if (isSessionReleased()) {
                        return;
                    }

                    if (this.isEndingChat && chatId === this.chatToken?.chatId) {
                        this.deferAgentEndRecheck(() => { void checkAgentEndSession(event, allowFollowUp); });
                    }
                    if (this.isEndingChat || requestId !== this.requestId) {
                        return;
                    }

                    if (liveWorkItemDetails.state == LiveWorkItemState.WrapUp || liveWorkItemDetails.state == LiveWorkItemState.Closed) {
                        if (agentEndSessionFired) {
                            return;
                        }
                        agentEndSessionFired = true;
                        onAgentEndSessionCallback(event);
                        this.stopPolling();
                        return;
                    }

                    if (attempt < maxRetries) {
                        await new Promise(resolve => setTimeout(resolve, retryDelayMs));

                        if (isSessionReleased()) {
                            return;
                        }

                        if (this.isEndingChat) {
                            this.deferAgentEndRecheck(() => { void checkAgentEndSession(event, allowFollowUp); });
                            return;
                        }
                    }
                }
            };
            (this.conversation as ACSConversation).registerOnThreadUpdate(checkAgentEndSession);

            this.scenarioMarker.completeScenario(TelemetryEvent.OnAgentEndSession, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            });
        } catch (error) {
            this.scenarioMarker.failScenario(TelemetryEvent.OnAgentEndSession, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            });
        }
    }

    private retainPendingAgentEndCheck(requestId: string, fireAgentEndSession: () => void): void {
        const pendingCheck = {
            requestId,
            chatId: this.chatToken?.chatId as string | undefined,
            reconcileAttempts: 0,
            settle: (state: string | undefined) => {
                if (this.pendingAgentEndCheck !== pendingCheck) {
                    return;
                }

                const isClosed = state === LiveWorkItemState.WrapUp || state === LiveWorkItemState.Closed;
                this.pendingAgentEndCheck = null;
                this.scenarioMarker.singleRecord(TelemetryEvent.PendingAgentEndCheckSettled, {
                    RequestId: requestId,
                    ChatId: this.chatToken?.chatId as string || "",
                    Outcome: isClosed ? "Closed" : "Active"
                });

                if (!isClosed) {
                    return;
                }

                if (this.isEndingChat) {
                    // endChat() is in flight. Hold the result until it either tears the session down or keeps it.
                    this.deferredAgentEndSession = { chatId: this.chatToken?.chatId, fire: fireAgentEndSession };
                    return;
                }

                fireAgentEndSession();
            }
        };
        this.pendingAgentEndCheck = pendingCheck;
    }

    /**
     * Records that an agent-end event arrived while endChat() was running, so the status check runs again if
     * endChat() keeps the session. A closed result already held from a pending check takes precedence.
     */
    private deferAgentEndRecheck(recheck: () => void): void {
        if (this.deferredAgentEndSession) {
            return;
        }
        this.deferredAgentEndSession = { chatId: this.chatToken?.chatId as string | undefined, fire: recheck };
    }

    /**
     * Delivers an agent-end result that arrived while endChat() was running, once endChat() has kept the session.
     * Runs on the next task so the host handles the endChat() rejection first.
     */
    private deliverDeferredAgentEndSession(): void {
        const deferred = this.deferredAgentEndSession;
        if (!deferred) {
            return;
        }

        setTimeout(() => {
            // Another endChat() started; it delivers or discards the result when it finishes.
            if (this.deferredAgentEndSession !== deferred || this.isEndingChat) {
                return;
            }

            this.deferredAgentEndSession = null;
            // closeChat() may swap requestId for reconnectId, so match the session by chat id
            if (!deferred.chatId || deferred.chatId !== this.chatToken?.chatId) {
                return;
            }

            deferred.fire();
        }, 0);
    }

    public async uploadFileAttachment(fileInfo: IFileInfo | File): Promise<UploadFileAttachmentResponse> {
        const conversation = this.conversation;
        return this.attachmentOperations.run(() => conversation && "withUploadCredential" in conversation
            ? conversation.withUploadCredential((owner, thread) => this.uploadAttachment(fileInfo, owner?.token, thread), { disableTransportRetries: true })
            : this.uploadAttachment(fileInfo));
    }

    private async uploadAttachment(fileInfo: IFileInfo | File, token?: () => OmnichannelChatToken, thread?: ChatThreadClient): Promise<UploadFileAttachmentResponse> {
        const scenarioMarker = this.scenarioMarker.createScope();
        const telemetryData = { RequestId: this.requestId, ChatId: this.chatToken.chatId as string };
        scenarioMarker.startScenario(TelemetryEvent.UploadFileAttachment, telemetryData);

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(scenarioMarker, TelemetryEvent.UploadFileAttachment);
        }

        if (this.liveChatVersion === LiveChatVersion.V2) {

            if (this.isAMSClientAllowed === false) {
                exceptionThrowers.throwFeatureDisabled(scenarioMarker, TelemetryEvent.UploadFileAttachment, "Enable support for attachment upload and receive in the widget configuration.");
            }
            const { conversation, attachmentOperations } = this;
            if (!conversation) {
                throwAMSLoadFailure(scenarioMarker, TelemetryEvent.UploadFileAttachment, "An active chat is required to upload attachments.");
            }
            let stage: "GetAMSClient" | "AMSCreateObject" | "AMSUploadDocument" = "GetAMSClient";
            let documentId: string;
            let uploadDocumentResponse: IFileMetadata;
            try {
                const amsClient = await this.getAMSClient();
                if (!amsClient) throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
                // Bound each reply, not the workflow: a late response must never start the next request.
                stage = "AMSCreateObject";
                const created = await attachmentOperations.waitForResponse(amsClient, stage,
                    amsClient.createObject(telemetryData.ChatId, fileInfo as File, token?.()));
                if (!created?.id) throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
                documentId = created.id;
                stage = "AMSUploadDocument";
                uploadDocumentResponse = await attachmentOperations.waitForResponse(amsClient, stage,
                    amsClient.uploadDocument(documentId, fileInfo, token?.()),
                    { size: fileInfo.size, dataBytes: "data" in fileInfo ? fileInfo.data?.byteLength : undefined }) as IFileMetadata;
            } catch (error) {
                const details: ChatSDKExceptionDetails = {
                    response: stage, cancellationReason: error instanceof ChatSDKError ? error.exceptionDetails?.cancellationReason : undefined
                };
                scenarioMarker.failScenario(TelemetryEvent.UploadFileAttachment, {
                    ...telemetryData, ExceptionDetails: JSON.stringify(details)
                });
                throw error;
            }

            const fileIdsProperty = {
                amsReferences: JSON.stringify([documentId]),
                amsreferences: JSON.stringify([documentId])
            };

            const fileMetaProperty = {
                amsMetadata: JSON.stringify([{
                    contentType: fileInfo.type,
                    fileName: fileInfo.name
                }])
            }

            const sendMessageRequest = {
                content: '',
                metadata: {
                    widgetId: this.omnichannelConfig.widgetId,
                    clientMessageId: Date.now().toString(),
                    ...fileIdsProperty,
                    ...fileMetaProperty
                }
            };

            const messageToSend: IRawMessage = {
                content: "",
                timestamp: new Date(),
                contentType: MessageContentType.Text,
                deliveryMode: DeliveryMode.Bridged,
                messageType: MessageType.UserMessage,
                tags: [...defaultMessageTags],
                sender: {
                    displayName: "Customer",
                    id: "customer",
                    type: PersonType.User,
                },
                fileMetadata: uploadDocumentResponse
            };

            try {
                await (conversation as ACSConversation).sendMessage(sendMessageRequest, thread, attachmentRequestTimeoutMs);
            } catch (error) {
                const diagnostics = getSendErrorDiagnostics(error);
                const status = diagnostics.httpResponseStatusCode;
                // A lost response (including a gateway timeout) is not evidence that ACS refused the send.
                const refused = status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 499;
                const details: ChatSDKExceptionDetails = {
                    response: ChatSDKErrorName.ChatSDKSendMessageFailed,
                    deliveryUnknown: diagnostics.code !== "AttachmentSendUnavailable" && !refused,
                    cancellationReason: diagnostics.code === "AttachmentSendTimeout" ? "timeout" : undefined
                };
                scenarioMarker.failScenario(TelemetryEvent.UploadFileAttachment, {
                    ...telemetryData,
                    HttpStatus: String(status ?? "None"),
                    ExceptionDetails: JSON.stringify(details)
                });
                throw new ChatSDKError(ChatSDKErrorName.ChatSDKSendMessageFailed, status, details, diagnostics);
            }

            scenarioMarker.completeScenario(TelemetryEvent.UploadFileAttachment, telemetryData);
            return messageToSend;
        } else {
            let fileMetadata: IFileMetadata;

            if (platform.isReactNative() || platform.isNode()) {
                fileMetadata = await (this.conversation as IConversation)!.sendFileData(fileInfo as IFileInfo, FileSharingProtocolType.AmsBasedFileSharing);
            } else {
                fileMetadata = await (this.conversation as IConversation)!.uploadFile(fileInfo as File, FileSharingProtocolType.AmsBasedFileSharing);
            }

            const messageToSend: IRawMessage = {
                content: "",
                timestamp: new Date(),
                contentType: MessageContentType.Text,
                deliveryMode: DeliveryMode.Bridged,
                messageType: MessageType.UserMessage,
                tags: [...defaultMessageTags],
                sender: {
                    displayName: "Customer",
                    id: "customer",
                    type: PersonType.User,
                },
                fileMetadata: fileMetadata
            };

            try {
                await this.conversation!.sendFileMessage(fileMetadata, messageToSend);

                scenarioMarker.completeScenario(TelemetryEvent.UploadFileAttachment, telemetryData);

                return messageToSend;
            } catch (error) {
                console.error(`OmnichannelChatSDK/uploadFileAttachment/error: ${error}`);

                scenarioMarker.failScenario(TelemetryEvent.UploadFileAttachment, telemetryData);
            }

            return {} as OmnichannelMessage;
        }
    }

    /**
     * V2 also permits downloads after endChat until the next start attempt or token expiry.
     * This path does not renew the token or reopen the chat.
     * @param fileMetadata Identifies the attachment to download.
     * @param options Set requireScanVerdict to require a passed scan before the download.
     */
    public async downloadFileAttachment(fileMetadata: FileMetadata | IFileMetadata, options: DownloadFileAttachmentOptions = {}): Promise<Blob> {
        return this.attachmentOperations.run(() => this.downloadAttachment(fileMetadata, options));
    }

    private async downloadAttachment(fileMetadata: FileMetadata | IFileMetadata, options: DownloadFileAttachmentOptions): Promise<Blob> {
        const scenarioMarker = this.scenarioMarker.createScope();
        const telemetryData = { RequestId: this.requestId, ChatId: this.chatToken.chatId as string };
        scenarioMarker.startScenario(TelemetryEvent.DownloadFileAttachment, telemetryData);

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(scenarioMarker, TelemetryEvent.DownloadFileAttachment);
        }

        if (this.liveChatVersion === LiveChatVersion.V2) {
            const { attachmentOperations } = this;
            let scanFailureReason: FileScanFailureReasonValue | undefined;
            let downloadClient: AmsClient = null;
            try {
                if (this.isAMSClientAllowed === false) {
                    throw new ChatSDKError(ChatSDKErrorName.FeatureDisabled);
                }
                // Keep the ended token off the shared client, even if a new chat joins between requests.
                const download = this.conversation ? undefined : this.joinedDownloadToken;
                const endedToken = download?.credential;
                if (!this.conversation && !endedToken) throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
                const rejectExpiredDownload = (): void => {
                    if (download && (download.expiresOn === undefined || Date.now() >= download.expiresOn)) {
                        if (this.joinedDownloadToken === download) this.clearDownloadToken();
                        throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);
                    }
                };
                if (endedToken) {
                    rejectExpiredDownload();
                    downloadClient = await this.createConfiguredAMSClient();
                }
                const amsClient = endedToken ? downloadClient : await this.getAMSClient();

                if (!amsClient) throw new ChatSDKError(ChatSDKErrorName.AttachmentClientNotLoaded);

                rejectExpiredDownload();
                const response = await attachmentOperations.waitForResponse(amsClient, "AMSGetViewStatus",
                    amsClient.getViewStatus(fileMetadata, endedToken), { shared: !endedToken }) as AMSViewStatusResponse & { scan?: { status?: string } };
                const { view_location } = response;
                if (options.requireScanVerdict && response.scan?.status !== AMSViewScanStatus.PASSED) {
                    switch (response.scan?.status) {
                    case AMSViewScanStatus.MALWARE:
                        scanFailureReason = FileScanFailureReason.MalwareDetected;
                        break;
                    case AMSViewScanStatus.INPROGRESS:
                        scanFailureReason = FileScanFailureReason.InProgress;
                        break;
                    default:
                        scanFailureReason = FileScanFailureReason.VerdictMissing;
                    }
                    const cause = new Error(scanFailureReason);
                    cause.name = scanFailureReason;
                    throw cause;
                }
                rejectExpiredDownload();
                const viewResponse = await attachmentOperations.waitForResponse(amsClient, "AMSGetView",
                    amsClient.getView(fileMetadata, view_location, endedToken),
                    { shared: !endedToken, size: fileMetadata.size, status: response }) as Blob;
                scenarioMarker.completeScenario(TelemetryEvent.DownloadFileAttachment, telemetryData);
                return viewResponse;
            } catch (ex) {
                const details = ex instanceof ChatSDKError ? JSON.stringify(ex.exceptionDetails ?? { response: ex.message }) : undefined;
                scenarioMarker.failScenario(TelemetryEvent.DownloadFileAttachment, {
                    ...telemetryData,
                    ...(scanFailureReason || details ? { ExceptionDetails: scanFailureReason ?? details } : {})
                });
                const error: FileAttachmentDownloadError = new Error('DownloadFileAttachmentFailed');
                if (scanFailureReason) {
                    error.reason = scanFailureReason;
                    if (ex instanceof Error) {
                        error.cause = ex;
                    }
                }
                throw error;
            } finally {
                if (downloadClient && "dispose" in downloadClient) downloadClient.dispose();
            }
        } else {
            if (options.requireScanVerdict) {
                scenarioMarker.failScenario(TelemetryEvent.DownloadFileAttachment, {
                    ...telemetryData,
                    ExceptionDetails: FileScanFailureReason.VerdictMissing
                });
                const cause = new Error(FileScanFailureReason.VerdictMissing);
                cause.name = FileScanFailureReason.VerdictMissing;
                const error: FileAttachmentDownloadError = new Error('DownloadFileAttachmentFailed');
                error.reason = FileScanFailureReason.VerdictMissing;
                error.cause = cause;
                throw error;
            }
            try {
                const downloadedFile = await (this.conversation as IConversation)!.downloadFile(fileMetadata as IFileMetadata);
                scenarioMarker.completeScenario(TelemetryEvent.DownloadFileAttachment, telemetryData);
                return downloadedFile;
            } catch (error) {
                console.error(`OmnichannelChatSDK/downloadFileAttachment/error: ${error}`);
                scenarioMarker.failScenario(TelemetryEvent.DownloadFileAttachment, telemetryData);
                throw new Error('DownloadFileAttachmentFailed');
            }
        }
    }

    public async emailLiveChatTranscript(body: ChatTranscriptBody, optionalParams: EmailLiveChatTranscriptOptionaParams = {}): Promise<void> {
        const emailTranscriptOptionalParams: IEmailTranscriptOptionalParams = {};

        const { requestId, chatId, token, requestSessionKey } = this.getTranscriptRequest(optionalParams.liveChatContext);

        this.scenarioMarker.startScenario(TelemetryEvent.EmailLiveChatTranscript, {
            RequestId: requestId,
            ChatId: chatId || ''
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.EmailLiveChatTranscript);
        }

        // Email is not safe to replay. Keep cancellation separate from the existing HTTP failure handling.
        const owner = this.captureRequestOwner();
        const refreshed = await this.ensureFreshAuthToken("EmailLiveChatTranscript");
        if (owner.signIn !== this.signInGeneration) {
            exceptionThrowers.throwChatSDKError(ChatSDKErrorName.AuthenticationFailure, undefined,
                this.scenarioMarker, TelemetryEvent.EmailLiveChatTranscript, { RequestId: requestId, ChatId: chatId || "" });
        }
        try {
            const authenticatedUserToken = refreshed ?? this.authenticatedUserToken;
            if (authenticatedUserToken) {
                emailTranscriptOptionalParams.authenticatedUserToken = authenticatedUserToken;
            }

            const emailRequestBody = {
                ChatId: chatId,
                EmailAddress: body.emailAddress,
                DefaultAttachmentMessage: body.attachmentMessage,
                CustomerLocale: body.locale || getLocaleStringFromId(this.localeId)
            };

            await owner.send(requestSessionKey, client => owner.shared.emailTranscript.call(client,
                requestId,
                token as string,
                emailRequestBody,
                emailTranscriptOptionalParams), requestId, chatId);

            this.scenarioMarker.completeScenario(TelemetryEvent.EmailLiveChatTranscript, {
                RequestId: requestId,
                ChatId: chatId || ''
            });

        } catch (error) {
            console.error(`OmnichannelChatSDK/emailLiveChatTranscript/error: ${error}`);
            this.scenarioMarker.failScenario(TelemetryEvent.EmailLiveChatTranscript, {
                RequestId: requestId,
                ChatId: chatId || ''
            });
        }
    }

    public async getLiveChatTranscript(optionalParams: GetLiveChatTranscriptOptionalParams = {}): Promise<GetLiveChatTranscriptResponse> {
        const getChatTranscriptOptionalParams: IGetChatTranscriptsOptionalParams = {};

        const useActiveChat = this.isPersistentChat && !this.chatSDKConfig.persistentChat?.disable && this.chatToken?.chatId;
        const { requestId, chatId, token, requestSessionKey } = this.getTranscriptRequest(useActiveChat ? undefined : optionalParams.liveChatContext);

        if (!chatId) {
            throw new ChatSDKError(ChatSDKErrorName.LiveChatTranscriptRetrievalFailure, undefined, {
                response: ChatSDKErrorName.LiveChatTranscriptRetrievalFailure,
                errorObject: "ChatId is not defined"
            });
        }

        this.scenarioMarker.startScenario(TelemetryEvent.GetLiveChatTranscript, {
            RequestId: requestId,
            ChatId: chatId
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetLiveChatTranscript);
        }

        try {
            // by definition, OCSDK returns a string (JSON)
            const owner = this.captureRequestOwner();
            const transcriptResponse = await this.withAuthTokenRetry<GetLiveChatTranscriptResponse>("GetLiveChatTranscript", (authenticatedUserToken: string | null) => {
                if (authenticatedUserToken) {
                    getChatTranscriptOptionalParams.authenticatedUserToken = authenticatedUserToken;
                }

                return owner.send(requestSessionKey, client => owner.shared.getChatTranscripts.call(client,
                    requestId,
                    chatId,
                    token as string,
                    getChatTranscriptOptionalParams), requestId, chatId);
            }, owner.sameSignIn);

            this.scenarioMarker.completeScenario(TelemetryEvent.GetLiveChatTranscript, {
                RequestId: requestId,
                ChatId: chatId
            });

            return transcriptResponse;

        } catch (error) {
            const telemetryData = {
                RequestId: requestId,
                ChatId: chatId
            };

            exceptionThrowers.throwLiveChatTranscriptRetrievalFailure(error, this.scenarioMarker, TelemetryEvent.GetLiveChatTranscript, telemetryData);
        }
    }

    private getTranscriptRequest(context?: LiveChatContext) {
        const requestId = context ? context.requestId : this.requestId;
        const { chatId, token } = context ? context.chatToken : this.chatToken;
        let requestSessionKey = context?.sessionId || null;
        const ended = this.endedChatSessionKey;
        if (!requestSessionKey && chatId && ended?.chatId === chatId && ended.requestId === requestId && ended.token === token) {
            requestSessionKey = ended.sessionId;
        } else if (!requestSessionKey && chatId && this.chatToken.chatId === chatId && requestId === this.requestId && token === this.chatToken.token) {
            requestSessionKey = this.OCClient?.sessionId || null;
        }
        return { requestId, chatId, token, requestSessionKey };
    }

    public async createChatAdapter(optionalParams: ChatAdapterOptionalParams = {}): Promise<ChatAdapter> {

        if (platform.isNode() || platform.isReactNative()) {
            return Promise.reject('ChatAdapter is only supported on browser');
        }

        const { protocol } = optionalParams;
        const supportedChatAdapterProtocols = [ChatAdapterProtocols.ACS, ChatAdapterProtocols.IC3, ChatAdapterProtocols.DirectLine];
        if (protocol && !supportedChatAdapterProtocols.includes(protocol as string)) {
            return Promise.reject(`ChatAdapter for protocol ${protocol} currently not supported`);
        }

        if (protocol === ChatAdapterProtocols.DirectLine) {

            return createDirectLine(optionalParams, this.chatSDKConfig, this.liveChatVersion, ChatAdapterProtocols.DirectLine, this.telemetry as typeof AriaTelemetry, this.scenarioMarker);
        } else if (protocol === ChatAdapterProtocols.ACS || this.liveChatVersion === LiveChatVersion.V2) {
            const options = {
                fileScan: optionalParams.ACSAdapter?.fileScan
            };

            const chatId = this.chatToken.chatId;
            const generation = this.chatSessionGeneration;
            const fileManager = new AMSFileManager(this.AMSClient, this.acsAdapterLogger, options, async () => {
                if (!this.isCurrentAttachmentSession(chatId, generation)) return null;
                const client = await this.getAMSClient();
                return this.isCurrentAttachmentSession(chatId, generation) ? client : null;
            }, this.attachmentOperations);
            const conversation = this.conversation;
            return createACSAdapter(optionalParams, this.chatSDKConfig, this.liveChatVersion, ChatAdapterProtocols.ACS, this.telemetry as typeof AriaTelemetry, this.scenarioMarker, this.omnichannelConfig, this.chatToken, fileManager, this.ACSClient?.getChatClient() as ChatClient, this.acsAdapterLogger as ACSAdapterLogger,
                conversation && "withUploadCredential" in conversation ? conversation : undefined, () => this.conversation !== conversation);

        } else if (protocol === ChatAdapterProtocols.IC3 || this.liveChatVersion === LiveChatVersion.V1) {
            return createIC3Adapter(optionalParams, this.chatSDKConfig, this.liveChatVersion, ChatAdapterProtocols.IC3, this.telemetry as typeof AriaTelemetry, this.scenarioMarker, this.chatToken, this.IC3Client, this.ic3ClientLogger as IC3ClientLogger);
        }

        return Promise.reject(`ChatAdapter for protocol ${protocol} currently not supported`);
    }

    public isVoiceVideoCallingEnabled(): boolean {
        return this.callingOption.toString() !== CallingOptionsOptionSetNumber.NoCalling.toString();
    }

    public async getVoiceVideoCalling(voiceVideoCallingOptionalParams: VoiceVideoCallingOptionalParams = {}): Promise<GetVoiceVideoCallingResponse> {
        this.scenarioMarker.startScenario(TelemetryEvent.GetVoiceVideoCalling);

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetVoiceVideoCalling);
        }

        if (platform.isNode() || platform.isReactNative()) {
            const message = "VoiceVideoCalling is only supported on browser";
            exceptionThrowers.throwUnsupportedPlatform(this.scenarioMarker, TelemetryEvent.GetVoiceVideoCalling, message);
        }

        if (!this.isVoiceVideoCallingEnabled()) {
            const message = "Voice and video call is not enabled";
            exceptionThrowers.throwFeatureDisabled(this.scenarioMarker, TelemetryEvent.GetVoiceVideoCalling, message);
        }

        if (!this.widgetSnippetBaseUrl) {
            const exceptionDetails = {
                response: "VoiceVideoCallingLoadFailed",
                message: "No approved VoiceVideoCalling deployment origin"
            };
            this.scenarioMarker.failScenario(TelemetryEvent.GetVoiceVideoCalling, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });
            throw new Error(exceptionDetails.response);
        }

        if (this.widgetSnippetBaseUrl && this.widgetSnippetBaseUrl.length) {
            return new Promise(async (resolve) => { // eslint-disable-line no-async-promise-executor
                // When there is new calling version, release new omni-channel chat sdk version with updated calling version
                const LiveChatWidgetLibCDNUrl = `${this.widgetSnippetBaseUrl}/livechatwidget/v2scripts/callingsdk/${callingBundleVersion}/CallingBundle.js`;

                this.telemetry?.setCDNPackages({
                    VoiceVideoCalling: LiveChatWidgetLibCDNUrl
                });

                const defaultParams = {
                    logger: this.callingSdkLogger
                };

                await loadScript(LiveChatWidgetLibCDNUrl, async () => {
                    this.debug && console.debug(`${LiveChatWidgetLibCDNUrl} loaded!`);
                    const VoiceVideoCalling = await createVoiceVideoCalling({ ...voiceVideoCallingOptionalParams, ...defaultParams });

                    this.scenarioMarker.completeScenario(TelemetryEvent.GetVoiceVideoCalling);

                    VoiceVideoCalling.useScenarioMarker(this.scenarioMarker);

                    resolve(VoiceVideoCalling);
                }, async () => {
                    const exceptionDetails = {
                        response: "VoiceVideoCallingLoadFailed",
                        message: "Failed to load VoiceVideoCalling"
                    };

                    this.scenarioMarker.failScenario(TelemetryEvent.GetVoiceVideoCalling, {
                        ExceptionDetails: JSON.stringify(exceptionDetails)
                    });

                    throw new Error(exceptionDetails.response);
                });
            });
        }
    }

    public async getPostChatSurveyContext(): Promise<PostChatContext> {
        this.scenarioMarker.startScenario(TelemetryEvent.GetPostChatSurveyContext, {
            RequestId: this.requestId,
            ChatId: this.chatToken?.chatId as string,
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetPostChatSurveyContext);
        }

        let conversationId;

        try {
            const chatConfig: ChatConfig = this.liveChatConfig;
            const { LiveWSAndLiveChatEngJoin: liveWSAndLiveChatEngJoin } = chatConfig;
            const { msdyn_postconversationsurveyenable, msfp_sourcesurveyidentifier, msfp_botsourcesurveyidentifier, postConversationSurveyOwnerId, postConversationBotSurveyOwnerId, msdyn_surveyprovider } = liveWSAndLiveChatEngJoin;

            const surveyProvider = parseInt(msdyn_surveyprovider);
            if (surveyProvider === SurveyProvider.CustomerVoice && !msfp_sourcesurveyidentifier) {
                this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken?.chatId ?? "",
                    ExceptionDetails: `GetPostChatSurveyContext : msfp_sourcesurveyidentifier is mandatory for survey provider ${SurveyProvider.CustomerVoice}.`
                });
                return Promise.reject(`GetPostChatSurveyContext : msfp_sourcesurveyidentifier is mandatory for survey provider ${SurveyProvider.CustomerVoice}.`);
            }

            if (parseLowerCaseString(msdyn_postconversationsurveyenable) === "true") {
                const owner = this.captureRequestOwner();
                const liveWorkItemDetails = await this.getConversationDetails();
                if (Object.keys(liveWorkItemDetails).length === 0) {
                    this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                        RequestId: this.requestId,
                        ChatId: this.chatToken?.chatId as string,
                        ExceptionDetails: "GetPostChatSurveyContext : LiveWorkItemDetails is null."
                    });
                    return Promise.reject("GetPostChatSurveyContext : LiveWorkItemDetails is null.");
                }

                const participantJoined = parseLowerCaseString(liveWorkItemDetails?.canRenderPostChat as string) === "true";
                const participantType = liveWorkItemDetails?.participantType;

                conversationId = liveWorkItemDetails?.conversationId;

                if (!conversationId) {
                    this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                        RequestId: this.requestId,
                        ChatId: this.chatToken?.chatId ?? "",
                        ExceptionDetails: "GetPostChatSurveyContext : Conversation ID is mandatory."
                    });
                    return Promise.reject("GetPostChatSurveyContext : Conversation ID is mandatory.");
                }

                // A missing provider also routes to Customer Voice.
                const isCustomerVoice = !msdyn_surveyprovider || surveyProvider === SurveyProvider.CustomerVoice;
                const surveyLocale = isCustomerVoice && this.liveChatConfig?.LcwFcbConfiguration?.liveChatSurveyRegionalLocaleFallbackEnabled !== false
                    ? this.getSessionLocale()
                    : getLocaleStringFromId(this.localeId);
                const agentSurveyInviteLinkRequest = {
                    "SurveyProvider": msdyn_surveyprovider,
                    "WidgetId": this.omnichannelConfig.widgetId,
                    "FormId": msfp_sourcesurveyidentifier,
                    "ConversationId": conversationId,
                    "OCLocaleCode": surveyLocale
                };

                const botSurveyInviteLinkRequest = {
                    "SurveyProvider": msdyn_surveyprovider,
                    "WidgetId": this.omnichannelConfig.widgetId,
                    "FormId": msfp_botsourcesurveyidentifier,
                    "ConversationId": conversationId,
                    "OCLocaleCode": surveyLocale
                };

                const optionalParams: any = { // eslint-disable-line @typescript-eslint/no-explicit-any
                    "requestId": owner.requestId
                };

                const [agentSurveyInviteLinkResponse, botSurveyInviteLinkResponse] = await this.withAuthTokenRetry("GetPostChatSurveyContext", (authenticatedUserToken: string | null) => {
                    if (authenticatedUserToken) {
                        optionalParams.authenticatedUserToken = authenticatedUserToken;
                    }

                    return owner.send(owner.shared.sessionId, client => Promise.all([
                        this.OCClient.getSurveyInviteLink.call(client, postConversationSurveyOwnerId, agentSurveyInviteLinkRequest, optionalParams),
                        (postConversationBotSurveyOwnerId && msfp_botsourcesurveyidentifier)
                            ? this.OCClient.getSurveyInviteLink.call(client, postConversationBotSurveyOwnerId, botSurveyInviteLinkRequest, optionalParams)
                            : Promise.resolve(null)
                    ]));
                }, owner.isCurrent);

                let agentSurveyInviteLink, agentFormsProLocale, botSurveyInviteLink, botFormsProLocale;
                if (agentSurveyInviteLinkResponse != null) {
                    if (agentSurveyInviteLinkResponse.inviteList != null && agentSurveyInviteLinkResponse.inviteList.length == 1) {
                        agentSurveyInviteLink = agentSurveyInviteLinkResponse.inviteList[0].invitationLink;
                    } else {
                        this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                            ConversationId: conversationId,
                            RequestId: this.requestId,
                            ChatId: this.chatToken?.chatId as string,
                            ExceptionDetails: "Survey Invite link failed to send response."
                        });
                        return Promise.reject("Survey Invite link failed to send response.");
                    }

                    if (agentSurveyInviteLinkResponse.formsProLocaleCode != null) {
                        agentFormsProLocale = agentSurveyInviteLinkResponse.formsProLocaleCode;
                    }

                    if (botSurveyInviteLinkResponse != null) {
                        if (botSurveyInviteLinkResponse.inviteList != null && botSurveyInviteLinkResponse.inviteList.length == 1) {
                            botSurveyInviteLink = botSurveyInviteLinkResponse.inviteList[0].invitationLink;
                        }

                        if (botSurveyInviteLinkResponse.formsProLocaleCode != null) {
                            botFormsProLocale = botSurveyInviteLinkResponse.formsProLocaleCode;
                        }
                    }

                    const postChatContext: PostChatContext = {
                        participantJoined,
                        participantType,
                        surveyInviteLink: agentSurveyInviteLink,
                        botSurveyInviteLink,
                        formsProLocale: agentFormsProLocale,
                        botFormsProLocale
                    }
                    this.scenarioMarker.completeScenario(TelemetryEvent.GetPostChatSurveyContext, {
                        RequestId: this.requestId,
                        ChatId: this.chatToken?.chatId as string
                    });

                    return Promise.resolve(postChatContext);
                } else {
                    this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                        ConversationId: conversationId,
                        RequestId: this.requestId,
                        ChatId: this.chatToken?.chatId as string,
                        ExceptionDetails: "surveyInviteLinkResponse is null."
                    });
                    return Promise.reject("surveyInviteLinkResponse is null.");
                }
            } else {
                this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                    RequestId: this.requestId,
                    ChatId: this.chatToken?.chatId as string,
                    ExceptionDetails: "Post Chat Survey is disabled. Please check the Omnichannel Administration Portal."
                });
                return Promise.reject("Post Chat is disabled from admin side, or chat doesnt have a survey as part of their configuration.");
            }
        } catch (ex) {
            this.scenarioMarker.failScenario(TelemetryEvent.GetPostChatSurveyContext, {
                ConversationId: conversationId ?? "",
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string,
                ExceptionDetails: JSON.stringify(ex)
            });

            return Promise.reject("Retrieving post chat context failed " + JSON.stringify(ex));
        }
    }

    public async getAgentAvailability(optionalParams: GetAgentAvailabilityOptionalParams = {}): Promise<GetAgentAvailabilityResponse> {
        const reportError = (response: string, message: string, chatId = "") => {
            const exceptionDetails: ChatSDKExceptionDetails = {
                response,
                message
            };

            this.scenarioMarker.failScenario(TelemetryEvent.GetAgentAvailability, {
                RequestId: this.requestId,
                ExceptionDetails: JSON.stringify(exceptionDetails),
                ChatId: chatId
            });

            throw new Error(exceptionDetails.message);
        }

        this.scenarioMarker.startScenario(TelemetryEvent.GetAgentAvailability, {
            RequestId: this.requestId
        });

        if (!this.isInitialized) {
            reportError("UninitializedChatSDK", "Chat SDK is not initialized.");
        }

        if (this.conversation) {
            reportError("InvalidOperation", "GetAgentAvailability can only be called before a chat has started.", this.chatToken.chatId as string);
        }

        let getAgentAvailabilityOptionalParams: IGetQueueAvailabilityOptionalParams = {
            // Keep pre-chat routing unchanged. Regional fallback applies only to starts and Customer Voice invites.
            initContext: { locale: getLocaleStringFromId(this.localeId) }
        };

        getAgentAvailabilityOptionalParams = this.populateInitChatOptionalParam(getAgentAvailabilityOptionalParams, optionalParams, TelemetryEvent.GetAgentAvailability);

        try {
            const response = await this.OCClient.getAgentAvailability(this.requestId, getAgentAvailabilityOptionalParams);
            this.scenarioMarker.completeScenario(TelemetryEvent.GetAgentAvailability, {
                RequestId: this.requestId
            });
            return response;
        } catch (e) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            reportError("GetAgentAvailabilityFailed", (e as any).message as string);
        }
    }

    public async authenticateChat(tokenOrProvider: string | (() => Promise<string>), optionalParams: { refreshChatToken?: boolean } = {}): Promise<void> {
        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.MidConversationAuth);
        }
        if (!this.conversation || !this.chatToken?.chatId) {
            exceptionThrowers.throwChatSDKError(
                ChatSDKErrorName.InvalidConversation,
                new Error("No active conversation to authenticate"),
                this.scenarioMarker,
                TelemetryEvent.MidConversationAuth,
                { RequestId: this.requestId, ChatId: this.chatToken?.chatId ?? "" }
            );
        }

        const telemetryData = {
            RequestId: this.requestId,
            ChatId: this.chatToken?.chatId as string
        };

        this.scenarioMarker.startScenario(TelemetryEvent.MidConversationAuth, telemetryData);

        const owner = this.captureRequestOwner();
        const attempt = ++this.authenticationAttempt;
        const assertOwner = () => {
            if (!owner.isCurrent() || attempt !== this.authenticationAttempt || this.isEndingChat) {
                throw new Error("Authentication superseded");
            }
        };

        // Resolve token
        let token: string;
        try {
            token = typeof tokenOrProvider === "function" ? await tokenOrProvider() : tokenOrProvider;
        } catch (e) {
            const exceptionDetails: ChatSDKExceptionDetails = {
                response: ChatSDKErrorName.MidConversationAuthFailure,
                errorObject: `${e}`
            };
            this.scenarioMarker.failScenario(TelemetryEvent.MidConversationAuth, {
                ...telemetryData,
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });
            throw new ChatSDKError(ChatSDKErrorName.MidConversationAuthFailure, undefined, exceptionDetails);
        }

        if (!token || token.trim().length === 0) {
            const exceptionDetails: ChatSDKExceptionDetails = {
                response: ChatSDKErrorName.MidConversationAuthFailure,
                message: "Authentication token is empty or invalid"
            };
            this.scenarioMarker.failScenario(TelemetryEvent.MidConversationAuth, {
                ...telemetryData,
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });
            throw new ChatSDKError(ChatSDKErrorName.MidConversationAuthFailure, undefined, exceptionDetails);
        }

        try {
            if (!this.OCClient?.midConversationAuthenticateChat) {
                throw new Error("OCClient.midConversationAuthenticateChat is not available");
            }

            assertOwner();
            const key = owner.shared.sessionId;
            const { client, configuration, commitNonce } = this.createTokenClient(key);
            // A returned nonce can equal the request nonce. Distinguish that from an absent header.
            const requestNonce = configuration.authCodeNonce;
            let responseNonce: string | undefined;
            Object.defineProperty(configuration, "authCodeNonce", {
                get: () => responseNonce ?? requestNonce,
                set: (value: string) => { responseNonce = value; }
            });
            await owner.shared.midConversationAuthenticateChat.call(client, owner.requestId, {
                chatId: owner.chatId as string,
                authenticatedUserToken: token
            });
            assertOwner();
            const newSignIn = token !== this.authenticatedUserToken;
            // Only a new sign-in supersedes a concurrent response from the previous identity.
            if (newSignIn && responseNonce) this.ocConfiguration.authCodeNonce = responseNonce;
            if (key === owner.shared.sessionId) {
                if (!newSignIn) commitNonce();
                owner.shared.sessionId = client.sessionId;
            }

            // Persist token
            this.authenticatedUserToken = token;
            if (newSignIn) {
                this.signInGeneration++;
                this.uploadCredential = undefined;
                this.authTokenRefreshPromise = null;
                this.chatTokenUnauthorizedRecovery?.resetForSignIn?.(this.chatToken.token as string);
                this.reconcilePendingAgentEndCheck();
            }

            // Refresh chat token so subsequent calls use authenticated endpoints
            if (optionalParams.refreshChatToken) {
                const authenticated = this.captureRequestOwner();
                const current = await this.getChatToken(false);
                if (authenticated.isCurrent() && current === this.chatToken && current.token) {
                    this.chatTokenUnauthorizedRecovery?.observeToken(current.token);
                    if (this.joinedDownloadToken?.credential.chatId === current.chatId) this.rememberDownloadToken(current);
                    this.refreshAttachmentClientToken(current.chatId as string);
                }
            }

            this.scenarioMarker.completeScenario(TelemetryEvent.MidConversationAuth, telemetryData);
        } catch (error) {
            const exceptionDetails: ChatSDKExceptionDetails = {
                response: ChatSDKErrorName.MidConversationAuthFailure,
                errorObject: `${error}`
            };
            this.scenarioMarker.failScenario(TelemetryEvent.MidConversationAuth, {
                ...telemetryData,
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });
            throw new ChatSDKError(ChatSDKErrorName.MidConversationAuthFailure, undefined, exceptionDetails);
        }
    }

    public async startPolling(): Promise<void> {
        return startPolling(this.isInitialized, this.scenarioMarker, this.liveChatVersion, this.requestId, this.chatToken.chatId as string, this.conversation as ACSConversation);
    }

    public async stopPolling(): Promise<void> {
        return stopPolling(this.isInitialized, this.scenarioMarker, this.liveChatVersion, this.requestId, this.chatToken.chatId as string, this.conversation as ACSConversation);
    }

    private getSessionLocale(): string {
        return this.liveChatConfig?.LcwFcbConfiguration?.lcwRegionalLocaleFallbackEnabled === true
            ? getRegionalLocaleStringFromId(String(this.localeId))
            : getLocaleStringFromId(this.localeId);
    }

    private populateInitChatOptionalParam = (requestOptionalParams: ISessionInitOptionalParams | IGetQueueAvailabilityOptionalParams, optionalParams: StartChatOptionalParams | GetAgentAvailabilityOptionalParams, telemetryEvent: TelemetryEvent) => {
        if (optionalParams?.customContext) {
            const context: Record<string, { value?: unknown }> = { ...optionalParams.customContext };
            for (const [key, entry] of Object.entries(context)) {
                if (entry.value === null || entry.value === undefined || entry.value === "") {
                    delete context[key];
                }
            }
            requestOptionalParams.initContext!.customContextData = context;
        }

        if (optionalParams.browser) {
            requestOptionalParams.initContext!.browser = optionalParams.browser;
        }

        if (optionalParams.os) {
            requestOptionalParams.initContext!.os = optionalParams.os;
        }

        if (optionalParams.locale) {
            requestOptionalParams.initContext!.locale = optionalParams.locale;
        }

        if (optionalParams.device) {
            requestOptionalParams.initContext!.device = optionalParams.device;
        }

        if (optionalParams.preChatResponse) {
            requestOptionalParams.initContext!.preChatResponse = optionalParams.preChatResponse;
        }

        if (optionalParams.portalContactId) {
            requestOptionalParams.initContext!.portalcontactid = optionalParams.portalContactId;
        }

        if (optionalParams.sendDefaultInitContext) {
            if (platform.isNode() || platform.isReactNative()) {
                const message = "sendDefaultInitContext is only supported on browser";
                const telemetryData = {
                    RequestId: this.requestId,
                    ChatId: this.chatToken.chatId as string
                };

                exceptionThrowers.throwUnsupportedPlatform(this.scenarioMarker, telemetryEvent, message, telemetryData);
            }

            requestOptionalParams.getContext = true;
        }

        // Only carry survey answers into a start override. An explicit field (even undefined) wins.
        if (optionalParams.initContext) {
            const { preChatResponse } = requestOptionalParams.initContext!;
            requestOptionalParams.initContext = telemetryEvent === TelemetryEvent.StartChat && preChatResponse
                ? { preChatResponse, ...optionalParams.initContext }
                : { ...optionalParams.initContext };
        }

        // Forward the widget's streaming-capability signal to the server via customContextData
        // pass-through. Only inject when the caller explicitly provided the flag — omitting it
        // preserves the legacy contract (server sees no signal → non-streaming behavior).
        // The {value, isDisplayable} wrapper is the customContextData variable contract;
        // isDisplayable: false marks this as an internal capability signal, not for agent UI.
        // NOTE: This runs AFTER the initContext override to ensure the flag survives even when
        // the consumer provides their own initContext.
        const supportsLcwStreaming = (optionalParams as StartChatOptionalParams)?.supportsLcwStreaming;
        if (supportsLcwStreaming !== undefined) {
            requestOptionalParams.initContext!.customContextData = {
                ...requestOptionalParams.initContext!.customContextData,
                supportsLcwStreaming: {
                    value: supportsLcwStreaming ? "true" : "false",
                    isDisplayable: false
                }
            };
        }

        if (this.authenticatedUserToken) {
            requestOptionalParams.authenticatedUserToken = this.authenticatedUserToken;
        }

        if (this.chatToken.chatId) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (requestOptionalParams as any).initContext.chatId = this.chatToken.chatId;
        }

        return requestOptionalParams;
    }

    private async getIC3Client() {
        if (platform.isNode() || platform.isReactNative()) {
            this.debug && console.debug('IC3Core');
            this.scenarioMarker.startScenario(TelemetryEvent.GetIC3Client);

            // Use FramelessBridge from IC3Core
            this.IC3SDKProvider = IC3SDKProvider;
            const IC3Client = await IC3SDKProvider.getSDK({
                hostType: HostType.Page,
                protocolType: ProtocolType.IC3V1SDK
            });

            IC3Client.setDebug(this.debug);

            this.scenarioMarker.completeScenario(TelemetryEvent.GetIC3Client);

            return IC3Client;
        } else {
            /* istanbul ignore next */
            this.debug && console.debug('IC3Client');
            // Use IC3Client if browser is detected
            return new Promise(async (resolve, reject) => { // eslint-disable-line no-async-promise-executor
                const ic3ClientCDNUrl = this.resolveIC3ClientUrl();

                this.telemetry?.setCDNPackages({
                    IC3Client: ic3ClientCDNUrl
                });

                this.scenarioMarker.startScenario(TelemetryEvent.GetIC3Client);

                if (this.IC3SDKProvider) {
                    const IC3Client = await (this.IC3SDKProvider as any).getSDK({ // eslint-disable-line @typescript-eslint/no-explicit-any
                        hostType: HostType.IFrame,
                        protocolType: ProtocolType.IC3V1SDK,
                        logger: this.ic3ClientLogger as any // eslint-disable-line @typescript-eslint/no-explicit-any
                    });

                    return resolve(IC3Client);
                }

                window.addEventListener("ic3:sdk:load", async () => {
                    // Use FramedBridge from IC3Client
                    /* istanbul ignore next */
                    this.debug && console.debug('ic3:sdk:load');
                    const { SDK: ic3sdk } = window.Microsoft.CRM.Omnichannel.IC3Client;
                    const { SDKProvider: IC3SDKProvider } = ic3sdk;
                    this.IC3SDKProvider = IC3SDKProvider;
                    const IC3Client = await IC3SDKProvider.getSDK({
                        hostType: HostType.IFrame,
                        protocolType: ProtocolType.IC3V1SDK,
                        logger: this.ic3ClientLogger
                    });

                    this.scenarioMarker.completeScenario(TelemetryEvent.GetIC3Client);

                    resolve(IC3Client);
                });

                await loadScript(ic3ClientCDNUrl, () => {
                    /* istanbul ignore next */
                    this.debug && console.debug('IC3Client loaded!');
                }, () => {
                    const exceptionDetails = {
                        response: "IC3ClientLoadFailed"
                    };

                    this.scenarioMarker.failScenario(TelemetryEvent.GetIC3Client, {
                        ExceptionDetails: JSON.stringify(exceptionDetails)
                    });

                    reject('Failed to load IC3Client');
                });
            });
        }
    }

    private async setPrechatConfigurations(liveWSAndLiveChatEngJoin: LiveWSAndLiveChatEngJoin): Promise<void> {

        const isPreChatEnabled = parseLowerCaseString(liveWSAndLiveChatEngJoin.msdyn_prechatenabled) === "true";

        if (isPreChatEnabled && liveWSAndLiveChatEngJoin.PreChatSurvey && liveWSAndLiveChatEngJoin.PreChatSurvey.trim().length > 0) {
            this.preChatSurvey = liveWSAndLiveChatEngJoin.PreChatSurvey;
            /* istanbul ignore next */
            this.debug && console.log('Prechat Survey!');
        }
    }

    private async setDataMaskingConfiguration(dataMaskingConfig: DataMaskingInfo): Promise<void> {
        if (dataMaskingConfig.setting.msdyn_maskforcustomer) {
            if (dataMaskingConfig.dataMaskingRules) {
                for (const [key, value] of Object.entries(dataMaskingConfig.dataMaskingRules)) {
                    this.dataMaskingRules.rules.push({
                        id: key,
                        regex: value
                    } as MaskingRule);
                }
                this.compileDataMaskingRegex();
            }
        }
    }

    private compileDataMaskingRegex(): void {
        this.regexCompiledForDataMasking = [];
        this.maskingRegexFilters.clear();
        for (let index = 0; index < this.dataMaskingRules.rules.length; index++) {
            const rule = this.dataMaskingRules.rules[index];
            try {
                let regex: RegExp;
                let filter: ((content: string, match: RegExpExecArray) => boolean) | undefined;
                try {
                    regex = new RegExp(rule.regex, 'g');
                } catch (error) {
                    if (!(error instanceof SyntaxError)) {
                        throw error;
                    }
                    if (rule.regex === dinersMaskingPattern) {
                        regex = /\d(?=(\d{0,9})\d{4}\b)/g;
                        filter = (content, match) => {
                            const before = content.slice(Math.max(0, match.index - 7), match.index);
                            const end = match.index + 1 + match[1].length;
                            const throughLookahead = content.slice(Math.max(0, end - 13), end);
                            return !/(?:ref|policy|case|invoice|order|ticket)$/i.test(before)
                                && /\b3(?:0[0-5]|6|8|9)\d{0,9}$/.test(throughLookahead);
                        };
                    } else if (rule.regex === phoneMaskingPattern) {
                        regex = /\b[1-9]\d{2}(?:[-\s.]?\d{3}){2}\b/g;
                        filter = (content, match) => !/(?:\+|\+\d{1,3}\s|\(0\)\s)$/.test(content.slice(Math.max(0, match.index - 5), match.index));
                    } else if (rule.regex.startsWith('(?i)')) {
                        regex = new RegExp(rule.regex.slice(4), 'gi');
                    } else {
                        throw error;
                    }
                }
                this.regexCompiledForDataMasking.push(regex);
                if (filter) {
                    this.maskingRegexFilters.set(regex, filter);
                }
            } catch (e) {
                const errorName = e instanceof SyntaxError ? 'SyntaxError' : 'Error';
                console.error(`Error compiling data masking rule ${index}: ${errorName}`);
                try {
                    this.telemetry?.warn({
                        ChatSDKRuntimeId: this.runtimeId,
                        Event: TelemetryEvent.DataMaskingRuleCompilationFailed,
                        OrgId: this.omnichannelConfig.orgId,
                        OrgUrl: this.omnichannelConfig.orgUrl,
                        WidgetId: this.omnichannelConfig.widgetId,
                        RequestId: this.requestId,
                        RuleIndex: index
                    }, ScenarioType.EVENTS);
                } catch {
                    console.error('Failed to report a data masking rule compilation error in telemetry.');
                }
            }
        }
    }
    private async setAuthSettingConfig(authSettings: AuthSettings): Promise<void> {

        if (authSettings) {
            this.authSettings = authSettings;
        }

        if (this.authSettings && this.chatSDKConfig.getAuthToken) {
            await this.setAuthTokenProvider(this.chatSDKConfig.getAuthToken, { throwError: false }); // throwError set to 'false` for backward compatibility
        }
    }

    private async setPersistentChatConfiguration(liveWSAndLiveChatEngJoin: LiveWSAndLiveChatEngJoin): Promise<void> {
        const isChatReconnectEnabled = parseLowerCaseString(liveWSAndLiveChatEngJoin.msdyn_enablechatreconnect) === "true";
        if (liveWSAndLiveChatEngJoin.msdyn_conversationmode?.toString() === ConversationMode.PersistentChat.toString()) {
            this.isPersistentChat = true;
        }

        if (isChatReconnectEnabled && !this.isPersistentChat) {
            this.isChatReconnect = true;
        }
    }

    private async setLocaleIdConfiguration(chatWidgetLanguage: ChatWidgetLanguage): Promise<void> {

        this.localeId = chatWidgetLanguage.msdyn_localeid || defaultLocaleId;
    }

    private async setCallingOptionConfiguration(liveWSAndLiveChatEngJoin: LiveWSAndLiveChatEngJoin): Promise<void> {
        const { msdyn_callingoptions } = liveWSAndLiveChatEngJoin;
        this.callingOption = msdyn_callingoptions?.trim().length > 0 ? Number(msdyn_callingoptions) : CallingOptionsOptionSetNumber.NoCalling;
    }

    private async setLiveChatVersionConfiguration(liveChatVersion: number): Promise<void> {
        this.liveChatVersion = liveChatVersion || LiveChatVersion.V2;
    }

    private async setWidgetSnippetBaseUrl(liveWSAndLiveChatEngJoin: LiveWSAndLiveChatEngJoin): Promise<void> {
        this.widgetSnippetBaseUrl = getTrustedCallingOrigin(liveWSAndLiveChatEngJoin.msdyn_widgetsnippet);
    }

    /**
     * Creates diagnostic data for getChatConfig errors using the error classifier
     * @param e The error object
     * @param clientElapsedMs Optional elapsed time in milliseconds from client's perspective
     * @returns Diagnostic data with clientElapsedMs, online status, and cancellation reason
     */
    private createGetChatConfigDiagnosticData(e: unknown, clientElapsedMs?: number): { clientElapsedMs?: number; online?: boolean; cancellationReason: string } {
        const online = typeof navigator !== 'undefined' && 'onLine' in navigator ? navigator.onLine : undefined;
        const cancellationReason = classifyNetworkError(e, online);

        return {
            clientElapsedMs,
            online,
            cancellationReason
        };
    }

    private async getChatConfig(optionalParams: GetLiveChatConfigOptionalParams = {}): Promise<ChatConfig> {
        if (!isTrustedOrgUrl(this.omnichannelConfig.orgUrl)) {
            throw new Error("Invalid Omnichannel organization origin");
        }
        const { sendCacheHeaders } = optionalParams;
        const { prefetchedLiveChatConfig, prefetchedConfigAttestation } = optionalParams as InternalPrefetchedConfigParams;
        const bypassCache = sendCacheHeaders === true;

        // Caller-prefetched config fast path. A caller that already fetched the config
        // can hand it over so we skip a duplicate round-trip. The payload is
        // untrusted, so it is adopted only if both the attestation and the payload's
        // own identity match this instance, and only while the fetch being skipped
        // has no other work left to do — see the validator for what that covers. Any
        // rejection — or any throw while adopting — falls through to the normal fetch
        // below, so this path can cost a round-trip but can never fail chat.
        //
        // `omnichannelConfig.orgUrl` is passed post-conversion on purpose: both
        // initialization paths run `useCoreServicesOrgUrlIfNotSet()` before reaching
        // here, so it is the url this instance will actually use, and it is what the
        // caller's attested fetch url has to match.
        const prefetchAttempted = prefetchedLiveChatConfig !== undefined && prefetchedLiveChatConfig !== null;

        if (prefetchAttempted) {
            try {
                const prefetchResult = validatePrefetchedLiveChatConfig(
                    prefetchedLiveChatConfig,
                    prefetchedConfigAttestation,
                    { orgId: this.omnichannelConfig.orgId, widgetId: this.omnichannelConfig.widgetId },
                    bypassCache,
                    this.omnichannelConfig.orgUrl
                );

                if (prefetchResult.accepted) {
                    // Ordered so nothing is latched from a payload we may still
                    // reject: building the configuration is the step that can
                    // throw, and evaluating attachment support flips a flag that
                    // is never turned back off.
                    await this.buildConfigurations(prefetchedLiveChatConfig);
                    this.liveChatConfig = prefetchedLiveChatConfig;
                    this.evaluateAMSAvailability();
                    this.scenarioMarker.singleRecord(TelemetryEvent.PrefetchedLiveChatConfigUsed, {
                        RequestId: this.requestId || ""
                    });
                    return this.liveChatConfig;
                }

                this.scenarioMarker.singleRecord(TelemetryEvent.PrefetchedLiveChatConfigRejected, {
                    RequestId: this.requestId || "",
                    ExceptionDetails: JSON.stringify({ reason: prefetchResult.reason })
                });
            } catch (prefetchError) {
                // Adoption itself failed (e.g. buildConfigurations rejected the
                // payload). Fall through rather than surface it: the network fetch
                // below is the correct, working behavior.
                this.scenarioMarker.singleRecord(TelemetryEvent.PrefetchedLiveChatConfigRejected, {
                    RequestId: this.requestId || "",
                    ExceptionDetails: JSON.stringify({ reason: "Exception", error: `${prefetchError}` })
                });
            }
        }

        let liveChatConfig;
        const startTime = typeof performance !== 'undefined' ? performance.now() : undefined;

        try {

            liveChatConfig = await this.OCClient.getChatConfig(this.requestId, bypassCache);

        } catch (error) {
            // Calculate elapsed time locally to avoid concurrency issues
            const clientElapsedMs = startTime !== undefined
                ? Math.round(performance.now() - startTime)
                : undefined;

            // Attach timing info to error object for outer catch blocks to use
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (error as any).__chatConfigElapsedMs = clientElapsedMs;

            // Fallback on orgUrl which got converted to Core Services orgUrl
            if (isCoreServicesOrgUrlDNSError(error, this.coreServicesOrgUrl, this.dynamicsLocationCode)) {
                this.omnichannelConfig.orgUrl = this.unqServicesOrgUrl as string;
                this.OCClient = await this.createOCClient(false);
                liveChatConfig = await this.OCClient.getChatConfig(this.requestId, bypassCache); // Bubble up error by default to throw ChatConfigRetrievalFailure
            } else {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                if ((error as any).response?.headers?.errorcode && parseInt((error as any).response.headers.errorcode) === OmnichannelErrorCodes.WidgetNotFound) {
                    console.warn("No widget with the given app id is present in the system.");
                }
                throw error // Bubble up error by default to throw ChatConfigRetrievalFailure
            }
        }
        this.liveChatConfig = liveChatConfig;
        this.evaluateAMSAvailability();
        this.buildConfigurations(liveChatConfig);
        /* istanbul ignore next */
        this.debug && console.log(`[OmnichannelChatSDK][getChatConfig][liveChatVersion] ${this.liveChatVersion}`);
        return this.liveChatConfig;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private async buildConfigurations(liveChatConfig: any): Promise<void> {

        const {
            DataMaskingInfo: dataMaskingConfig,
            LiveChatConfigAuthSettings: authSettings,
            LiveWSAndLiveChatEngJoin: liveWSAndLiveChatEngJoin,
            LiveChatVersion: liveChatVersion,
            ChatWidgetLanguage: chatWidgetLanguage
        } = liveChatConfig;

        await Promise.all([
            this.setDataMaskingConfiguration(dataMaskingConfig),
            this.setPrechatConfigurations(liveWSAndLiveChatEngJoin),
            this.setAuthSettingConfig(authSettings),
            this.setPersistentChatConfiguration(liveWSAndLiveChatEngJoin),
            this.setCallingOptionConfiguration(liveWSAndLiveChatEngJoin),
            this.setLocaleIdConfiguration(chatWidgetLanguage),
            this.setLiveChatVersionConfiguration(liveChatVersion),
            this.setWidgetSnippetBaseUrl(liveWSAndLiveChatEngJoin)
        ]);
    }

    private resolveIC3ClientUrl(): string {
        return urlResolvers.resolveIC3ClientUrl(this.chatSDKConfig);
    }

    private resolveChatAdapterUrl(protocol: string): string {
        return urlResolvers.resolveChatAdapterUrl(this.chatSDKConfig, this.liveChatVersion, protocol);
    }

    private async updateChatToken(newToken: string, newRegionGTMS: IRegionGtms): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.UpdateChatToken, {
            RequestId: this.requestId,
            ChatId: this.chatToken.chatId as string
        })

        try {
            if (this.liveChatVersion === LiveChatVersion.V1) {
                const sessionInfo: IInitializationInfo = {
                    token: newToken,
                    regionGtms: newRegionGTMS,
                    visitor: true
                };

                await this.IC3Client.initialize(sessionInfo);
            }

            this.scenarioMarker.completeScenario(TelemetryEvent.UpdateChatToken, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string
            })
        } catch (error) {
            const exceptionDetails = {
                response: "UpdateChatTokenFailed"
            }

            this.scenarioMarker.failScenario(TelemetryEvent.UpdateChatToken, {
                RequestId: this.requestId,
                ChatId: this.chatToken.chatId as string,
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });
        }
    }

    private async setAuthTokenProvider(provider: ChatSDKConfig["getAuthToken"], optionalParams: SetAuthTokenProviderOptionalParams = {}): Promise<void> {
        this.scenarioMarker.startScenario(TelemetryEvent.GetAuthToken);

        this.chatSDKConfig.getAuthToken = provider;
        if (this.chatSDKConfig.getAuthToken) {
            try {
                const signIn = this.signInGeneration;
                const previousToken = this.authenticatedUserToken;
                const token = await this.chatSDKConfig.getAuthToken();

                if (token) {
                    if (signIn === this.signInGeneration && previousToken === this.authenticatedUserToken) {
                        this.authenticatedUserToken = token;
                    }
                    this.scenarioMarker.completeScenario(TelemetryEvent.GetAuthToken);
                } else {
                    const exceptionDetails = {
                        response: ChatSDKErrorName.UndefinedAuthToken
                    };

                    if (optionalParams?.throwError) {
                        throw Error(exceptionDetails.response);
                    }

                    // Fail scenario only if error is not thrown then bubbled up
                    this.scenarioMarker.failScenario(TelemetryEvent.GetAuthToken, {
                        ExceptionDetails: JSON.stringify(exceptionDetails)
                    });
                }
            } catch (error) {
                const exceptionDetails = {
                    response: ChatSDKErrorName.GetAuthTokenFailed as string
                };

                if ((error as Error).message == ChatSDKErrorName.UndefinedAuthToken) {
                    exceptionDetails.response = (error as Error).message;
                }

                this.scenarioMarker.failScenario(TelemetryEvent.GetAuthToken, {
                    ExceptionDetails: JSON.stringify(exceptionDetails)
                });

                if (optionalParams?.throwError) {
                    throw Error(exceptionDetails.response);
                }
            }
        } else {
            const exceptionDetails = {
                response: ChatSDKErrorName.GetAuthTokenNotFound
            };

            this.scenarioMarker.failScenario(TelemetryEvent.GetAuthToken, {
                ExceptionDetails: JSON.stringify(exceptionDetails)
            });

            if (optionalParams?.throwError) {
                throw Error(exceptionDetails.response);
            }
        }
    }

    private useCoreServicesOrgUrlIfNotSet(): void {
        if (!isTrustedOrgUrl(this.omnichannelConfig.orgUrl) ||
            !/^[a-z0-9](?:[a-z0-9-]{0,59}[a-z0-9])?$/i.test(this.omnichannelConfig.orgId)) {
            throw new Error("Invalid Omnichannel organization origin");
        }
        /* Perform orgUrl conversion to CoreServices only if orgUrl is not a CoreServices orgUrl.
         * Feature should be enabled by default. `createCoreServicesOrgUrlAtRuntime` set to `false`
         * would disable the orgUrl conversion and should only be used as fallback only.
         */
        if (!isCoreServicesOrgUrl(this.omnichannelConfig.orgUrl) && !(this.chatSDKConfig.internalConfig?.createCoreServicesOrgUrlAtRuntime === false)) {
            const result = unqOrgUrlPattern.exec(this.omnichannelConfig.orgUrl);
            if (result) {
                this.dynamicsLocationCode = result[1];
                const geoName = getCoreServicesGeoName(this.dynamicsLocationCode);
                if (geoName) {
                    this.unqServicesOrgUrl = this.omnichannelConfig.orgUrl;
                    this.coreServicesOrgUrl = createCoreServicesOrgUrl(this.omnichannelConfig.orgId, geoName);
                    this.omnichannelConfig.orgUrl = this.coreServicesOrgUrl;
                }
            }
        }
    }

    /**
     * Handles cleanup of failed conversation join attempts.
     * Only cleans up conversations that were freshly created and failed to join.
     *
     * @param error - The error that occurred during conversation join
     * @param optionalParams - Start chat optional parameters
     * @private
     */
    private async handleConversationJoinFailure(error: Error, optionalParams: StartChatOptionalParams, replacement?: ChatRestore): Promise<void> {
        /**
         * Rules for cleanup:
         * Only cleanup if it's a MessagingClientConversationJoinFailure on a freshly created conversation
         *
         * DO NOT continue if:
         * - The error is not a ChatSDKError or not related to conversation join failure
         * - The conversation is not freshly created (i.e., if `useCreateConversation` is disabled)
         * - The conversation was previously created (i.e., if `isLivechatContextPresent` is true)
         * - The error is related to a reconnect attempt (i.e., if `this.reconnectId` is present)
         */
        const shouldCleanup = error instanceof ChatSDKError &&
            error?.message === ChatSDKErrorName.MessagingClientConversationJoinFailure &&
            !this.chatSDKConfig.useCreateConversation?.disable &&
            !(optionalParams.liveChatContext && Object.keys(optionalParams.liveChatContext).length > 0) &&
            !(replacement ? replacement.reconnectId : this.reconnectId);

        if (shouldCleanup) {
            try {
                // Close the newly created session with its own headers, not the previous chat's.
                if (replacement) {
                    this.chatToken = replacement.chatToken;
                    this.reconnectId = null;
                    this.sessionId = replacement.sessionId || null;
                    this.OCClient.sessionId = this.sessionId;
                    if (replacement.stagedNonce) this.ocConfiguration.authCodeNonce = replacement.stagedNonce;
                }
                /**
                 * Calling cleanup to take care of any session cleanup,
                 * and ensure a retry in startChat won't be affected with
                 * data from a failed session
                 */
                await this.internalEndChat({}, true);
            } catch (cleanupError) {
                // Don't let cleanup errors mask the original error
                this.debug && console.error('Failed to cleanup conversation after join failure:', cleanupError);
            }
        }
    }

    /**
     * Get persistent chat history for authenticated users.
     * @param getPersistentChatHistoryOptionalParams Optional parameters for persistent chat history retrieval.
     */
    public async getPersistentChatHistory(getPersistentChatHistoryOptionalParams: GetPersistentChatHistoryOptionalParams = {}): Promise<GetPersistentChatHistoryResponse | undefined> {

        if (!this.requestId) {
            this.requestId = uuidv4();
        }

        this.scenarioMarker.startScenario(TelemetryEvent.GetPersistentChatHistory, {
            RequestId: this.requestId
        });

        if (!this.isInitialized) {
            exceptionThrowers.throwUninitializedChatSDK(this.scenarioMarker, TelemetryEvent.GetPersistentChatHistory);
        }

        if (!this.isPersistentChat || this.chatSDKConfig.persistentChat?.disable === true) {
            exceptionThrowers.throwNotPersistentChatEnabled(this.scenarioMarker, TelemetryEvent.GetPersistentChatHistory, {
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string
            });
        }

        if (!this.authenticatedUserToken) {
            exceptionThrowers.throwChatSDKError(ChatSDKErrorName.AuthenticatedUserTokenNotFound, new Error('Authenticated user token not found'), this.scenarioMarker, TelemetryEvent.GetPersistentChatHistory, {
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string
            });
        }

        try {
            const params: { pageSize?: number | undefined; pageToken?: string | undefined } = {};

            params.pageSize = getPersistentChatHistoryOptionalParams.pageSize || undefined;
            params.pageToken = getPersistentChatHistoryOptionalParams.pageToken || undefined;

            const owner = this.captureRequestOwner();
            const result = await this.withAuthTokenRetry("GetPersistentChatHistory", authenticatedUserToken =>
                owner.send(owner.shared.sessionId, client => owner.shared.getPersistentChatHistory.call(client, owner.requestId, {
                    ...params,
                    authenticatedUserToken: authenticatedUserToken as string
                }) as Promise<GetPersistentChatHistoryResponse>), owner.isCurrent);

            this.scenarioMarker.completeScenario(TelemetryEvent.GetPersistentChatHistory, {
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string
            });

            return result;
        } catch (error) {
            const telemetryData = {
                RequestId: this.requestId,
                ChatId: this.chatToken?.chatId as string,
                ErrorMessage: (error as Error)?.message || 'Unknown error' // Added error message for better debugging
            };

            exceptionThrowers.throwPersistentChatConversationRetrievalFailure(
                error,
                this.scenarioMarker,
                TelemetryEvent.GetPersistentChatHistory,
                telemetryData
            );
        }
    }
}

export default OmnichannelChatSDK;
