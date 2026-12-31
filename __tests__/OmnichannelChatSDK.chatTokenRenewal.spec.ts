/* eslint-disable @typescript-eslint/no-explicit-any */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const OmnichannelChatSDK = require('../src/OmnichannelChatSDK').default;

import { AMSClientLoadStates } from "../src/utils/AMSClientLoadStates";
import { AWTLogManager } from "../src/external/aria/webjs/AriaSDK";
import LiveChatVersion from "../src/core/LiveChatVersion";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import { AzureCommunicationTokenCredential } from "@azure/communication-common";
import { ChatTokenUnauthorizedRecoveryCredential, createChatTokenUnauthorizedRecoveryPolicy } from "../src/utils/chatTokenUnauthorizedRecovery";
import { createHttpHeaders, createPipelineRequest } from "@azure/core-rest-pipeline";
import FramedlessClient from "@microsoft/omnichannel-amsclient/lib/FramedlessClient";
import OCSDK from "@microsoft/ocsdk/lib/SDK";

describe('Omnichannel Chat SDK, chat token renewal', () => {
    AWTLogManager.initialize = jest.fn();

    const omnichannelConfig = {
        orgUrl: 'https://m-org.us.omnichannelengagementhub.com',
        orgId: 'org',
        widgetId: '[data-app-id]'
    };

    const chatId = '19:thread@thread.v2';

    const createJwt = (expiresInSeconds: number): string => {
        const encode = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
        return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds })}.signature`;
    };

    const initialToken = createJwt(300);

    beforeAll(() => {
        if (global.navigator) {
            (global as any).navigator = undefined;
        }

        if (global.window?.document) {
            (global as any).window.document = undefined;
        }
    });

    afterEach(() => jest.restoreAllMocks());

    const startChat = async (options: { chatSDKConfig?: any, renewalEnabled?: any, renewChatToken?: any, authenticatedUserToken?: string, reconnectId?: string, initialToken?: string, attachments?: boolean } = {}) => {
        const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
            useCreateConversation: {
                disable: true,
            },
            ...options.chatSDKConfig
        });
        chatSDK.getChatConfig = jest.fn();
        chatSDK["isAMSClientAllowed"] = !!options.attachments;

        await chatSDK.initialize();
        if (options.attachments) chatSDK.AMSClient.initialize = jest.fn().mockResolvedValue(undefined);

        chatSDK["liveChatConfig"] = options.renewalEnabled === undefined ? {} : {
            LcwFcbConfiguration: {
                lcwChatTokenRenewalEnabled: options.renewalEnabled
            }
        };

        if (options.renewChatToken) {
            jest.spyOn(OCSDK.prototype, 'renewChatToken').mockImplementation(options.renewChatToken);
        } else if ('renewChatToken' in options) {
            chatSDK.OCClient.renewChatToken = undefined;
        }

        if (options.authenticatedUserToken) {
            chatSDK["authenticatedUserToken"] = options.authenticatedUserToken;
        }

        jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue({
            ChatId: chatId,
            Token: options.initialToken ?? initialToken,
            RegionGtms: '{}',
            ExpiresIn: '300',
            VisitorId: 'visitorId',
            ACSEndpoint: 'acsEndpoint'
        });
        jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(undefined);
        jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(undefined);
        jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue({});
        jest.spyOn(chatSDK.scenarioMarker, 'startScenario');
        jest.spyOn(chatSDK.scenarioMarker, 'completeScenario');
        jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

        if (options.reconnectId) {
            chatSDK["isChatReconnect"] = true;
        }

        await chatSDK.startChat(options.reconnectId ? { reconnectId: options.reconnectId } : {});

        const tokenRefresher = (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].tokenRefresher;
        return { chatSDK, tokenRefresher };
    };

    describe('does not change the existing behavior', () => {
        it.each([
            ['the chat config has no flag', undefined],
            ['the flag is false', 'false'],
            ['the flag is not a boolean', 'yes']
        ])('when %s', async (_, renewalEnabled) => {
            const renewChatToken = jest.fn();
            const { tokenRefresher } = await startChat({ renewalEnabled, renewChatToken });

            expect(tokenRefresher).toBeUndefined();
            expect(renewChatToken).not.toHaveBeenCalled();
        });

        it('when the installed OCSDK does not support renewing the chat token', async () => {
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: undefined });

            expect(chatSDK.OCClient.renewChatToken).toBeUndefined();
            expect(tokenRefresher).toBeUndefined();
        });

        it('when renewal is disabled in the SDK config', async () => {
            const renewChatToken = jest.fn();
            const { tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, chatSDKConfig: { chatTokenRenewal: { disable: true } } });

            expect(tokenRefresher).toBeUndefined();
        });

        it('when the chat is not LiveChat V2', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["liveChatConfig"] = { LcwFcbConfiguration: { lcwChatTokenRenewalEnabled: 'true' } };
            chatSDK.OCClient = { renewChatToken: jest.fn() };
            chatSDK["chatToken"] = { chatId, token: initialToken };

            expect(chatSDK["createChatTokenRefresher"](initialToken)).toBeUndefined();
        });
    });

    describe('when enabled', () => {
        it.each([
            ['the string "true"', 'true'],
            ['the string "True"', 'True'],
            ['a boolean', true]
        ])('passes a refresher to ACS when the flag is %s', async (_, renewalEnabled) => {
            const { tokenRefresher } = await startChat({ renewalEnabled, renewChatToken: jest.fn() });

            expect(typeof tokenRefresher).toBe('function');
        });

        it('renews the token of the current chat and updates the chat token', async () => {
            const renewedToken = createJwt(86400);
            const voiceVideoCallToken = { Token: renewedToken };
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken, ExpiresIn: '86400', VoiceVideoCallToken: voiceVideoCallToken });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });

            await expect(tokenRefresher()).resolves.toBe(renewedToken);

            expect(renewChatToken).toHaveBeenCalledWith(chatSDK.requestId, {});
            const chatToken = await chatSDK.getChatToken();
            expect(chatToken.token).toBe(renewedToken);
            expect(chatToken.expiresIn).toBe('86400');
            expect(chatToken.voiceVideoCallToken).toBe(voiceVideoCallToken);
            expect(chatToken.chatId).toBe(chatId);
            expect(chatToken.visitorId).toBe('visitorId');
            expect(chatToken.acsEndpoint).toBe('acsEndpoint');
            await expect(chatSDK.getCallingToken()).resolves.toBe(renewedToken);
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, { RequestId: chatSDK.requestId, ChatId: chatId });
        });

        it.each(['success', 'failure', 'provider'])('discards a late renewal after a new sign-in and permits the next renewal (%s)', async outcome => {
            const signedInToken = createJwt(7200);
            const renewedToken = createJwt(10800);
            let release!: () => void;
            const pending = new Promise<void>(resolve => { release = resolve; });
            let started!: () => void;
            const dispatched = new Promise<void>(resolve => { started = resolve; });
            const renewChatToken = jest.fn(async (_id, { authenticatedUserToken }) => {
                if (authenticatedUserToken === 'auth-B') return { ChatId: chatId, Token: renewedToken };
                started();
                await pending;
                if (outcome === 'failure') throw Object.assign(new Error('Not found'), { response: { status: 404 } });
                return { ChatId: chatId, Token: createJwt(86400) };
            });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', authenticatedUserToken: 'auth-A', renewChatToken, attachments: true });
            if (outcome === 'provider') {
                chatSDK.chatSDKConfig.getAuthToken = jest.fn().mockImplementationOnce(async () => {
                    started();
                    await pending;
                    return 'auth-A';
                }).mockResolvedValue('auth-B');
            }
            const listener = jest.fn();
            chatSDK.onChatTokenRenewed(listener);
            chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(undefined);
            chatSDK.OCClient.getChatToken.mockResolvedValue({ ChatId: chatId, Token: signedInToken, RegionGtms: '{}' });
            const late = tokenRefresher();
            await dispatched;
            await chatSDK.authenticateChat('auth-B', { refreshChatToken: true });
            expect((await chatSDK.getChatToken()).token).toBe(signedInToken);
            const download = chatSDK.joinedDownloadToken;
            expect(download.credential.token).toBe(signedInToken);
            expect(chatSDK.AMSClient.initialize).toHaveBeenLastCalledWith({ chatToken: expect.objectContaining({ token: signedInToken }) });
            chatSDK.AMSClient.initialize.mockClear();
            release();
            await expect(late).resolves.toBe(signedInToken);
            expect((await chatSDK.getChatToken()).token).toBe(signedInToken);
            expect(chatSDK.joinedDownloadToken).toBe(download);
            expect(chatSDK.AMSClient.initialize).not.toHaveBeenCalled();
            expect(listener).not.toHaveBeenCalled();
            expect(renewChatToken).toHaveBeenCalledTimes(outcome === 'provider' ? 0 : 1);
            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            expect(renewChatToken).toHaveBeenLastCalledWith(chatSDK.requestId, { authenticatedUserToken: 'auth-B' });
            expect((await chatSDK.getChatToken()).token).toBe(renewedToken);
            expect(chatSDK.joinedDownloadToken.credential.token).toBe(renewedToken);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledWith({ chatToken: expect.objectContaining({ token: renewedToken }) });
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it('renews a reconnected chat by its reconnect id', async () => {
        const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: createJwt(86400) });
        const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, reconnectId: 'reconnectId', chatSDKConfig: { chatReconnect: { disable: false } } });

        await tokenRefresher();

        expect(renewChatToken).toHaveBeenCalledWith('reconnectId', {});
        expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, { RequestId: chatSDK.requestId, ChatId: chatId });
    });

    it('keeps the existing voice and video token when the response has none', async () => {
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: createJwt(86400), ExpiresIn: '86400' });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });
            chatSDK["chatToken"].voiceVideoCallToken = { Token: 'existing' };

            await tokenRefresher();

            expect((await chatSDK.getChatToken()).voiceVideoCallToken).toEqual({ Token: 'existing' });
        });

        it('uses a fresh token from the auth token provider for authenticated chats', async () => {
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: createJwt(86400) });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, authenticatedUserToken: 'startToken' });
            chatSDK.chatSDKConfig.getAuthToken = jest.fn().mockResolvedValue('freshToken');

            await tokenRefresher();

            expect(renewChatToken).toHaveBeenCalledWith(chatSDK.requestId, { authenticatedUserToken: 'freshToken' });
            expect(chatSDK["authenticatedUserToken"]).toBe('startToken');
        });

        it.each([
            ['throws', () => Promise.reject(new Error('auth'))],
            ['returns no token', () => Promise.resolve(null)]
        ])('uses the token the chat was authenticated with when the auth token provider %s', async (_, getAuthToken) => {
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: createJwt(86400) });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, authenticatedUserToken: 'startToken' });
            chatSDK.chatSDKConfig.getAuthToken = jest.fn(getAuthToken);

            await tokenRefresher();

            expect(renewChatToken).toHaveBeenCalledWith(chatSDK.requestId, { authenticatedUserToken: 'startToken' });
        });

        describe('after an HTTP error', () => {
            const httpError = (status: number) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } });
            const cooldownInMs = 60 * 1000;
            let currentTime: number;

            beforeEach(() => {
                currentTime = Date.now();
                jest.spyOn(Date, 'now').mockImplementation(() => currentTime);
            });

            afterEach(() => {
                jest.restoreAllMocks();
            });

            it.each([400, 401, 403])('retries an authenticated renewal after HTTP %d once the cooldown passes', async (status) => {
                const renewedToken = createJwt(86400);
                const renewChatToken = jest.fn()
                    .mockRejectedValueOnce(httpError(status))
                    .mockResolvedValueOnce({ ChatId: chatId, Token: renewedToken, ExpiresIn: '86400' });
                const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, authenticatedUserToken: 'startToken' });

                await expect(tokenRefresher()).resolves.toBe(initialToken);
                currentTime += cooldownInMs;
                await expect(tokenRefresher()).resolves.toBe(renewedToken);

                expect(renewChatToken).toHaveBeenCalledTimes(2);
                expect((await chatSDK.getChatToken()).token).toBe(renewedToken);
            });

            it.each([404, 405])('stops renewing an authenticated chat after HTTP %d', async (status) => {
                const renewChatToken = jest.fn().mockRejectedValue(httpError(status));
                const { tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, authenticatedUserToken: 'startToken' });

                await expect(tokenRefresher()).resolves.toBe(initialToken);
                currentTime += cooldownInMs;
                await expect(tokenRefresher()).resolves.toBe(initialToken);

                expect(renewChatToken).toHaveBeenCalledTimes(1);
            });

            it.each([400, 401, 403, 404, 405])('stops renewing an anonymous chat after HTTP %d', async (status) => {
                const renewChatToken = jest.fn().mockRejectedValue(httpError(status));
                const { tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });

                await expect(tokenRefresher()).resolves.toBe(initialToken);
                currentTime += cooldownInMs;
                await expect(tokenRefresher()).resolves.toBe(initialToken);

                expect(renewChatToken).toHaveBeenCalledTimes(1);
            });
        });

        it.each([
            ['the API is not deployed', Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } })],
            ['the API fails', Object.assign(new Error('Request failed with status code 500'), { response: { status: 500 } })],
            ['the request times out', new Error('Request Timed Out')]
        ])('falls back to the current token when %s', async (_, error) => {
            const renewChatToken = jest.fn().mockRejectedValue(error);
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });

            await expect(tokenRefresher()).resolves.toBe(initialToken);

            expect((await chatSDK.getChatToken()).token).toBe(initialToken);
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, expect.objectContaining({ RequestId: chatSDK.requestId, ChatId: chatId }));
        });

        it('does not call the API after the chat ended', async () => {
            const renewChatToken = jest.fn();
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });
            chatSDK.requestId = 'newRequestId';
            chatSDK["chatToken"] = {};

            await expect(tokenRefresher()).resolves.toBe(initialToken);

            expect(renewChatToken).not.toHaveBeenCalled();
        });

        it('does not call the API while the chat is ending', async () => {
            const renewChatToken = jest.fn();
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });
            chatSDK["isEndingChat"] = true;

            await expect(tokenRefresher()).resolves.toBe(initialToken);

            expect(renewChatToken).not.toHaveBeenCalled();
        });

        it('does not update a new chat with the token renewed for the previous chat', async () => {
            let chatSDKRef: any;
            const renewChatToken = jest.fn().mockImplementation(async () => {
                chatSDKRef.requestId = 'newRequestId';
                chatSDKRef["chatToken"] = { chatId: 'newChat', token: 'newChatToken' };
                return { ChatId: chatId, Token: createJwt(86400) };
            });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });
            chatSDKRef = chatSDK;

            await expect(tokenRefresher()).resolves.toBe(initialToken);

            expect(chatSDK["chatToken"]).toEqual({ chatId: 'newChat', token: 'newChatToken' });
        });
    });

    describe('renewal subscriptions', () => {
        it('notifies without a payload after updating the current context and preserves session fields', async () => {
            const renewedToken = createJwt(86400);
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken }) });
            const before = await chatSDK.getCurrentLiveChatContext();
            let context: any;
            const listener = jest.fn(async () => { context = await chatSDK.getCurrentLiveChatContext(); });
            chatSDK.onChatTokenRenewed(listener);

            await expect(tokenRefresher()).resolves.toBe(renewedToken);

            expect(listener).toHaveBeenCalledWith();
            expect(context).toEqual({ ...before, chatToken: { ...before.chatToken, token: renewedToken } });
        });

        it('returns an idempotent unsubscribe and keeps other subscribers registered', async () => {
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockResolvedValue({ ChatId: chatId, Token: createJwt(86400) }) });
            const removed = jest.fn();
            const remaining = jest.fn();
            const unsubscribe = chatSDK.onChatTokenRenewed(removed);
            chatSDK.onChatTokenRenewed(remaining);
            unsubscribe();
            unsubscribe();
            await tokenRefresher();
            expect(removed).not.toHaveBeenCalled();
            expect(remaining).toHaveBeenCalledTimes(1);
        });

        it('keeps duplicate registrations independent and isolates telemetry failures', async () => {
            const renewedToken = createJwt(86400);
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken }) });
            const listener = jest.fn();
            const unsubscribe = chatSDK.onChatTokenRenewed(listener);
            chatSDK.onChatTokenRenewed(listener);
            unsubscribe();
            chatSDK.onChatTokenRenewed(() => { throw new Error('private-listener-error'); });
            chatSDK.onChatTokenRenewed(async () => { throw new Error('private-listener-error'); });
            chatSDK.scenarioMarker.failScenario.mockImplementation(() => { throw new Error('telemetry'); });

            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(listener).toHaveBeenCalledTimes(1);
            expect((await chatSDK.getChatToken()).token).toBe(renewedToken);
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, expect.anything());
        });

        it('isolates throwing and rejecting subscribers and logs only sanitized categories separately', async () => {
            const renewedToken = createJwt(86400);
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken }) });
            const secret = 'subscriber-private-error';
            const remaining = jest.fn();
            chatSDK.onChatTokenRenewed(() => { throw new Error(secret); });
            chatSDK.onChatTokenRenewed(async () => { throw new Error(secret); });
            chatSDK.onChatTokenRenewed(remaining);

            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            await new Promise(resolve => setTimeout(resolve, 0));

            expect(remaining).toHaveBeenCalledTimes(1);
            expect((await chatSDK.getCurrentLiveChatContext()).chatToken.token).toBe(renewedToken);
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, expect.anything());
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith('ChatTokenRenewedListener', expect.objectContaining({ ExceptionDetails: JSON.stringify({ response: 'ListenerThrew' }) }));
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith('ChatTokenRenewedListener', expect.objectContaining({ ExceptionDetails: JSON.stringify({ response: 'ListenerRejected' }) }));
            expect(JSON.stringify(chatSDK.scenarioMarker.failScenario.mock.calls)).not.toContain(secret);
            expect(JSON.stringify(chatSDK.scenarioMarker.failScenario.mock.calls)).not.toContain(renewedToken);
            expect(chatSDK.scenarioMarker.failScenario).not.toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, expect.anything());
        });

        it.each(['ending', 'ended', 'replaced'])('suppresses an in-flight completion when the chat is %s', async state => {
            let complete: (value: any) => void = () => undefined;
            const pending = new Promise(resolve => { complete = resolve; });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockReturnValue(pending) });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewed(listener);
            const renewal = tokenRefresher();
            await Promise.resolve();
            if (state === 'ending') {
                chatSDK['isEndingChat'] = true;
            } else {
                chatSDK.requestId = 'replacement-request';
                chatSDK['chatToken'] = state === 'ended' ? {} : { chatId: 'replacement-chat', token: 'replacement-token' };
            }
            const expected = { ...chatSDK['chatToken'] };
            complete({ ChatId: chatId, Token: createJwt(86400) });
            await expect(renewal).resolves.toBe(initialToken);
            expect(chatSDK['chatToken']).toEqual(expected);
            expect(listener).not.toHaveBeenCalled();
        });

        it('does not notify after a failed or unusable renewal', async () => {
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockResolvedValue({ ChatId: chatId, Token: 'invalid' }) });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewed(listener);
            await expect(tokenRefresher()).resolves.toBe(initialToken);
            expect(listener).not.toHaveBeenCalled();
        });
    });

    describe('attachment client', () => {
        const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

        const startChatWithAttachments = async (renewChatToken: jest.Mock, initialize: jest.Mock, loadState = AMSClientLoadStates.LOADED) => {
            const result = await startChat({ renewalEnabled: 'true', renewChatToken });
            result.chatSDK["isAMSClientAllowed"] = true;
            result.chatSDK["AMSClientLoadCurrentState"] = loadState;
            result.chatSDK["AMSClient"] = { initialize };
            return result;
        };

        it('gets the renewed token', async () => {
            const renewedToken = createJwt(86400);
            const initialize = jest.fn().mockResolvedValue(undefined);
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const { chatSDK, tokenRefresher } = await startChatWithAttachments(renewChatToken, initialize);

            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            await flushPromises();

            expect(initialize).toHaveBeenCalledTimes(1);
            expect(initialize.mock.calls[0][0].chatToken).toBe(chatSDK["chatToken"]);
            expect(initialize.mock.calls[0][0].chatToken).toEqual(expect.objectContaining({ chatId, token: renewedToken, visitorId: 'visitorId', acsEndpoint: 'acsEndpoint' }));
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.RefreshAttachmentClientToken, { RequestId: chatSDK.requestId, ChatId: chatId });
        });

        it('applies a renewal during recovery before publishing the attachment client', async () => {
            const renewedToken = createJwt(86400);
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken });
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["AMSClientLoadCurrentState"] = AMSClientLoadStates.ERROR;
            const publicationStates: AMSClientLoadStates[] = [];
            const initialize = jest.spyOn(FramedlessClient.prototype, 'initialize')
                .mockImplementation(async ({ chatToken }) => {
                    publicationStates.push(chatSDK["AMSClientLoadCurrentState"]);
                    if (chatToken.token === initialToken) await tokenRefresher();
                });
            try {
                const client = await chatSDK["getAMSClient"]();
                expect(chatSDK["chatToken"].token).toBe(renewedToken);
                expect(initialize.mock.calls[0][0].chatToken.token).toBe(initialToken);
                expect(initialize).toHaveBeenLastCalledWith({ chatToken: chatSDK["chatToken"] });
                expect(publicationStates).toEqual([AMSClientLoadStates.RECOVERING, AMSClientLoadStates.RECOVERING]);
                expect(client).toBeInstanceOf(FramedlessClient);
                expect(client).toBe(chatSDK.AMSClient);
            } finally {
                initialize.mockRestore();
            }
        });

        it('is not changed when renewal fails', async () => {
            const initialize = jest.fn();
            const renewChatToken = jest.fn().mockRejectedValue(Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } }));
            const { chatSDK, tokenRefresher } = await startChatWithAttachments(renewChatToken, initialize);

            await expect(tokenRefresher()).resolves.toBe(initialToken);
            await flushPromises();

            expect(initialize).not.toHaveBeenCalled();
            expect(chatSDK.scenarioMarker.startScenario).not.toHaveBeenCalledWith(TelemetryEvent.RefreshAttachmentClientToken, expect.anything());
        });

        it.each([
            ['attachments are not allowed', (chatSDK: any) => { chatSDK["isAMSClientAllowed"] = false; }],
            ['the attachment client is not loaded', (chatSDK: any) => { chatSDK["AMSClientLoadCurrentState"] = AMSClientLoadStates.LOADING; }],
            ['there is no attachment client', (chatSDK: any) => { chatSDK["AMSClient"] = null; }]
        ])('is not changed when %s', async (_, arrange) => {
            const renewedToken = createJwt(86400);
            const initialize = jest.fn();
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const { chatSDK, tokenRefresher } = await startChatWithAttachments(renewChatToken, initialize);
            arrange(chatSDK);

            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            await flushPromises();

            expect(initialize).not.toHaveBeenCalled();
        });

        it.each([
            ['rejects', jest.fn().mockRejectedValue(new Error('ams'))],
            ['throws', jest.fn().mockImplementation(() => { throw new Error('ams'); })]
        ])('does not affect renewal when it %s', async (_, initialize) => {
            const renewedToken = createJwt(86400);
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const { chatSDK, tokenRefresher } = await startChatWithAttachments(renewChatToken, initialize);

            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            await flushPromises();

            expect((await chatSDK.getChatToken()).token).toBe(renewedToken);
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.RenewChatToken, expect.anything());
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(TelemetryEvent.RefreshAttachmentClientToken, expect.objectContaining({ RequestId: chatSDK.requestId, ChatId: chatId }));
        });
    });

    describe('recovery from 401 with an unexpired token', () => {
        const getUnauthorizedRecovery = (chatSDK: any) => (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].unauthorizedRecovery;

        it('does not replay an ACS request rejected after an explicit sign-in', async () => {
            const { chatSDK } = await startChat({ renewalEnabled: 'true', authenticatedUserToken: 'auth-A', renewChatToken: jest.fn() });
            chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(undefined);
            chatSDK.OCClient.getChatToken.mockResolvedValue({ ChatId: chatId, Token: createJwt(7200), RegionGtms: '{}' });
            const { policy } = createChatTokenUnauthorizedRecoveryPolicy(getUnauthorizedRecovery(chatSDK));
            const request = createPipelineRequest({ url: 'https://acs.test', headers: createHttpHeaders({ authorization: `Bearer ${initialToken}` }), body: '{}' });
            const next = jest.fn(async () => {
                await chatSDK.authenticateChat('auth-B', { refreshChatToken: true });
                return { request, status: 401, headers: createHttpHeaders() };
            });
            await expect(policy.sendRequest(request, next)).resolves.toMatchObject({ status: 401 });
            expect(next).toHaveBeenCalledTimes(1);
        });

        it('lets B recover from a 401 while A still has a pending renewal', async () => {
            const warnings = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
            const nextToken = createJwt(7200);
            let release!: () => void;
            const wait = new Promise<void>(resolve => { release = resolve; });
            const renewChatToken = jest.fn(async (_id, { authenticatedUserToken }) => {
                if (authenticatedUserToken === 'auth-B') return { ChatId: chatId, Token: nextToken };
                await wait;
                return { ChatId: chatId, Token: createJwt(86400) };
            });
            const { chatSDK } = await startChat({ renewalEnabled: 'true', authenticatedUserToken: 'auth-A', renewChatToken });
            chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(undefined);
            const recovery = getUnauthorizedRecovery(chatSDK);
            const first = recovery.recover(initialToken, 'ChatRequest');
            await new Promise(resolve => setTimeout(resolve, 0));
            await chatSDK.authenticateChat('auth-B');
            const second = recovery.recover(initialToken, 'ChatRequest');
            await new Promise(resolve => setTimeout(resolve, 0));
            const calls = renewChatToken.mock.calls.map(([, params]) => params.authenticatedUserToken);
            release();
            await expect(first).resolves.toBeUndefined();
            await expect(second).resolves.toBe(nextToken);
            expect(calls).toEqual(['auth-A', 'auth-B']);
            expect(recovery.selectToken(initialToken)).toBe(nextToken);
            recovery.reportTokenResult(nextToken, true);
            expect(warnings).not.toHaveBeenCalledWith(expect.stringMatching(/(RenewChatToken|ChatTokenUnauthorizedRecovery).*has not started/));
        });

        it.each([
            ['renewal is not enabled', { renewalEnabled: 'false', renewChatToken: jest.fn() }],
            ['the installed OCSDK does not support renewing the chat token', { renewalEnabled: 'true', renewChatToken: undefined }],
            ['renewal is disabled in the SDK config', { renewalEnabled: 'true', renewChatToken: jest.fn(), chatSDKConfig: { chatTokenRenewal: { disable: true } } }],
            ['recovery is disabled in the SDK config', { renewalEnabled: 'true', renewChatToken: jest.fn(), chatSDKConfig: { chatTokenRenewal: { disableUnauthorizedRecovery: true } } }]
        ])('is not enabled when %s', async (_, options) => {
            const { chatSDK } = await startChat(options);

            expect(getUnauthorizedRecovery(chatSDK)).toBeUndefined();
            expect(chatSDK["chatTokenUnauthorizedRecovery"]).toBeNull();
        });

        it('renews the token of the current chat after a 401', async () => {
            const renewedToken = createJwt(86400);
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const { chatSDK } = await startChat({ renewalEnabled: 'true', renewChatToken });
            const recovery = getUnauthorizedRecovery(chatSDK);

            await expect(recovery.recover(initialToken, 'ChatRequest')).resolves.toBe(renewedToken);

            expect(renewChatToken).toHaveBeenCalledTimes(1);
            expect((await chatSDK.getChatToken()).token).toBe(renewedToken);
            expect(chatSDK.scenarioMarker.startScenario).toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, { RequestId: chatSDK.requestId, ChatId: chatId });
            expect(chatSDK.scenarioMarker.completeScenario).not.toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, expect.anything());

            recovery.reportTokenResult(renewedToken, true);
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, { RequestId: chatSDK.requestId, ChatId: chatId });
        });

        it('reports a failure when ACS rejects the renewed token', async () => {
            const renewedToken = createJwt(86400);
            const renewChatToken = jest.fn().mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const { chatSDK } = await startChat({ renewalEnabled: 'true', renewChatToken });
            const recovery = getUnauthorizedRecovery(chatSDK);

            await recovery.recover(initialToken, 'ChatRequest');
            recovery.reportTokenResult(renewedToken, false);

            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, {
                RequestId: chatSDK.requestId,
                ChatId: chatId,
                ExceptionDetails: JSON.stringify({ response: 'RenewedTokenRejected', source: 'ChatRequest' })
            });
            expect(chatSDK.scenarioMarker.completeScenario).not.toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, expect.anything());
        });

        it('reports a failure when no new token is available', async () => {
            const renewChatToken = jest.fn().mockRejectedValue(Object.assign(new Error('Request failed with status code 500'), { response: { status: 500 } }));
            const { chatSDK } = await startChat({ renewalEnabled: 'true', renewChatToken });

            await expect(getUnauthorizedRecovery(chatSDK).recover(initialToken, 'ChatRequest')).resolves.toBeUndefined();

            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, {
                RequestId: chatSDK.requestId,
                ChatId: chatId,
                ExceptionDetails: JSON.stringify({ response: 'NoNewToken', source: 'ChatRequest' })
            });
        });
    });

    describe('when renewal stops', () => {
        const httpError = (status: number) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } });
        const maxCooldownInMs = 10 * 60 * 1000;
        let currentTime: number;

        beforeEach(() => {
            currentTime = Date.now();
            jest.spyOn(Date, 'now').mockImplementation(() => currentTime);
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        it('recovers from an ACS 401 after renewal reaches its failure limit and the API recovers', async () => {
            const token = createJwt(10800);
            const renewChatToken = jest.fn().mockRejectedValue(httpError(503));
            const { chatSDK, tokenRefresher } = await startChat({
                renewalEnabled: 'true', renewChatToken, initialToken: token
            });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);

            for (let i = 0; i < 8; i++) {
                await expect(tokenRefresher()).resolves.toBe(token);
                currentTime += 60000;
            }
            expect(renewChatToken).toHaveBeenCalledTimes(8);
            expect(listener).toHaveBeenCalledWith({ reason: 'MaxFailures' });

            const renewedToken = createJwt(86400);
            renewChatToken.mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const recovery = (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].unauthorizedRecovery;

            await expect(recovery.recover(token, 'ChatRequest')).resolves.toBe(renewedToken);
            recovery.reportTokenResult(renewedToken, true);
            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            expect(renewChatToken).toHaveBeenCalledTimes(10);
        });

        it('resumes recovery and renewal after authenticated rejections when the host token changes', async () => {
            const token = createJwt(10800);
            const provider = jest.fn().mockResolvedValue('rejected-host-token');
            const renewChatToken = jest.fn().mockRejectedValue(httpError(401));
            const { chatSDK, tokenRefresher } = await startChat({
                renewalEnabled: 'true', renewChatToken, initialToken: token,
                authenticatedUserToken: 'rejected-host-token',
                chatSDKConfig: { getAuthToken: provider }
            });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);

            for (let i = 0; i < 3; i++) {
                await expect(tokenRefresher()).resolves.toBe(token);
                currentTime += 60000;
            }
            expect(listener).toHaveBeenCalledWith({ reason: 'AuthRejected' });
            const renewedToken = createJwt(86400);
            provider.mockResolvedValue('refreshed-host-token');
            renewChatToken.mockResolvedValue({ ChatId: chatId, Token: renewedToken });
            const recovery = (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].unauthorizedRecovery;

            await expect(recovery.recover(token, 'ChatRequest')).resolves.toBe(renewedToken);
            expect(renewChatToken).toHaveBeenLastCalledWith(
                chatSDK.requestId, { authenticatedUserToken: 'refreshed-host-token' });
            recovery.reportTokenResult(renewedToken, true);
            await expect(tokenRefresher()).resolves.toBe(renewedToken);
            expect(renewChatToken).toHaveBeenCalledTimes(5);
        });

        it('allows at most 3 unsuccessful explicit recovery attempts after the ordinary failure cap', async () => {
            const token = createJwt(10800);
            const renewChatToken = jest.fn().mockRejectedValue(httpError(503));
            const { chatSDK, tokenRefresher } = await startChat({
                renewalEnabled: 'true', renewChatToken, initialToken: token
            });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);
            for (let i = 0; i < 8; i++) {
                await tokenRefresher();
                currentTime += 60000;
            }
            const recovery = (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].unauthorizedRecovery;
            for (let i = 0; i < 5; i++) {
                await expect(recovery.recover(token, 'ChatRequest')).resolves.toBeUndefined();
                currentTime += 60000;
            }
            await tokenRefresher();

            expect(renewChatToken).toHaveBeenCalledTimes(11);
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it('recovers actual expired-token access after authenticated proactive renewal stops and the host token refreshes', async () => {
            const startedAt = currentTime;
            const token = createJwt(1200);
            const provider = jest.fn().mockResolvedValue('rejected-host-token');
            const renewChatToken = jest.fn().mockRejectedValue(httpError(401));
            const { chatSDK, tokenRefresher } = await startChat({
                renewalEnabled: 'true', renewChatToken, initialToken: token,
                authenticatedUserToken: 'rejected-host-token',
                chatSDKConfig: { getAuthToken: provider }
            });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);
            const recovery = (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].unauthorizedRecovery;
            const credential = new ChatTokenUnauthorizedRecoveryCredential(
                new AzureCommunicationTokenCredential({
                    token, tokenRefresher, refreshProactively: false
                }),
                recovery
            );
            try {
                for (const elapsed of [600000, 900000, 1050000]) {
                    currentTime = startedAt + elapsed;
                    await tokenRefresher();
                }
                expect(listener).toHaveBeenCalledWith({ reason: 'AuthRejected' });
                expect(renewChatToken).toHaveBeenCalledTimes(3);
                currentTime = startedAt + 1260000;
                const renewedToken = createJwt(86400);
                provider.mockResolvedValue('refreshed-host-token');
                renewChatToken.mockResolvedValue({ ChatId: chatId, Token: renewedToken });

                await expect(credential.getToken()).resolves.toEqual({
                    token: renewedToken,
                    expiresOnTimestamp: Math.floor(currentTime / 1000) * 1000 + 86400000
                });
                expect(renewChatToken).toHaveBeenLastCalledWith(
                    chatSDK.requestId, { authenticatedUserToken: 'refreshed-host-token' });
                expect(renewChatToken).toHaveBeenCalledTimes(4);
                expect(listener).toHaveBeenCalledTimes(1);
            } finally {
                credential.dispose();
            }
        });

        it('notifies subscribers once with only the reason and records telemetry without the token', async () => {
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockRejectedValue(httpError(404)) });
            jest.spyOn(chatSDK.scenarioMarker, 'singleRecord');
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);

            await expect(tokenRefresher()).resolves.toBe(initialToken);
            currentTime += 24 * 60 * 60 * 1000;
            await expect(tokenRefresher()).resolves.toBe(initialToken);

            expect(listener).toHaveBeenCalledTimes(1);
            expect(listener).toHaveBeenCalledWith({ reason: 'NonRetriableStatus' });
            expect(chatSDK.scenarioMarker.singleRecord).toHaveBeenCalledWith('ChatTokenRenewalStopped', {
                RequestId: chatSDK.requestId,
                ChatId: chatId,
                CustomProperties: JSON.stringify({ reason: 'NonRetriableStatus', failures: 1, lastFailure: 'HttpStatus404' })
            });
            expect(JSON.stringify(chatSDK.scenarioMarker.singleRecord.mock.calls)).not.toContain(initialToken);
        });

        it('stops ordinary authenticated renewal after 3 rejections while permitting bounded 401 recovery', async () => {
            const renewChatToken = jest.fn().mockRejectedValue(httpError(401));
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, authenticatedUserToken: 'startToken' });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);

            for (let i = 0; i < 5; i++) {
                await expect(tokenRefresher()).resolves.toBe(initialToken);
                currentTime += maxCooldownInMs;
            }
            const recovery = (chatSDK.ACSClient.initialize as jest.Mock).mock.calls[0][0].unauthorizedRecovery;
            await expect(recovery.recover(initialToken, 'ChatRequest')).resolves.toBeUndefined();

            expect(renewChatToken).toHaveBeenCalledTimes(4);
            expect(listener).toHaveBeenCalledWith({ reason: 'AuthRejected' });
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(TelemetryEvent.ChatTokenUnauthorizedRecovery, expect.objectContaining({
                ExceptionDetails: JSON.stringify({ response: 'NoNewToken', source: 'ChatRequest' })
            }));
        });

        it('applies the limits from the SDK config', async () => {
            const renewChatToken = jest.fn().mockRejectedValue(httpError(500));
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken, chatSDKConfig: { chatTokenRenewal: { maxConsecutiveFailures: 3, maxRetryCooldownInMs: 90000 } } });
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);

            await tokenRefresher();
            currentTime += 60000;
            await tokenRefresher();
            currentTime += 90000;
            await tokenRefresher();
            currentTime += maxCooldownInMs;
            await tokenRefresher();

            expect(renewChatToken).toHaveBeenCalledTimes(3);
            expect(listener).toHaveBeenCalledWith({ reason: 'MaxFailures' });
        });

        it.each(['ending', 'ended', 'replaced'])('does not notify when the chat is %s', async state => {
            let fail: (error: unknown) => void = () => undefined;
            const pending = new Promise((_, reject) => { fail = reject; });
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockReturnValue(pending) });
            jest.spyOn(chatSDK.scenarioMarker, 'singleRecord');
            const listener = jest.fn();
            chatSDK.onChatTokenRenewalStopped(listener);
            const renewal = tokenRefresher();
            await Promise.resolve();
            if (state === 'ending') {
                chatSDK['isEndingChat'] = true;
            } else {
                chatSDK.requestId = 'replacement-request';
                chatSDK['chatToken'] = state === 'ended' ? {} : { chatId: 'replacement-chat', token: 'replacement-token' };
            }
            fail(httpError(404));
            await expect(renewal).resolves.toBe(initialToken);

            expect(listener).not.toHaveBeenCalled();
            expect(chatSDK.scenarioMarker.singleRecord).not.toHaveBeenCalledWith(
                TelemetryEvent.ChatTokenRenewalStopped, expect.anything());
            expect(chatSDK.scenarioMarker.failScenario).not.toHaveBeenCalledWith(
                TelemetryEvent.RenewChatToken, expect.anything());
            expect(chatSDK.scenarioMarker.completeScenario).toHaveBeenCalledWith(
                TelemetryEvent.RenewChatToken, expect.objectContaining({
                    CustomProperties: JSON.stringify({ reason: 'ChatNotActive' })
                }));
        });

        it('isolates throwing and rejecting subscribers and honors unsubscribe', async () => {
            const { chatSDK, tokenRefresher } = await startChat({ renewalEnabled: 'true', renewChatToken: jest.fn().mockRejectedValue(httpError(404)) });
            const secret = 'subscriber-private-error';
            const removed = jest.fn();
            const remaining = jest.fn();
            const unsubscribe = chatSDK.onChatTokenRenewalStopped(removed);
            chatSDK.onChatTokenRenewalStopped(() => { throw new Error(secret); });
            chatSDK.onChatTokenRenewalStopped(async () => { throw new Error(secret); });
            chatSDK.onChatTokenRenewalStopped(remaining);
            unsubscribe();
            unsubscribe();

            await expect(tokenRefresher()).resolves.toBe(initialToken);
            await new Promise(resolve => setTimeout(resolve, 0));

            expect(removed).not.toHaveBeenCalled();
            expect(remaining).toHaveBeenCalledTimes(1);
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith('ChatTokenRenewalStoppedListener', expect.objectContaining({ ExceptionDetails: JSON.stringify({ response: 'ListenerThrew' }) }));
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith('ChatTokenRenewalStoppedListener', expect.objectContaining({ ExceptionDetails: JSON.stringify({ response: 'ListenerRejected' }) }));
            expect(JSON.stringify(chatSDK.scenarioMarker.failScenario.mock.calls)).not.toContain(secret);
        });
    });
});
