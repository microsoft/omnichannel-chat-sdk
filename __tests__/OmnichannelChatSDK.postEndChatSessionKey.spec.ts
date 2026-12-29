/* eslint-disable @typescript-eslint/no-explicit-any */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const OmnichannelChatSDK = require('../src/OmnichannelChatSDK').default;

import { AWTLogManager } from "../src/external/aria/webjs/AriaSDK";
import OCSDK from "@microsoft/ocsdk/lib/SDK";
import ScenarioMarker from "../src/telemetry/ScenarioMarker";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import axios from "axios";
import ACSClient from "../src/core/messaging/ACSClient";

// MRT validates Oc-Sessionid on v2 transcript calls and returns 401 when it is missing, including after
// endChat. These tests run the real OCSDK request code and replace only the HTTP adapter, so they check
// the headers that would reach MRT.
describe('Chat session key', () => {
    AWTLogManager.initialize = jest.fn();

    const omnichannelConfig = {
        orgUrl: 'https://org.test',
        orgId: 'org-id',
        widgetId: 'widget-id'
    };

    type RecordedRequest = { method: string; url: string; headers: Record<string, string>; timeout: number };
    let requests: RecordedRequest[] = [];
    let conversationCount = 0;
    let conversationStatus = 200;
    let detailsStatus = 200;
    let detailsState = 'Active';
    let authChatExist: boolean | undefined;
    let tokenBodyless = false;
    let tokenStatus = 200;
    let tokenSessionId = 'session-new';
    let renewalStatus = 200;
    let transcriptStatus = 200;
    let receiptStatus = 200;
    let receipts: { messageId: string; target: string; identity: string; status: number }[];
    let holdTranscriptResponses = false;
    let heldValidation = '';
    let heldResponses: Array<() => void> = [];
    const originalAdapter = axios.defaults.adapter;
    const renewedToken = `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`;

    beforeEach(() => {
        requests = [];
        conversationCount = 0;
        conversationStatus = 200;
        detailsStatus = 200;
        detailsState = 'Active';
        authChatExist = undefined;
        tokenBodyless = false;
        tokenStatus = 200;
        tokenSessionId = 'session-new';
        renewalStatus = 200;
        transcriptStatus = 200;
        receiptStatus = 200;
        receipts = [];
        holdTranscriptResponses = false;
        heldValidation = '';
        heldResponses = [];
        axios.defaults.adapter = (async (config: any) => {
            const headers: Record<string, string> = {};
            const rawHeaders = config.headers?.toJSON ? config.headers.toJSON() : config.headers;
            Object.keys(rawHeaders || {}).forEach((key) => { headers[key.toLowerCase()] = rawHeaders[key]; });
            requests.push({ method: (config.method || '').toUpperCase(), url: axios.getUri(config), headers, timeout: config.timeout });

            const isTranscriptCall = config.url.includes('getchattranscripts') || config.url.includes('createemailrequest');
            if ((holdTranscriptResponses && isTranscriptCall) || (heldValidation && config.url.includes(heldValidation))) {
                await new Promise<void>((resolve) => heldResponses.push(resolve));
            }

            let data: any = {};
            let status = 200;
            const responseHeaders: Record<string, string> = {};
            if (config.url.endsWith('/conversation')) {
                conversationCount++;
                status = conversationStatus;
                const suffix = conversationCount === 1 ? 'A' : 'B';
                data = { ChatId: `chat-${suffix}`, Token: `token-${suffix}`, RegionGtms: '{}' };
                responseHeaders['oc-sessionid'] = `session-${suffix}`;
            } else if (config.url.includes('getliveworkitemdetails')) {
                status = detailsStatus;
                if (headers.authenticatedusertoken) responseHeaders.authcodenonce = `validated-${headers['oc-sessionid']}`;
                data = { State: detailsState, ConversationId: 'conversation-id' };
            } else if (config.url.includes('/getchattoken/')) {
                status = tokenStatus;
                responseHeaders['oc-sessionid'] = tokenSessionId;
                responseHeaders.authcodenonce = 'nonce-new';
                data = tokenBodyless ? '' : { ChatId: 'chat-A', Token: 'token-refreshed', RegionGtms: '{}' };
            } else if (config.url.includes('renewchattoken')) {
                status = renewalStatus;
                if (headers.authenticatedusertoken) responseHeaders.authcodenonce = `renewed-${headers['oc-sessionid']}`;
                data = { ChatId: 'chat-A', Token: headers['oc-sessionid'] === 'session-new' ? nextToken : renewedToken };
            } else if (config.url.includes('/reconnectablechats/')) {
                status = transcriptStatus;
                data = { reconnectid: 'reconnect-1' };
                responseHeaders.authcodenonce = 'reconnect-nonce';
            } else if (config.url.includes('/unreadmessages') || config.url.includes('/getsurveyinvite/')) {
                status = transcriptStatus;
                data = { count: 1, inviteList: [{ invitationLink: 'https://survey.test' }] };
                responseHeaders.authcodenonce = 'read-nonce';
            } else if (config.url.includes('validateauthchatmaprecord')) {
                if (headers.authenticatedusertoken === 'stale-auth') status = 401;
                else if (authChatExist === undefined) status = 403;
                else {
                    data = { authChatExist };
                    responseHeaders.authcodenonce = 'ownership-B';
                }
            } else if (config.url.endsWith('/readreceipt')) {
                status = receiptStatus;
                receipts.push({
                    messageId: JSON.parse(config.data).messageId,
                    target: config.url.split('/conversations/')[1].split('/')[0],
                    identity: headers.authenticatedusertoken,
                    status
                });
                responseHeaders.authcodenonce = `receipt-${headers['oc-sessionid']}`;
            } else if (isTranscriptCall || config.url.includes('/conversation/history')) {
                status = transcriptStatus;
                if (heldValidation && config.url.includes(heldValidation) && headers.authenticatedusertoken) responseHeaders.authcodenonce = 'read-nonce';
                data = config.url.includes('getchattranscripts') ? '{"Messages":[]}' : {};
            } else if (config.url.includes('/authenticateChat/') && headers.authenticatedusertoken === 'late-auth') {
                responseHeaders.authcodenonce = 'late-nonce';
                responseHeaders['oc-sessionid'] = 'late-key';
            }

            const response = { data, status, statusText: status === 200 ? 'OK' : 'Error', headers: responseHeaders, config, request: {} };
            if (status < 200 || status >= 300) {
                const error: any = new Error(`Request failed with status code ${status}`);
                error.isAxiosError = true;
                error.config = config;
                error.response = response;
                throw error;
            }
            return response;
        }) as any;
    });

    afterEach(() => {
        axios.defaults.adapter = originalAdapter;
        jest.restoreAllMocks();
    });

    const createStartedChatSDK = async (chatSDKConfig: any = {}, reconnectId?: string, join = false) => {
        const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
        chatSDK.getChatConfig = jest.fn();
        chatSDK["isAMSClientAllowed"] = true;
        await chatSDK.initialize();

        if (join) {
            jest.spyOn(ACSClient.prototype, 'initialize').mockResolvedValue(undefined);
            jest.spyOn(ACSClient.prototype, 'joinConversation').mockImplementation(jest.fn().mockResolvedValue({ disconnect: jest.fn() }));
        } else {
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
        }
        chatSDK.AMSClient.initialize = jest.fn();

        if (reconnectId) chatSDK.isChatReconnect = true;
        await chatSDK.startChat({ reconnectId });
        return chatSDK;
    };

    // What LCW v3 SDKAdapter.prepareTranscriptContext passes after endChat: the cached token, no sessionId.
    const contextWithoutSessionId = (chatSDK: any) => ({ chatToken: { ...chatSDK.chatToken }, requestId: chatSDK.requestId });

    const requestsMatching = (fragment: string): RecordedRequest[] => requests.filter((r) => r.url.toLowerCase().includes(fragment));

    const lastRequestMatching = (fragment: string): RecordedRequest => {
        const matches = requestsMatching(fragment);
        if (matches.length === 0) {
            throw new Error(`No request matching '${fragment}'. Requests: ${requests.map((r) => r.url).join(', ')}`);
        }
        return matches[matches.length - 1];
    };

    it('getConversationDetails preserves the active key when a context lookup fails', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = { ...contextWithoutSessionId(chatSDK), sessionId: 'session-explicit' };
        detailsStatus = 401;

        await expect(chatSDK.getConversationDetails({ liveChatContext })).resolves.toStrictEqual({});

        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBe('session-explicit');
        expect(chatSDK.OCClient.sessionId).toBe('session-A');
    });

    it.each(['replace', 'end then start', 'retry'])('keeps explicit saved details across same-user %s', async transition => {
        const getAuthToken = jest.fn().mockResolvedValue(renewedToken);
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat('auth-A');
        const liveChatContext = await sdk.getCurrentLiveChatContext();
        const retry = transition === 'retry';
        const replace = () => sdk.startChat({ liveChatContext: { ...contextWithoutKey, sessionId: 'session-B' } });
        if (retry) {
            heldValidation = 'getliveworkitemdetails';
        } else {
            const preflight = sdk.ensureFreshAuthToken.bind(sdk);
            jest.spyOn(sdk, 'ensureFreshAuthToken').mockImplementationOnce(async () => {
                await preflight('GetConversationDetails', true);
                if (transition === 'end then start') await sdk.endChat({ isSessionEnded: true });
                await replace();
            });
        }
        const pending = sdk.getConversationDetails({ liveChatContext });
        if (retry) {
            await waitForRequests('getliveworkitemdetails', 1);
            heldValidation = '';
            await replace();
            detailsStatus = 401;
            getAuthToken.mockImplementationOnce(async () => { detailsStatus = 200; return renewedToken; });
            releaseHeldResponses();
        }
        await expect(pending).resolves.toMatchObject({ state: 'Active' });
        const lookups = requestsMatching('getliveworkitemdetails').filter(r => r.url.includes(liveChatContext.requestId));
        expect(lookups.map(r => r.headers['oc-sessionid'])).toEqual(retry ? ['session-A', 'session-A'] : ['session-A']);
        expect(lookups[lookups.length - 1].headers.authenticatedusertoken).toBe(renewedToken);
        expect(sdk.OCClient.sessionId).toBe('session-B');
        expect(sdk.OCClient.configuration.authCodeNonce).toBe('validated-session-B');
    });

    it('getConversationDetails leaves the key null after endChat', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = await chatSDK.getCurrentLiveChatContext();
        await chatSDK.endChat();

        await expect(chatSDK.getConversationDetails({ liveChatContext })).resolves.toEqual({
            state: 'Active', conversationId: 'conversation-id'
        });

        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBe('session-A');
        expect(chatSDK.OCClient.sessionId).toBeNull();
    });

    it('getConversationDetails keeps concurrent context keys off the active lookup', async () => {
        const chatSDK = await createStartedChatSDK();
        const lookup = (id: string) => chatSDK.getConversationDetails({
            liveChatContext: { requestId: `request-${id}`, chatToken: { chatId: `chat-${id}` }, sessionId: `session-${id}` }
        });

        await Promise.all([lookup('B'), lookup('C'), chatSDK.getConversationDetails()]);

        expect(lastRequestMatching('/request-b').headers['oc-sessionid']).toBe('session-B');
        expect(lastRequestMatching('/request-c').headers['oc-sessionid']).toBe('session-C');
        expect(lastRequestMatching(`/${chatSDK.requestId}`.toLowerCase()).headers['oc-sessionid']).toBe('session-A');
        expect(chatSDK.OCClient.sessionId).toBe('session-A');
    });

    const contextWithoutKey = { requestId: 'request-B', chatToken: { chatId: 'chat-B', token: 'token-B', regionGTMS: {} } };

    it.each(['completed', 'pending'])('closes A with a %s saved B lookup and keeps both transcript targets', async phase => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        await sdk.authenticateChat('auth-A');
        const ended = contextWithoutSessionId(sdk);
        const saved = { ...contextWithoutKey, sessionId: 'session-B' };
        const nonce = sdk.OCClient.configuration.authCodeNonce;
        if (phase === 'pending') heldValidation = 'getliveworkitemdetails';
        const details = sdk.getConversationDetails({ liveChatContext: saved });
        try {
            if (phase === 'pending') {
                await waitForRequests('getliveworkitemdetails', 1);
                expect(heldResponses).toHaveLength(1);
            } else {
                await details;
            }
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject({ ...ended, sessionId: 'session-A' });

            await sdk.endChat();
            expect(await sdk.getCurrentLiveChatContext()).toEqual({});
        } finally {
            heldValidation = '';
            releaseHeldResponses();
        }

        await expect(details).resolves.toEqual({ state: 'Active', conversationId: 'conversation-id' });
        const lookups = requestsMatching('getliveworkitemdetails');
        expect(lookups).toHaveLength(1);
        expect(new URL(lookups[0].url).pathname).toBe('/livechatconnector/auth/getliveworkitemdetails/org-id/widget-id/request-B');
        expect(lookups[0].headers).toMatchObject({ 'oc-sessionid': 'session-B', authenticatedusertoken: 'auth-A' });
        const closes = requestsMatching('/sessionclose/');
        expect(closes).toHaveLength(1);
        expect(new URL(closes[0].url).pathname).toBe(`/livechatconnector/auth/sessionclose/org-id/widget-id/${ended.requestId}`);
        expect(closes[0].headers).toMatchObject({ 'oc-sessionid': 'session-A', authenticatedusertoken: 'auth-A' });
        expect(closes[0].headers.authcodenonce).toBe(nonce);
        expect(await sdk.getCurrentLiveChatContext()).toEqual({});
        expect(sdk.OCClient.sessionId).toBeNull();
        expect(sdk.OCClient.configuration.authCodeNonce).toBe(nonce);

        await sdk.getLiveChatTranscript({ liveChatContext: saved });
        await sdk.getLiveChatTranscript({ liveChatContext: ended });
        const transcripts = requestsMatching('getchattranscripts');
        expect(transcripts.map(request => new URL(request.url).pathname)).toEqual([
            '/livechatconnector/v2/auth/getchattranscripts/chat-B/request-B',
            `/livechatconnector/v2/auth/getchattranscripts/chat-A/${ended.requestId}`
        ]);
        expect(transcripts[0].headers).toMatchObject({ authorization: 'token-B', 'oc-sessionid': 'session-B' });
        expect(transcripts[1].headers).toMatchObject({ authorization: 'token-A', 'oc-sessionid': 'session-A' });
        expect(sdk.OCClient.sessionId).toBeNull();
    });

    it.each([false, true])('reads the saved context without restoring its credentials when the active chat ends during preflight (renewal: %s)', async renew => {
        const sdk = await createStartedChatSDK({ getAuthToken: async () => renewedToken });
        sdk.authenticatedUserToken = 'auth-A';
        const saved = { ...contextWithoutKey, sessionId: 'session-B' };
        const preflight = sdk.ensureFreshAuthToken.bind(sdk);
        jest.spyOn(sdk, 'ensureFreshAuthToken').mockImplementationOnce(async () => {
            await preflight('GetConversationDetails', renew);
            await sdk.endChat();
        });

        await expect(sdk.getConversationDetails({ liveChatContext: saved })).resolves.toEqual({
            state: 'Active', conversationId: 'conversation-id'
        });
        const lookups = requestsMatching('getliveworkitemdetails');
        expect(lookups).toHaveLength(1);
        expect(lookups[0].url).toContain('/request-B');
        expect(lookups[0].headers).toMatchObject({ 'oc-sessionid': 'session-B', authenticatedusertoken: renew ? renewedToken : 'auth-A' });
        expect(sdk.OCClient.sessionId).toBeNull();
        expect(sdk.OCClient.configuration.authCodeNonce).toBe(lookups[0].headers.authcodenonce);
        expect(await sdk.getCurrentLiveChatContext()).toEqual({});
    });

    it('does not send a saved lookup with another sign-in after preflight', async () => {
        const sdk = await createStartedChatSDK();
        sdk.conversation = { disconnect: jest.fn() };
        sdk.authenticatedUserToken = 'auth-A';
        jest.spyOn(sdk, 'ensureFreshAuthToken').mockImplementationOnce(() => sdk.authenticateChat('auth-B'));
        const saved = { ...contextWithoutKey, sessionId: 'session-B' };

        await expect(sdk.getConversationDetails({ liveChatContext: saved })).resolves.toEqual({});
        expect(requestsMatching('getliveworkitemdetails')).toHaveLength(0);
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
            'oc-sessionid': 'session-A', authenticatedusertoken: 'auth-B'
        });
    });

    it('getConversationDetails does not send the active key for a different chat without a saved key', async () => {
        const chatSDK = await createStartedChatSDK();

        await chatSDK.getConversationDetails({ liveChatContext: contextWithoutKey });

        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBeUndefined();
        expect(chatSDK.OCClient.sessionId).toBe('session-A');
    });

    it('startChat clears the previous key when the restored chat has no saved key', async () => {
        const chatSDK = await createStartedChatSDK();
        expect(chatSDK.OCClient.sessionId).toBe('session-A');

        await chatSDK.startChat({ liveChatContext: contextWithoutKey });

        expect(chatSDK.sessionId).toBeNull();
        expect(chatSDK.OCClient.sessionId).toBeNull();
        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBeUndefined();
    });

    it('startChat restores the saved key after getConversationDetails validates a saved chat', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = await chatSDK.getCurrentLiveChatContext();
        await chatSDK.endChat();

        await chatSDK.startChat({ liveChatContext });
        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBe('session-A');
        await chatSDK.getLiveChatTranscript();

        expect(lastRequestMatching('getchattranscripts').headers['oc-sessionid']).toBe('session-A');
    });

    it('startChat uses the saved key only for validation when the details lookup fails', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = await chatSDK.getCurrentLiveChatContext();
        await chatSDK.endChat();
        detailsStatus = 403;

        await expect(chatSDK.startChat({ liveChatContext })).rejects.toMatchObject({
            message: 'ConversationDetailsRetrievalFailure'
        });

        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBe('session-A');
        expect(chatSDK.sessionId).toBeNull();
        expect(chatSDK.OCClient.sessionId).toBeNull();
        await chatSDK.startChat();
        expect(lastRequestMatching('/conversation').headers['oc-sessionid']).toBeUndefined();
    });

    it('getLiveChatTranscript before endChat sends the active chat session key', async () => {
        const chatSDK = await createStartedChatSDK();
        expect(chatSDK.OCClient.sessionId).toBe('session-A');

        await chatSDK.getLiveChatTranscript();

        expect(lastRequestMatching('getchattranscripts').headers['oc-sessionid']).toBe('session-A');
    });

    it('getLiveChatTranscript after endChat sends the ended chat session key when the context has no sessionId', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = contextWithoutSessionId(chatSDK);

        await chatSDK.endChat();
        expect(chatSDK.OCClient.sessionId).toBeNull();

        await chatSDK.getLiveChatTranscript({ liveChatContext });

        const transcriptRequest = lastRequestMatching('getchattranscripts');
        expect(transcriptRequest.url).toContain('/livechatconnector/v2/getchattranscripts/chat-A/');
        expect(transcriptRequest.headers['oc-sessionid']).toBe('session-A');
    });

    it('emailLiveChatTranscript after endChat sends the ended chat session key when the context has no sessionId', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = contextWithoutSessionId(chatSDK);

        await chatSDK.endChat();
        await chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });

        expect(lastRequestMatching('createemailrequest').headers['oc-sessionid']).toBe('session-A');
    });

    it('authenticated getLiveChatTranscript after endChat sends the ended chat session key', async () => {
        const chatSDK = await createStartedChatSDK({ getAuthToken: async () => 'authenticatedUserToken' });
        chatSDK.authenticatedUserToken = 'authenticatedUserToken';
        const liveChatContext = contextWithoutSessionId(chatSDK);

        await chatSDK.endChat();
        await chatSDK.getLiveChatTranscript({ liveChatContext });

        const transcriptRequest = lastRequestMatching('getchattranscripts');
        expect(transcriptRequest.url).toContain('/livechatconnector/v2/auth/getchattranscripts/chat-A/');
        expect(transcriptRequest.headers['oc-sessionid']).toBe('session-A');
    });

    it('never sends the ended chat session key for a different chatId', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = { ...contextWithoutSessionId(chatSDK), chatToken: { chatId: 'other-chat', token: 'other-token' } };

        await chatSDK.endChat();
        await chatSDK.getLiveChatTranscript({ liveChatContext });
        await chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });

        expect(lastRequestMatching('getchattranscripts/other-chat/').headers['oc-sessionid']).toBeUndefined();
        expect(lastRequestMatching('createemailrequest').headers['oc-sessionid']).toBeUndefined();
    });

    it.each([false, true])('only supplies the ended key for its original request and token (reconnect: %s)', async reconnect => {
        const chatSDK = await createStartedChatSDK({ chatReconnect: { disable: false } }, reconnect ? 'reconnect-A' : undefined);
        const ended = contextWithoutSessionId(chatSDK);
        await chatSDK.endChat();
        for (const liveChatContext of [
            { ...ended, requestId: 'request-other' },
            { ...ended, chatToken: { ...ended.chatToken, token: 'token-other' } },
            ended
        ]) {
            await chatSDK.getLiveChatTranscript({ liveChatContext });
            await chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });
        }
        for (const api of ['getchattranscripts', 'createemailrequest']) {
            expect(requestsMatching(api).map(r => r.headers['oc-sessionid'])).toEqual([undefined, undefined, 'session-A']);
        }
    });

    it('clears the ended chat session key when the next chat starts', async () => {
        const chatSDK = await createStartedChatSDK();
        const chatAContext = contextWithoutSessionId(chatSDK);
        await chatSDK.endChat();

        await chatSDK.startChat();
        expect(chatSDK.OCClient.sessionId).toBe('session-B');
        // The new chat must not inherit chat A's key.
        expect(lastRequestMatching('/conversation').headers['oc-sessionid']).toBeUndefined();

        // Chat A's key must not be applied while chat B is active.
        await chatSDK.getLiveChatTranscript({ liveChatContext: chatAContext });
        expect(lastRequestMatching('getchattranscripts/chat-a/').headers['oc-sessionid']).not.toBe('session-A');

        await chatSDK.endChat();
        await chatSDK.getLiveChatTranscript({ liveChatContext: chatAContext });

        expect(lastRequestMatching('getchattranscripts/chat-a/').headers['oc-sessionid']).toBeUndefined();
    });

    it('keeps the ended chat session key when endChat is called again with no active chat', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = contextWithoutSessionId(chatSDK);

        await chatSDK.endChat();
        // Headless apps can call endChat from both onAgentEndSession and a close button.
        await chatSDK.endChat();
        await chatSDK.getLiveChatTranscript({ liveChatContext });

        expect(lastRequestMatching('getchattranscripts/chat-a/').headers['oc-sessionid']).toBe('session-A');
    });

    it('restores OCClient.sessionId after a post-endChat transcript call, including when MRT rejects it', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = contextWithoutSessionId(chatSDK);
        await chatSDK.endChat();

        await chatSDK.getLiveChatTranscript({ liveChatContext });
        expect(chatSDK.OCClient.sessionId).toBeNull();

        transcriptStatus = 401;
        await expect(chatSDK.getLiveChatTranscript({ liveChatContext })).rejects.toBeDefined();
        expect(chatSDK.OCClient.sessionId).toBeNull();

        await chatSDK.startChat();
        expect(lastRequestMatching('/conversation').headers['oc-sessionid']).toBeUndefined();
    });

    it('prefers a sessionId passed in the liveChatContext over the ended chat session key', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = { ...contextWithoutSessionId(chatSDK), sessionId: 'session-explicit' };

        await chatSDK.endChat();
        await chatSDK.getLiveChatTranscript({ liveChatContext });

        expect(lastRequestMatching('getchattranscripts').headers['oc-sessionid']).toBe('session-explicit');
        // The explicit key applies to that request only.
        expect(chatSDK.OCClient.sessionId).toBeNull();
    });

    const waitForRequests = async (fragment: string, count: number): Promise<void> => {
        for (let attempt = 0; attempt < 100 && requestsMatching(fragment).length < count; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        expect(requestsMatching(fragment).length).toBeGreaterThanOrEqual(count);
    };

    const releaseHeldResponses = (): void => {
        heldResponses.splice(0).forEach((release) => release());
    };

    const readOperation = (sdk: any, operation: string): Promise<unknown> => {
        if (operation === 'unreadmessages') return sdk.getUnreadMessageCount();
        if (operation === 'reconnectablechats') return sdk.getChatReconnectContext();
        if (operation === 'getsurveyinvite') {
            sdk.liveChatConfig.LiveWSAndLiveChatEngJoin = {
                msdyn_postconversationsurveyenable: 'true', msfp_sourcesurveyidentifier: 'form', postConversationSurveyOwnerId: 'owner'
            };
            return sdk.getPostChatSurveyContext();
        }
        if (operation === 'createemailrequest') return sdk.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' });
        return sdk.isPersistentChat ? sdk.getPersistentChatHistory({ pageToken: 'page-A' }) : sdk.getLiveChatTranscript();
    };

    it.each(['getchattranscripts', 'createemailrequest', 'conversation/history', 'unreadmessages', 'reconnectablechats', 'getsurveyinvite'])('isolates a late %s nonce from a new sign-in', async operation => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        await sdk.authenticateChat('auth-A');
        sdk.isPersistentChat = operation === 'conversation/history';
        sdk.chatSDKConfig.persistentChat = { disable: false };
        heldValidation = operation;
        const pending = readOperation(sdk, operation);
        await waitForRequests(operation, 1);
        await sdk.authenticateChat('auth-B');
        const nonce = sdk.OCClient.configuration.authCodeNonce;
        releaseHeldResponses();
        if (operation === 'createemailrequest') await expect(pending).resolves.toBeUndefined();
        else await pending;
        expect(requestsMatching(operation).map(r => r.headers.authenticatedusertoken)).toEqual(['auth-A']);
        expect(sdk.OCClient.configuration.authCodeNonce).toBe(nonce);
    });

    it.each(['conversation/history', 'unreadmessages', 'reconnectablechats', 'getsurveyinvite'].flatMap(operation =>
        [true, false].flatMap(switchUser => [true, false].map(retry => ({ operation, switchUser, retry })))
    ))('binds $operation to its sign-in during refresh (retry: $retry, change: $switchUser)', async ({ operation, switchUser, retry }) => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat(retry ? 'auth-A' : `test.${Buffer.from('{"exp":1}').toString('base64url')}.signature`);
        sdk.isPersistentChat = operation === 'conversation/history';
        sdk.chatSDKConfig.persistentChat = { disable: false };
        transcriptStatus = retry ? 401 : 200;
        getAuthToken.mockImplementationOnce(async () => {
            transcriptStatus = 200;
            if (switchUser) await sdk.authenticateChat('auth-B');
            return renewedToken;
        });
        const outcome = await readOperation(sdk, operation).then(() => 'success', (error: Error) => error.message);
        const expected = retry ? ['auth-A'] : [];
        if (!switchUser) expected.push(renewedToken);
        expect(requestsMatching(operation).map(r => r.headers.authenticatedusertoken)).toEqual(expected);
        if (!switchUser) expect(outcome).toBe('success');
        else if (operation === 'conversation/history') expect(outcome).toBe('PersistentChatConversationRetrievalFailure');
    });

    it.each([false, true])('keeps a config provider result only for the original sign-in (change: %s)', async switchUser => {
        let release!: () => void;
        const wait = new Promise<void>(resolve => { release = resolve; });
        const getAuthToken = jest.fn(async () => { await wait; return renewedToken; });
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat('auth-A');
        delete sdk.getChatConfig;
        sdk.OCClient.getChatConfig = jest.fn().mockResolvedValue({
            DataMaskingInfo: { setting: {} }, LiveChatConfigAuthSettings: {}, LiveWSAndLiveChatEngJoin: {},
            LiveChatVersion: 2, ChatWidgetLanguage: { msdyn_localeid: '1033' }
        });
        await sdk.getLiveChatConfig({ useRuntimeCache: false });
        expect(getAuthToken).toHaveBeenCalledTimes(1);
        if (switchUser) await sdk.authenticateChat('auth-B');
        release();
        await new Promise(resolve => setTimeout(resolve, 0));
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers.authenticatedusertoken).toBe(switchUser ? 'auth-B' : renewedToken);
    });

    it.each([true, false])('isolates persistent start discovery across a sign-in change: %s', async switchUser => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        await sdk.authenticateChat('auth-A');
        sdk.isPersistentChat = true;
        sdk.chatSDKConfig.persistentChat = { disable: false };
        heldValidation = 'reconnectablechats';
        const start = sdk.startChat();
        await waitForRequests(heldValidation, 1);
        expect(lastRequestMatching(heldValidation).headers.authenticatedusertoken).toBe('auth-A');
        if (switchUser) await sdk.authenticateChat('late-auth');
        releaseHeldResponses();
        if (switchUser) {
            await expect(start).rejects.toBeDefined();
            expect(requestsMatching('/conversation')).toHaveLength(1);
            await sdk.getConversationDetails();
            expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
                authenticatedusertoken: 'late-auth', authcodenonce: 'late-nonce', 'oc-sessionid': 'late-key'
            });
        } else {
            await start;
            expect(lastRequestMatching('/conversation').headers).toMatchObject({
                authenticatedusertoken: 'auth-A', authcodenonce: 'reconnect-nonce'
            });
        }
        await sdk.endChat({ isSessionEnded: true });
    });

    it.each(['readreceipt', 'getliveworkitemdetails'])('publishes the new sign-in nonce after an intervening %s', async operation => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        await sdk.authenticateChat('auth-A');
        heldValidation = 'authenticateChat';
        const pending = sdk.authenticateChat('late-auth');
        await waitForRequests('authenticatechat', 2);
        if (operation === 'readreceipt') await sdk.sendReadReceipt('message-A');
        else await sdk.getConversationDetails();
        expect(sdk.OCClient.configuration.authCodeNonce).toBe(operation === 'readreceipt' ? 'receipt-session-A' : 'validated-session-A');
        releaseHeldResponses();
        await pending;
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
            authenticatedusertoken: 'late-auth', authcodenonce: 'late-nonce', 'oc-sessionid': 'late-key'
        });
    });

    it.each(['same identity', 'repeated nonce', 'missing nonce'])('handles a pending sign-in with a %s', async scenario => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        await sdk.authenticateChat('late-auth');
        if (scenario === 'repeated nonce') await sdk.authenticateChat('auth-A');
        else await sdk.getConversationDetails();
        const token = scenario === 'missing nonce' ? 'auth-B' : 'late-auth';
        heldValidation = 'authenticateChat';
        const pending = sdk.authenticateChat(token);
        await waitForRequests('authenticatechat', scenario === 'repeated nonce' ? 3 : 2);
        await sdk.sendReadReceipt('message-A');
        releaseHeldResponses();
        await pending;
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
            authenticatedusertoken: token, authcodenonce: scenario === 'repeated nonce' ? 'late-nonce' : 'receipt-late-key'
        });
    });

    it.each(['provider', 'response', 'same IDs', 'overlap'])('does not authenticate a replacement after a late %s', async phase => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        const saved = await sdk.getCurrentLiveChatContext();
        let release!: () => void;
        const wait = new Promise<void>(resolve => { release = resolve; });
        heldValidation = 'authenticateChat';
        const pending = sdk.authenticateChat(phase === 'provider' ? async () => { await wait; return 'late-auth'; } : 'late-auth');
        if (phase !== 'provider') await waitForRequests('authenticatechat', 1);
        heldValidation = '';
        if (phase !== 'overlap') {
            await sdk.startChat({ liveChatContext: phase === 'same IDs' ? saved : { ...contextWithoutKey, sessionId: 'session-B' } });
        }
        await sdk.authenticateChat('auth-B');
        const nonce = sdk.OCClient.configuration.authCodeNonce;
        const key = sdk.OCClient.sessionId;
        release();
        releaseHeldResponses();
        await expect(pending).rejects.toMatchObject({ message: 'MidConversationAuthFailure' });
        expect(requestsMatching('authenticatechat').map(r => r.headers.authenticatedusertoken)).toEqual(phase === 'provider' ? ['auth-B'] : ['late-auth', 'auth-B']);
        expect(sdk.authenticatedUserToken).toBe('auth-B');
        expect(sdk.OCClient.sessionId).toBe(key);
        expect(sdk.OCClient.configuration.authCodeNonce).toBe(nonce);
    });

    it.each(['create', 'create 401', 'session init', 'token', 'join'])('rejects a staged replacement after sign-in changes during %s', async phase => {
        const sessionInit = phase === 'session init' || phase === 'token';
        const getAuthToken = jest.fn().mockResolvedValue(renewedToken);
        const sdk = await createStartedChatSDK({ getAuthToken, useCreateConversation: { disable: sessionInit } }, undefined, true);
        jest.spyOn(sdk, 'createConfiguredAMSClient').mockResolvedValue({ initialize: jest.fn(), dispose: jest.fn() });
        await sdk.authenticateChat('auth-A');
        const saved = await sdk.getCurrentLiveChatContext();
        const original = sdk.conversation;
        const staged = { disconnect: jest.fn() };
        const join = jest.mocked(ACSClient.prototype.joinConversation);
        let release!: () => void;
        const wait = new Promise<void>(resolve => { release = resolve; });
        const joined = new Promise<void>(resolve => {
            join.mockImplementationOnce(jest.fn().mockImplementation(async () => { resolve(); await wait; return staged; }));
        });
        const route = phase === 'session init' ? '/sessioninit/' : phase === 'token' ? '/getchattoken/' : '/conversation';
        const count = requestsMatching(route).length;
        if (phase !== 'join') heldValidation = route;
        if (phase === 'create 401') conversationStatus = 401;
        const start = sdk.startChat().then(() => 'joined', (e: Error) => e.message);
        if (phase === 'join') await joined;
        else await waitForRequests(route, count + 1);
        await sdk.authenticateChat('auth-B');
        const nonce = sdk.OCClient.configuration.authCodeNonce;
        heldValidation = '';
        release();
        releaseHeldResponses();
        expect(await start).not.toBe('joined');
        expect(requestsMatching(route).slice(count).map(r => r.headers.authenticatedusertoken)).toEqual(['auth-A']);
        expect(await sdk.getCurrentLiveChatContext()).toMatchObject(saved);
        expect(sdk.OCClient.configuration.authCodeNonce).toBe(nonce);
        expect(sdk.authenticatedUserToken).toBe('auth-B');
        expect(original.disconnect).not.toHaveBeenCalled();
        expect(staged.disconnect).toHaveBeenCalledTimes(phase === 'join' ? 1 : 0);
        expect(join).toHaveBeenCalledTimes(phase === 'join' ? 2 : 1);
    });

    it('allows the new sign-in to refresh before the previous provider returns', async () => {
        const getAuthToken = jest.fn().mockResolvedValue(renewedToken);
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat('auth-A');
        let release!: () => void;
        const wait = new Promise<void>(resolve => { release = resolve; });
        getAuthToken.mockImplementationOnce(async () => { await wait; return 'stale-auth'; });
        transcriptStatus = 401;
        const first = sdk.getLiveChatTranscript().catch((e: Error) => e.message);
        await waitForRequests('getchattranscripts', 1);
        await sdk.authenticateChat('auth-B');
        getAuthToken.mockImplementationOnce(async () => { transcriptStatus = 200; return renewedToken; });
        const second = sdk.getLiveChatTranscript().then(() => 'success', (e: Error) => e.message);
        await new Promise(resolve => setTimeout(resolve, 0));
        const beforeRelease = requestsMatching('getchattranscripts').map(r => r.headers.authenticatedusertoken);
        release();
        expect(await first).toBe('LiveChatTranscriptRetrievalFailure');
        expect(await second).toBe('success');
        expect(beforeRelease).toEqual(['auth-A', 'auth-B', renewedToken]);
        expect(sdk.authenticatedUserToken).toBe(renewedToken);
    });

    it('discards a refresh after the original sign-in token is reused', async () => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat('auth-A');
        const liveChatContext = await sdk.getCurrentLiveChatContext();
        transcriptStatus = 401;
        getAuthToken.mockImplementationOnce(async () => {
            await sdk.authenticateChat('auth-B');
            await sdk.authenticateChat('auth-A');
            return renewedToken;
        });
        await expect(sdk.getLiveChatTranscript({ liveChatContext })).rejects.toMatchObject({ message: 'LiveChatTranscriptRetrievalFailure' });
        expect(sdk.authenticatedUserToken).toBe('auth-A');
        expect(requestsMatching('getchattranscripts')).toHaveLength(1);
    });

    it.each([
        { retry: false, switchUser: true }, { retry: true, switchUser: true },
        { retry: false, switchUser: false }, { retry: true, switchUser: false }
    ])('binds a saved transcript to the initial sign-in (retry: $retry, change: $switchUser)', async ({ retry, switchUser }) => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat(retry ? 'auth-A' : `test.${Buffer.from('{"exp":1}').toString('base64url')}.signature`);
        const liveChatContext = { ...contextWithoutKey, sessionId: 'session-B' };
        transcriptStatus = retry ? 401 : 200;
        getAuthToken.mockImplementationOnce(async () => {
            transcriptStatus = 200;
            if (switchUser) await sdk.authenticateChat('auth-B');
            return renewedToken;
        });
        const result = sdk.getLiveChatTranscript({ liveChatContext }).then(() => 'success', (error: Error) => error.message);
        const outcome = await result;
        const calls = requestsMatching('getchattranscripts');
        const identities = retry ? ['auth-A'] : [];
        if (!switchUser) identities.push(renewedToken);
        expect(calls.map(r => r.headers.authenticatedusertoken)).toEqual(identities);
        for (const call of calls) {
            expect(call.url).toContain('/auth/getchattranscripts/chat-B/');
            expect(call.headers).toMatchObject({ authorization: 'token-B', 'oc-sessionid': 'session-B' });
        }
        expect(outcome).toBe(switchUser ? 'LiveChatTranscriptRetrievalFailure' : 'success');
    });

    it.each([
        { switchUser: true, status: 200 }, { switchUser: false, status: 200 }, { switchUser: false, status: 401 }
    ])('binds a saved transcript email without replay (change: $switchUser, HTTP: $status)', async ({ switchUser, status }) => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat(`test.${Buffer.from('{"exp":1}').toString('base64url')}.signature`);
        getAuthToken.mockImplementationOnce(async () => {
            if (switchUser) await sdk.authenticateChat('auth-B');
            return renewedToken;
        });
        transcriptStatus = status;
        const liveChatContext = { ...contextWithoutKey, sessionId: 'session-B' };
        const email = sdk.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });
        if (switchUser) await expect(email).rejects.toMatchObject({ message: 'AuthenticationFailure' });
        else await expect(email).resolves.toBeUndefined();
        const calls = requestsMatching('createemailrequest');
        expect(calls.map(r => r.method)).toEqual(switchUser ? [] : ['POST']);
        expect(calls.map(r => r.headers.authenticatedusertoken)).toEqual(switchUser ? [] : [renewedToken]);
        if (!switchUser) expect(calls[0].headers).toMatchObject({ authorization: 'token-B', 'oc-sessionid': 'session-B' });
    });

    it('distinguishes OCSDK email transport retries from auth replay', async () => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat('auth-A');
        getAuthToken.mockClear();
        transcriptStatus = 503;
        jest.useFakeTimers();
        try {
            const email = sdk.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' });
            await jest.runAllTimersAsync();
            await expect(email).resolves.toBeUndefined();
            const posts = requestsMatching('createemailrequest');
            expect(posts).toHaveLength(2);
            expect(posts.every(r => r.method === 'POST' && r.headers.authenticatedusertoken === 'auth-A')).toBe(true);
            expect(getAuthToken).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    it.each(['getliveworkitemdetails', 'getchattranscripts'])('retries a saved %s after end during provider refresh', async route => {
        const getAuthToken = jest.fn();
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        await sdk.authenticateChat('auth-A');
        const liveChatContext = await sdk.getCurrentLiveChatContext();
        detailsStatus = transcriptStatus = 401;
        getAuthToken.mockImplementationOnce(async () => {
            await sdk.endChat({ isSessionEnded: true });
            detailsStatus = transcriptStatus = 200;
            return renewedToken;
        });
        if (route === 'getliveworkitemdetails') await expect(sdk.getConversationDetails({ liveChatContext })).resolves.toMatchObject({ state: 'Active' });
        else await expect(sdk.getLiveChatTranscript({ liveChatContext })).resolves.toBeDefined();
        expect(requestsMatching(route).map(r => [r.headers['oc-sessionid'], r.headers.authenticatedusertoken]))
            .toEqual([['session-A', 'auth-A'], ['session-A', renewedToken]]);
        expect(sdk.OCClient.sessionId).toBeNull();
    });

    it.each(['replace', 'same token'])('keeps a refreshed email credential across %s during preflight', async phase => {
        const nearExpiry = `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 30 })).toString('base64url')}.signature`;
        const getAuthToken = jest.fn().mockResolvedValue(nearExpiry);
        const sdk = await createStartedChatSDK({ getAuthToken }, undefined, true);
        jest.spyOn(sdk, 'createConfiguredAMSClient').mockResolvedValue({ initialize: jest.fn(), dispose: jest.fn() });
        await sdk.authenticateChat(nearExpiry);
        const liveChatContext = await sdk.getCurrentLiveChatContext();
        let release!: () => void;
        const wait = new Promise<void>(resolve => { release = resolve; });
        const joining = new Promise<void>(resolve => {
            jest.mocked(ACSClient.prototype.joinConversation).mockImplementationOnce(jest.fn().mockImplementation(async () => {
                resolve();
                await wait;
                return { disconnect: jest.fn() };
            }));
        });
        const replacement = phase === 'replace' ? sdk.startChat() : undefined;
        if (replacement) await joining;
        getAuthToken.mockImplementationOnce(async () => {
            if (!replacement) await sdk.authenticateChat(nearExpiry);
            release();
            await replacement;
            return renewedToken;
        });
        await sdk.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });
        expect(requestsMatching('createemailrequest').map(r => [r.headers['oc-sessionid'], r.headers.authenticatedusertoken]))
            .toEqual([['session-A', renewedToken]]);
        expect(sdk.OCClient.sessionId).toBe(replacement ? 'session-B' : 'session-A');
    });

    it.each(['preflight', '401 retry'])('uses the latest receipt nonce when details dispatches after %s', async phase => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const sdk = await createStartedChatSDK({ getAuthToken });
        sdk.authenticatedUserToken = 'auth-A';
        heldValidation = 'readreceipt';
        const receipt = sdk.sendReadReceipt('message-A');
        await waitForRequests('readreceipt', 1);
        heldValidation = '';

        let finishAuth!: (token: string) => void;
        const refresh = new Promise<string>(resolve => { finishAuth = resolve; });
        const started = new Promise<void>(resolve => {
            getAuthToken.mockImplementationOnce(() => {
                resolve();
                return refresh;
            });
        });
        if (phase === 'preflight') sdk.authenticatedUserToken = `test.${Buffer.from('{"exp":1}').toString('base64url')}.signature`;
        else detailsStatus = 401;
        const pending = sdk.getConversationDetails();
        await started;
        releaseHeldResponses();
        await receipt;
        detailsStatus = 200;
        finishAuth(renewedToken);

        await expect(pending).resolves.toMatchObject({ state: 'Active' });
        expect(requestsMatching('getliveworkitemdetails')).toHaveLength(phase === 'preflight' ? 1 : 2);
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
            'oc-sessionid': 'session-A', authenticatedusertoken: renewedToken, authcodenonce: 'receipt-session-A'
        });
        await sdk.getLiveChatTranscript();
        expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
            authorization: 'token-A', 'oc-sessionid': 'session-A', authcodenonce: 'validated-session-A'
        });
    });

    it('returns the winning token to both callers when two same-session refreshes overlap', async () => {
        const sdk = await createStartedChatSDK();
        sdk.authenticatedUserToken = 'auth-A';
        heldValidation = 'getchattoken';
        const slow = sdk.getChatToken(false);
        await waitForRequests('getchattoken', 1);
        heldValidation = '';
        const winner = await sdk.getChatToken(false);
        expect(winner.token).toBe('token-refreshed');
        await sdk.sendReadReceipt('message-A');
        tokenSessionId = 'session-stale';
        releaseHeldResponses();

        await expect(slow).resolves.toBe(winner);
        expect(sdk.chatToken).toBe(winner);
        expect(requestsMatching('getchattoken')).toHaveLength(2);
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
            'oc-sessionid': 'session-new', authcodenonce: 'receipt-session-new'
        });
    });

    it('does not return another chat token when the host changes the chat ID during refresh', async () => {
        const sdk = await createStartedChatSDK();
        heldValidation = 'getchattoken';
        const pending = sdk.getChatToken(false);
        await waitForRequests('getchattoken', 1);
        sdk.setChatToken({ ChatId: 'chat-B', Token: 'token-B', RegionGtms: '{}' });
        releaseHeldResponses();

        await expect(pending).rejects.toMatchObject({ message: 'ChatTokenRetrievalFailure' });
        expect(sdk.chatToken.token).toBe('token-B');
    });

    it('rejects a late token even when the replacement restores the same IDs', async () => {
        const sdk = await createStartedChatSDK();
        const saved = await sdk.getCurrentLiveChatContext();
        heldValidation = 'getchattoken';
        const pending = sdk.getChatToken(false);
        await waitForRequests('getchattoken', 1);
        heldValidation = '';
        await sdk.startChat({ liveChatContext: saved });
        releaseHeldResponses();

        await expect(pending).rejects.toMatchObject({ message: 'ChatTokenRetrievalFailure' });
        expect(await sdk.getCurrentLiveChatContext()).toEqual(saved);
    });

    it.each([
        ['getchattoken', 'Active'], ['getliveworkitemdetails', 'Active'],
        ['getliveworkitemdetails', 'Closed'], ['readreceipt', 'Active']
    ])('keeps B credentials after a late A %s response (%s)', async (operation, state) => {
        const sdk = await createStartedChatSDK({}, undefined, true);
        await sdk.authenticateChat('auth-A');
        heldValidation = operation;
        const pending = operation === 'getchattoken' ? sdk.getChatToken(false)
            : operation === 'readreceipt' ? sdk.sendReadReceipt('message-A') : sdk.getConversationDetails();
        await waitForRequests(operation, 1);
        heldValidation = '';
        await sdk.authenticateChat('auth-B');
        await sdk.startChat({ liveChatContext: { ...contextWithoutKey, sessionId: 'session-B' } });
        const saved = await sdk.getCurrentLiveChatContext();
        detailsState = state;
        releaseHeldResponses();
        if (operation === 'getchattoken') {
            await expect(pending).rejects.toMatchObject({ message: 'ChatTokenRetrievalFailure' });
        } else if (operation === 'getliveworkitemdetails') {
            await expect(pending).resolves.toMatchObject({ state });
        } else {
            await pending;
        }
        detailsState = 'Active';
        const current = await sdk.getCurrentLiveChatContext();
        expect(current).toEqual(saved);
        await sdk.sendReadReceipt('message-B');
        await sdk.getConversationDetails();
        expect(sdk.chatToken.token).toBe('token-B');
        expect(lastRequestMatching('readreceipt').headers).toMatchObject({
            'oc-sessionid': 'session-B', authenticatedusertoken: 'auth-B', authcodenonce: 'validated-session-B'
        });
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject({
            'oc-sessionid': 'session-B', authenticatedusertoken: 'auth-B', authcodenonce: 'receipt-session-B'
        });
        await sdk.getLiveChatTranscript();
        await sdk.getLiveChatTranscript({ liveChatContext: current });
        await sdk.getLiveChatTranscript({ liveChatContext: saved });
        const transcripts = requestsMatching('getchattranscripts');
        expect(transcripts).toHaveLength(3);
        for (const request of transcripts) {
            expect(request.url).toContain('/chat-B/request-B');
            expect(request.headers).toMatchObject({ 'oc-sessionid': 'session-B', authorization: 'token-B' });
        }
    });

    it.each(['end', 'replacement', 'fixed auth', 'same IDs', 'active'])('binds a read receipt 401 to its original session: %s', async action => {
        const getAuthToken = jest.fn().mockResolvedValue('refreshed');
        const sdk = await createStartedChatSDK({ getAuthToken });
        sdk.authenticatedUserToken = 'original';
        const saved = await sdk.getCurrentLiveChatContext();
        heldValidation = 'readreceipt';
        receiptStatus = 401;
        const pending = sdk.sendReadReceipt('message-A');
        await waitForRequests(heldValidation, 1);
        heldValidation = '';
        if (action === 'end') await sdk.endChat({ isSessionEnded: true });
        if (action !== 'end' && action !== 'active') {
            await sdk.startChat({ liveChatContext: action === 'same IDs' ? saved : { ...contextWithoutKey, sessionId: 'session-B' } });
        }
        getAuthToken.mockClear().mockImplementation(async () => {
            receiptStatus = 200;
            return action === 'fixed auth' ? 'original' : 'refreshed';
        });
        releaseHeldResponses();
        if (action === 'active') {
            await pending;
            expect(receipts).toEqual([
                { messageId: 'message-A', target: saved.requestId, identity: 'original', status: 401 },
                { messageId: 'message-A', target: saved.requestId, identity: 'refreshed', status: 200 }
            ]);
        } else {
            await expect(pending).rejects.toMatchObject({ message: 'SendReadReceiptFailure' });
            expect(receipts).toEqual([{ messageId: 'message-A', target: saved.requestId, identity: 'original', status: 401 }]);
            expect(getAuthToken).not.toHaveBeenCalled();
            expect(requestsMatching('readreceipt')).toHaveLength(1);
            if (action !== 'end') {
                receiptStatus = 200;
                await sdk.sendReadReceipt('message-B');
                expect(receipts[1]).toEqual({ messageId: 'message-B', target: sdk.requestId, identity: 'original', status: 200 });
                expect(requestsMatching('readreceipt')).toHaveLength(2);
                expect(lastRequestMatching('readreceipt').headers['oc-sessionid']).toBe(action === 'same IDs' ? 'session-A' : 'session-B');
                await sdk.endChat();
                expect(await sdk.getCurrentLiveChatContext()).toEqual({});
            }
        }
    });

    it.each([true, false])('drops a read receipt when the session ends during auth refresh (preflight: %s)', async preflight => {
        let finish!: (token: string) => void;
        const getAuthToken = jest.fn(() => new Promise<string>(resolve => { finish = resolve; }));
        const sdk = await createStartedChatSDK({ getAuthToken });
        sdk.authenticatedUserToken = preflight ? `test.${Buffer.from('{"exp":1}').toString('base64url')}.signature` : 'original';
        receiptStatus = 401;
        const pending = sdk.sendReadReceipt('message-A');
        for (let i = 0; !finish && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 0));
        expect(getAuthToken).toHaveBeenCalledTimes(1);
        await sdk.endChat({ isSessionEnded: true });
        receiptStatus = 200;
        finish('late-auth');
        await expect(pending).rejects.toMatchObject({ message: 'SendReadReceiptFailure' });
        expect(sdk.authenticatedUserToken).not.toBe('late-auth');
        expect(requestsMatching('readreceipt')).toHaveLength(preflight ? 0 : 1);
    });

    it.each([
        { validation: 'getliveworkitemdetails', persistent: false },
        { validation: 'validateauthchatmaprecord', persistent: false },
        { validation: 'validateauthchatmaprecord', persistent: true }
    ])('keeps the active identity during and after rejected $validation (persistent: $persistent)', async ({ validation, persistent }) => {
        const chatSDK = await createStartedChatSDK({
            getAuthToken: async () => 'auth-A',
            persistentChat: { disable: false, tokenUpdateTime: 21600000 }
        });
        const active = await chatSDK.getCurrentLiveChatContext();
        chatSDK.authSettings = {};
        chatSDK.authenticatedUserToken = 'auth-A';
        chatSDK.isPersistentChat = persistent;
        const originalNonce = chatSDK.OCClient.configuration.authCodeNonce;
        heldValidation = validation;
        const details = validation === 'getliveworkitemdetails';
        detailsStatus = details ? 403 : 200;
        const restore = chatSDK.startChat({ liveChatContext: { ...contextWithoutKey, sessionId: 'session-B' } });
        await waitForRequests(validation, 1);
        const pending = await chatSDK.getCurrentLiveChatContext();
        releaseHeldResponses();
        await expect(restore).rejects.toMatchObject({
            message: details ? 'ConversationDetailsRetrievalFailure' : 'AuthenticatedChatConversationRetrievalFailure'
        });

        expect(lastRequestMatching(validation).url).toContain('request-B');
        expect(lastRequestMatching(validation).headers['oc-sessionid']).toBe(persistent ? undefined : 'session-B');
        if (persistent) expect(lastRequestMatching(validation).headers.authcodenonce).toBe('reconnect-nonce');
        expect(chatSDK.OCClient.configuration.authCodeNonce).toBe(originalNonce);
        expect(pending).toEqual(active);
        expect(await chatSDK.getCurrentLiveChatContext()).toEqual(active);
        expect(chatSDK.OCClient.sessionId).toBe('session-A');
    });

    it('omits the active key for transcript and email requests for a different keyless chat', async () => {
        const chatSDK = await createStartedChatSDK();
        const options = { liveChatContext: contextWithoutKey };
        await chatSDK.getLiveChatTranscript(options);
        await chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, options);

        expect(lastRequestMatching('getchattranscripts/chat-b/').headers['oc-sessionid']).toBeUndefined();
        expect(lastRequestMatching('createemailrequest').headers['oc-sessionid']).toBeUndefined();
        expect(chatSDK.OCClient.sessionId).toBe('session-A');
    });

    it('does not lend the current key to a different token with the same chat and request IDs', async () => {
        const chatSDK = await createStartedChatSDK();
        const current = contextWithoutSessionId(chatSDK);
        const older = { ...current, chatToken: { ...current.chatToken, token: 'token-old' } };
        for (const liveChatContext of [older, current]) {
            await chatSDK.getLiveChatTranscript({ liveChatContext });
            await chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });
        }
        for (const api of ['getchattranscripts', 'createemailrequest']) {
            expect(requestsMatching(api).map(r => r.headers['oc-sessionid'])).toEqual([undefined, 'session-A']);
        }
    });

    it('validates and renews a nonpersistent reconnect after a public context round trip', async () => {
        const chatSDK = await createStartedChatSDK({ chatReconnect: { disable: false } }, 'reconnect-A');
        const saved = await chatSDK.getCurrentLiveChatContext();
        expect(saved.requestId).not.toBe('reconnect-A');
        expect(saved.reconnectId).toBe('reconnect-A');
        chatSDK.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };

        await chatSDK.startChat({ liveChatContext: saved });
        const restored = await chatSDK.getCurrentLiveChatContext();
        const { tokenRefresher } = chatSDK.ACSClient.initialize.mock.calls[1][0];
        await expect(tokenRefresher()).resolves.toBe(renewedToken);

        const lookup = lastRequestMatching('getliveworkitemdetails');
        expect(lookup.url).toContain(`/${saved.requestId}/reconnect-A`);
        expect(lookup.headers['oc-sessionid']).toBe('session-A');
        expect(restored).toEqual(saved);
        expect(new URL(lastRequestMatching('renewchattoken').url).pathname).toBe('/livechatconnector/v2/renewchattoken/org-id/widget-id/reconnect-A');
    });

    it('does not skip validation for a saved reconnect ID that matches the active chat', async () => {
        const chatSDK = await createStartedChatSDK({ chatReconnect: { disable: false } }, 'reconnect-A');
        const saved = await chatSDK.getCurrentLiveChatContext();
        detailsStatus = 403;

        await expect(chatSDK.startChat({ liveChatContext: saved })).rejects.toMatchObject({ message: 'ConversationDetailsRetrievalFailure' });
        expect(lastRequestMatching('getliveworkitemdetails').url).toContain('reconnect-A');
        expect(await chatSDK.getCurrentLiveChatContext()).toEqual(saved);
    });

    it('validates a saved chat even when an explicit reconnect ID accompanies it', async () => {
        const chatSDK = await createStartedChatSDK({ chatReconnect: { disable: false } }, 'reconnect-A');
        const saved = { ...contextWithoutKey, sessionId: 'session-B', reconnectId: 'reconnect-B' };
        await chatSDK.startChat({ liveChatContext: saved, reconnectId: 'fallback-only' });
        const lookup = lastRequestMatching('getliveworkitemdetails');
        expect(lookup.url).toContain('/request-B/reconnect-B');
        expect(lookup.headers['oc-sessionid']).toBe('session-B');
        expect(await chatSDK.getCurrentLiveChatContext()).toEqual(saved);
    });

    it.each([200, 403])('uses an explicit reconnect fallback without skipping validation (%s)', async status => {
        const sdk = await createStartedChatSDK({ chatReconnect: { disable: false } }, 'old-id');
        const active = await sdk.getCurrentLiveChatContext();
        const saved = { ...contextWithoutSessionId(sdk), requestId: 'new-request', sessionId: 'session-new' };
        sdk.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        detailsStatus = status;
        const restore = sdk.startChat({ liveChatContext: saved, reconnectId: 'explicit-id' });
        if (status === 403) {
            await expect(restore).rejects.toMatchObject({ message: 'ConversationDetailsRetrievalFailure' });
            expect(await sdk.getCurrentLiveChatContext()).toEqual(active);
        } else {
            await restore;
            await sdk.ACSClient.initialize.mock.calls[1][0].tokenRefresher();
            expect(lastRequestMatching('renewchattoken').url).toContain('/widget-id/explicit-id');
            expect((await sdk.getCurrentLiveChatContext()).reconnectId).toBe('explicit-id');
        }
        expect(lastRequestMatching('getliveworkitemdetails').url).toContain('/new-request/explicit-id');
    });

    it('publishes the complete saved chat only after validation, without reusing a previous reconnect ID', async () => {
        const chatSDK = await createStartedChatSDK({ chatReconnect: { disable: false } }, 'reconnect-A');
        const active = await chatSDK.getCurrentLiveChatContext();
        const saved = { ...contextWithoutKey, sessionId: 'session-B' };
        heldValidation = 'getliveworkitemdetails';
        const restore = chatSDK.startChat({ liveChatContext: saved });
        await waitForRequests(heldValidation, 1);
        const pending = await chatSDK.getCurrentLiveChatContext();
        releaseHeldResponses();
        await restore;

        expect(lastRequestMatching('getliveworkitemdetails').url).not.toContain('reconnect-A');
        expect(pending).toEqual(active);
        expect(await chatSDK.getCurrentLiveChatContext()).toEqual(saved);
        expect(chatSDK.OCClient.sessionId).toBe('session-B');
    });

    it.each([
        ['initialize', 'MessagingClientInitializationFailure'],
        ['joinConversation', 'MessagingClientConversationJoinFailure']
    ])('keeps the active context when %s fails after restore validation', async (method, message) => {
        const chatSDK = await createStartedChatSDK();
        chatSDK.reconnectId = 'reconnect-A';
        const active = await chatSDK.getCurrentLiveChatContext();
        chatSDK.ACSClient[method].mockRejectedValueOnce(new Error('Messaging failure'));

        await expect(chatSDK.startChat({ liveChatContext: { ...contextWithoutKey, sessionId: 'session-B' } }))
            .rejects.toMatchObject({ message });

        expect(lastRequestMatching('getliveworkitemdetails').headers['oc-sessionid']).toBe('session-B');
        expect(await chatSDK.getCurrentLiveChatContext()).toEqual(active);
        await chatSDK.getLiveChatTranscript();
        expect(lastRequestMatching('getchattranscripts/chat-a/').headers['oc-sessionid']).toBe('session-A');
    });

    it('keeps the original transcript key across a 401 and a keyless restore', async () => {
        const getAuthToken = jest.fn().mockResolvedValue('auth-A');
        const chatSDK = await createStartedChatSDK({ getAuthToken });
        chatSDK.authenticatedUserToken = 'auth-A';
        holdTranscriptResponses = true;
        transcriptStatus = 401;
        const transcript = chatSDK.getLiveChatTranscript();
        await waitForRequests('getchattranscripts/chat-a/', 1);
        await chatSDK.startChat({ liveChatContext: contextWithoutKey });
        holdTranscriptResponses = false;
        getAuthToken.mockImplementationOnce(async () => {
            transcriptStatus = 200;
            return 'refreshed-auth';
        });
        releaseHeldResponses();
        await transcript;

        expect(requestsMatching('getchattranscripts/chat-a/').map(r => r.headers['oc-sessionid'])).toEqual(['session-A', 'session-A']);
        expect(chatSDK.OCClient.sessionId).toBeNull();
    });

    const nextToken = renewedToken.replace('.signature', '.new');

    it.each([false, true])('captures the rotated key per renewal before auth (rotate during auth: %s)', async rotateAgain => {
        const getAuthToken = jest.fn().mockResolvedValue('auth');
        const sdk = await createStartedChatSDK({ getAuthToken });
        sdk.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        await sdk.startChat({ liveChatContext: await sdk.getCurrentLiveChatContext() });
        const refresh = sdk.ACSClient.initialize.mock.calls[1][0].tokenRefresher;
        await sdk.getChatToken(false);
        expect(sdk.OCClient.sessionId).toBe('session-new');
        sdk.authenticatedUserToken = 'auth';
        if (rotateAgain) getAuthToken.mockImplementationOnce(async () => {
            sdk.OCClient.sessionId = 'session-later';
            return 'auth';
        });
        await refresh();
        expect(lastRequestMatching('renewchattoken').headers['oc-sessionid']).toBe('session-new');
        expect(sdk.OCClient.sessionId).toBe(rotateAgain ? 'session-later' : 'session-new');
    });

    it.each([false, true])('delivers a renewal stop only after a successful restore (failed join: %s)', async failJoin => {
        const sdk = await createStartedChatSDK();
        sdk.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        const stopped = jest.fn(({ reason }) => [reason, sdk.requestId]);
        sdk.onChatTokenRenewalStopped(stopped);
        renewalStatus = 404;
        let duringJoin = -1;
        sdk.ACSClient.joinConversation.mockImplementationOnce(async () => {
            const refresh = sdk.ACSClient.initialize.mock.calls[1][0].tokenRefresher;
            await refresh();
            await refresh();
            duringJoin = stopped.mock.calls.length;
            if (failJoin) throw new Error('Join failed');
        });
        const restore = sdk.startChat({ liveChatContext: { ...contextWithoutSessionId(sdk), requestId: 'request-new' } });
        if (failJoin) await expect(restore).rejects.toMatchObject({ message: 'MessagingClientConversationJoinFailure' });
        else await restore;
        expect(requestsMatching('renewchattoken')).toHaveLength(1);
        expect(duringJoin).toBe(0);
        expect(stopped.mock.results.map(result => result.value)).toEqual(failJoin ? [] : [['NonRetriableStatus', 'request-new']]);
    });

    it.each([true, false])('keeps signaling renewal private until the join succeeds (failed join: %s)', async (failJoin) => {
        const chatSDK = await createStartedChatSDK();
        const active = await chatSDK.getCurrentLiveChatContext();
        chatSDK.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        const notify = jest.fn();
        chatSDK.onChatTokenRenewed(notify);
        const saved = { ...active, requestId: 'request-new', sessionId: 'session-new' };
        let duringJoin;
        chatSDK.ACSClient.joinConversation.mockImplementationOnce(async () => {
            const { tokenRefresher } = chatSDK.ACSClient.initialize.mock.calls[1][0];
            await tokenRefresher();
            duringJoin = await chatSDK.getCurrentLiveChatContext();
            await chatSDK.getLiveChatTranscript();
            if (failJoin) throw new Error('Join failed');
        });
        const restore = chatSDK.startChat({ liveChatContext: saved });
        if (failJoin) await expect(restore).rejects.toMatchObject({ message: 'MessagingClientConversationJoinFailure' });
        else await restore;
        const renewal = lastRequestMatching('renewchattoken');
        expect(renewal.url).toContain('/request-new');
        expect(renewal.headers['oc-sessionid']).toBe('session-new');
        expect(duringJoin).toEqual(active);
        expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({ authorization: 'token-A', 'oc-sessionid': 'session-A' });
        expect(notify).toHaveBeenCalledTimes(failJoin ? 0 : 1);
        await chatSDK.getLiveChatTranscript();
        expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
            authorization: failJoin ? 'token-A' : nextToken, 'oc-sessionid': failJoin ? 'session-A' : 'session-new'
        });
    });

    it.each(['chat-A', 'chat-B'])('uses the active key when a persistent transcript ignores a saved session for %s', async (chatId) => {
        const chatSDK = await createStartedChatSDK({ persistentChat: { disable: false, tokenUpdateTime: 21600000 } });
        chatSDK.isPersistentChat = true;
        await chatSDK.getLiveChatTranscript({ liveChatContext: { ...contextWithoutKey, chatToken: { chatId, token: 'token-B' }, sessionId: 'session-B' } });

        const transcript = lastRequestMatching('getchattranscripts/chat-a/');
        expect(transcript.url).toContain(`/chat-A/${chatSDK.requestId}`);
        expect(transcript.headers).toMatchObject({ authorization: 'token-A', 'oc-sessionid': 'session-A' });
    });

    it.each(['rejected ownership', 'failed join', 'joined'])('isolates the saved nonce until commit: %s', async outcome => {
        const sdk = await createStartedChatSDK({ getAuthToken: async () => 'auth' });
        sdk.authSettings = {};
        sdk.authenticatedUserToken = 'auth';
        sdk.OCClient.configuration.authCodeNonce = 'nonce-A';
        authChatExist = outcome !== 'rejected ownership';
        heldValidation = 'validateauthchatmaprecord';
        let duringJoin;
        sdk.ACSClient.joinConversation.mockImplementationOnce(async () => {
            duringJoin = sdk.OCClient.configuration.authCodeNonce;
            if (outcome === 'failed join') throw new Error('Join failed');
        });
        const restore = sdk.startChat({ liveChatContext: { ...contextWithoutKey, sessionId: 'session-B' } });
        await waitForRequests(heldValidation, 1);
        await sdk.getLiveChatTranscript();
        releaseHeldResponses();
        if (outcome === 'joined') await restore;
        else await expect(restore).rejects.toMatchObject({
            message: authChatExist ? 'MessagingClientConversationJoinFailure' : 'AuthenticatedChatConversationRetrievalFailure'
        });
        await sdk.getConversationDetails();
        expect(lastRequestMatching('validateauthchatmaprecord').headers).toMatchObject({
            'oc-sessionid': 'session-B', authcodenonce: 'validated-session-B'
        });
        expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
            'oc-sessionid': 'session-A', authcodenonce: 'nonce-A'
        });
        expect(duringJoin).toBe(authChatExist ? 'nonce-A' : undefined);
        expect(lastRequestMatching('getliveworkitemdetails').headers).toMatchObject(outcome === 'joined'
            ? { 'oc-sessionid': 'session-B', authcodenonce: 'ownership-B' }
            : { 'oc-sessionid': 'session-A', authcodenonce: 'nonce-A' });
    });

    it('retries ownership with the candidate nonce even if the active chat rotates its nonce', async () => {
        const getAuthToken = jest.fn().mockResolvedValue('fresh-auth');
        const sdk = await createStartedChatSDK({ getAuthToken });
        sdk.authSettings = {};
        sdk.authenticatedUserToken = 'stale-auth';
        authChatExist = true;
        heldValidation = 'getliveworkitemdetails';
        const activeLookup = sdk.getConversationDetails();
        await waitForRequests(heldValidation, 1);
        heldValidation = '';
        getAuthToken.mockImplementationOnce(async () => {
            releaseHeldResponses();
            await activeLookup;
            return 'fresh-auth';
        });
        await sdk.startChat({ liveChatContext: { ...contextWithoutKey, sessionId: 'session-B' } });
        expect(requestsMatching('validateauthchatmaprecord').map(({ headers }) =>
            [headers.authenticatedusertoken, headers['oc-sessionid'], headers.authcodenonce])).toEqual([
            ['stale-auth', 'session-B', 'validated-session-B'],
            ['fresh-auth', 'session-B', 'validated-session-B']
        ]);
        expect(sdk.OCClient.configuration.authCodeNonce).toBe('ownership-B');
    });

    it.each([true, false])('keeps a validated nonce when the old renewal finishes (during join: %s)', async duringJoin => {
        const sdk = await createStartedChatSDK({ getAuthToken: async () => 'auth' });
        sdk.authenticatedUserToken = 'auth';
        sdk.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        const saved = await sdk.getCurrentLiveChatContext();
        await sdk.startChat({ liveChatContext: saved });
        heldValidation = 'renewchattoken';
        const old = sdk.ACSClient.initialize.mock.calls[1][0].tokenRefresher();
        await waitForRequests('renewchattoken', 1);
        if (duringJoin) sdk.ACSClient.joinConversation.mockImplementationOnce(async () => {
            releaseHeldResponses();
            await old;
        });
        await sdk.startChat({ liveChatContext: { ...saved, sessionId: 'session-new' } });
        heldValidation = '';
        releaseHeldResponses();
        await old;
        await sdk.ACSClient.initialize.mock.calls[2][0].tokenRefresher();
        expect(requestsMatching('renewchattoken').map(r => r.headers.authcodenonce)).toEqual(['validated-session-A', 'validated-session-new']);
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers.authcodenonce).toBe('renewed-session-new');
    });

    it.each([true, false])('publishes a signaling nonce only on commit (failed join: %s)', async fail => {
        const sdk = await createStartedChatSDK({ getAuthToken: async () => 'auth' });
        sdk.authenticatedUserToken = 'auth';
        sdk.OCClient.configuration.authCodeNonce = 'nonce-A';
        sdk.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        let duringJoin;
        sdk.ACSClient.joinConversation.mockImplementationOnce(async () => {
            await sdk.ACSClient.initialize.mock.calls[1][0].tokenRefresher();
            duringJoin = sdk.OCClient.configuration.authCodeNonce;
            if (fail) throw new Error('Join failed');
        });
        const restore = sdk.startChat({ liveChatContext: { ...contextWithoutSessionId(sdk), sessionId: 'session-new' } });
        if (fail) await expect(restore).rejects.toMatchObject({ message: 'MessagingClientConversationJoinFailure' });
        else await restore;
        expect(lastRequestMatching('renewchattoken').headers.authcodenonce).toBe('validated-session-new');
        expect(duringJoin).toBe('nonce-A');
        await sdk.getConversationDetails();
        expect(lastRequestMatching('getliveworkitemdetails').headers.authcodenonce).toBe(fail ? 'nonce-A' : 'renewed-session-new');
    });

    it.each([true, false])('ignores a late renewal from the previous instance of the same saved chat (end first: %s)', async (endFirst) => {
        const chatSDK = await createStartedChatSDK();
        chatSDK.liveChatConfig = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
        const saved = await chatSDK.getCurrentLiveChatContext();
        await chatSDK.startChat({ liveChatContext: saved });
        heldValidation = 'renewchattoken';
        const renewal = chatSDK.ACSClient.initialize.mock.calls[1][0].tokenRefresher();
        await waitForRequests(heldValidation, 1);
        if (endFirst) await chatSDK.endChat({ isSessionEnded: true });
        const next = { ...saved, sessionId: 'session-new', chatToken: { ...saved.chatToken, token: 'token-new' } };
        await chatSDK.startChat({ liveChatContext: next });
        heldValidation = '';
        await expect(chatSDK.ACSClient.initialize.mock.calls[2][0].tokenRefresher()).resolves.toBe(nextToken);
        releaseHeldResponses();
        await renewal;

        expect(requestsMatching('renewchattoken').map(r => r.headers['oc-sessionid'])).toEqual(['session-A', 'session-new']);
        expect(await chatSDK.getCurrentLiveChatContext()).toMatchObject({ ...next, chatToken: { ...next.chatToken, token: nextToken } });
    });

    it('retains the ended transcript key when a different saved chat fails validation', async () => {
        const chatSDK = await createStartedChatSDK();
        const ended = contextWithoutSessionId(chatSDK);
        await chatSDK.endChat();
        detailsStatus = 403;
        await expect(chatSDK.startChat({ liveChatContext: contextWithoutKey })).rejects.toMatchObject({ message: 'ConversationDetailsRetrievalFailure' });
        await chatSDK.getLiveChatTranscript({ liveChatContext: ended });
        const transcript = lastRequestMatching('getchattranscripts/chat-a/');
        expect(transcript.url).toContain(`/chat-A/${ended.requestId}`);
        expect(transcript.headers).toMatchObject({ authorization: 'token-A', 'oc-sessionid': 'session-A' });
        expect(chatSDK.OCClient.sessionId).toBeNull();
    });

    it('does not settle the new session from a closed lookup for an earlier owner of the same IDs', async () => {
        const chatSDK = await createStartedChatSDK();
        const saved = await chatSDK.getCurrentLiveChatContext();
        const details = jest.spyOn(chatSDK.OCClient, 'getLWIDetails');
        let finish!: (details: { State: string }) => void;
        const closed = new Promise(resolve => { finish = resolve; });
        details.mockReturnValueOnce(closed);
        const stale = chatSDK.getConversationDetails();
        await chatSDK.startChat({ liveChatContext: saved });
        const settle = jest.fn();
        chatSDK.pendingAgentEndCheck = { requestId: saved.requestId, chatId: saved.chatToken.chatId, settle };
        finish({ State: 'Closed' });
        await stale;
        expect(settle).not.toHaveBeenCalled();
        details.mockResolvedValueOnce({ State: 'Closed' });
        await chatSDK.getConversationDetails();
        expect(settle).toHaveBeenCalledWith('Closed');
    });

    it('keeps the original email key across a keyless restore during preflight without replaying the email', async () => {
        const chatSDK = await createStartedChatSDK();
        jest.spyOn(chatSDK, 'ensureFreshAuthToken').mockImplementationOnce(() => chatSDK.startChat({ liveChatContext: contextWithoutKey }));
        transcriptStatus = 401;

        await chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' });

        expect(requestsMatching('createemailrequest').map(r => r.headers['oc-sessionid'])).toEqual(['session-A']);
        expect(chatSDK.OCClient.sessionId).toBeNull();
        transcriptStatus = 200;
        await chatSDK.emailLiveChatTranscript({ emailAddress: 'b@b.test', attachmentMessage: 'msg' });
        expect(requestsMatching('createemailrequest').map(r => r.headers['oc-sessionid'])).toEqual(['session-A', undefined]);
    });

    // Transcript and email calls don't hold the start/end lock, so other requests can run while one waits
    // for MRT. The key a transcript call needs must not reach those requests.
    it.each([
        { outcome: 'succeeds', status: 200 },
        { outcome: 'fails', status: 401 },
    ])('keeps the ended chat key off other requests while its transcript call waits and $outcome', async ({ status }) => {
        const chatSDK = await createStartedChatSDK();
        const chatAContext = contextWithoutSessionId(chatSDK);
        const otherChatContext = { ...chatAContext, chatToken: { chatId: 'other-chat', token: 'other-token' } };
        await chatSDK.endChat();

        holdTranscriptResponses = true;
        transcriptStatus = status;
        const chatATranscript = chatSDK.getLiveChatTranscript({ liveChatContext: chatAContext }).catch((error: unknown) => error);
        await waitForRequests('getchattranscripts/chat-a/', 1);
        expect(chatSDK.OCClient.sessionId).toBeNull();

        const otherTranscript = chatSDK.getLiveChatTranscript({ liveChatContext: otherChatContext }).catch((error: unknown) => error);
        const chatAEmail = chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext: chatAContext });
        await waitForRequests('getchattranscripts/other-chat/', 1);
        await waitForRequests('createemailrequest', 1);

        await chatSDK.startChat();

        releaseHeldResponses();
        await Promise.all([chatATranscript, otherTranscript, chatAEmail]);

        expect(lastRequestMatching('getchattranscripts/chat-a/').headers['oc-sessionid']).toBe('session-A');
        expect(lastRequestMatching('createemailrequest').headers['oc-sessionid']).toBe('session-A');
        expect(lastRequestMatching('getchattranscripts/other-chat/').headers['oc-sessionid']).toBeUndefined();
        expect(lastRequestMatching('/conversation').headers['oc-sessionid']).toBeUndefined();
        expect(chatSDK.OCClient.sessionId).toBe('session-B');
        expect(chatSDK.sessionId).toBe('session-B');
    });

    it('keeps an explicit context key off a chat that starts while the transcript call waits', async () => {
        const chatSDK = await createStartedChatSDK();
        const liveChatContext = { ...contextWithoutSessionId(chatSDK), sessionId: 'session-explicit' };
        await chatSDK.endChat();

        holdTranscriptResponses = true;
        const transcript = chatSDK.getLiveChatTranscript({ liveChatContext });
        const email = chatSDK.emailLiveChatTranscript({ emailAddress: 'a@b.test', attachmentMessage: 'msg' }, { liveChatContext });
        await waitForRequests('getchattranscripts', 1);
        await waitForRequests('createemailrequest', 1);
        expect(chatSDK.OCClient.sessionId).toBeNull();

        await chatSDK.startChat();
        releaseHeldResponses();
        await Promise.all([transcript, email]);

        expect(lastRequestMatching('getchattranscripts').headers['oc-sessionid']).toBe('session-explicit');
        expect(lastRequestMatching('createemailrequest').headers['oc-sessionid']).toBe('session-explicit');
        expect(lastRequestMatching('/conversation').headers['oc-sessionid']).toBeUndefined();
        expect(chatSDK.OCClient.sessionId).toBe('session-B');
    });

    // After a page reload, an authenticated persistent chat restores its stored liveChatContext.
    // getReconnectableChats returns a reconnectId, so the general restore is skipped and only the authenticated
    // branch runs. Without the stored key, the transcript call had no Oc-Sessionid and MRT returned 401.
    describe('authenticated chat restored after a page reload', () => {
        // Persistent chat starts a token refresh interval that would keep Jest running.
        beforeEach(() => {
            jest.spyOn(global, 'setInterval').mockImplementation((() => 0) as any);
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        const createRestoredPersistentChatSDK = async (storedContext: any, join = false) => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                getAuthToken: async () => 'authenticatedUserToken',
                persistentChat: { disable: false, tokenUpdateTime: 21600000 },
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;
            await chatSDK.initialize();
            chatSDK.isPersistentChat = true;

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            if (join) chatSDK.ACSClient.joinConversation.mockResolvedValue({ disconnect: jest.fn() });
            chatSDK.AMSClient.initialize = jest.fn();
            authChatExist = true;

            await chatSDK.startChat({ liveChatContext: storedContext });
            return chatSDK;
        };

        const storedContext = {
            chatToken: { chatId: 'chat-A', token: 'token-A', regionGTMS: {} },
            requestId: 'request-A',
            sessionId: 'session-A',
        };

        it('restores the stored session key and sends it on the transcript call', async () => {
            const chatSDK = await createRestoredPersistentChatSDK(storedContext);
            expect(chatSDK.reconnectId).toBe('reconnect-1');
            expect(chatSDK.sessionId).toBe('session-A');
            expect(chatSDK.OCClient.sessionId).toBe('session-A');

            await chatSDK.getLiveChatTranscript();

            const transcriptRequest = lastRequestMatching('getchattranscripts');
            expect(transcriptRequest.url).toContain('/livechatconnector/v2/auth/getchattranscripts/chat-A/');
            expect(transcriptRequest.headers['oc-sessionid']).toBe('session-A');
            // The restored key is part of the context the host persists for the next reload.
            expect((await chatSDK.getCurrentLiveChatContext()).sessionId).toBe('session-A');
        });

        it('uses the current service reconnect ID on both reloads, not a stale stored ID', async () => {
            const restored = await createRestoredPersistentChatSDK({ ...storedContext, reconnectId: 'old-reconnect' });
            const saved = await restored.getCurrentLiveChatContext();
            expect(saved).toEqual({ ...storedContext, reconnectId: 'reconnect-1' });
            const reloaded = await createRestoredPersistentChatSDK(saved);
            expect(await reloaded.getCurrentLiveChatContext()).toEqual(saved);
        });

        it.each([
            ['manual', 'receipt'], ['manual', 'details'],
            ['persistent', 'receipt'], ['persistent', 'details']
        ])('accepts a %s refresh without reverting the nonce from a same-chat %s', async (source, operation) => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            const timerCount = timers.length;
            const tick = timers[timerCount - 1][0];
            const failed = jest.spyOn(ScenarioMarker.prototype, 'failScenario');
            const completed = jest.spyOn(ScenarioMarker.prototype, 'completeScenario');
            const update = jest.spyOn(sdk, 'updateChatToken');
            heldValidation = '/getchattoken/';
            const pending = source === 'manual' ? sdk.getChatToken(false) : tick();
            await waitForRequests('/getchattoken/', 1);
            heldValidation = '';
            const initial = lastRequestMatching('/getchattoken/').headers;
            const nonce = operation === 'receipt' ? 'receipt-session-A' : 'validated-session-A';
            expect(initial).toMatchObject({
                'oc-sessionid': 'session-A', authenticatedusertoken: 'authenticatedUserToken', authcodenonce: expect.any(String)
            });
            expect(initial.authcodenonce).not.toBe(nonce);
            if (operation === 'receipt') await sdk.sendReadReceipt('message-A');
            else await expect(sdk.getConversationDetails()).resolves.toMatchObject({ state: 'Active' });
            expect(sdk.OCClient.configuration.authCodeNonce).toBe(nonce);
            releaseHeldResponses();
            const result = await pending;

            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
                authorization: 'token-refreshed', 'oc-sessionid': 'session-new',
                authenticatedusertoken: 'authenticatedUserToken', authcodenonce: nonce
            });
            if (source === 'manual') expect(result).toBe(sdk.chatToken);
            expect(failed).not.toHaveBeenCalledWith(TelemetryEvent.GetChatToken, expect.anything());
            expect(completed).toHaveBeenCalledWith(TelemetryEvent.GetChatToken, expect.anything());
            expect(update).toHaveBeenCalledTimes(source === 'persistent' ? 1 : 0);
            expect(timers).toHaveLength(timerCount);
            expect(requestsMatching('/getchattoken/')).toHaveLength(1);
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject({
                sessionId: 'session-new', chatToken: { token: 'token-refreshed' }
            });
        });

        it.each(['manual', 'persistent', 'readreceipt', 'getliveworkitemdetails'])('isolates a late %s result after an explicit sign-in in the same chat', async operation => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            sdk.conversation = { disconnect: jest.fn() };
            const timers = jest.mocked(setInterval).mock.calls;
            const tick = timers[timers.length - 1][0];
            heldValidation = operation === 'manual' || operation === 'persistent' ? '/getchattoken/' : operation;
            const pending = operation === 'manual' ? sdk.getChatToken(false)
                : operation === 'persistent' ? tick()
                    : operation === 'readreceipt' ? sdk.sendReadReceipt('message-A') : sdk.getConversationDetails();
            await waitForRequests(heldValidation, 1);
            heldValidation = '';
            await sdk.authenticateChat('auth-B');
            const nonce = sdk.OCClient.configuration.authCodeNonce;
            releaseHeldResponses();
            if (operation === 'manual') await expect(pending).rejects.toMatchObject({ message: 'ChatTokenRetrievalFailure' });
            else await pending;

            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
                authorization: 'token-A', 'oc-sessionid': 'session-A', authenticatedusertoken: 'auth-B', authcodenonce: nonce
            });
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject(storedContext);
        });

        it('runs the next persistent refresh while the previous sign-in is pending', async () => {
            const sdk = await createRestoredPersistentChatSDK(storedContext, true);
            const timers = jest.mocked(setInterval).mock.calls;
            const tick = timers[timers.length - 1][0];
            heldValidation = '/getchattoken/';
            const pending = tick();
            await waitForRequests(heldValidation, 1);
            heldValidation = '';
            await sdk.authenticateChat('auth-B');
            await tick();
            const identities = requestsMatching('/getchattoken/').map(r => r.headers.authenticatedusertoken);
            tokenSessionId = 'session-stale';
            releaseHeldResponses();
            await pending;
            expect(identities).toEqual(['authenticatedUserToken', 'auth-B']);
            expect(sdk.OCClient.sessionId).toBe('session-new');
        });

        it('returns the persistent refresh result to a slower manual caller in the same session', async () => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            heldValidation = '/getchattoken/';
            const pending = sdk.getChatToken(false);
            await waitForRequests('/getchattoken/', 1);
            heldValidation = '';
            await timers[timers.length - 1][0]();
            const saved = await sdk.getCurrentLiveChatContext();
            expect(saved).toMatchObject({ sessionId: 'session-new', chatToken: { token: 'token-refreshed' } });
            tokenSessionId = 'session-stale';
            releaseHeldResponses();

            await expect(pending).resolves.toBe(saved.chatToken);
            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
                authorization: 'token-refreshed', 'oc-sessionid': 'session-new'
            });
        });

        it('ignores a queued persistent refresh after replacement but runs the new session timer', async () => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            const oldRefresh = timers[timers.length - 1][0];
            const next = { ...storedContext, sessionId: 'session-new', chatToken: { ...storedContext.chatToken, token: 'token-new' } };
            const restore = sdk.startChat({ liveChatContext: next });
            const oldTick = oldRefresh();
            await Promise.all([restore, oldTick]);
            expect(requestsMatching('/getchattoken/')).toHaveLength(0);
            await timers[timers.length - 1][0]();
            expect(requestsMatching('/getchattoken/')).toHaveLength(1);
            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({ authorization: 'token-refreshed', 'oc-sessionid': 'session-new' });
        });

        it.each(['empty 200', 'never', 'late success', 'late failure'])('keeps start and end independent of persistent refresh (%s)', async outcome => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            const refresh = timers[timers.length - 1][0];
            tokenBodyless = outcome === 'empty 200';
            heldValidation = '/getchattoken/';
            let finished = false;
            const tick = Promise.resolve(refresh()).then(() => { finished = true; });
            await waitForRequests('/getchattoken/', 1);
            void refresh();
            await new Promise(resolve => setTimeout(resolve, 0));
            const pendingRequests = requestsMatching('/getchattoken/').length;
            const originalKey = sdk.OCClient.sessionId;
            const originalNonce = sdk.OCClient.configuration.authCodeNonce;
            const completed: string[] = [];
            const next = { ...storedContext, sessionId: 'replacement', chatToken: { ...storedContext.chatToken, token: 'next' } };
            const end = sdk.endChat({ isSessionEnded: true }).then(() => completed.push('end'));
            const start = sdk.startChat({ liveChatContext: next }).then(() => completed.push('start'));
            await new Promise(resolve => setTimeout(resolve, 0));
            const beforeResponse = [...completed];
            expect(finished).toBe(false);
            expect(beforeResponse).toEqual(['end', 'start']);
            await Promise.all([end, start]);
            expect(pendingRequests).toBe(1);
            expect(originalKey).toBe('session-A');
            expect(originalNonce).not.toBe('nonce-new');
            sdk.OCClient.configuration.authCodeNonce = 'nonce-replacement';
            if (tokenBodyless) {
                releaseHeldResponses();
                await new Promise(resolve => setTimeout(resolve, 0));
            }
            if (outcome.startsWith('late')) {
                if (outcome === 'late failure') tokenStatus = 403;
                releaseHeldResponses();
                await tick;
            }
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject(next);
            expect(sdk.OCClient.sessionId).toBe('replacement');
            expect(sdk.OCClient.configuration.authCodeNonce).toBe('nonce-replacement');
            expect(sdk.refreshTokenTimer).not.toBeNull();
            heldValidation = '';
            tokenBodyless = false;
            tokenStatus = 200;
            await timers[timers.length - 1][0]();
            expect(lastRequestMatching('/getchattoken/').headers['oc-sessionid']).toBe('replacement');
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject({ sessionId: 'session-new', chatToken: { token: 'token-refreshed' } });
            if (outcome === 'never') expect(finished).toBe(false);
        });

        it.each([200, 202, 204])('renews the same chat after repeated bodyless HTTP %i responses', async status => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            if (status === 204) sdk.reconnectId = null;
            const timers = jest.mocked(setInterval).mock.calls;
            const refresh = timers[timers.length - 1][0];
            tokenStatus = status;
            tokenBodyless = true;
            // Let the adapter finish without waiting on an OCSDK promise that can stay pending.
            void refresh();
            await new Promise<void>(resolve => setImmediate(resolve));
            await refresh();
            expect(requestsMatching('/getchattoken/')).toHaveLength(2);
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject(storedContext);
            tokenStatus = 200;
            tokenBodyless = false;
            await refresh();
            expect(requestsMatching('/getchattoken/')).toHaveLength(3);
            expect(lastRequestMatching('/getchattoken/').headers).toMatchObject({
                'oc-sessionid': 'session-A', authenticatedusertoken: 'authenticatedUserToken'
            });
            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
                authorization: 'token-refreshed', 'oc-sessionid': 'session-new'
            });
        });

        it('stops the timer on unrelated errors even with a 200 status', async () => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            jest.spyOn(OCSDK.prototype, 'getChatToken').mockRejectedValueOnce(
                Object.assign(new Error('Unexpected error'), { response: { status: 200 } })
            );
            await timers[timers.length - 1][0]();
            expect(sdk.refreshTokenTimer).toBeNull();
        });

        it.each(['authenticated', 'signature', 'legacy'])('matches direct token dispatch and rotates only the owning client (%s)', async route => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            const client = sdk.OCClient;
            client.configuration.defaultRequestTimeout = 12345;
            client.configuration.useUnauthReconnectIdSigQueryParam = route === 'signature';
            client.ocUserAgent = ['test-agent'];
            client.liveChatVersion = route === 'legacy' ? 1 : 2;
            if (route === 'authenticated') sdk.botCSPId = 'bot-id';
            const expired = `test.${Buffer.from('{"exp":1}').toString('base64url')}.signature`;
            const prepare = () => {
                sdk.authenticatedUserToken = route === 'signature' ? null : expired;
                client.configuration.authCodeNonce = 'nonce-A';
                client.sessionId = 'session-A';
            };
            prepare();
            await sdk.getChatToken(false);
            const direct = lastRequestMatching('/getchattoken/');
            prepare();
            await timers[timers.length - 1][0]();
            expect(requestsMatching('/getchattoken/')).toEqual([direct, direct]);
            expect(direct.timeout).toBe(12345);
            expect(direct.headers).toMatchObject({
                'oc-sessionid': 'session-A', 'x-ms-client-request-id': 'request-A', 'ms-oc-user-agent': expect.stringContaining('test-agent')
            });
            if (route === 'signature') {
                expect(direct.url).toContain('sig=reconnect-1');
                expect(direct.headers.authenticatedusertoken).toBeUndefined();
            } else {
                expect(direct.url).toContain('/request-A/reconnect-1');
                expect(direct.headers).toMatchObject({ authenticatedusertoken: 'authenticatedUserToken', authcodenonce: 'nonce-A' });
                if (route === 'authenticated') expect(direct.url).toContain('Ms-Oc-Bot-Application-Id=bot-id');
            }
            expect(sdk.OCClient).toBe(client);
            expect(client.configuration.authCodeNonce).toBe('nonce-new');
            expect(client.sessionId).toBe('session-new');
            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({ authorization: 'token-refreshed', 'oc-sessionid': 'session-new' });
        });

        it.each([204, 401, 403, 404])('stops the owning timer after reconnect HTTP %i without publishing a token or key', async status => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            const refresh = timers[timers.length - 1][0];
            tokenStatus = status;
            tokenBodyless = status === 204;
            await refresh();
            await refresh();
            expect(requestsMatching('/getchattoken/')).toHaveLength(1);
            expect(lastRequestMatching('/getchattoken/').url).toContain('/request-A/reconnect-1');
            expect(sdk.refreshTokenTimer).toBeNull();
            expect(await sdk.getCurrentLiveChatContext()).toMatchObject(storedContext);
            expect(sdk.OCClient.sessionId).toBe('session-A');
        });

        it.each([true, false])('commits a pending refresh only if the restore fails (failed join: %s)', async fail => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            heldValidation = '/getchattoken/';
            const tick = timers[timers.length - 1][0]();
            await waitForRequests('/getchattoken/', 1);
            const replacement = { ...storedContext, sessionId: 'replacement', chatToken: { ...storedContext.chatToken, token: 'next' } };
            let releaseJoin!: () => void;
            const join = new Promise<void>(resolve => { releaseJoin = resolve; });
            const started = new Promise<void>(resolve => {
                sdk.ACSClient.joinConversation.mockImplementationOnce(async () => {
                    resolve();
                    await join;
                    if (fail) throw new Error('Join failed');
                });
            });
            const restore = sdk.startChat({ liveChatContext: replacement });
            await started;
            releaseHeldResponses();
            await new Promise(resolve => setTimeout(resolve, 0));
            const pending = await sdk.getCurrentLiveChatContext();
            const key = sdk.OCClient.sessionId;
            const nonce = sdk.OCClient.configuration.authCodeNonce;
            releaseJoin();
            if (fail) await expect(restore).rejects.toMatchObject({ message: 'MessagingClientConversationJoinFailure' });
            else await restore;
            await tick;
            expect(pending).toMatchObject(storedContext);
            expect(key).toBe('session-A');
            expect(nonce).not.toBe('nonce-new');
            await sdk.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers).toMatchObject({
                authorization: fail ? 'token-refreshed' : 'next', 'oc-sessionid': fail ? 'session-new' : 'replacement'
            });
        });

        it.each([200, 403])('ignores an older timer response after a same-session key rotation (%s)', async status => {
            const sdk = await createRestoredPersistentChatSDK(storedContext);
            const timers = jest.mocked(setInterval).mock.calls;
            heldValidation = '/getchattoken/';
            const tick = timers[timers.length - 1][0]();
            await waitForRequests('/getchattoken/', 1);
            sdk.OCClient.sessionId = 'rotated';
            sdk.OCClient.configuration.authCodeNonce = 'rotated-nonce';
            tokenStatus = status;
            releaseHeldResponses();
            await tick;
            expect(sdk.OCClient.sessionId).toBe('rotated');
            expect(sdk.OCClient.configuration.authCodeNonce).toBe('rotated-nonce');
            expect(sdk.refreshTokenTimer).not.toBeNull();
            heldValidation = '';
            tokenStatus = 200;
            await timers[timers.length - 1][0]();
            expect(lastRequestMatching('/getchattoken/').headers['oc-sessionid']).toBe('rotated');
            expect(sdk.OCClient.sessionId).toBe('session-new');
        });

        it('keeps the restored key for a transcript call after endChat', async () => {
            const chatSDK = await createRestoredPersistentChatSDK(storedContext);
            const liveChatContext = contextWithoutSessionId(chatSDK);

            await chatSDK.endChat();
            await chatSDK.getLiveChatTranscript({ liveChatContext });

            const transcript = lastRequestMatching('getchattranscripts');
            expect(transcript.url).toContain('/chat-A/request-A');
            expect(transcript.headers).toMatchObject({ authorization: 'token-A', 'oc-sessionid': 'session-A' });
        });

        it('restores no key when the stored context has none', async () => {
            const contextWithoutKey = { chatToken: storedContext.chatToken, requestId: storedContext.requestId };
            const chatSDK = await createRestoredPersistentChatSDK(contextWithoutKey);

            expect(chatSDK.sessionId).toBeNull();
            await chatSDK.getLiveChatTranscript();
            expect(lastRequestMatching('getchattranscripts').headers['oc-sessionid']).toBeUndefined();
        });

        // A stored context the signed-in user doesn't own (for example, saved for another user) must not
        // leave its key on the shared client for the next chat.
        it.each([true, false])('sends no stored key on the next startChat after the chat record is rejected (persistent: %s)', async (persistent) => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                getAuthToken: async () => 'authenticatedUserToken',
                persistentChat: { disable: false, tokenUpdateTime: 21600000 },
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;
            await chatSDK.initialize();
            chatSDK.isPersistentChat = persistent;
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await expect(chatSDK.startChat({ liveChatContext: storedContext })).rejects.toMatchObject({
                message: 'AuthenticatedChatConversationRetrievalFailure'
            });
            expect(lastRequestMatching('validateauthchatmaprecord').headers['oc-sessionid']).toBe(persistent ? undefined : 'session-A');
            expect(chatSDK.sessionId).not.toBe('session-A');
            expect(chatSDK.OCClient.sessionId).not.toBe('session-A');

            await chatSDK.startChat();
            expect(lastRequestMatching('/conversation').headers['oc-sessionid']).toBeUndefined();
        });
    });
});
