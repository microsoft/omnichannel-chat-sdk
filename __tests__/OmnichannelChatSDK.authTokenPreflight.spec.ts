/* eslint-disable @typescript-eslint/no-explicit-any */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const OmnichannelChatSDK = require('../src/OmnichannelChatSDK').default;

import { AWTLogManager } from "../src/external/aria/webjs/AriaSDK";
import { ChatSDKError, ChatSDKErrorName } from "../src/core/ChatSDKError";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import OCSDK from "@microsoft/ocsdk/lib/SDK";

describe('Omnichannel Chat SDK, authenticated user token preflight', () => {
    AWTLogManager.initialize = jest.fn();

    const omnichannelConfig = {
        orgUrl: 'https://m-org.us.omnichannelengagementhub.com',
        orgId: 'org',
        widgetId: '[data-app-id]'
    };

    const createJwt = (expiresInSeconds: number): string => {
        const encode = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
        return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds })}.signature`;
    };

    const unauthorizedError = () => Object.assign(new Error('Unauthorized'), { response: { status: 401 } });

    beforeAll(() => {
        if (global.navigator) {
            (global as any).navigator = undefined;
        }

        if (global.window?.document) {
            (global as any).window.document = undefined;
        }
    });

    const createChatSDK = async (options: { authTokenPreflight?: any, getAuthToken?: any, token?: string, useCreateConversation?: any } = {}) => {
        const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
            getAuthToken: options.getAuthToken,
            authTokenPreflight: options.authTokenPreflight,
            useCreateConversation: options.useCreateConversation
        });
        chatSDK.getChatConfig = jest.fn();
        chatSDK["isAMSClientAllowed"] = false;

        await chatSDK.initialize();

        chatSDK["authenticatedUserToken"] = options.token ?? createJwt(30);
        chatSDK.scenarioMarker.singleRecord = jest.fn();

        return chatSDK;
    };

    const captureRefreshTelemetry = (chatSDK: InstanceType<typeof OmnichannelChatSDK>) => {
        const telemetry = { info: jest.fn(), error: jest.fn() };
        chatSDK.scenarioMarker.useTelemetry(telemetry);
        return telemetry;
    };

    it('should not call getAuthToken when the host disables the preflight', async () => {
        const expiredToken = createJwt(-600);
        const getAuthToken = jest.fn().mockResolvedValue(createJwt(3600));
        const chatSDK = await createChatSDK({ getAuthToken, token: expiredToken, authTokenPreflight: { disable: true } });
        jest.spyOn(chatSDK.OCClient, 'getUnreadMessageCount').mockRejectedValue(unauthorizedError());

        await expect(chatSDK.getUnreadMessageCount()).rejects.toMatchObject({ message: ChatSDKErrorName.AuthenticationFailure });

        expect(getAuthToken).not.toHaveBeenCalled();
        expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenCalledTimes(1);
        expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenCalledWith(expiredToken);
    });

    it('should refresh a token near expiry before the request by default', async () => {
        const freshToken = createJwt(3600);
        const getAuthToken = jest.fn().mockResolvedValue(freshToken);
        const chatSDK = await createChatSDK({ getAuthToken });
        jest.spyOn(chatSDK.OCClient, 'getUnreadMessageCount').mockResolvedValue({ count: 1 });

        await chatSDK.getUnreadMessageCount();

        expect(getAuthToken).toHaveBeenCalledTimes(1);
        expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenCalledWith(freshToken);
        expect(chatSDK["authenticatedUserToken"]).toBe(freshToken);
    });

    it('should not refresh a token that is not near expiry', async () => {
        const token = createJwt(3600);
        const getAuthToken = jest.fn();
        const chatSDK = await createChatSDK({ getAuthToken, token });
        jest.spyOn(chatSDK.OCClient, 'getUnreadMessageCount').mockResolvedValue({ count: 1 });

        await chatSDK.getUnreadMessageCount();

        expect(getAuthToken).not.toHaveBeenCalled();
        expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenCalledWith(token);
    });

    it('should not refresh when the host disables the preflight', async () => {
        const getAuthToken = jest.fn().mockResolvedValue(createJwt(3600));
        const chatSDK = await createChatSDK({ getAuthToken, authTokenPreflight: { disable: true } });

        await chatSDK["ensureFreshAuthToken"]("Test");

        expect(getAuthToken).not.toHaveBeenCalled();
    });

    it('should share one refresh between concurrent callers', async () => {
        const freshToken = createJwt(3600);
        let resolveToken: (token: string) => void = () => undefined;
        const getAuthToken = jest.fn().mockReturnValue(new Promise<string>((resolve) => { resolveToken = resolve; }));
        const chatSDK = await createChatSDK({ getAuthToken });

        const first = chatSDK["ensureFreshAuthToken"]("First");
        const second = chatSDK["ensureFreshAuthToken"]("Second");
        resolveToken(freshToken);
        await Promise.all([first, second]);

        expect(getAuthToken).toHaveBeenCalledTimes(1);
        expect(chatSDK["authenticatedUserToken"]).toBe(freshToken);
    });

    it.each([true, false])('records both overlapping refresh outcomes across chat end (late success: %s)', async lateSuccess => {
        let finish!: (token: string) => void;
        const freshToken = createJwt(3600);
        const getAuthToken = jest.fn()
            .mockImplementationOnce(() => new Promise<string>(resolve => { finish = resolve; }))
            .mockResolvedValueOnce(freshToken);
        const chatSDK = await createChatSDK({ getAuthToken });
        const { info, error } = captureRefreshTelemetry(chatSDK);
        const originalId = chatSDK.requestId;
        const pending = chatSDK.ensureFreshAuthToken("First", true);
        await chatSDK.endChat({ isSessionEnded: true });
        const currentId = chatSDK.requestId;
        await chatSDK.ensureFreshAuthToken("Second", true);
        finish(lateSuccess ? createJwt(7200) : "");
        await pending;

        expect(currentId).not.toBe(originalId);
        expect(chatSDK.authenticatedUserToken).toBe(freshToken);
        expect(getAuthToken).toHaveBeenCalledTimes(2);
        const events = [...info.mock.calls, ...error.mock.calls]
            .map(([data]) => data).filter(data => data.Event.startsWith("EnsureFreshAuthToken"));
        expect(events).toEqual([
            expect.objectContaining({ Event: "EnsureFreshAuthTokenStarted", RequestId: originalId }),
            expect.objectContaining({ Event: "EnsureFreshAuthTokenStarted", RequestId: currentId }),
            expect.objectContaining({ Event: "EnsureFreshAuthTokenCompleted", RequestId: currentId }),
            expect.objectContaining({ Event: lateSuccess ? "EnsureFreshAuthTokenCompleted" : "EnsureFreshAuthTokenFailed", RequestId: originalId })
        ]);
    });

    it('should keep the current token when getAuthToken times out', async () => {
        const token = createJwt(30);
        let resolveLateToken: (token: string) => void = () => undefined;
        const getAuthToken = jest.fn().mockReturnValue(new Promise<string>((resolve) => { resolveLateToken = resolve; }));
        const chatSDK = await createChatSDK({ getAuthToken, token, authTokenPreflight: { refreshTimeoutInMs: 10 } });
        const { error } = captureRefreshTelemetry(chatSDK);

        await chatSDK["ensureFreshAuthToken"]("Test");

        expect(chatSDK["authenticatedUserToken"]).toBe(token);
        expect(error).toHaveBeenCalledWith(expect.objectContaining({ Event: "EnsureFreshAuthTokenFailed", ExceptionDetails: "Timeout" }), expect.anything());
        expect(chatSDK["authTokenRefreshPromise"]).toBeNull();

        // A result that arrives after the timeout must not replace a newer token
        const newerToken = createJwt(7200);
        chatSDK["authenticatedUserToken"] = newerToken;
        resolveLateToken(createJwt(3600));
        await Promise.resolve();
        await Promise.resolve();
        expect(chatSDK["authenticatedUserToken"]).toBe(newerToken);
    });

    it('should not accept an expired token from getAuthToken', async () => {
        const token = createJwt(30);
        const getAuthToken = jest.fn().mockResolvedValue(createJwt(-10));
        const chatSDK = await createChatSDK({ getAuthToken, token });

        const { error } = captureRefreshTelemetry(chatSDK);

        await chatSDK["ensureFreshAuthToken"]("Test");

        expect(chatSDK["authenticatedUserToken"]).toBe(token);
        expect(error).toHaveBeenCalledWith(expect.objectContaining({
            Event: "EnsureFreshAuthTokenFailed",
            TokenChanged: "true",
            ReturnedTokenExpired: "true",
            ReturnedTokenSecondsToExpiryBucket: "expired",
            ExceptionDetails: "ExpiredAuthToken"
        }), expect.anything());
    });

    it('should report a fixed reason instead of the provider error message', async () => {
        const token = createJwt(30);
        const getAuthToken = jest.fn().mockRejectedValue(new Error('user@contoso.com secret-detail'));
        const chatSDK = await createChatSDK({ getAuthToken, token });
        const { error } = captureRefreshTelemetry(chatSDK);

        await chatSDK["ensureFreshAuthToken"]("Test");

        const data = error.mock.calls[0][0];
        expect(data.ExceptionDetails).toBe("ProviderError");
        expect(JSON.stringify(data)).not.toContain('secret-detail');
    });

    it('should report UndefinedAuthToken when getAuthToken returns no token', async () => {
        const token = createJwt(30);
        const getAuthToken = jest.fn().mockResolvedValue(undefined);
        const chatSDK = await createChatSDK({ getAuthToken, token });
        const { error } = captureRefreshTelemetry(chatSDK);

        await chatSDK["ensureFreshAuthToken"]("Test");

        expect(chatSDK["authenticatedUserToken"]).toBe(token);
        expect(error).toHaveBeenCalledWith(expect.objectContaining({ Event: "EnsureFreshAuthTokenFailed", ExceptionDetails: "UndefinedAuthToken" }), expect.anything());
    });

    it('should report when getAuthToken returns the same expired token without logging it', async () => {
        const token = createJwt(-10);
        const getAuthToken = jest.fn().mockResolvedValue(token);
        const chatSDK = await createChatSDK({ getAuthToken, token });
        const { error } = captureRefreshTelemetry(chatSDK);

        await chatSDK["ensureFreshAuthToken"]("Test");

        const data = error.mock.calls[0][0];
        expect(data).toEqual(expect.objectContaining({ TokenChanged: "false", ReturnedTokenExpired: "true" }));
        expect(JSON.stringify(data)).not.toContain(token);
    });

    it('should report a changed, valid token on success', async () => {
        const getAuthToken = jest.fn().mockResolvedValue(createJwt(3600));
        const chatSDK = await createChatSDK({ getAuthToken });
        const { info } = captureRefreshTelemetry(chatSDK);

        await chatSDK["ensureFreshAuthToken"]("Test");

        expect(info).toHaveBeenCalledWith(expect.objectContaining({
            Event: "EnsureFreshAuthTokenCompleted",
            TokenChanged: "true",
            ReturnedTokenExpired: "false",
            ReturnedTokenSecondsToExpiryBucket: ">300s"
        }), expect.anything());
    });

    it('should retry once with a new token after HTTP 401', async () => {
        const token = createJwt(3600);
        const freshToken = createJwt(7200);
        const getAuthToken = jest.fn().mockResolvedValue(freshToken);
        const chatSDK = await createChatSDK({ getAuthToken, token });
        jest.spyOn(chatSDK.OCClient, 'getUnreadMessageCount')
            .mockRejectedValueOnce(unauthorizedError())
            .mockResolvedValueOnce({ count: 2 });

        const result = await chatSDK.getUnreadMessageCount();

        expect(result).toEqual({ count: 2 });
        expect(getAuthToken).toHaveBeenCalledTimes(1);
        expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenNthCalledWith(1, token);
        expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenNthCalledWith(2, freshToken);
        expect(chatSDK.scenarioMarker.singleRecord).toHaveBeenCalledWith(TelemetryEvent.AuthTokenRejected, expect.objectContaining({ Operation: "GetUnreadMessageCount" }));
    });

    it('getConversationDetails scopes the context key to each dispatch, not token refresh or the response wait', async () => {
        const getAuthToken = jest.fn();
        const chatSDK = await createChatSDK({ getAuthToken });
        chatSDK.OCClient.sessionId = 'active-key';
        const observed: string[] = [];
        getAuthToken.mockImplementation(async () => {
            observed.push(`refresh:${chatSDK.OCClient.sessionId}`);
            return createJwt(3600 * getAuthToken.mock.calls.length);
        });
        const getDetails = jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockImplementation(async function (this: OCSDK) {
            observed.push(`dispatch:${this.sessionId}`);
            expect(chatSDK.OCClient.sessionId).toBe('active-key');
            await Promise.resolve();
            observed.push(`wait:${chatSDK.OCClient.sessionId}`);
            if (getDetails.mock.calls.length === 1) {
                throw unauthorizedError();
            }
            return { State: 'Active', ConversationId: 'conversation-id' };
        });
        const liveChatContext = { requestId: 'request-id', chatToken: { chatId: 'chat-id' }, sessionId: 'context-key' };

        await expect(chatSDK.getConversationDetails({ liveChatContext })).resolves.toMatchObject({ state: 'Active' });

        expect(observed).toEqual([
            'refresh:active-key', 'dispatch:context-key', 'wait:active-key',
            'refresh:active-key', 'dispatch:context-key', 'wait:active-key'
        ]);
        expect(chatSDK.OCClient.sessionId).toBe('active-key');
    });

    it('should not retry after HTTP 401 when the token cannot be refreshed', async () => {
        const token = createJwt(3600);
        const getAuthToken = jest.fn().mockResolvedValue(token);
        const chatSDK = await createChatSDK({ getAuthToken, token });
        const request = jest.fn().mockRejectedValue(unauthorizedError());

        await expect(chatSDK["withAuthTokenRetry"]("Test", request)).rejects.toThrow('Unauthorized');

        expect(request).toHaveBeenCalledTimes(1);
    });

    it('should not retry errors other than HTTP 401', async () => {
        const getAuthToken = jest.fn();
        const chatSDK = await createChatSDK({ getAuthToken, token: createJwt(3600) });
        const request = jest.fn().mockRejectedValue(Object.assign(new Error('Server error'), { response: { status: 500 } }));

        await expect(chatSDK["withAuthTokenRetry"]("Test", request)).rejects.toThrow('Server error');

        expect(request).toHaveBeenCalledTimes(1);
        expect(getAuthToken).not.toHaveBeenCalled();
    });

    it.each([
        ['missing', {}, false],
        ['false', { retainSessionOnAuthExpired: false }, false],
        ['true', { retainSessionOnAuthExpired: true }, true],
        ['true with disable', { retainSessionOnAuthExpired: true, disable: true }, false]
    ])('should throw AuthenticationExpired for HTTP 401 only when retainSessionOnAuthExpired is opted in (%s)', async (_name, authTokenPreflight, shouldThrow) => {
        const chatSDK = await createChatSDK({ getAuthToken: jest.fn(), authTokenPreflight });
        const action = () => chatSDK["throwIfAuthenticationExpired"](unauthorizedError(), TelemetryEvent.CloseChatSession);

        if (shouldThrow) {
            expect(action).toThrow(ChatSDKErrorName.AuthenticationExpired);
        } else {
            expect(action).not.toThrow();
        }
    });

    it.each([
        ['JWT', createJwt(3600)],
        ['opaque', 'opaque-token']
    ])('should release the session with ConversationClosureFailure by default when endChat gets HTTP 401 (%s token)', async (_name, token) => {
        const getAuthToken = jest.fn().mockResolvedValue(token);
        const chatSDK = await createChatSDK({ getAuthToken, token });
        chatSDK["chatToken"] = { chatId: 'chat-id' };
        const requestId = chatSDK.requestId;
        jest.spyOn(chatSDK.OCClient, 'sessionClose').mockRejectedValue(unauthorizedError());

        await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationClosureFailure });

        expect(chatSDK.requestId).not.toBe(requestId);
        expect(chatSDK["chatToken"]).toEqual({});
    });

    it('should keep the session when endChat fails because the sign-in expired so it can be retried', async () => {
        const token = createJwt(3600);
        const freshToken = createJwt(7200);
        const getAuthToken = jest.fn().mockResolvedValue(token);
        const chatSDK = await createChatSDK({ getAuthToken, token, authTokenPreflight: { retainSessionOnAuthExpired: true } });
        chatSDK["chatToken"] = { chatId: 'chat-id' };
        const requestId = chatSDK.requestId;
        jest.spyOn(chatSDK.OCClient, 'sessionClose').mockRejectedValueOnce(unauthorizedError());

        await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.AuthenticationExpired });

        expect(chatSDK.requestId).toBe(requestId);
        expect(chatSDK["chatToken"]).toEqual({ chatId: 'chat-id' });
        expect(chatSDK["isEndingChat"]).toBe(false);

        getAuthToken.mockResolvedValue(freshToken);
        chatSDK["authenticatedUserToken"] = freshToken;
        (chatSDK.OCClient.sessionClose as jest.Mock).mockResolvedValueOnce(undefined);

        await chatSDK.endChat();

        expect(chatSDK.OCClient.sessionClose).toHaveBeenNthCalledWith(2, requestId, expect.objectContaining({ authenticatedUserToken: freshToken }));
        expect(chatSDK.requestId).not.toBe(requestId);
        expect(chatSDK["chatToken"]).toEqual({});
    });

    it('should release the session when endChat fails with HTTP 401 and the preflight is disabled', async () => {
        const chatSDK = await createChatSDK({ getAuthToken: jest.fn(), authTokenPreflight: { disable: true } });
        chatSDK["chatToken"] = { chatId: 'chat-id' };
        const requestId = chatSDK.requestId;
        jest.spyOn(chatSDK.OCClient, 'sessionClose').mockRejectedValueOnce(unauthorizedError());

        await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationClosureFailure });

        expect(chatSDK.requestId).not.toBe(requestId);
        expect(chatSDK["chatToken"]).toEqual({});
    });

    describe('retryable close failure', () => {
        const httpError = (status: number, data?: unknown) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data } });
        const networkError = () => Object.assign(new Error('Network Error'), { isAxiosError: true, request: {} });
        const timeoutError = () => new Error('ClientHTTPTimeoutError: Server took too long to respond');

        const createClosingChatSDK = async (authTokenPreflight: any, closeError: unknown) => {
            const chatSDK = await createChatSDK({ getAuthToken: jest.fn().mockResolvedValue(createJwt(3600)), token: createJwt(3600), authTokenPreflight });
            chatSDK["chatToken"] = { chatId: 'chat-id' };
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockRejectedValue(closeError);
            return chatSDK;
        };

        it.each([
            ['HTTP 401', httpError(401)],
            ['HTTP 408', httpError(408)],
            ['HTTP 424', httpError(424)],
            ['HTTP 429', httpError(429)],
            ['HTTP 499', httpError(499)],
            ['HTTP 500', httpError(500)],
            ['HTTP 503', httpError(503)],
            ['HTTP 400 public key configuration (string body)', httpError(400, 'Invalid public key configuration.')],
            ['HTTP 400 public key configuration (message body)', httpError(400, { message: 'Invalid public key configuration' })],
            ['network error', networkError()],
            ['ocsdk timeout', timeoutError()]
        ])('should keep the session and throw ConversationClosureRetryable on %s when opted in', async (_name, closeError) => {
            const chatSDK = await createClosingChatSDK({ retainSessionOnRetryableCloseFailure: true }, closeError);
            const requestId = chatSDK.requestId;

            await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationClosureRetryable });

            expect(chatSDK.requestId).toBe(requestId);
            expect(chatSDK["chatToken"]).toEqual({ chatId: 'chat-id' });
            expect(chatSDK["isEndingChat"]).toBe(false);
        });

        it.each([
            ['HTTP 400 when opted in', { retainSessionOnRetryableCloseFailure: true }, httpError(400)],
            ['HTTP 400 with another message when opted in', { retainSessionOnRetryableCloseFailure: true }, httpError(400, 'OrgId and WidgetAppId must be valid GUID')],
            ['HTTP 400 public key configuration when not opted in', {}, httpError(400, 'Invalid public key configuration.')],
            ['HTTP 403 when opted in', { retainSessionOnRetryableCloseFailure: true }, httpError(403)],
            ['HTTP 404 when opted in', { retainSessionOnRetryableCloseFailure: true }, httpError(404)],
            ['a non-HTTP error when opted in', { retainSessionOnRetryableCloseFailure: true }, new TypeError('bug')],
            ['a cancelled request when opted in', { retainSessionOnRetryableCloseFailure: true }, Object.assign(new Error('canceled'), { isAxiosError: true, request: {}, code: 'ERR_CANCELED' })],
            ['an invalid URL when opted in', { retainSessionOnRetryableCloseFailure: true }, Object.assign(new Error('Invalid URL'), { isAxiosError: true, code: 'ERR_INVALID_URL' })],
            ['HTTP 500 when not opted in', {}, httpError(500)],
            ['HTTP 500 when the preflight is disabled', { retainSessionOnRetryableCloseFailure: true, disable: true }, httpError(500)]
        ])('should release the session with ConversationClosureFailure on %s', async (_name, authTokenPreflight, closeError) => {
            const chatSDK = await createClosingChatSDK(authTokenPreflight, closeError);
            const requestId = chatSDK.requestId;

            await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationClosureFailure });

            expect(chatSDK.requestId).not.toBe(requestId);
            expect(chatSDK["chatToken"]).toEqual({});
        });

        it('should throw AuthenticationExpired for HTTP 401 when both options are set', async () => {
            const chatSDK = await createClosingChatSDK({ retainSessionOnAuthExpired: true, retainSessionOnRetryableCloseFailure: true }, httpError(401));

            await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.AuthenticationExpired });
        });

        it('should release the session when join-failure cleanup gets a retryable close failure', async () => {
            const chatSDK = await createClosingChatSDK({ retainSessionOnRetryableCloseFailure: true }, httpError(503));
            const requestId = chatSDK.requestId;

            await chatSDK["handleConversationJoinFailure"](new ChatSDKError(ChatSDKErrorName.MessagingClientConversationJoinFailure), {});

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(chatSDK.requestId).not.toBe(requestId);
            expect(chatSDK["chatToken"]).toEqual({});
        });

        it.each([
            ['a retryable failure when opted in', { retainSessionOnRetryableCloseFailure: true }, httpError(503), '503'],
            ['a retryable failure when not opted in', {}, httpError(503), '503'],
            ['a non-retryable failure', { retainSessionOnRetryableCloseFailure: true }, httpError(403), '403'],
            ['an expired sign-in', { retainSessionOnAuthExpired: true }, httpError(401), '401'],
            ['a non-HTTP error', { retainSessionOnRetryableCloseFailure: true }, new TypeError('bug'), 'None']
        ])('should record HttpStatus on CloseChatSession failure telemetry for %s', async (_name, authTokenPreflight, closeError, expectedStatus) => {
            const chatSDK = await createClosingChatSDK(authTokenPreflight, closeError);
            const failScenario = jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

            await expect(chatSDK.endChat()).rejects.toBeDefined();

            expect(failScenario).toHaveBeenCalledWith(TelemetryEvent.CloseChatSession, expect.objectContaining({ HttpStatus: expectedStatus }));
        });

        it('should close with the same request id when endChat is retried', async () => {
            const chatSDK = await createClosingChatSDK({ retainSessionOnRetryableCloseFailure: true }, httpError(503));
            const requestId = chatSDK.requestId;

            await expect(chatSDK.endChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationClosureRetryable });
            (chatSDK.OCClient.sessionClose as jest.Mock).mockResolvedValueOnce(undefined);
            await chatSDK.endChat();

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(2);
            expect((chatSDK.OCClient.sessionClose as jest.Mock).mock.calls[1][0]).toBe(requestId);
            expect(chatSDK.requestId).not.toBe(requestId);
            expect(chatSDK["chatToken"]).toEqual({});
        });
    });

    describe('pending agent-end check', () => {
        const agentLeftEvent = { participantsRemoved: [{ id: 'agent-id' }] };

        const setupAgentEnd = async (getAuthToken: jest.Mock, token: string, authTokenPreflight?: any, lookupError: any = unauthorizedError()) => {
            const chatSDK = await createChatSDK({ getAuthToken, token, authTokenPreflight });
            chatSDK["chatToken"] = { chatId: 'chat-id' };
            const handlers: { onThreadUpdate: any } = { onThreadUpdate: null };
            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn((handler: any) => { handlers.onThreadUpdate = handler; }),
                disconnect: jest.fn()
            };
            jest.spyOn(chatSDK, 'stopPolling').mockImplementation(() => undefined);
            const onAgentEndSession = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSession);
            const getLWIDetails = jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockRejectedValue(lookupError);

            // Every status lookup fails, by default because the sign-in expired
            const handled = handlers.onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(5000);
            await handled;

            return { chatSDK, onAgentEndSession, getLWIDetails, onThreadUpdate: handlers.onThreadUpdate };
        };

        const flushPromises = async () => {
            for (let i = 0; i < 10; i++) {
                await Promise.resolve();
            }
        };

        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            jest.useRealTimers();
        });

        it.each([
            ['Closed', 1],
            ['WrapUp', 1],
            ['Active', 0]
        ])('should settle the pending check after a fresh token arrives (%s)', async (state, expectedCallbacks) => {
            const token = createJwt(3600);
            const getAuthToken = jest.fn().mockResolvedValue(token);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(getAuthToken, token);

            expect(getLWIDetails).toHaveBeenCalledTimes(3);
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK["pendingAgentEndCheck"]).not.toBeNull();

            getAuthToken.mockResolvedValue(createJwt(7200));
            getLWIDetails.mockResolvedValue({ State: state, ConversationId: 'conversation-id' });
            await chatSDK["ensureFreshAuthToken"]("Test", true);
            await flushPromises();

            expect(onAgentEndSession).toHaveBeenCalledTimes(expectedCallbacks);
            if (expectedCallbacks) {
                expect(onAgentEndSession).toHaveBeenCalledWith(agentLeftEvent);
            }
            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();
            expect(chatSDK.scenarioMarker.singleRecord).toHaveBeenCalledWith(TelemetryEvent.PendingAgentEndCheckSettled, expect.objectContaining({ Outcome: expectedCallbacks ? 'Closed' : 'Active' }));
        });

        it.each([false, true])('should settle a reconciliation 404 only for the current chat (replaced: %s)', async (replaceChat) => {
            const token = createJwt(3600);
            const getAuthToken = jest.fn().mockResolvedValue(token);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(getAuthToken, token);
            let failLookup: () => void = () => undefined;
            getLWIDetails.mockImplementationOnce(() => new Promise((_resolve, reject) => {
                failLookup = () => reject({ response: { status: 404 } });
            }));

            getAuthToken.mockResolvedValue(createJwt(7200));
            await chatSDK["ensureFreshAuthToken"]("Test", true);
            await flushPromises();
            expect(getLWIDetails).toHaveBeenCalledTimes(4);
            const reconciliation = chatSDK["pendingAgentEndReconcilePromise"];
            if (replaceChat) {
                chatSDK["releaseEndedChat"]();
                chatSDK["chatToken"] = { chatId: 'replacement-chat' };
            }
            failLookup();
            await reconciliation;

            expect(onAgentEndSession).toHaveBeenCalledTimes(replaceChat ? 0 : 1);
            expect(chatSDK.stopPolling).toHaveBeenCalledTimes(replaceChat ? 0 : 1);
            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();
        });

        it.each(['current', 'released', 'replaced'] as const)('should make one bounded follow-up after transient lookup exhaustion (%s)', async (session) => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, undefined, { response: { status: 503 } });
            expect(getLWIDetails).toHaveBeenCalledTimes(3);
            if (session !== 'current') {
                chatSDK["releaseEndedChat"]();
                if (session === 'replaced') {
                    chatSDK["chatToken"] = { chatId: 'replacement-chat' };
                }
            }
            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await jest.advanceTimersByTimeAsync(10000);
            expect(getLWIDetails).toHaveBeenCalledTimes(session === 'current' ? 4 : 3);
            expect(onAgentEndSession).toHaveBeenCalledTimes(session === 'current' ? 1 : 0);
        });

        it('should stop after one follow-up batch if the outage persists', async () => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, undefined, new Error('network'));
            await jest.advanceTimersByTimeAsync(30000);
            expect(getLWIDetails).toHaveBeenCalledTimes(6);
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.scenarioMarker.singleRecord).toHaveBeenCalledWith(TelemetryEvent.ConversationDetailsLookupFailed, expect.objectContaining({ Attempt: '3', IsFinalAttempt: 'true', IsFollowUp: 'false' }));
            expect(chatSDK.scenarioMarker.singleRecord).toHaveBeenCalledWith(TelemetryEvent.ConversationDetailsLookupFailed, expect.objectContaining({ Attempt: '3', IsFinalAttempt: 'true', IsFollowUp: 'true' }));
        });

        it('should settle the pending check on the next successful host status lookup and fire only once', async () => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token);

            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await chatSDK.getConversationDetails();
            await chatSDK.getConversationDetails();

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
        });

        it('should drop the pending check when the chat ends', async () => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token);
            const requestId = chatSDK.requestId;

            chatSDK["releaseEndedChat"]();
            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await chatSDK.getConversationDetails({ liveChatContext: { requestId, chatToken: { chatId: 'chat-id' } } });

            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();
            expect(onAgentEndSession).not.toHaveBeenCalled();
        });

        const endChatWhileAgentEndSettles = async (closeOutcome: 'unauthorized' | 'success', reconnectId?: string) => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, { retainSessionOnAuthExpired: true });
            if (reconnectId) {
                chatSDK["chatSDKConfig"].chatReconnect = { disable: false };
                chatSDK["isChatReconnect"] = true;
                chatSDK["isPersistentChat"] = false;
                chatSDK["reconnectId"] = reconnectId;
            }
            let finishClose: () => void = () => undefined;
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockImplementation(() => new Promise<void>((resolve, reject) => {
                finishClose = () => closeOutcome === 'success' ? resolve() : reject(unauthorizedError());
            }));

            const requestIdBeforeEnd = chatSDK.requestId;
            const endChat = chatSDK.endChat();
            const endChatResult = endChat.then(() => 'resolved', (error: any) => error.message);
            await flushPromises();
            expect(chatSDK["isEndingChat"]).toBe(true);

            // A host status read reports Closed while endChat() is still running
            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await chatSDK.getConversationDetails();
            expect(onAgentEndSession).not.toHaveBeenCalled();

            finishClose();
            const result = await endChatResult;
            expect(onAgentEndSession).not.toHaveBeenCalled();
            await jest.advanceTimersByTimeAsync(0);

            return { chatSDK, onAgentEndSession, result, requestIdBeforeEnd };
        };

        it('should deliver an agent close seen during endChat once when endChat keeps the session', async () => {
            const { chatSDK, onAgentEndSession, result } = await endChatWhileAgentEndSettles('unauthorized');

            expect(result).toBe(ChatSDKErrorName.AuthenticationExpired);
            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(onAgentEndSession).toHaveBeenCalledWith(agentLeftEvent);

            await chatSDK.getConversationDetails();
            await jest.advanceTimersByTimeAsync(0);
            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(chatSDK["deferredAgentEndSession"]).toBeNull();
        });

        it('should deliver an agent close seen during endChat on a reconnect session that keeps the session', async () => {
            const { chatSDK, onAgentEndSession, result, requestIdBeforeEnd } = await endChatWhileAgentEndSettles('unauthorized', 'reconnect-id');

            // The kept session keeps its own requestId, so the ACS token refresher still sees the chat as active
            expect(chatSDK.requestId).toBe(requestIdBeforeEnd);
            expect(result).toBe(ChatSDKErrorName.AuthenticationExpired);
            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
        });

        it.each([
            [undefined, { response: { status: 503 } }],
            [undefined, new Error('network')],
            [{ disable: true }, { response: { status: 503 } }],
            [{ disable: true }, new Error('network')]
        ])('should keep the chat and polling after a failed lookup (preflight %j, error %j)', async (authTokenPreflight, error) => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails, onThreadUpdate } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, authTokenPreflight, error);

            expect(getLWIDetails).toHaveBeenCalledTimes(3);
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.stopPolling).not.toHaveBeenCalled();
            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();

            getLWIDetails.mockResolvedValue({ State: 'Active', ConversationId: 'conversation-id' });
            const activeCheck = onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(5000);
            await activeCheck;
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.stopPolling).not.toHaveBeenCalled();

            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await onThreadUpdate(agentLeftEvent);
            await onThreadUpdate(agentLeftEvent);

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(chatSDK.stopPolling).toHaveBeenCalledTimes(1);
        });

        it.each([undefined, { disable: true }])('should end the chat once on HTTP 404 (preflight %j)', async (authTokenPreflight) => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, onThreadUpdate } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, authTokenPreflight, { response: { status: 404 } });

            await onThreadUpdate(agentLeftEvent);

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(chatSDK.stopPolling).toHaveBeenCalledTimes(1);
        });

        it('should not treat missing state in a successful lookup as a confirmed chat end', async () => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails, onThreadUpdate } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, undefined, { response: { status: 503 } });
            getLWIDetails.mockResolvedValue({});

            const handled = onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(5000);
            await handled;

            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.stopPolling).not.toHaveBeenCalled();
        });

        it.each([
            ['ending', { response: { status: 503 } }],
            ['ending', new Error('network')],
            ['replaced', { response: { status: 503 } }],
            ['replaced', new Error('network')]
        ])('should cancel a failed-lookup retry when the chat is %s (%j)', async (transition, error) => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails, onThreadUpdate } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, undefined, error);
            getLWIDetails.mockClear();
            getLWIDetails.mockRejectedValueOnce(error).mockResolvedValue({ State: 'Closed' });

            const handled = onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(0);
            expect(getLWIDetails).toHaveBeenCalledTimes(1);
            if (transition === 'ending') {
                chatSDK["isEndingChat"] = true;
            } else {
                chatSDK["releaseEndedChat"]();
                chatSDK["chatToken"] = { chatId: 'new-chat-id' };
            }
            await jest.advanceTimersByTimeAsync(5000);
            await handled;

            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.stopPolling).not.toHaveBeenCalled();
            expect(getLWIDetails).toHaveBeenCalledTimes(1);
        });

        it.each([
            ['ending', 'Closed'],
            ['ending', '404'],
            ['replaced', 'Closed'],
            ['replaced', '404']
        ])('should ignore a late %s-chat terminal lookup (%s)', async (transition, outcome) => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails, onThreadUpdate } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token, undefined, new Error('network'));
            let finishLookup: () => void = () => undefined;
            getLWIDetails.mockImplementationOnce(() => new Promise((resolve, reject) => {
                finishLookup = () => outcome === '404' ? reject({ response: { status: 404 } }) : resolve({ State: 'Closed' });
            }));

            const handled = onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(0);
            if (transition === 'ending') {
                chatSDK["isEndingChat"] = true;
            } else {
                chatSDK["releaseEndedChat"]();
                chatSDK["chatToken"] = { chatId: 'new-chat-id' };
            }
            finishLookup();
            await handled;

            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.stopPolling).not.toHaveBeenCalled();
        });

        it('should not let an Active read that started before the check clear it', async () => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token);
            const pendingCheck = chatSDK["pendingAgentEndCheck"];
            chatSDK["pendingAgentEndCheck"] = null;
            let finishRead: (details: any) => void = () => undefined;
            getLWIDetails.mockImplementationOnce(() => new Promise((resolve) => { finishRead = resolve; }));

            const staleRead = chatSDK.getConversationDetails();
            await flushPromises();
            chatSDK["pendingAgentEndCheck"] = pendingCheck;
            finishRead({ State: 'Active', ConversationId: 'conversation-id' });
            await staleRead;

            expect(chatSDK["pendingAgentEndCheck"]).toBe(pendingCheck);
            expect(onAgentEndSession).not.toHaveBeenCalled();

            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await chatSDK.getConversationDetails();
            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
        });

        it('should settle the pending check after authenticateChat sets a new token', async () => {
            const token = createJwt(3600);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(jest.fn().mockResolvedValue(token), token);
            chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(undefined);
            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });

            await chatSDK.authenticateChat(createJwt(7200));
            await flushPromises();

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();
        });

        it('should discard an agent close seen during endChat when endChat tears the session down', async () => {
            const { chatSDK, onAgentEndSession, result } = await endChatWhileAgentEndSettles('success');

            expect(result).toBe('resolved');
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK["deferredAgentEndSession"]).toBeNull();
        });

        const agentLeavesDuringEndChat = async (closeOutcome: 'retryable' | 'success', state = 'Closed', lookupTiming: 'during-close' | 'retry-delay' | 'late-response' | 'final-failure' = 'during-close') => {
            const chatSDK = await createChatSDK({ getAuthToken: jest.fn().mockResolvedValue(createJwt(3600)), token: createJwt(3600), authTokenPreflight: { retainSessionOnRetryableCloseFailure: true } });
            chatSDK["chatToken"] = { chatId: 'chat-id' };
            const handlers: { onThreadUpdate: any } = { onThreadUpdate: null };
            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn((handler: any) => { handlers.onThreadUpdate = handler; }),
                disconnect: jest.fn()
            };
            jest.spyOn(chatSDK, 'stopPolling').mockImplementation(() => undefined);
            const onAgentEndSession = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSession);
            const getLWIDetails = jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({ State: state, ConversationId: 'conversation-id' });
            let finishLookup: () => void = () => undefined;
            let pendingCheck: Promise<void> | undefined;
            if (lookupTiming === 'retry-delay') {
                getLWIDetails.mockRejectedValueOnce({ response: { status: 503 } });
                pendingCheck = handlers.onThreadUpdate(agentLeftEvent);
                await jest.advanceTimersByTimeAsync(0);
            } else if (lookupTiming === 'final-failure') {
                getLWIDetails.mockRejectedValueOnce({ response: { status: 503 } }).mockRejectedValueOnce({ response: { status: 503 } });
                getLWIDetails.mockImplementationOnce(() => new Promise((_resolve, reject) => {
                    finishLookup = () => reject({ response: { status: 503 } });
                }));
                pendingCheck = handlers.onThreadUpdate(agentLeftEvent);
                await jest.advanceTimersByTimeAsync(4000);
                expect(getLWIDetails).toHaveBeenCalledTimes(3);
            } else if (lookupTiming === 'late-response') {
                getLWIDetails.mockImplementationOnce(() => new Promise(resolve => {
                    finishLookup = () => resolve({ State: state, ConversationId: 'conversation-id' });
                }));
                pendingCheck = handlers.onThreadUpdate(agentLeftEvent);
                await jest.advanceTimersByTimeAsync(0);
            }
            let finishClose: () => void = () => undefined;
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockImplementation(() => new Promise<void>((resolve, reject) => {
                finishClose = () => closeOutcome === 'success' ? resolve() : reject(Object.assign(new Error('HTTP 503'), { response: { status: 503 } }));
            }));

            const endChatResult = chatSDK.endChat().then(() => 'resolved', (error: any) => error.message);
            await flushPromises();
            expect(chatSDK["isEndingChat"]).toBe(true);

            if (lookupTiming === 'during-close') {
                await handlers.onThreadUpdate(agentLeftEvent);
                expect(getLWIDetails).not.toHaveBeenCalled();
            } else {
                finishLookup();
                await jest.advanceTimersByTimeAsync(5000);
                await pendingCheck;
                expect(onAgentEndSession).not.toHaveBeenCalled();
            }

            finishClose();
            const result = await endChatResult;
            await jest.advanceTimersByTimeAsync(0);
            await flushPromises();

            return { chatSDK, onAgentEndSession, getLWIDetails, result };
        };

        it('should re-check an agent-end event seen during endChat when endChat keeps the session', async () => {
            const { chatSDK, onAgentEndSession, getLWIDetails, result } = await agentLeavesDuringEndChat('retryable');

            expect(result).toBe(ChatSDKErrorName.ConversationClosureRetryable);
            expect(getLWIDetails).toHaveBeenCalledTimes(1);
            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(onAgentEndSession).toHaveBeenCalledWith(agentLeftEvent);
            expect(chatSDK["deferredAgentEndSession"]).toBeNull();
        });

        it('should not fire the agent-end callback when the re-check finds the chat still active', async () => {
            const { onAgentEndSession, getLWIDetails, result } = await agentLeavesDuringEndChat('retryable', 'Active');
            await jest.advanceTimersByTimeAsync(5000);

            expect(result).toBe(ChatSDKErrorName.ConversationClosureRetryable);
            expect(getLWIDetails).toHaveBeenCalledTimes(3);
            expect(onAgentEndSession).not.toHaveBeenCalled();
        });

        it('should drop an agent-end event seen during endChat when endChat tears the session down', async () => {
            const { chatSDK, onAgentEndSession, getLWIDetails, result } = await agentLeavesDuringEndChat('success');

            expect(result).toBe('resolved');
            expect(getLWIDetails).not.toHaveBeenCalled();
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK["deferredAgentEndSession"]).toBeNull();
        });

        const agentEndSetupWithPendingClose = async () => {
            const token = createJwt(3600);
            const chatSDK = await createChatSDK({ getAuthToken: jest.fn().mockResolvedValue(token), token, authTokenPreflight: { retainSessionOnRetryableCloseFailure: true } });
            chatSDK["chatToken"] = { chatId: 'chat-id' };
            const handlers: { onThreadUpdate: any } = { onThreadUpdate: null };
            chatSDK.conversation = { registerOnThreadUpdate: jest.fn((h: any) => { handlers.onThreadUpdate = h; }), disconnect: jest.fn() };
            jest.spyOn(chatSDK, 'stopPolling').mockImplementation(() => undefined);
            const onAgentEndSession = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSession);
            let finishClose: () => void = () => undefined;
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockImplementation(() => new Promise<void>((_resolve, reject) => {
                finishClose = () => reject(Object.assign(new Error('HTTP 503'), { response: { status: 503 } }));
            }));
            const startEndChat = () => chatSDK.endChat().then(() => 'resolved', (error: any) => error.message);
            return { chatSDK, handlers, onAgentEndSession, finishClose: () => finishClose(), startEndChat };
        };

        it('should re-check after a kept endChat when endChat starts during the retry wait after a 401 lookup', async () => {
            const { chatSDK, handlers, onAgentEndSession, finishClose, startEndChat } = await agentEndSetupWithPendingClose();
            const getLWIDetails = jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockRejectedValue(unauthorizedError());

            const handled = handlers.onThreadUpdate(agentLeftEvent);
            await flushPromises();
            const endChatResult = startEndChat();
            await flushPromises();
            expect(chatSDK["isEndingChat"]).toBe(true);
            await jest.advanceTimersByTimeAsync(5000);
            await handled;
            expect(getLWIDetails).toHaveBeenCalledTimes(1);

            finishClose();
            expect(await endChatResult).toBe(ChatSDKErrorName.ConversationClosureRetryable);
            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await jest.advanceTimersByTimeAsync(0);
            await flushPromises();

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
        });

        it('should re-check after a kept endChat when endChat starts during the final 401 lookup', async () => {
            const { chatSDK, handlers, onAgentEndSession, finishClose, startEndChat } = await agentEndSetupWithPendingClose();
            let failFinalLookup: () => void = () => undefined;
            const getLWIDetails = jest.spyOn(chatSDK.OCClient, 'getLWIDetails')
                .mockRejectedValueOnce(unauthorizedError())
                .mockRejectedValueOnce(unauthorizedError())
                .mockImplementationOnce(() => new Promise((_resolve, reject) => { failFinalLookup = () => reject(unauthorizedError()); }));

            const handled = handlers.onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(4000);
            await flushPromises();
            expect(getLWIDetails).toHaveBeenCalledTimes(3);
            const endChatResult = startEndChat();
            await flushPromises();
            expect(chatSDK["isEndingChat"]).toBe(true);
            failFinalLookup();
            await handled;
            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();

            finishClose();
            expect(await endChatResult).toBe(ChatSDKErrorName.ConversationClosureRetryable);
            getLWIDetails.mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });
            await jest.advanceTimersByTimeAsync(0);
            await flushPromises();

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
        });

        const releaseWhileDeferredLookupInFlight = async (authTokenPreflight: any, keepError: () => any, secondEndChatParams: any = {}) => {
            const token = createJwt(3600);
            const chatSDK = await createChatSDK({ getAuthToken: jest.fn().mockResolvedValue(token), token, authTokenPreflight });
            chatSDK["chatToken"] = { chatId: 'chat-id' };
            const handlers: { onThreadUpdate: any } = { onThreadUpdate: null };
            chatSDK.conversation = { registerOnThreadUpdate: jest.fn((h: any) => { handlers.onThreadUpdate = h; }), disconnect: jest.fn() };
            const stopPolling = jest.spyOn(chatSDK, 'stopPolling').mockImplementation(() => undefined);
            const onAgentEndSession = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSession);
            let finishLookup: (details: any) => void = () => undefined;
            const getLWIDetails = jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockImplementation(() => new Promise((resolve) => { finishLookup = resolve; }));
            let finishClose: () => void = () => undefined;
            const sessionClose = jest.spyOn(chatSDK.OCClient, 'sessionClose').mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {
                finishClose = () => reject(keepError());
            }));

            // The agent leaves while the first endChat() is running, so the check is deferred
            const firstEndChat = chatSDK.endChat().then(() => 'resolved', (error: any) => error.message);
            await flushPromises();
            await handlers.onThreadUpdate(agentLeftEvent);
            finishClose();
            await firstEndChat;
            await jest.advanceTimersByTimeAsync(0);
            await flushPromises();
            expect(getLWIDetails).toHaveBeenCalledTimes(1);

            // The second endChat() releases the session while the deferred lookup is still in flight
            sessionClose.mockResolvedValue(undefined);
            expect(await chatSDK.endChat(secondEndChatParams).then(() => 'resolved', (error: any) => error.message)).toBe('resolved');
            stopPolling.mockClear();

            finishLookup({ State: 'Closed', ConversationId: 'conversation-id' });
            await jest.advanceTimersByTimeAsync(5000);
            await flushPromises();

            return { onAgentEndSession, stopPolling, getLWIDetails };
        };

        it.each([
            ['a successful endChat retry', {}],
            ['endChat with isSessionEnded', { isSessionEnded: true }]
        ])('should discard a deferred agent-end lookup that resolves after %s released the session', async (_name, secondEndChatParams) => {
            const { onAgentEndSession, stopPolling, getLWIDetails } = await releaseWhileDeferredLookupInFlight(
                { retainSessionOnRetryableCloseFailure: true },
                () => Object.assign(new Error('HTTP 503'), { response: { status: 503 } }),
                secondEndChatParams);

            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(stopPolling).not.toHaveBeenCalled();
            expect(getLWIDetails).toHaveBeenCalledTimes(1);
        });

        it('should discard a deferred agent-end lookup that resolves after a session kept for an expired sign-in is released', async () => {
            const { onAgentEndSession, stopPolling, getLWIDetails } = await releaseWhileDeferredLookupInFlight(
                { retainSessionOnAuthExpired: true },
                () => unauthorizedError());

            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(stopPolling).not.toHaveBeenCalled();
            expect(getLWIDetails).toHaveBeenCalledTimes(1);
        });

        it('should re-check after a kept endChat when endChat starts during the retry wait after an active lookup', async () => {
            const { chatSDK, handlers, onAgentEndSession, finishClose, startEndChat } = await agentEndSetupWithPendingClose();
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails')
                .mockResolvedValueOnce({ State: 'Active', ConversationId: 'conversation-id' })
                .mockResolvedValue({ State: 'Closed', ConversationId: 'conversation-id' });

            const handled = handlers.onThreadUpdate(agentLeftEvent);
            await flushPromises();
            const endChatResult = startEndChat();
            await flushPromises();
            expect(chatSDK["isEndingChat"]).toBe(true);
            await jest.advanceTimersByTimeAsync(2000);
            await handled;
            expect(onAgentEndSession).not.toHaveBeenCalled();

            finishClose();
            expect(await endChatResult).toBe(ChatSDKErrorName.ConversationClosureRetryable);
            await jest.advanceTimersByTimeAsync(0);
            await flushPromises();

            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(onAgentEndSession).toHaveBeenCalledWith(agentLeftEvent);
        });

        it.each(['retry-delay', 'late-response'] as const)('should recheck %s after endChat keeps the same session', async (lookupTiming) => {
            const { chatSDK, onAgentEndSession, getLWIDetails, result } = await agentLeavesDuringEndChat('retryable', 'Closed', lookupTiming);

            expect(result).toBe(ChatSDKErrorName.ConversationClosureRetryable);
            expect(getLWIDetails).toHaveBeenCalledTimes(2);
            expect(onAgentEndSession).toHaveBeenCalledTimes(1);
            expect(chatSDK.stopPolling).toHaveBeenCalledTimes(1);
        });

        it.each(['retry-delay', 'late-response'] as const)('should discard %s after endChat releases the session', async (lookupTiming) => {
            const { chatSDK, onAgentEndSession, getLWIDetails, result } = await agentLeavesDuringEndChat('success', 'Closed', lookupTiming);

            expect(result).toBe('resolved');
            expect(getLWIDetails).toHaveBeenCalledTimes(1);
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK["deferredAgentEndSession"]).toBeNull();
        });

        it.each(['retryable', 'success'] as const)('should recheck a final lookup failure only if endChat retains the session (%s)', async (closeOutcome) => {
            const { chatSDK, onAgentEndSession, getLWIDetails, result } = await agentLeavesDuringEndChat(closeOutcome, 'Closed', 'final-failure');
            const retained = closeOutcome === 'retryable';

            expect(result).toBe(retained ? ChatSDKErrorName.ConversationClosureRetryable : 'resolved');
            expect(getLWIDetails).toHaveBeenCalledTimes(retained ? 4 : 3);
            expect(onAgentEndSession).toHaveBeenCalledTimes(retained ? 1 : 0);
            expect(chatSDK["deferredAgentEndSession"]).toBeNull();
        });

        it('should give up after a bounded number of reconcile attempts', async () => {
            const token = createJwt(3600);
            const getAuthToken = jest.fn().mockResolvedValue(token);
            const { chatSDK, onAgentEndSession, getLWIDetails } = await setupAgentEnd(getAuthToken, token);
            getLWIDetails.mockRejectedValue(new Error('network'));

            for (let i = 0; i < 4; i++) {
                getAuthToken.mockResolvedValue(createJwt(3600 + (i + 1) * 60));
                await chatSDK["ensureFreshAuthToken"]("Test", true);
                await flushPromises();
            }

            expect(getLWIDetails).toHaveBeenCalledTimes(6);
            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();
            expect(onAgentEndSession).not.toHaveBeenCalled();
            expect(chatSDK.scenarioMarker.singleRecord).toHaveBeenCalledWith(TelemetryEvent.PendingAgentEndCheckSettled, expect.objectContaining({ Outcome: 'Abandoned' }));
        });

        it('should not retain a pending check when the preflight is disabled', async () => {
            const chatSDK = await createChatSDK({ getAuthToken: jest.fn(), authTokenPreflight: { disable: true } });
            chatSDK["chatToken"] = { chatId: 'chat-id' };
            const handlers: { onThreadUpdate: any } = { onThreadUpdate: null };
            chatSDK.conversation = { registerOnThreadUpdate: jest.fn((handler: any) => { handlers.onThreadUpdate = handler; }) };
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockRejectedValue(new Error('network'));
            await chatSDK.onAgentEndSession(jest.fn());

            const handled = handlers.onThreadUpdate(agentLeftEvent);
            await jest.advanceTimersByTimeAsync(5000);
            await handled;

            expect(chatSDK["pendingAgentEndCheck"]).toBeNull();
        });
    });
    describe('startChat', () => {
        const mockStartChatDependencies = (chatSDK: any) => {
            chatSDK.authSettings = {};
            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue({ ChatId: 'chatId', Token: 'token', RegionGtms: '{}' });
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(undefined);
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue({});
        };

        const sentTokens = (mock: jest.Mock) => mock.mock.calls.map((call: any[]) => call[1].authenticatedUserToken);

        it.each([
            [{ response: { status: 503 } }, ChatSDKErrorName.ConversationDetailsRetrievalFailure],
            [new Error('network'), ChatSDKErrorName.ConversationDetailsRetrievalFailure],
            [{ response: { status: 404 } }, ChatSDKErrorName.InvalidConversation]
        ])('should distinguish restored-context lookup failures from missing conversations (%j)', async (error, expectedError) => {
            const chatSDK = await createChatSDK();
            mockStartChatDependencies(chatSDK);
            jest.spyOn(OCSDK.prototype, 'getLWIDetails').mockRejectedValueOnce(error);

            await expect(chatSDK.startChat({
                liveChatContext: { requestId: 'request-id', chatToken: { chatId: 'chat-id' } }
            })).rejects.toMatchObject({ message: expectedError });
        });

        it('should refresh and retry createConversation once after a 401', async () => {
            const staleToken = createJwt(3600);
            const freshToken = createJwt(7200);
            const getAuthToken = jest.fn().mockResolvedValue(freshToken);
            const chatSDK = await createChatSDK({ getAuthToken, token: staleToken });
            mockStartChatDependencies(chatSDK);
            const createConversation = jest.spyOn(chatSDK.OCClient, 'createConversation')
                .mockRejectedValueOnce(unauthorizedError())
                .mockResolvedValue({ ChatId: 'chatId', Token: 'token', RegionGtms: '{}' });

            await chatSDK.startChat();

            expect(sentTokens(createConversation as any)).toEqual([staleToken, freshToken]);
        });

        it('should fail createConversation without a retry when the provider returns the rejected token', async () => {
            const staleToken = createJwt(3600);
            const getAuthToken = jest.fn().mockResolvedValue(staleToken);
            const chatSDK = await createChatSDK({ getAuthToken, token: staleToken });
            mockStartChatDependencies(chatSDK);
            const createConversation = jest.spyOn(chatSDK.OCClient, 'createConversation').mockRejectedValue(unauthorizedError());

            await expect(chatSDK.startChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationInitializationFailure });
            expect(createConversation).toHaveBeenCalledTimes(1);
        });

        it('should not retry createConversation on errors other than 401', async () => {
            const getAuthToken = jest.fn().mockResolvedValue(createJwt(7200));
            const chatSDK = await createChatSDK({ getAuthToken, token: createJwt(3600) });
            mockStartChatDependencies(chatSDK);
            const createConversation = jest.spyOn(chatSDK.OCClient, 'createConversation')
                .mockRejectedValue(Object.assign(new Error('Server error'), { response: { status: 500 } }));

            await expect(chatSDK.startChat()).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationInitializationFailure });
            expect(createConversation).toHaveBeenCalledTimes(1);
            expect(getAuthToken).not.toHaveBeenCalled();
        });

        it('should call the provider once before the first createConversation request when the refresh fails', async () => {
            const getAuthToken = jest.fn().mockRejectedValue(new Error('Provider unavailable'));
            const chatSDK = await createChatSDK({ getAuthToken, token: createJwt(30) });
            mockStartChatDependencies(chatSDK);
            const request = jest.spyOn(chatSDK.OCClient, 'createConversation').mockImplementation(async () => {
                expect(getAuthToken).toHaveBeenCalledTimes(1);
                return { ChatId: 'chatId', Token: 'token', RegionGtms: '{}' };
            });

            await chatSDK.startChat();

            expect(request).toHaveBeenCalledTimes(1);
            expect(getAuthToken).toHaveBeenCalledTimes(1);
        });

        it('should refresh and retry sessionInit once after a 401', async () => {
            const staleToken = createJwt(3600);
            const freshToken = createJwt(7200);
            const getAuthToken = jest.fn().mockResolvedValue(freshToken);
            const chatSDK = await createChatSDK({ getAuthToken, token: staleToken, useCreateConversation: { disable: true } });
            mockStartChatDependencies(chatSDK);
            const sessionInit = jest.spyOn(chatSDK.OCClient, 'sessionInit')
                .mockRejectedValueOnce(unauthorizedError())
                .mockResolvedValue(undefined);

            await chatSDK.startChat();

            expect(sentTokens(sessionInit as any)).toEqual([staleToken, freshToken]);
        });
    });
});
