import ChatSDKExceptionDetails from "./ChatSDKExceptionDetails";

/**
 * Enum of ChatSDK standard errors.
 *
 * @enum {string}
 */
export enum ChatSDKErrorName {
    /** Failure in ChatAdapter initialization */
    ChatAdapterInitializationFailure = "ChatAdapterInitializationFailure",
    /** Live Chat Version currently not supported with ChatSDK */
    UnsupportedLiveChatVersion = "UnsupportedLiveChatVersion",
    /** Failure in OCSDK initialization */
    OmnichannelClientInitializationFailure = "OmnichannelClientInitializationFailure",
    /** Failure in messaging/communication client creation */
    MessagingClientCreationFailure = "MessagingClientCreationFailure",
    /** Failure in retrieval of ChatConfig */
    ChatConfigRetrievalFailure = "ChatConfigRetrievalFailure",
    /** ChatSDK is not initialized */
    UninitializedChatSDK = "UninitializedChatSDK",
    /** Failure in retrieving ChatToken */
    ChatTokenRetrievalFailure = "ChatTokenRetrievalFailure",
    /** Failure in loading a script dynamically */
    ScriptLoadFailure = "ScriptLoadFailure",
    /** Feature not supported in the platform used */
    UnsupportedPlatform = "UnsupportedPlatform",
    /** Feature is not enabled. */
    FeatureDisabled = "FeatureDisabled",
    /** Conversation has been closed (WrapUp/Closed state) */
    ClosedConversation = "ClosedConversation",
    /** Conversation is invalid or not found */
    InvalidConversation = "InvalidConversation",
    /** Failure in retrieval of the conversation given the authenticated user id */
    AuthenticatedChatConversationRetrievalFailure = "AuthenticatedChatConversationRetrievalFailure",
    /** Failure on retrieving conversation from persistent chat */
    PersistentChatConversationRetrievalFailure = "PersistentChatConversationRetrievalFailure",
    /** Failure on conversation init due to widget being outside of operating hours */
    WidgetUseOutsideOperatingHour = "WidgetUseOutsideOperatingHour",
    /** Failure in conversation initialization */
    ConversationInitializationFailure = "ConversationInitializationFailure",
    /** Failure in closure of the conversation */
    ConversationClosureFailure = "ConversationClosureFailure",
    /** Failure in messaging/communication client initialization */
    MessagingClientInitializationFailure = "MessagingClientInitializationFailure",
    /** Failure in message/communication client joining the conversation */
    MessagingClientConversationJoinFailure = "MessagingClientConversationJoinFailure",
    /** Failure on retrieving live chat transcript of a conversation */
    LiveChatTranscriptRetrievalFailure = "LiveChatTranscriptRetrievalFailure",
    /** Failure on retrieving conversation details */
    ConversationDetailsRetrievalFailure = "ConversationDetailsRetrievalFailure",
    /** Failure on finding the contact id related to the auth code */
    AuthContactIdNotFoundFailure = "AuthContactIdNotFoundFailure",
    /** AuthTokenProvider is not implemented */
    GetAuthTokenNotFound = "GetAuthTokenNotFound",
    /** Failure on retrieving AuthToken from AuthTokenProvider */
    GetAuthTokenFailed = "GetAuthTokenFailed",
    /** AuthToken is undefined */
    UndefinedAuthToken = "UndefinedAuthToken",
    /** endChat() received HTTP 401 and the host enabled session retention for a retry after sign-in */
    AuthenticationExpired = "AuthenticationExpired",
    /** The service rejected an authenticated request with HTTP 401 or 403; this does not retain an endChat() session */
    AuthenticationFailure = "AuthenticationFailure",
    /** Closing the session failed for a reason that may clear on retry; the session was kept so endChat() can be retried */
    ConversationClosureRetryable = "ConversationClosureRetryable",

    UnknownAMSLoadState = "UnknownAMSLoadState",
     /** Send message failure */
    ChatSDKSendMessageFailed = "ChatSDKSendMessageFailed",

    AttachmentClientNotLoaded = "AttachmentClientNotLoaded",
    NotPersistentChatEnabled = "NotPersistentChatEnabled",
    AuthenticatedUserTokenNotFound = "AuthenticatedUserTokenNotFound",
    /** Failure in mid-conversation authentication */
    MidConversationAuthFailure = "MidConversationAuthFailure",
    /** Failure in sending read receipt */
    SendReadReceiptFailure = "SendReadReceiptFailure",
    /** Invalid parameters for send read receipt (missing messageId) */
    SendReadReceiptInvalidParams = "SendReadReceiptInvalidParams",
    /** Failure in retrieving unread message count */
    UnreadMessageCountRetrievalFailure = "UnreadMessageCountRetrievalFailure",

    /** Streaming requires an active conversation; called before startChat() */
    UninitializedConversation = "UninitializedConversation",
    /** Failure to subscribe to ACS streaming events */
    StreamingSubscriptionFailure = "StreamingSubscriptionFailure",
}

export interface ChatSDKErrorDiagnostics {
    /** Bounded transport error identifier. Not intended for telemetry. */
    code?: string;
    /** Transport-provided retry delay in milliseconds; does not trigger a retry. */
    retryAfterMs?: number;
}

export class ChatSDKError {
    public message: ChatSDKErrorName;
    public httpResponseStatusCode: number | undefined;
    public exceptionDetails: ChatSDKExceptionDetails | undefined;
    public code: string | undefined;
    public retryAfterMs: number | undefined;

    constructor(message: ChatSDKErrorName, httpResponseStatusCode?: number, exceptionDetails?: ChatSDKExceptionDetails,
        diagnostics?: ChatSDKErrorDiagnostics) {
        this.message = message;
        this.httpResponseStatusCode = httpResponseStatusCode;
        this.exceptionDetails = exceptionDetails;
        this.code = diagnostics?.code;
        this.retryAfterMs = diagnostics?.retryAfterMs;
    }

    toString(): string {
        return this.message as string;
    }
}