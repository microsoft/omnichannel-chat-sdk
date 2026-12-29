/* eslint-disable @typescript-eslint/no-empty-function */
/* eslint-disable @typescript-eslint/no-explicit-any */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const OmnichannelChatSDK = require('../src/OmnichannelChatSDK').default;

import type ChatSDK from "../src/OmnichannelChatSDK";
import { ChatSDKError, ChatSDKErrorName } from "../src/core/ChatSDKError";
import { ChatMessageEditedEvent, ChatMessageReceivedEvent } from "@azure/communication-signaling";
import { GetPreChatSurveyResponse, MaskingRule, MaskingRules } from "../src/types/response";
import { defaultLocaleId, getLocaleStringFromId } from "../src/utils/locale";

import { AWTLogManager } from "../src/external/aria/webjs/AriaSDK";
import AriaTelemetry from "../src/telemetry/AriaTelemetry";
import ScenarioMarker from "../src/telemetry/ScenarioMarker";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import ChatAdapterProtocols from "../src/core/messaging/ChatAdapterProtocols";
import ConversationMode from '../src/core/ConversationMode';
import FileSharingProtocolType from "@microsoft/omnichannel-ic3core/lib/model/FileSharingProtocolType";
import FramedClient, { LoadIframeState } from "@microsoft/omnichannel-amsclient/lib/FramedClient";
import FramedlessClient from "@microsoft/omnichannel-amsclient/lib/FramedlessClient";
import { version as amsVersion } from "@microsoft/omnichannel-amsclient/package.json";
import IFileInfo from "@microsoft/omnichannel-ic3core/lib/interfaces/IFileInfo";
import IFileMetadata from "@microsoft/omnichannel-ic3core/lib/model/IFileMetadata";
import IMessage from "@microsoft/omnichannel-ic3core/lib/model/IMessage";
import LiveChatVersion from "../src/core/LiveChatVersion";
import Locales from "@microsoft/ocsdk/lib/Common/Locales";
import OmnichannelErrorCodes from "../src/core/OmnichannelErrorCodes";
import OmnichannelMessage from "../src/core/messaging/OmnichannelMessage";
import OnNewMessageOptionalParams from "../src/core/messaging/OnNewMessageOptionalParams";
import { SDKProvider } from "@microsoft/ocsdk";
import axios from "axios";
import {defaultChatSDKConfig} from "../src/validators/SDKConfigValidators";
import libraries from "../src/utils/libraries";
import createOmnichannelMessage from "../src/utils/createOmnichannelMessage";

describe('Omnichannel Chat SDK, Sequential', () => {
    AWTLogManager.initialize = jest.fn();

    function fail(message = 'Test Expected to Fail') {
        throw new Error(message);
    }

    const omnichannelConfigGlobal = {
        orgUrl: '[data-org-url]',
        orgId: '[data-org-id]',
        widgetId: '[data-app-id]'
    };

    beforeAll(()=>{
        if (global.navigator) {
            (global as any).navigator = undefined;
        }

        if (global.window.document) {
            (global as any).window.document = undefined;
        }
    });

    describe('Configurations', () => {
        it('ChatSDK should require omnichannelConfig as parameter', () => {
            try {
                new OmnichannelChatSDK();
                fail("Exception was expected");
            } catch (error:any ) {
                expect(error).toBeInstanceOf(Error);
            }
        });

        it('ChatSDK should throw an error if a required omnichannelConfig property is missing', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId:'[data-org-id]'
            };

            try {
                new OmnichannelChatSDK(omnichannelConfig);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error).toBeInstanceOf(Error);
            }
        });

        it('ChatSDK should throw an error if a required omnichannelConfig value is just blank spaces', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '   '
            };

            try {
                new OmnichannelChatSDK(omnichannelConfig);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error).toBeInstanceOf(Error);
                expect(error.message).toBe("Empty 'widgetId' in OmnichannelConfiguration");
            }
        });

        it('ChatSDK should throw an error if a required omnichannelConfig value is missing', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: undefined
            };

            try {
                new OmnichannelChatSDK(omnichannelConfig);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error).toBeInstanceOf(Error);
                expect(error.message).toBe("Empty 'widgetId' in OmnichannelConfiguration");
            }
        });

        it('ChatSDK should throw an error if a required omnichannelConfig value is declared as undefined', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: undefined
            };
            try {
                new OmnichannelChatSDK(omnichannelConfig);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error).toBeInstanceOf(Error);
                expect(error.message).toBe("Empty 'widgetId' in OmnichannelConfiguration");
            }
        });

        it('ChatSDK should not throw an error if a required omnichannelConfig value is not string', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId:1234,
                widgetId:true
            };
            const result = new OmnichannelChatSDK(omnichannelConfig);
            expect(result).toBeInstanceOf(OmnichannelChatSDK);
        });

        it('ChatSDK should throw an error if a required omnichannelConfig value is a string with blank space', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: ' '
            };

            try {
                new OmnichannelChatSDK(omnichannelConfig);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error).toBeInstanceOf(Error);
            }
        });

        it('ChatSDK should be able to pick custom ic3ClientVersion if set', async () => {

            const chatSDKConfig = {
                ic3Config: {
                    ic3ClientVersion: 'version'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            const url = chatSDK.resolveIC3ClientUrl();

            expect(url).toBe(libraries.getIC3ClientCDNUrl(chatSDKConfig.ic3Config.ic3ClientVersion));
        });

        it('ChatSDK should be able to pick custom ic3ClientCDNUrl if set', async () => {

            const chatSDKConfig = {
                ic3Config: {
                    ic3ClientVersion: 'version',
                    ic3ClientCDNUrl: 'cdn'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            const url = chatSDK.resolveIC3ClientUrl();

            expect(url).toBe(chatSDKConfig.ic3Config.ic3ClientCDNUrl);
        });

        it('ChatSDK should pick the default ic3ClientCDNUrl if no ic3Config is set', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
            const url = chatSDK.resolveIC3ClientUrl();

            expect(url).toBe(libraries.getIC3ClientCDNUrl());
        });

        it('[LiveChatV1] ChatSDK should be able to pick custom webChatIC3AdapterVersion if set', async () => {

            const chatSDKConfig = {
                chatAdapterConfig: {
                    webChatIC3AdapterVersion: 'version'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.IC3);

            expect(url).toBe(libraries.getIC3AdapterCDNUrl(chatSDKConfig.chatAdapterConfig.webChatIC3AdapterVersion));
        });

        it('[LiveChatV1] ChatSDK should be able to pick custom webChatIC3AdapterCDNUrl if set', async () => {

            const chatSDKConfig = {
                chatAdapterConfig: {
                    webChatIC3AdapterVersion: 'version',
                    webChatIC3AdapterCDNUrl: 'cdn'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.IC3);

            expect(url).toBe(chatSDKConfig.chatAdapterConfig.webChatIC3AdapterCDNUrl);
        });

        it('[LiveChatV1] ChatSDK should pick the default webChatIC3AdapterCDNUrl if no chatAdapterConfig is set', async () => {

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.IC3);

            expect(url).toBe(libraries.getIC3AdapterCDNUrl());
        });

        it('ChatSDK should be able to pick custom webChatACSAdapterVersion if set', async () => {

            const chatSDKConfig = {
                chatAdapterConfig: {
                    webChatACSAdapterVersion: 'version'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.ACS);

            expect(url).toBe(libraries.getACSAdapterCDNUrl(chatSDKConfig.chatAdapterConfig.webChatACSAdapterVersion));
        });

        it('ChatSDK should be able to pick custom webChatACSAdapterCDNUrl if set', async () => {

            const chatSDKConfig = {
                chatAdapterConfig: {
                    webChatACSAdapterVersion: 'version',
                    webChatACSAdapterCDNUrl: 'cdn'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.ACS);

            expect(url).toBe(chatSDKConfig.chatAdapterConfig.webChatACSAdapterCDNUrl);
        });

        it('ChatSDK should pick the default webChatACSAdapterCDNUrl if no chatAdapterConfig is set', async () => {

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.ACS);

            expect(url).toBe(libraries.getACSAdapterCDNUrl());
        });

        it('ChatSDK should be able to pick custom webChatDirectLineVersion if set', async () => {

            const chatSDKConfig = {
                chatAdapterConfig: {
                    webChatDirectLineVersion: 'version'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.DirectLine);

            expect(url).toBe(libraries.getDirectLineCDNUrl(chatSDKConfig.chatAdapterConfig.webChatDirectLineVersion));
        });

        it('ChatSDK should be able to pick custom webChatDirectLineCDNUrl if set', async () => {

            const chatSDKConfig = {
                chatAdapterConfig: {
                    webChatDirectLineVersion: 'version',
                    webChatDirectLineCDNUrl: 'cdn'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);
            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.DirectLine);

            expect(url).toBe(chatSDKConfig.chatAdapterConfig.webChatDirectLineCDNUrl);
        });

        it('ChatSDK should pick the default webChatDirectLineCDNUrl if no chatAdapterConfig is set', async () => {

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
            const url = chatSDK.resolveChatAdapterUrl(ChatAdapterProtocols.DirectLine);

            expect(url).toBe(libraries.getDirectLineCDNUrl());
        });

        it('ChatSDK should throw an error if ChatSDK.resolveChatAdapterUrl() is called with other protocol than supported protocols', async () => {

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
            const protocol = "UnsupportedProtocol";
            try {
                chatSDK.resolveChatAdapterUrl(protocol);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.toString()).toContain(`ChatAdapter for protocol ${protocol} currently not supported`);
            }
        });

        it('Telemetry should be disabled if set', () => {

            const chatSDKConfig = {
                telemetry: {
                    disable: true
                }
            };

            jest.spyOn(AriaTelemetry, 'disable');

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);

            expect(chatSDK.chatSDKConfig.telemetry.disable).toBe(true);
            expect(AriaTelemetry.disable).toHaveBeenCalledTimes(1);
        });

        it('Telemetry should be enabled by default', () => {
            jest.clearAllMocks();

            jest.spyOn(AriaTelemetry, 'disable');

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);

            expect(chatSDK.chatSDKConfig.telemetry.disable).toBe(false);
            expect(AriaTelemetry.disable).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK should be able to pick up custom ariaTelemetryKey if set', () => {
            const chatSDKConfig = {
                telemetry: {
                    ariaTelemetryKey: 'custom'
                }
            };

            const fn = jest.spyOn(AriaTelemetry, 'initialize');

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);

            expect(AriaTelemetry.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.chatSDKConfig.telemetry.ariaTelemetryKey).toBe(chatSDKConfig.telemetry.ariaTelemetryKey);
            expect(fn.mock.calls[0][0]).toBe(chatSDKConfig.telemetry.ariaTelemetryKey);
        });

        it('ChatSDK should be able to pick up custom ariaCollectorUri if set', () => {
            const chatSDKConfig = {
                telemetry: {
                    ariaCollectorUri: 'custom'
                }
            };

            const fn = jest.spyOn(AriaTelemetry, 'setCollectorUri');

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);

            expect(AriaTelemetry.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.chatSDKConfig.telemetry.ariaCollectorUri).toBe(chatSDKConfig.telemetry.ariaCollectorUri);
            expect(AriaTelemetry.setCollectorUri).toHaveBeenCalledTimes(1);
            expect(fn.mock.calls[0][0]).toBe(chatSDKConfig.telemetry.ariaCollectorUri);
        });

        it('ChatSDK should be able to pick up the default persistent chat config if not set', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);

            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            expect(chatSDK.chatSDKConfig.persistentChat.disable).toBe(defaultChatSDKConfig.persistentChat!.disable);
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            expect(chatSDK.chatSDKConfig.persistentChat.tokenUpdateTime).toBe(defaultChatSDKConfig.persistentChat!.tokenUpdateTime);
        });

        it('ChatSDK should be able to pick up the custom persistent chat config if set', () => {

            const chatSDKConfig = {
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 100
                }
            }

            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal, chatSDKConfig);

            expect(chatSDK.chatSDKConfig.persistentChat.disable).toBe(chatSDKConfig.persistentChat.disable);
            expect(chatSDK.chatSDKConfig.persistentChat.tokenUpdateTime).toBe(chatSDKConfig.persistentChat.tokenUpdateTime);
        });

        it('ChatSDK should be able to pick up the default chat reconnect config if not set', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);

            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            expect(chatSDK.chatSDKConfig.chatReconnect.disable).toBe(defaultChatSDKConfig.chatReconnect!.disable);
        });

        it('ChatSDK should be able to pick up the custom chat reconnect config if set', () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '[data-app-id]'
            };

            const chatSDKConfig = {
                chatReconnect: {
                    disable: false
                }
            }

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            expect(chatSDK.chatSDKConfig.chatReconnect.disable).toBe(chatSDKConfig.chatReconnect.disable);
        });

        it("ChatSDK.initialize() should pass default 'omnichannel-chat-sdk' user agent", async () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '[data-app-id]'
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const version = require("../package.json").version;
            const userAgent = `omnichannel-chat-sdk/${version}`;
            const expectedResult = [userAgent];

            expect(chatSDK.OCClient.ocUserAgent).toEqual(expectedResult)
        });

        it("ChatSDK.initialize() with additional user agent should be added as part of oc user agent", async () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '[data-app-id]'
            };

            const chatSDKConfig = {
                ocUserAgent: ["user-agent"]
            }

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const version = require("../package.json").version;
            const userAgent = `omnichannel-chat-sdk/${version}`;
            const expectedResult = [...chatSDKConfig.ocUserAgent, userAgent];

            expect(chatSDK.OCClient.ocUserAgent).toEqual(expectedResult)
        });
    });

    describe('Functionalities', () => {
        const omnichannelConfig = {
            orgUrl: '[data-org-url]',
            orgId: '[data-org-id]',
            widgetId: '[data-app-id]'
        };

        beforeEach(() => {
            jest.clearAllMocks();
        });

        it('ChatSDK.initialize() with an unsupported liveChatVersion should throw an exception', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = 'invalid';

            try {
                await chatSDK.initialize();
            } catch (e: any ) {
                expect(e.message).toBe("UnsupportedLiveChatVersion");
            }
        });

        it('[LiveChatV1] ChatSDK.initialize() should instantiate OCSDK & IC3Core/IC3Client', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            jest.spyOn(chatSDK, 'getIC3Client');

            await chatSDK.initialize();

            expect(chatSDK.getIC3Client).toHaveBeenCalledTimes(1);
            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient).toBeDefined();
            expect(chatSDK.IC3Client).toBeDefined();
        });

        it('ChatSDK.initialize() should instantiate OCSDK & ACSClient & AMSClient', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient).toBeDefined();
            expect(chatSDK.IC3Client).not.toBeDefined();
            expect(chatSDK.ACSClient).toBeDefined();
            expect(chatSDK.AMSClient).toBeDefined();
        });

        it('ChatSDK.initialize() with OCSDK failure should throw an exception', async () => {

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            const currentSDK = SDKProvider.getSDK;

            SDKProvider.getSDK = jest.fn(() => { throw Error("OCSDK Error") });
            chatSDK.SDKProvider = SDKProvider;

            try {
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe("OmnichannelClientInitializationFailure");
                expect(chatSDK.OCClient).not.toBeDefined();
                expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(0);
            }

            SDKProvider.getSDK = currentSDK;
        });

        it('ChatSDK.initialize() with ChatSDK.getChatConfig() failure should throw \'ChatConfigRetrievalFailure\' as exception', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn(() => {throw Error()});

            try {
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe("ChatConfigRetrievalFailure");
                expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
            }
        });

        it('ChatSDK.initialize() with sendCacheHeaders set to \'true\' should be passed to ChatSDK.getChatConfig()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            const getLiveChatConfigOptionalParams = {
                sendCacheHeaders: true
            };
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize({getLiveChatConfigOptionalParams});

            jest.spyOn(chatSDK.OCClient, 'getChatConfig')

            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.getChatConfig.mock.calls[0][0].sendCacheHeaders).toEqual(getLiveChatConfigOptionalParams.sendCacheHeaders);
        });

        it('ChatSDK.initialize() with sendCacheHeaders set to \'false\' should be passed to ChatSDK.getChatConfig()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            const getLiveChatConfigOptionalParams = {
                sendCacheHeaders: false
            };

            await chatSDK.initialize({getLiveChatConfigOptionalParams});

            jest.spyOn(chatSDK.OCClient, 'getChatConfig')

            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.getChatConfig.mock.calls[0][0].sendCacheHeaders).toEqual(getLiveChatConfigOptionalParams.sendCacheHeaders);
        });

        it('[LiveChatV1] ChatSDK.initialize() call multiple times should instantiate OCSDK & IC3Core/IC3Client only once', async () => {
            jest.resetAllMocks();

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            jest.spyOn(chatSDK, 'getIC3Client');
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            await chatSDK.initialize();
            await chatSDK.initialize();

            expect(chatSDK.isInitialized).toBe(true);
            expect(chatSDK.getIC3Client).toHaveBeenCalledTimes(1);
            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK should use default locale id if chat config\'s locale id is invalid', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: {
                    setting: {
                        msdyn_maskforcustomer: 'false'
                    }
                },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                ChatWidgetLanguage: {
                    msdyn_localeid: undefined,
                    msdyn_languagename: undefined
                }
            }));

            expect(chatSDK.localeId).toBe(defaultLocaleId)
        });

        describe('Regional request locales and pre-chat surveys', () => {
            const originalAdapter = axios.defaults.adapter;
            const requests: { url: string; body: { locale?: string; OCLocaleCode?: string; preChatResponse?: object } }[] = [];
            const regionalCases = [
                { localeId: '3084', expected: 'fr-fr' },
                { localeId: 3084, expected: 'fr-fr' },
                { localeId: '14337', expected: 'ar-sa' },
                { localeId: '2058', expected: 'es-es' },
                { localeId: '3079', expected: 'de-de' },
                { localeId: '2067', expected: 'nl-nl' },
                { localeId: '2068', expected: 'nb-no' },
                { localeId: '3094', expected: 'pt-br' },
                { localeId: '2057', expected: 'en-us' },
                { localeId: '4100', expected: 'zh-cn' },
                { localeId: '5124', expected: 'zh-hk' },
                { localeId: '4122', expected: 'hr-hr' },
                { localeId: '6170', expected: 'sr-latn-cs' },
                { localeId: '9242', expected: 'sr-latn-cs' },
                { localeId: '11290', expected: 'sr-latn-cs' },
                { localeId: '7194', expected: 'sr-cyrl-cs' },
                { localeId: '10266', expected: 'sr-cyrl-cs' },
                { localeId: '12314', expected: 'sr-cyrl-cs' },
                { localeId: '3081', expected: 'en-au' },
                { localeId: '2070', expected: 'pt-pt' },
                { localeId: '3076', expected: 'zh-hk' },
                { localeId: '1036', expected: 'fr-fr' },
                { localeId: '6148', expected: 'en-us' },
                { localeId: '5146', expected: 'en-us' },
                { localeId: '9999', expected: 'en-us' }
            ];
            const flagCases = [
                { localeId: '14337', flag: true, surveyFlag: true, start: 'ar-sa', survey: 'ar-sa' },
                { localeId: '4100', flag: true, surveyFlag: undefined, start: 'zh-cn', survey: 'zh-cn' },
                { localeId: '10266', flag: true, surveyFlag: false, start: 'sr-cyrl-cs', survey: 'en-us' },
                { localeId: '14337', flag: false, surveyFlag: true, start: 'en-us', survey: 'en-us' },
                { localeId: '4100', flag: false, surveyFlag: undefined, start: 'en-us', survey: 'en-us' },
                { localeId: '10266', flag: false, surveyFlag: false, start: 'en-us', survey: 'en-us' }
            ];

            afterEach(() => {
                axios.defaults.adapter = originalAdapter;
                requests.length = 0;
            });

            type RequestConfig = {
                flag?: boolean | string, surveyFlag?: boolean | string, method?: string, localeId?: string | number, provider?: string | null,
                preChatSurvey?: object, retryStart?: boolean
            };
            const createSDK = async ({ flag, surveyFlag, method, localeId = '3084', provider = '600990000', preChatSurvey, retryStart }: RequestConfig) => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                    telemetry: { disable: true },
                    getAuthToken: retryStart ? jest.fn().mockResolvedValueOnce('first-token').mockResolvedValue('fresh-token') : undefined,
                    useCreateConversation: { disable: method === 'sessionInit' }
                });
                const config = {
                    LiveChatConfigAuthSettings: retryStart ? {} : undefined,
                    ChatWidgetLanguage: { msdyn_localeid: localeId },
                    DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                    LcwFcbConfiguration: flag === undefined && surveyFlag === undefined ? undefined : {
                        lcwRegionalLocaleFallbackEnabled: flag,
                        liveChatSurveyRegionalLocaleFallbackEnabled: surveyFlag
                    },
                    LiveWSAndLiveChatEngJoin: {
                        msdyn_prechatenabled: String(Boolean(preChatSurvey)),
                        PreChatSurvey: JSON.stringify(preChatSurvey),
                        msdyn_postconversationsurveyenable: 'true',
                        msdyn_surveyprovider: provider,
                        msfp_sourcesurveyidentifier: 'agent-form',
                        msfp_botsourcesurveyidentifier: 'bot-form',
                        postConversationSurveyOwnerId: 'agent',
                        postConversationBotSurveyOwnerId: 'bot'
                    }
                };
                axios.defaults.adapter = async request => {
                    const url = request.url ?? '';
                    let data: object;
                    if (url.includes('/livechatconnector/config/')) {
                        data = config;
                    } else if (url.endsWith('/conversation') || url.includes('/sessioninit/')) {
                        data = { ChatId: 'chat', Token: 'token', RegionGtms: '{}' };
                    } else if (url.includes('/getsurveyinvite/')) {
                        data = { inviteList: [{ invitationLink: 'link' }] };
                    } else {
                        throw new Error(`Unexpected request: ${url}`);
                    }
                    if (request.method === 'post') {
                        requests.push({ url, body: JSON.parse(request.data) });
                        if (retryStart && requests.length === 1) {
                            throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', request, undefined, {
                                data: {}, status: 401, statusText: 'Unauthorized', headers: {}, config: request
                            });
                        }
                    }
                    return { data, status: 200, statusText: 'OK', headers: {}, config: request };
                };
                await chatSDK.initialize();
                return chatSDK;
            };

            describe.each(['createConversation', 'sessionInit'])('pre-chat answers via %s', method => {
                const submitData = {
                    Type: 'InputSubmit',
                    Survey: JSON.stringify({ Name: 'Topic', IsOption: false, Order: 1, IsRequired: true, QuestionText: 'Topic' })
                };
                const preChatSurvey = {
                    type: 'AdaptiveCard', version: '1.3',
                    body: [{ type: 'Input.Text', id: 'Topic', label: 'Topic', isRequired: true }],
                    actions: [{ type: 'Action.Submit', title: 'Start chat', data: submitData }]
                };

                const startWithSurvey = async (retryStart = false) => {
                    const chatSDK = await createSDK({ method, preChatSurvey, retryStart });
                    jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue({ ChatId: 'chat', Token: 'token', RegionGtms: '{}' });
                    chatSDK.ACSClient.initialize = jest.fn();
                    chatSDK.ACSClient.joinConversation = jest.fn();
                    const card = await chatSDK.getPreChatSurvey();
                    // Adaptive Cards 3.0.2 Action.Submit merges input values by ID into the action data.
                    const preChatResponse = { ...card.actions[0].data, [card.body[0].id]: 'Support & returns' };
                    return { chatSDK, preChatResponse };
                };

                it.each([
                    { name: 'submit data alone', initContext: undefined, expected: 'Support & returns' },
                    { name: 'a locale-only override', initContext: { locale: 'fr-fr' }, expected: 'Support & returns' },
                    { name: 'an explicit response', initContext: { locale: 'fr-fr', preChatResponse: { ...submitData, Topic: 'Billing' } }, expected: 'Billing' },
                    { name: 'an explicitly omitted response', initContext: { locale: 'fr-fr', preChatResponse: undefined }, expected: undefined }
                ])('sends the expected payload with $name', async ({ initContext, expected }) => {
                    const { chatSDK, preChatResponse } = await startWithSurvey();
                    const options = { preChatResponse, initContext, browser: 'browser' };
                    const original = structuredClone(options);

                    await chatSDK.startChat(options);

                    expect(requests).toMatchObject([{
                        url: expect.stringContaining(method === 'sessionInit' ? '/sessioninit/' : '/conversation'),
                        body: { locale: initContext ? 'fr-fr' : 'en-us' }
                    }]);
                    const { body } = requests[0];
                    if (expected === undefined) {
                        expect(body).not.toHaveProperty('preChatResponse');
                    } else {
                        expect(body.preChatResponse).toEqual({ ...submitData, Topic: expected });
                    }
                    if (initContext) expect(body).not.toHaveProperty('browser');
                    expect(options).toEqual(original);
                });

                it('retains answers and context across an authenticated retry', async () => {
                    const { chatSDK, preChatResponse } = await startWithSurvey(true);
                    const options = { preChatResponse, customContext: { Order: { value: 'ABC' }, Empty: { value: '' } }, supportsLcwStreaming: true };
                    const original = structuredClone(options);

                    await chatSDK.startChat(options);

                    expect(requests).toHaveLength(2);
                    for (const { body } of requests) {
                        expect(body.preChatResponse).toEqual(original.preChatResponse);
                        expect(body).toHaveProperty('customContextData', {
                            Order: { value: 'ABC' },
                            supportsLcwStreaming: { value: 'true', isDisplayable: false }
                        });
                    }
                    expect(options).toEqual(original);
                });
            });

            it.each<RequestConfig & { expected: string, locale?: string }>([
                ...regionalCases.map(test => ({ ...test, method: 'createConversation', flag: true })),
                ...flagCases.map(test => ({ ...test, method: 'createConversation', expected: test.start })),
                ...flagCases.map(test => ({ ...test, method: 'sessionInit', expected: test.start })),
                { method: 'sessionInit', flag: true, expected: 'fr-fr' },
                { method: 'createConversation', flag: false, expected: 'en-us' },
                { method: 'createConversation', flag: 'True', localeId: '2058', expected: 'en-us' },
                { method: 'sessionInit', flag: undefined, expected: 'en-us' },
                { method: 'createConversation', flag: true, locale: 'es-es', expected: 'es-es' }
            ])('sends the session locale for %j', async ({ locale, expected, ...config }) => {
                const chatSDK = await createSDK(config);
                jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue({ ChatId: 'chat', Token: 'token', RegionGtms: '{}' });
                chatSDK.ACSClient.initialize = jest.fn();
                chatSDK.ACSClient.joinConversation = jest.fn();

                await chatSDK.startChat({ locale });

                expect(requests).toMatchObject([{
                    url: expect.stringContaining(config.method === 'sessionInit' ? '/sessioninit/' : '/conversation'),
                    body: { locale: expected }
                }]);
                expect(Locales.supportedLocales).toContain(requests[0].body.locale);
            });

            it.each<RequestConfig & { expected: string }>([
                ...regionalCases.map(test => ({ ...test, flag: true })),
                ...flagCases.map(test => ({ ...test, expected: test.survey })),
                ...['1e0', '-1023', '+14337', ' 14337', '014337', '0x3801', '14337.0', '9007199254741004', '__proto__']
                    .map(localeId => ({ localeId, flag: true, expected: 'en-us' })),
                { flag: true, provider: null, expected: 'fr-fr' },
                { flag: true, provider: null, surveyFlag: false, expected: 'en-us' },
                { flag: true, surveyFlag: false, localeId: '2070', expected: 'pt-pt' },
                { flag: true, surveyFlag: 'false', expected: 'fr-fr' },
                { flag: undefined, surveyFlag: true, expected: 'en-us' },
                { flag: false, expected: 'en-us' },
                { flag: undefined, expected: 'en-us' },
                { flag: 'true', expected: 'en-us' },
                { flag: true, provider: '600990001', expected: 'en-us' }
            ])('sets the agent and bot survey locales for %j', async ({ expected, ...config }) => {
                const chatSDK = await createSDK(config);
                jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({ conversationId: 'convId' });
                await chatSDK.getPostChatSurveyContext();

                expect(requests.map(request => request.body)).toEqual(expect.arrayContaining([
                    expect.objectContaining({ FormId: 'agent-form', OCLocaleCode: expected }),
                    expect.objectContaining({ FormId: 'bot-form', OCLocaleCode: expected })
                ]));
            });

            it.each(['3084', '14337'])('keeps the widget, availability and transcript locales unchanged for %s', async localeId => {
                const chatSDK = await createSDK({ flag: true, localeId });
                const availability = jest.spyOn(chatSDK.OCClient, 'getAgentAvailability').mockResolvedValue({ isAgentAvailable: true });
                const email = jest.spyOn(chatSDK.OCClient, 'emailTranscript').mockResolvedValue(undefined);
                await chatSDK.getAgentAvailability();
                await chatSDK.emailLiveChatTranscript({ emailAddress: 'test@example.com', attachmentMessage: 'Transcript' });
                expect(chatSDK.localeId).toBe(localeId);
                expect(getLocaleStringFromId(chatSDK.localeId)).toBe('en-us');
                expect(availability.mock.calls[0][1]).toMatchObject({ initContext: { locale: 'en-us' } });
                expect(email.mock.calls[0][2]).toMatchObject({ CustomerLocale: 'en-us' });
            });
        });

        it('ChatSDK.getChatConfig() with sendCacheHeaders set to \'true\' should be passed to OCClient.getChatConfig()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            const optionalParams = {
                sendCacheHeaders: true
            };

            await chatSDK.getChatConfig(optionalParams);
            expect(chatSDK.OCClient.getChatConfig.mock.calls[0][1]).toEqual(optionalParams.sendCacheHeaders);
        });

        it('ChatSDK.getChatConfig() failure should throw an exception by default', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);

            const mockedErrorMessage = "MockedErrorMessage";
            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => {throw Error(mockedErrorMessage)});

            try {
                await chatSDK.getChatConfig();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe(mockedErrorMessage);
            }
        });

        it('ChatSDK.getChatConfig() with sendCacheHeaders set to \'false\' should be passed to OCClient.getChatConfig()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            const optionalParams = {
                sendCacheHeaders: false
            };

            await chatSDK.getChatConfig(optionalParams);
            expect(chatSDK.OCClient.getChatConfig.mock.calls[0][1]).toEqual(optionalParams.sendCacheHeaders);
        });

        it('ChatSDK.getChatConfig() with AuthSettings should call ChatSDK.setAuthTokenProvider()', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            await chatSDK.getChatConfig();

            expect(chatSDK.OCClient.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(1);
        });

        it('Authenticated Chat with chatSDKConfig.getAuthToken() returning \'undefined\' as token should fail silently with \'UndefinedAuthToken\'', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return undefined
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            jest.spyOn(chatSDK.scenarioMarker, 'failScenario');
            await chatSDK.getChatConfig();

            const expectedResponse = 'UndefinedAuthToken';
            const exceptionDetails = JSON.parse(chatSDK.scenarioMarker.failScenario.mock.calls[0][1].ExceptionDetails);

            expect(chatSDK.OCClient.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(1);
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
            expect(exceptionDetails.response).toBe(expectedResponse);
        });

        it('Authenticated Chat with chatSDKConfig.getAuthToken() failing should fail silently with \'GetAuthTokenFailed\'', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    throw Error("Operation Failed")
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            jest.spyOn(chatSDK.scenarioMarker, 'failScenario');
            await chatSDK.getChatConfig();

            const expectedResponse = 'GetAuthTokenFailed';
            const exceptionDetails = JSON.parse(chatSDK.scenarioMarker.failScenario.mock.calls[0][1].ExceptionDetails);

            expect(chatSDK.OCClient.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(1);
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
            expect(exceptionDetails.response).toBe(expectedResponse);
        });

        it('Authenticated Chat without chatSDKConfig.getAuthToken() initially set should not be called', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            await chatSDK.getChatConfig();

            expect(chatSDK.OCClient.getChatConfig).toHaveBeenCalledTimes(1);
            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(0);
        });

        it('Authenticated Chat without chatSDKConfig.getAuthToken() initially set should throw \'GetAuthTokenNotFound\' error on ChatSDK.startChat()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

            const expectedResponse = 'GetAuthTokenNotFound';

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe(expectedResponse);
            }

            const exceptionDetails = JSON.parse(chatSDK.scenarioMarker.failScenario.mock.calls[0][1].ExceptionDetails);

            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(1);
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
            expect(exceptionDetails.response).toBe(expectedResponse);
        });

        it('Authenticated Chat without chatSDKConfig.getAuthToken() initially set should throw \'UndefinedAuthToken\' error on ChatSDK.startChat() if auth token is undefined', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

            const expectedResponse = 'UndefinedAuthToken';

            const authTokenProvider = async () => undefined;
            await chatSDK.setAuthTokenProvider(authTokenProvider);

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe(expectedResponse);
            }

            console.log(chatSDK.scenarioMarker.failScenario.mock.calls);

            const exceptionDetails = JSON.parse(chatSDK.scenarioMarker.failScenario.mock.calls[0][1].ExceptionDetails);

            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(2); // Returning two times because 1st setAuthTokenProvider() call returns undefined token, then startChat() would retry if token is undefined
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledTimes(2);
            expect(exceptionDetails.response).toBe(expectedResponse);
        });

        it('Authenticated Chat without chatSDKConfig.getAuthToken() initially set should throw \'GetAuthTokenFailed\' error on ChatSDK.startChat() if we failed to retrieve auth token', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK, 'setAuthTokenProvider');
            jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

            const expectedResponse = 'GetAuthTokenFailed';

            const authTokenProvider = async () => {throw Error("Operation Failed")};
            await chatSDK.setAuthTokenProvider(authTokenProvider);

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe(expectedResponse);
            }

            console.log(chatSDK.scenarioMarker.failScenario.mock.calls);

            const exceptionDetails = JSON.parse(chatSDK.scenarioMarker.failScenario.mock.calls[0][1].ExceptionDetails);

            expect(chatSDK.setAuthTokenProvider).toHaveBeenCalledTimes(2);
            expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledTimes(2);
            expect(exceptionDetails.response).toBe(expectedResponse);
        });

        it('Authenticated Chat with liveChatContext should call OCClient.validateAuthChatRecord()', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}',
                AttachmentConfiguration: {
                    AttachmentServiceEndpoint: 'AttachmentServiceEndpoint'
                }
            }));

            const validateAuthChatRecord = jest.fn().mockResolvedValue({});
            jest.spyOn(SDKProvider, 'getSDK').mockReturnValueOnce({
                ...chatSDK.OCClient, getLWIDetails: jest.fn().mockResolvedValue({ State: 'Active' }), validateAuthChatRecord
            });
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());

            const optionalParams = {
                liveChatContext: { requestId: 'requestId', chatToken: {chatId: 'chatId'}}
            }

            await chatSDK.startChat(optionalParams);

            expect(validateAuthChatRecord).toHaveBeenCalledTimes(1);
        });

        it('Authenticated Chat with liveChatContext should throw an exception if OCClient.validateAuthChatRecord() fails', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.authSettings = {};
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}',
                AttachmentConfiguration: {
                    AttachmentServiceEndpoint: 'AttachmentServiceEndpoint'
                }
            }));

            const validateAuthChatRecord = jest.fn().mockRejectedValue(new Error('Rejected'));
            jest.spyOn(SDKProvider, 'getSDK').mockReturnValueOnce({
                ...chatSDK.OCClient, getLWIDetails: jest.fn().mockResolvedValue({ State: 'Active' }), validateAuthChatRecord
            });
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());

            const optionalParams = {
                liveChatContext: { requestId: 'requestId', chatToken: {chatId: 'chatId'}}
            }

            try {
                await chatSDK.startChat(optionalParams);
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe('AuthenticatedChatConversationRetrievalFailure');
                expect(validateAuthChatRecord).toHaveBeenCalledTimes(1);
            }
        });

        it('ChatSDK.getPreChatSurvey() with preChat enabled should return a pre chat survey', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            const samplePreChatSurvey = '{"type":"AdaptiveCard", "version":"1.1", "body":[]}';

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: {
                    setting: {
                        msdyn_maskforcustomer: 'false'
                    }
                },
                LiveWSAndLiveChatEngJoin: {
                    PreChatSurvey: samplePreChatSurvey,
                    msdyn_prechatenabled: 'true'
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            await chatSDK.getLiveChatConfig({useRuntimeCache: false});
            const preChatSurvey : GetPreChatSurveyResponse = await chatSDK.getPreChatSurvey(false);
            expect(preChatSurvey).toBe(samplePreChatSurvey);
        });

        it('ChatSDK.getPreChatSurvey() with preChat disabled should NOT return a pre chat survey', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            const samplePreChatSurvey = '{"type":"AdaptiveCard", "version":"1.1", "body":[]}';

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: {
                    setting: {
                        msdyn_maskforcustomer: 'false'
                    }
                },
                LiveWSAndLiveChatEngJoin: {
                    PreChatSurvey: samplePreChatSurvey,
                    msdyn_prechatenabled: false
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            await chatSDK.getLiveChatConfig({useRuntimeCache: false});
            const preChatSurvey : GetPreChatSurveyResponse = await chatSDK.getPreChatSurvey(false);
            expect(preChatSurvey).toBe(null);
        });

        it('ChatSDK.getDataMaskingRules() should return active data masking rules', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            const dataMaskingRule : MaskingRule = {
                id: "SSN",
                regex: "\\b(?!000|666|9)\\d{3}[- ]?(?!00)\\d{2}[- ]?(?!0000)\\d{4}\\b"
            };

            chatSDK.dataMaskingRules = { rules : [dataMaskingRule]} as MaskingRules;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            const maskingRules : MaskingRules = await chatSDK.getDataMaskingRules();

            expect(maskingRules.rules[0]).toBe(dataMaskingRule);
        });

        it('ChatSDK.startChat() should throw an exception if ChatSDK.initialize() is not called', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe('UninitializedChatSDK');
            }
        });

        it('[LiveChatV1] ChatSDK.startchat() should start an OC chat', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();

            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();

            expect(chatSDK.OCClient.getChatToken).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.joinConversation).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should start an OC chat', async () => {
            // global.fetch = jest.fn();
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig,
                {
                    useCreateConversation: {
                        disable: true,
                    }
                }
            );
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}',
                AttachmentConfiguration: {
                    AttachmentServiceEndpoint: 'AttachmentServiceEndpoint'
                }
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();

            expect(chatSDK.OCClient.getChatToken).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should throw an error if OCClient.sessionInit() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            try {
                jest.spyOn(chatSDK.OCClient, 'sessionInit').mockRejectedValue(new Error('Async error message'));

                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("ConversationInitializationFailure");
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should not call OCClient.sessionInit() if OCClient.getChatToken() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(new Error("Async error message"));
            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockRejectedValue(Promise.resolve());

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe("ChatTokenRetrievalFailure");
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.startChat() should throw a \'WidgetUseOutsideOperatingHour\' error if OCClient.sessionInit() fails with \'705\' error code', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const axiosErrorObject: any = {};
            axiosErrorObject.isAxiosError = true;
            axiosErrorObject.response = {};
            axiosErrorObject.response.headers = {};
            axiosErrorObject.response.headers.errorcode = OmnichannelErrorCodes.WidgetUseOutsideOperatingHour.toString();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockRejectedValue(axiosErrorObject);

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error).toBeDefined();
                expect(error.message).toBe(OmnichannelErrorCodes[OmnichannelErrorCodes.WidgetUseOutsideOperatingHour].toString());
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
        });

        it('[LiveChatV1] ChatSDK.startChat() should fail if IC3Client.initialize() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'initialize').mockRejectedValue(new Error('Async error message'));
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockResolvedValue(Promise.resolve());

            jest.spyOn(console, 'error');

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientInitializationFailure");
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.joinConversation).toHaveBeenCalledTimes(0);
        });

        it('[LiveChatV1] ChatSDK.startChat() should fail if IC3Client.joinConversation() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockRejectedValue(new Error('Async error message'));

            try {
                await chatSDK.startChat();
                fail("Exception should have been thrown");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.joinConversation).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should throw an exception if ACSClient.initialize() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockRejectedValue(new Error('Async error message'));
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientInitializationFailure");
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(0);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should not throw an exception if AMSClient.initialize() fails, but should log AMSLoadError telemetry', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockRejectedValue(new Error('Async error message'));

            // Spy on the scenarioMarker.singleRecord method to verify telemetry logging
            const singleRecordSpy = jest.spyOn(chatSDK.scenarioMarker, 'singleRecord');

            await chatSDK.startChat();

            expect(singleRecordSpy).toHaveBeenCalledWith("AMSLoadError", expect.any(Object));
            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);

            // Verify that AMSLoadError telemetry was logged
            expect(singleRecordSpy).toHaveBeenCalledWith("AMSLoadError", {
                RequestId: expect.any(String),
                ChatId: expect.any(String)
            });
        });

        it('ChatSDK.startChat() should throw an exception if ACSClient.joinConversation() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new Error('Async error message'));
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should clean up conversation when ACSClient.joinConversation() fails and createConversation was used', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig); // default uses createConversation
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new ChatSDKError(ChatSDKErrorName.MessagingClientConversationJoinFailure));
            const initializeAMS = jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.createConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(initializeAMS).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient).toBeNull();
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should handle cleanup failure gracefully when ACSClient.joinConversation() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig); // default uses createConversation
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockRejectedValue(new Error('Cleanup failed'));
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new Error('Async error message'));
            const initializeAMS = jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(console, 'error').mockImplementation(); // Suppress console.error

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.createConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(initializeAMS).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient).toBeNull();
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.startChat() should log telemetry when conversation cleanup fails after MessagingClientConversationJoinFailure', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig); // default uses createConversation
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            // Enable debug mode so console.error gets called
            chatSDK.setDebug(true);

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));
            // Make sessionClose fail to trigger the cleanup error telemetry
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockRejectedValue(new Error('Cleanup failed'));
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new Error('Async error message'));
            const initializeAMS = jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());

            // Spy on telemetry error logging
            const telemetryErrorSpy = jest.spyOn(AriaTelemetry, 'error');
            jest.spyOn(console, 'error').mockImplementation(() => {});

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.createConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(initializeAMS).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient).toBeNull();
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);

            // Verify telemetry error logging was called for cleanup failure
            // With the simplified implementation, we expect fewer telemetry calls
            expect(telemetryErrorSpy).toHaveBeenCalledTimes(3);
            // Verify that console.error was called for the cleanup failure
            // The error could be either a plain Error or ChatSDKError
            expect(console.error).toHaveBeenCalledWith('Failed to cleanup conversation after join failure:', expect.anything());
        });

        it('ChatSDK.startChat() should NOT cleanup conversation when MessagingClientConversationJoinFailure occurs with liveChatContext', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig); // default uses createConversation
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue(Promise.resolve({
                State: 'Open',
                ConversationId: 'id'
            }));
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new Error('Async error message'));
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());

            const liveChatContext = {
                chatToken: {
                    chatId: 'test-chat-id',
                    token: 'test-token',
                    regionGtms: {}
                },
                requestId: 'requestId'
            };

            try {
                await chatSDK.startChat({ liveChatContext });
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);
            // Should NOT cleanup conversation when liveChatContext is provided
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.startChat() should NOT cleanup conversation when MessagingClientConversationJoinFailure occurs with persistent chat', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 30000
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isPersistentChat"] = true;
            chatSDK["reconnectId"] = 'test-reconnect-id';

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));

            // Mock the getReconnectableChats call to succeed so we get to the conversation joining phase
            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve({
                reconnectid: 'test-reconnect-id'
            }));

            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new Error('Async error message'));
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.createConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);
            // Should NOT cleanup conversation for persistent chat reconnection
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.startChat() should NOT cleanup conversation when MessagingClientConversationJoinFailure occurs with chat reconnect', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                chatReconnect: {
                    disable: false
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isChatReconnect"] = true;
            chatSDK["isPersistentChat"] = false;
            chatSDK["reconnectId"] = 'test-reconnect-id';

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 'test-chat-id',
                Token: 'test-token',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockRejectedValue(new Error('Async error message'));
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());

            try {
                await chatSDK.startChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe("MessagingClientConversationJoinFailure");
            }

            expect(chatSDK.OCClient.createConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.ACSClient.joinConversation).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.initialize).toHaveBeenCalledTimes(1);
            // Should NOT cleanup conversation for chat reconnect
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.startchat() with existing liveChatContext should not call OCClient.getChatToken() & OCClient.sessionInit()', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue(Promise.resolve({
                State: 'Open',
                ConversationId: 'id'
            }));
            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());

            const liveChatContext = {
                chatToken: {
                    chatId: '',
                    token: '',
                    regionGtms: {}
                },
                requestId: 'requestId'
            }

            const optionalParams = {
                liveChatContext
            }

            await chatSDK.startChat(optionalParams);

            expect(chatSDK.OCClient.getChatToken).toHaveBeenCalledTimes(0);
            expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.startChat() with invalid liveChatContext should throw an error', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockRejectedValue({ response: { status: 404 } });

            const liveChatContext = {
                chatToken: {
                    chatId: '',
                    token: '',
                    regionGtms: {}
                },
                requestId: 'requestId'
            }

            const optionalParams = {
                liveChatContext
            }

            try {
                await chatSDK.startChat(optionalParams);
            } catch (error : any ) {
                expect(error.message).toEqual('InvalidConversation');
            }
        });

        it('ChatSDK.startChat() with liveChatContext of a closed conversation should throw an error', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue(Promise.resolve({
                State: 'Closed',
                ConversationId: 'id'
            }));

            const liveChatContext = {
                chatToken: {
                    chatId: '',
                    token: '',
                    regionGtms: {}
                },
                requestId: 'requestId'
            }

            const optionalParams = {
                liveChatContext
            }

            try {
                await chatSDK.startChat(optionalParams);
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toEqual('ClosedConversation');
            }
        });

        it('ChatSDK.getLiveChatConfig() should return the cached value by default', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            chatSDK.liveChatConfig = {
                id: 0
            }

            const liveChatConfig = await chatSDK.getLiveChatConfig();

            expect(liveChatConfig.id).toBe(chatSDK.liveChatConfig.id);
            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.getLiveChatConfig() with useRuntimeCache set to \'true\' should take precedence and return the cache value', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            chatSDK.liveChatConfig = {
                id: 0
            }

            const optionalParams = {
                useRuntimeCache: true,
                sendCacheHeaders: true
            };

            const liveChatConfig = await chatSDK.getLiveChatConfig(optionalParams);
            expect(liveChatConfig.id).toBe(chatSDK.liveChatConfig.id);
            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(0);
        });

        it('ChatSDK.getLiveChatConfig() with useRuntimeCache set to \'false\' should call ChatSDK.getChatConfig()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            const optionalParams = {
                useRuntimeCache: false,
                sendCacheHeaders: true
            };

            await chatSDK.getLiveChatConfig(optionalParams);
            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.getLiveChatConfig() with no useRuntimeCache should call ChatSDK.getChatConfig()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();

            const optionalParams = {
                sendCacheHeaders: true
            };

            await chatSDK.getLiveChatConfig(optionalParams);
            expect(chatSDK.getChatConfig).toHaveBeenCalledTimes(1);
        });

        it('[LiveChatV1] ChatSDK.startChat() with preChatResponse should pass it to OCClient.sessionInit() call\'s optional parameters', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            const optionalParams = {
                preChatResponse: 'preChatResponse'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat(optionalParams);

            const sessionInitOptionalParams = {
                initContext: {
                    preChatResponse: optionalParams.preChatResponse
                }
            }

            expect(chatSDK.OCClient.sessionInit.mock.calls[0][1]).toMatchObject(sessionInitOptionalParams);
        });

        it("ChatSDK.startChat() with an unsupported locale should throw an exception", async () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '[data-app-id]',
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const optionalParams = {
                locale: 'unsupported-locale'
            };

            try {
                await chatSDK.startChat(optionalParams);
                fail("Exception was expected");
            } catch (e: any ) {
                expect(e.message).toBe("ConversationInitializationFailure");
            }
        });

        it('[LiveChatV1] ChatSDK.startChat() with customContext, browser, os, locale, device defined in sessionInitOptionalParams should pass it to OCClient.sessionInit() call\'s optional parameters', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            const optionalParams = {
                preChatResponse: 'preChatResponse',
                customContext: {},
                browser: 'browser',
                os: 'os',
                locale: 'locale',
                device: 'device'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat(optionalParams);

            const sessionInitOptionalParams = {
                initContext: {
                    preChatResponse: optionalParams.preChatResponse,
                    browser: optionalParams.browser,
                    os: optionalParams.os,
                    locale: optionalParams.locale,
                    device: optionalParams.device
                }
            }

            expect(chatSDK.OCClient.sessionInit.mock.calls[0][1]).toMatchObject(sessionInitOptionalParams);
        });

        it('[LiveChatV1] ChatSDK.startChat() with initContext defined should override IStartChatOptionalParams', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                useCreateConversation: {
                    disable: true,
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            const optionalParams = {
                preChatResponse: 'preChatResponse',
                customContext: {},
                browser: 'browser',
                os: 'os',
                locale: 'locale',
                device: 'device',
                initContext: {
                    preChatResponse: 'override',
                    customContext: 'override',
                    browser: 'override',
                    os: 'override',
                    locale: 'override',
                    device: 'override'
                }
            }

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat(optionalParams);

            const sessionInitOptionalParams = {
                initContext: {
                    preChatResponse: optionalParams.initContext.preChatResponse,
                    customContext: optionalParams.initContext.customContext,
                    browser: optionalParams.initContext.browser,
                    os: optionalParams.initContext.os,
                    locale: optionalParams.initContext.locale,
                    device: optionalParams.initContext.device
                }
            }

            expect(chatSDK.OCClient.sessionInit.mock.calls[0][1]).toMatchObject(sessionInitOptionalParams);
        });

        it('[LiveChatV1] ChatSDK.startChat() with authenticatedUserToken should pass it to OCClient.sessionInit() call\'s optional parameters', async() => {

            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                },
                useCreateConversation: {
                    disable: true
                }
            };
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            const oldGetChatConfig = chatSDK.getChatConfig;

            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            const optionalParams = {
                authenticatedUserToken: 'authenticatedUserToken'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatConfig').mockResolvedValue(Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {},
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());

            chatSDK.getChatConfig = oldGetChatConfig;

            await chatSDK.getChatConfig();

            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.startChat({});
            const sessionInitOptionalParams = {
                authenticatedUserToken: optionalParams.authenticatedUserToken,
                initContext: {}
            }

            expect(chatSDK.OCClient.sessionInit.mock.calls[0][1]).toMatchObject(sessionInitOptionalParams);
        });

        it('[LiveChatV1] ChatSDK.getCallingToken() should return acs token if available', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatToken = jest.fn();
            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            await chatSDK.startChat();

            chatSDK.chatToken = {
                chatId: '',
                token: 'skypetoken',
                regionGTMS: '{}',
                voiceVideoCallToken: {
                    ExpiresIn: '',
                    Token: 'acstoken',
                    UserId: ''
                }
            };

            const callingToken = await chatSDK.getCallingToken();
            expect(callingToken).toEqual(chatSDK.chatToken.voiceVideoCallToken.Token);
        });

        it('[LiveChatV1] ChatSDK.getCallingToken() should return nothing if chatToken is invalid', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatToken = jest.fn();
            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            await chatSDK.startChat();

            chatSDK.chatToken = {};

            const callingToken = await chatSDK.getCallingToken();
            expect(callingToken).toEqual('');
        });

        it('[LiveChatV1] ChatSDK.getCallingToken() should return skype token if acs token is not available', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatToken = jest.fn();
            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            await chatSDK.startChat();

            chatSDK.chatToken = {
                chatId: '',
                token: 'skypetoken',
                regionGTMS: '{}',
                voiceVideoCallToken: null
            };

            const callingToken = await chatSDK.getCallingToken();
            expect(callingToken).toEqual(chatSDK.chatToken.token);
        });

        it('[LiveChatV1] ChatSDK.getCurrentLiveChatContext() should return chat session data', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            await chatSDK.startChat();

            const chatContext = await chatSDK.getCurrentLiveChatContext();

            expect(Object.keys(chatContext).includes('chatToken')).toBe(true);
            expect(Object.keys(chatContext).includes('requestId')).toBe(true);
        });

        it('ChatSDK.getCurrentLiveChatContext() with empty chatToken should return an empty chat session data', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve());

            const chatContext = await chatSDK.getCurrentLiveChatContext();

            expect(Object.keys(chatContext).length).toBe(0);
            expect(Object.keys(chatContext).includes('chatToken')).toBe(false);
            expect(Object.keys(chatContext).includes('requestId')).toBe(false);
        });

        it('ChatSDK.getConversationDetails() should call OCClient.getLWIDetails()', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.IC3Client = {
                initialize: jest.fn(),
                joinConversation: jest.fn()
            }

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({
                State: 'state',
                ConversationId: 'id',
                AgentAcceptedOn: 'agentAcceptedOn'
            });

            await chatSDK.getConversationDetails();

            expect(chatSDK.OCClient.getLWIDetails).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.getConversationDetails() should return "{}" and not throw exception if OCClient.getLWIDetails() fails ', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockRejectedValue(new Error('Async error message'));
            const conversationDetails = await chatSDK.getConversationDetails();

            expect(conversationDetails).toEqual({});
            expect(chatSDK.OCClient.getLWIDetails).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.getConversationDetails() with authenticatedUserToken should pass it to OCClient.getLWIDetails()', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const optionalParams = {
                authenticatedUserToken: 'authenticatedUserToken'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatConfig').mockResolvedValue(Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {}
            }));

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({
                State: 'state',
                ConversationId: 'id',
                AgentAcceptedOn: 'agentAcceptedOn'
            });

            await chatSDK.startChat();
            chatSDK.authenticatedUserToken = optionalParams.authenticatedUserToken;

            await chatSDK.getConversationDetails();

            expect(chatSDK.OCClient.getLWIDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getLWIDetails.mock.calls[0][1]).toMatchObject(optionalParams);
        });

        it('ChatSDK.getConversationDetails() should pass reconnectId to OCClient.getLWIDetails() if any on Chat Reconnect', async () => {
            const chatSDKConfig = {
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            chatSDK.reconnectId = 'reconnectId';

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({
                State: 'state',
                ConversationId: 'id',
                AgentAcceptedOn: 'agentAcceptedOn'
            });

            await chatSDK.startChat();

            await chatSDK.getConversationDetails();

            expect(chatSDK.OCClient.getLWIDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getLWIDetails.mock.calls[0][1].reconnectId).toMatch(chatSDK.reconnectId);
        });

        it('[LiveChatV1] ChatSDK.getConversationDetails() should pass reconnectId to OCClient.getLWIDetails() if any on Persistent Chat', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 1
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isPersistentChat = true;
            global.setInterval = jest.fn() as unknown as typeof setInterval;
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.reconnectId = 'reconnectId';

            chatSDK.IC3Client.initialize = jest.fn();
            chatSDK.IC3Client.joinConversation = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve({
                reconnectid: 'reconnectid'
            }));
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({
                State: 'state',
                ConversationId: 'id',
                AgentAcceptedOn: 'agentAcceptedOn'
            });

            await chatSDK.startChat();
            await chatSDK.getConversationDetails();

            expect(chatSDK.OCClient.getLWIDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getLWIDetails.mock.calls[0][1].reconnectId).toMatch(chatSDK.reconnectId);
        });

        it("ChatSDK.getConversationDetails() with liveChatContext should fetch conversation details from liveChatContext", async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const chatToken = {
                ChatId: 'ChatId',
                Token: 'Token',
                RegionGtms: '{}'
            };

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve(chatToken));
            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve(chatToken));
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();

            const liveChatContext = {
                requestId: 'requestId',
                chatToken: {
                    chatId: 'chatId',
                    token: 'token'
                }
            }

            await chatSDK.getConversationDetails({liveChatContext});

            expect(chatSDK.OCClient.getLWIDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getLWIDetails.mock.calls[0][0]).toBe(liveChatContext.requestId);
            expect(chatSDK.OCClient.getLWIDetails.mock.calls[0][0]).not.toBe(chatSDK.requestId);
        });

        it('[LiveChatV1] ChatSDK.getMessages() supplies roles without mutating IC3 history', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();

            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockResolvedValue(Promise.resolve({
                getMessages: () => {}
            }));

            await chatSDK.startChat();

            const history = [
                { messageType: "UserMessage", properties: { tags: "public,translated" } },
                { messageType: "UserMessage", properties: { tags: ["system"] }, tags: [] },
                { messageType: "UserMessage", sender: { id: "/contacts/8:customer" } },
                { messageType: "UserMessage", tags: [] },
                { messageType: "UserMessage", tags: [], properties: { tags: '["public"' } },
                { messageType: "UserMessage", tags: [], properties: { tags: 42 } },
                { messageType: "UserMessage", tags: [], properties: { tags: null } },
                { messageType: "UserMessage", tags: ["system"], properties: { tags: 42 } },
                { messageType: "UserMessage" },
                { messageType: "UserMessage", role: "agent" }
            ];
            jest.spyOn(chatSDK.conversation, 'getMessages').mockResolvedValue(history);

            const messages: OmnichannelMessage[] = await chatSDK.getMessages();
            expect(chatSDK.conversation.getMessages).toHaveBeenCalledTimes(1);
            expect(messages.map(message => message.role)).toEqual([
                "agent", "system", "user", "bot", "unknown", "unknown", "unknown", "system", "unknown", "agent"
            ]);
            expect(history[0]).not.toHaveProperty("role");
        });

        it('ChatSDK.getMessages() should call conversation.getMessages()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                getMessages: () => {}
            }));

            await chatSDK.startChat();

            jest.spyOn(chatSDK.conversation, 'getMessages').mockResolvedValue(Promise.resolve());

            await chatSDK.getMessages();
            expect(chatSDK.conversation.getMessages).toHaveBeenCalledTimes(1);
        });

        describe('send-error diagnostics', () => {
            const createSendSDK = async (sendMessage: jest.Mock) => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.getChatToken = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;
                await chatSDK.initialize();
                chatSDK.OCClient = { sessionInit: jest.fn(), createConversation: jest.fn() };
                chatSDK.AMSClient = { initialize: jest.fn() };
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(undefined);
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue({ sendMessage });
                await chatSDK.startChat();
                chatSDK.scenarioMarker.failScenario = jest.fn();
                return chatSDK;
            };

            it.each([
                [{ statusCode: 429, code: 'TooManyRequests', response: { headers: { 'retry-after': '2' } } }, 429, 'TooManyRequests', 2000],
                [{ response: { status: 503, headers: { 'Retry-After': '1.5' } }, code: 'ServiceUnavailable' }, 503, 'ServiceUnavailable', 1500],
                [{ status: 410, code: 'ClosedConversation' }, 410, 'ClosedConversation', undefined],
                [{ httpResponseStatusCode: 401, errorCode: 'Unauthorized' }, 401, 'Unauthorized', undefined],
                [{ httpStatusCode: '403' }, 403, undefined, undefined],
                [{ statusCode: 500, response: { headers: { get: (name: string) => name === 'retry-after' ? '3' : undefined } } }, 500, undefined, 3000],
                [{ statusCode: 429, retryAfterMs: 250 }, 429, undefined, 250],
                [{ statusCode: 429, response: { headers: { 'x-ms-retry-after-ms': '125' } } }, 429, undefined, 125],
                [{ statusCode: 503, code: 503, errorCode: 'ServiceUnavailable' }, 503, 'ServiceUnavailable', undefined],
                [{ code: 'invalid code', errorCode: 'ERR_NETWORK' }, undefined, 'ERR_NETWORK', undefined],
                [{ statusCode: 429, response: { headers: { 'retry-after-ms': '300', 'x-ms-retry-after-ms': '125' } } }, 429, undefined, 300],
                [{ statusCode: 429, retryAfterMs: 1e300 }, 429, undefined, 2147483647],
                [{ statusCode: 429, response: { headers: { 'retry-after': '99999999999' } } }, 429, undefined, 2147483647],
                [{ statusCode: 429, response: { headers: { 'x-ms-retry-after-ms': '99999999999' } } }, 429, undefined, 2147483647],
                [Object.assign(new TypeError('synthetic network failure'), { code: 'ERR_NETWORK' }), undefined, 'ERR_NETWORK', undefined]
            ])('preserves structured transport diagnostics (case %#)', async (error, status, code, retryAfterMs) => {
                const sendMessage = jest.fn().mockRejectedValue(error);
                const chatSDK = await createSendSDK(sendMessage);
                await expect(chatSDK.sendMessage({ content: 'synthetic message' })).rejects.toMatchObject({
                    message: ChatSDKErrorName.ChatSDKSendMessageFailed,
                    httpResponseStatusCode: status,
                    code,
                    retryAfterMs
                });
                expect(sendMessage).toHaveBeenCalledTimes(1);
                expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
                expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(
                    expect.any(String), expect.objectContaining({ HttpStatus: String(status ?? 'None') })
                );
            });

            it.each([
                null,
                undefined,
                'synthetic rejection',
                { statusCode: NaN, code: {}, retryAfterMs: Infinity },
                { status: 700, code: 'not an error code', retryAfterMs: -1 },
                { statusCode: 429.5, code: 'A'.repeat(129), response: { headers: { 'retry-after': 'invalid' } } },
                { statusCode: Infinity, response: { headers: { 'retry-after': '-1' } } }
            ])('keeps generic errors for unavailable or malformed diagnostics (case %#)', async error => {
                const chatSDK = await createSendSDK(jest.fn().mockRejectedValue(error));
                await expect(chatSDK.sendMessage({ content: 'synthetic message' })).rejects.toMatchObject({
                    message: ChatSDKErrorName.ChatSDKSendMessageFailed,
                    httpResponseStatusCode: undefined,
                    code: undefined,
                    retryAfterMs: undefined
                });
            });

            it.each([
                ['Tue, 01 Dec 2026 00:00:03 GMT', 3000],
                ['Mon, 30 Nov 2026 23:59:59 GMT', 0],
                ['Fri, 31 Dec 9999 23:59:59 GMT', 2147483647]
            ])('converts Retry-After HTTP dates without retrying (%s)', async (retryAfter, expected) => {
                const now = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 1));
                try {
                    const sendMessage = jest.fn().mockRejectedValue({ response: { status: 429, headers: { 'retry-after': retryAfter } } });
                    const chatSDK = await createSendSDK(sendMessage);
                    await expect(chatSDK.sendMessage({ content: 'synthetic message' })).rejects.toMatchObject({
                        httpResponseStatusCode: 429,
                        retryAfterMs: expected
                    });
                    expect(sendMessage).toHaveBeenCalledTimes(1);
                } finally {
                    now.mockRestore();
                }
            });

            it('keeps raw transport data out of the wrapper and failure telemetry', async () => {
                const error = Object.assign(new Error('synthetic private payload'), {
                    statusCode: 503,
                    code: 'ServiceUnavailable',
                    request: { body: 'synthetic private payload' },
                    response: { body: 'synthetic private payload', headers: { authorization: 'synthetic credential' } }
                });
                const chatSDK = await createSendSDK(jest.fn().mockRejectedValue(error));
                const wrapped = await chatSDK.sendMessage({ content: 'synthetic message' }).catch((failure: unknown) => failure);
                expect(wrapped).toBeInstanceOf(ChatSDKError);
                expect(String(wrapped)).toBe(ChatSDKErrorName.ChatSDKSendMessageFailed);
                expect(wrapped).not.toHaveProperty('cause');
                expect(wrapped).not.toHaveProperty('request');
                expect(wrapped).not.toHaveProperty('response');
                expect(JSON.stringify(wrapped)).not.toContain('synthetic private payload');
                expect(JSON.stringify(chatSDK.scenarioMarker.failScenario.mock.calls)).not.toContain('synthetic private payload');
                expect(JSON.stringify(chatSDK.scenarioMarker.failScenario.mock.calls)).not.toContain('synthetic credential');
                expect(chatSDK.scenarioMarker.failScenario).toHaveBeenCalledWith(
                    expect.any(String), expect.objectContaining({ HttpStatus: '503' })
                );
                expect(JSON.stringify(chatSDK.scenarioMarker.failScenario.mock.calls)).not.toContain('ServiceUnavailable');
            });

            it('preserves successful sends without retrying', async () => {
                const result = { id: 'synthetic-server-id' };
                const sendMessage = jest.fn().mockResolvedValue(result);
                const chatSDK = await createSendSDK(sendMessage);
                await expect(chatSDK.sendMessage({ content: 'synthetic message' })).resolves.toBe(result);
                expect(sendMessage).toHaveBeenCalledTimes(1);
                expect(chatSDK.scenarioMarker.failScenario).not.toHaveBeenCalled();
            });
        });

        it('ChatSDK.sendMessage() should call conversation.sendMessage()', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            const message = {
                content: 'content'
            };

            await chatSDK.sendMessage(message);

            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);
        });

        describe('data masking matched spans', () => {
            const ruleA = String.raw`(?<![Rr][Ee][Ff])(?<![Pp][Oo][Ll][Ii][Cc][Yy])(?<![Cc][Aa][Ss][Ee])(?<![Ii][Nn][Vv][Oo][Ii][Cc][Ee])(?<![Oo][Rr][Dd][Ee][Rr])(?<![Tt][Ii][Cc][Kk][Ee][Tt])\d(?=\d{0,9}(?<=\b3(?:0[0-5]|6|8|9)\d{0,9})\d{4}\b)`;
            const ruleB = String.raw`\b(?<!\+)(?<!\+\d\s)(?<!\+\d{2}\s)(?<!\+\d{3}\s)(?<!\(0\)\s)[1-9]\d{2}(?:[-\s.]?\d{3}){2}\b`;

            it.each([
                { name: 'rule A', pattern: ruleA, fallback: false },
                { name: 'rule A fallback', pattern: ruleA, fallback: true }
            ])('$name masks every selected digit at its own position', ({ pattern, fallback }) => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.dataMaskingRules = { rules: [{ id: 'A', regex: pattern }] };
                const OriginalRegExp = global.RegExp;
                const regExp = jest.spyOn(global, 'RegExp').mockImplementation((source, flags) => {
                    if (fallback && source === pattern) {
                        throw new SyntaxError('invalid group specifier name');
                    }
                    return new OriginalRegExp(source, flags);
                });
                try {
                    chatSDK['compileDataMaskingRegex']();
                } finally {
                    regExp.mockRestore();
                }

                for (const [content, expected] of [
                    ['30012345678901', '##########8901'],
                    ['3 and 30012345678901', '3 and ##########8901'],
                    ['30012345678901 and 30012345678901', '##########8901 and ##########8901'],
                    ['300 and 30012345678901 end', '300 and ##########8901 end']
                ]) {
                    expect(chatSDK['transformMessage']({ content }).content).toBe(expected);
                }
            });

            it('masks from the start of the input when a previous call left the shared regex lastIndex non-zero', () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.dataMaskingRules = { rules: [{ id: 'B', regex: ruleB }] };
                chatSDK['compileDataMaskingRegex']();

                chatSDK['regexCompiledForDataMasking'][0].lastIndex = 5;

                expect(chatSDK['transformMessage']({ content: '555-123-456 ok' }).content).toBe('########### ok');
            });

            it('keeps line breaks inside a matched span unmasked', () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.dataMaskingRules = { rules: [{ id: 'S', regex: String.raw`a[\s\S]+b` }] };
                chatSDK['compileDataMaskingRegex']();

                for (const sep of ['\n', '\r', '\r\n']) {
                    expect(chatSDK['transformMessage']({ content: `x a${sep}b y` }).content).toBe(`x #${sep}# y`);
                }
            });

            it.each([
                { name: 'rule B', pattern: ruleB, fallback: false },
                { name: 'rule B fallback', pattern: ruleB, fallback: true }
            ])('$name masks complete phone spans without changing other text', ({ pattern, fallback }) => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.dataMaskingRules = { rules: [{ id: 'B', regex: pattern }] };
                const OriginalRegExp = global.RegExp;
                const regExp = jest.spyOn(global, 'RegExp').mockImplementation((source, flags) => {
                    if (fallback && source === pattern) {
                        throw new SyntaxError('invalid group specifier name');
                    }
                    return new OriginalRegExp(source, flags);
                });
                try {
                    chatSDK['compileDataMaskingRegex']();
                } finally {
                    regExp.mockRestore();
                }

                for (const [content, expected] of [
                    ['30012345678901', '30012345678901'],
                    ['3 and 30012345678901', '3 and 30012345678901'],
                    ['call 555-123-456 now', 'call ########### now'],
                    ['555-123-456 and 555-123-456', '########### and ###########'],
                    ['+1 555-123-456 and 555-123-456', '+1 555-123-456 and ###########']
                ]) {
                    expect(chatSDK['transformMessage']({ content }).content).toBe(expected);
                }
            });

            it('preserves an identical excluded phone span before the match', () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.dataMaskingRules = { rules: [{ id: 'B', regex: ruleB }] };
                chatSDK['compileDataMaskingRegex']();

                expect(chatSDK['transformMessage']({ content: '+1 555-123-456 and 555-123-456' }).content)
                    .toBe('+1 555-123-456 and ###########');
            });

            it('keeps line breaks unmasked inside a matched span and masks with a literal configured mask character', () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                    dataMasking: { disable: false, maskingCharacter: '$' }
                });
                chatSDK.dataMaskingRules = {
                    rules: [{ id: 'first', regex: 'secret\\nvalue' }, { id: 'second', regex: 'end' }]
                };
                chatSDK['compileDataMaskingRegex']();

                expect(chatSDK['transformMessage']({ content: 'secret\nvalue end' }).content)
                    .toBe('$$$$$$\n$$$$$ $$$');
            });

            it('applies later rules to the output of earlier rules', () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.dataMaskingRules = {
                    rules: [{ id: 'first', regex: 'secret' }, { id: 'second', regex: '#{6} end' }]
                };
                chatSDK['compileDataMaskingRegex']();

                expect(chatSDK['transformMessage']({ content: 'secret end' }).content).toBe('##########');
            });
        });

        it('[LiveChatV2] ChatSDK.sendMessage() should mask characters if enabled', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            chatSDK.chatSDKConfig = {
                dataMasking: {
                    disable: false,
                    maskingCharacter: '#'
                }
            }

            const maskingRule : MaskingRule = {
                id: "SSN",
                regex : "\\b(?!000|666|9)\\d{3}[- ]?(?!00)\\d{2}[- ]?(?!0000)\\d{4}\\b"
            };

            chatSDK.dataMaskingRules = { rules : [maskingRule] } as MaskingRules;
            chatSDK['compileDataMaskingRegex']();

            const messageToSend = {
                content: 'Sending my SSN 514-12-3456'
            }

            await chatSDK.sendMessage(messageToSend);

            expect(chatSDK.chatSDKConfig.dataMasking.disable).toBe(false);
            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);

            // Verify the message content was masked
            const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[0][0];
            expect(sentMessage.content).toBe('Sending my SSN ###########');
        });

        it('[LiveChatV2] ChatSDK.sendMessage() should NOT mask characters if disabled', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            chatSDK.chatSDKConfig = {
                dataMasking: {
                    disable: true,
                    maskingCharacter: '#'
                }
            }

            const maskingRule : MaskingRule = {
                id: "SSN",
                regex : "\\b(?!000|666|9)\\d{3}[- ]?(?!00)\\d{2}[- ]?(?!0000)\\d{4}\\b"
            };

            chatSDK.dataMaskingRules = { rules : [maskingRule] } as MaskingRules;

            const messageToSend = {
                content: 'Sending my SSN 514-12-3456'
            }

            await chatSDK.sendMessage(messageToSend);

            expect(chatSDK.chatSDKConfig.dataMasking.disable).toBe(true);
            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);

            // Verify the message content was NOT masked
            const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[0][0];
            expect(sentMessage.content).toBe(messageToSend.content);
        });

        it('[LiveChatV2] ChatSDK.sendMessage() should not crash with invalid regex pattern', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            chatSDK.chatSDKConfig = {
                dataMasking: {
                    disable: false,
                    maskingCharacter: '#'
                }
            }

            // Invalid regex with unbalanced brackets
            const invalidMaskingRule : MaskingRule = {
                id: "INVALID",
                regex : "[invalid(regex"
            };

            chatSDK.dataMaskingRules = { rules : [invalidMaskingRule] } as MaskingRules;

            const messageToSend = {
                content: 'This is a test message'
            }

            // Should not throw error, message should be sent unchanged
            await chatSDK.sendMessage(messageToSend);

            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);

            // Verify the message content was sent unchanged due to invalid regex
            const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[0][0];
            expect(sentMessage.content).toBe(messageToSend.content);
        });

        it('[LiveChatV2] ChatSDK.sendMessage() should not hang with zero-width match regex', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            chatSDK.chatSDKConfig = {
                dataMasking: {
                    disable: false,
                    maskingCharacter: '#'
                }
            }

            // Regex that matches zero-width (empty string), which would cause infinite loop
            const zeroWidthMaskingRule : MaskingRule = {
                id: "ZERO_WIDTH",
                regex : "a*"  // matches zero or more 'a', including empty string
            };

            chatSDK.dataMaskingRules = { rules : [zeroWidthMaskingRule] } as MaskingRules;

            const messageToSend = {
                content: 'This is a test message'
            }

            // Should not hang, message should be sent (possibly partially masked)
            await chatSDK.sendMessage(messageToSend);

            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);

            // Should have been called, content may be modified or not depending on the implementation
            const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[0][0];
            expect(sentMessage.content).toBeDefined();
        });

        it('[LiveChatV2] ChatSDK.sendMessage() should continue masking with valid rules even if one rule is invalid', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            chatSDK.chatSDKConfig = {
                dataMasking: {
                    disable: false,
                    maskingCharacter: '#'
                }
            }

            // Mix of valid and invalid rules
            const invalidMaskingRule : MaskingRule = {
                id: "INVALID",
                regex : "[invalid(regex"
            };

            const validMaskingRule : MaskingRule = {
                id: "VALID",
                regex : "\\d{3}-\\d{2}-\\d{4}"  // Simple SSN pattern
            };

            chatSDK.dataMaskingRules = { rules : [invalidMaskingRule, validMaskingRule] } as MaskingRules;
            chatSDK['compileDataMaskingRegex']();

            const messageToSend = {
                content: 'My SSN is 123-45-6789'
            }

            await chatSDK.sendMessage(messageToSend);

            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);

            // Valid rule should have masked the SSN (all characters including hyphens)
            const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[0][0];
            expect(sentMessage.content).toBe('My SSN is ###########');
        });

        const dinersMaskingPattern = String.raw`(?<![Rr][Ee][Ff])(?<![Pp][Oo][Ll][Ii][Cc][Yy])(?<![Cc][Aa][Ss][Ee])(?<![Ii][Nn][Vv][Oo][Ii][Cc][Ee])(?<![Oo][Rr][Dd][Ee][Rr])(?<![Tt][Ii][Cc][Kk][Ee][Tt])\d(?=\d{0,9}(?<=\b3(?:0[0-5]|6|8|9)\d{0,9})\d{4}\b)`;
        const phoneMaskingPattern = String.raw`\b(?<!\+)(?<!\+\d\s)(?<!\+\d{2}\s)(?<!\+\d{3}\s)(?<!\(0\)\s)[1-9]\d{2}(?:[-\s.]?\d{3}){2}\b`;

        it.each([
            {
                name: 'Diners',
                pattern: dinersMaskingPattern,
                input: '30012345678901',
                expected: '##########8901',
                cases: ['3 and 30012345678901', 'ref30012345678901', 'ref\n30012345678901', '36123456', '3001234567890123',
                    'invoice30012345678901', 'x30012345678901', '!30012345678901', ' 30012345678901',
                    'x3001234567890123', '!3001234567890123', 'x'.repeat(10000) + ' 30012345678901',
                    ' 30012345678901'.repeat(200)]
            },
            {
                name: 'phone',
                pattern: phoneMaskingPattern,
                input: 'call 555-123-456 now',
                expected: 'call ########### now',
                cases: ['+1 555-123-456 and 555-123-456', '(0) 791112345', '+\n555123456', '5551234567', '+1234 555123456',
                    '+123 555123456', '+12 555123456', '+1 555123456', '+555123456', '(0) 555123456',
                    'x'.repeat(10000) + ' +123 555123456 555123456', ' +123 555123456 555123456'.repeat(200)]
            }
        ])('masks with the captured $name rule when lookbehind is rejected', ({ pattern, input, expected, cases }) => {
            const native = new OmnichannelChatSDK(omnichannelConfig);
            native.dataMaskingRules = { rules: [{ id: 'native', regex: pattern }] };
            native['compileDataMaskingRegex']();
            expect(native['transformMessage']({ content: input }).content).toBe(expected);

            const fallback = new OmnichannelChatSDK(omnichannelConfig);
            fallback.dataMaskingRules = { rules: [{ id: 'fallback', regex: pattern }] };
            const OriginalRegExp = global.RegExp;
            const regExp = jest.spyOn(global, 'RegExp').mockImplementation((source, flags) => {
                if (source === pattern) {
                    throw new SyntaxError('invalid group specifier name');
                }
                return new OriginalRegExp(source, flags);
            });
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            try {
                fallback['compileDataMaskingRegex']();
            } finally {
                regExp.mockRestore();
                consoleError.mockRestore();
            }

            expect(fallback.regexCompiledForDataMasking).toHaveLength(1);
            expect(fallback.regexCompiledForDataMasking[0].source).not.toMatch(/\(\?<|\(\?i\)/);
            expect(fallback['transformMessage']({ content: input }).content).toBe(expected);
            const fallbackRegex = fallback['regexCompiledForDataMasking'][0];
            const filter = fallback['maskingRegexFilters'].get(fallbackRegex);
            expect(filter).toBeDefined();
            const longInput = 'x'.repeat(10000) + ' ' + input;
            fallbackRegex.lastIndex = 0;
            const candidate = fallbackRegex.exec(longInput);
            expect(candidate).not.toBeNull();
            const slice = jest.spyOn(String.prototype, 'slice');
            try {
                filter!(longInput, candidate!);
                for (const [start, end] of slice.mock.calls) {
                    expect(end).toBeDefined();
                    expect(end! - start!).toBeLessThanOrEqual(pattern === dinersMaskingPattern ? 13 : 5);
                }
                expect(slice).toHaveBeenCalledTimes(pattern === dinersMaskingPattern ? 2 : 1);
            } finally {
                slice.mockRestore();
                fallbackRegex.lastIndex = 0;
            }
            const matches = (sdk: ChatSDK, content: string, start: number) => {
                const regex = sdk['regexCompiledForDataMasking'][0];
                const filter = sdk['maskingRegexFilters'].get(regex);
                const result: { index: number; text: string }[] = [];
                regex.lastIndex = start;
                let match: RegExpExecArray | null;
                while ((match = regex.exec(content)) !== null) {
                    if (filter && !filter(content, match)) {
                        regex.lastIndex = match.index + 1;
                        continue;
                    }
                    result.push({ index: match.index, text: match[0] });
                }
                return result;
            };
            const generatedCases: string[] = [];
            if (pattern === dinersMaskingPattern) {
                for (const prefix of ['', '3 ', 'ref', 'ref\n', '!', 'ticket ']) {
                    for (const cardPrefix of ['300', '305', '306', '36', '38', '39', '30']) {
                        for (let length = 0; length <= 18; length++) {
                            generatedCases.push(`${prefix}${cardPrefix}${'012345678901234567'.slice(0, length)} end`);
                        }
                    }
                }
            } else {
                for (const prefix of ['', '+', '+1 ', '+12 ', '+123 ', '+1234 ', '(0) ', '+\n', 'x', '9 ']) {
                    for (const separator of ['', '-', ' ', '.', '\n']) {
                        for (const suffix of ['', '7', 'x', ' ', ' 555123456']) {
                            generatedCases.push(`${prefix}555${separator}123${separator}456${suffix}`);
                        }
                    }
                }
            }
            const edgeCases = ['', '😀 30012345678901 36123456789012', '+1 555123456 and 555123456',
                '555123456 555123456', '30012345678901 30012345678901', 'é555123456'];
            for (const content of [...cases, ...edgeCases, ...generatedCases]) {
                expect(fallback['transformMessage']({ content }).content)
                    .toBe(native['transformMessage']({ content }).content);
                for (const start of [0, 1, 2]) {
                    expect(matches(fallback, content, start)).toEqual(matches(native, content, start));
                    expect(matches(fallback, content, start)).toEqual(matches(native, content, start));
                }
            }
        });

        it('applies a leading case-insensitive modifier when the engine rejects it', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.dataMaskingRules = {
                rules: [{ id: 'case-insensitive', regex: '(?i)secret' }]
            };
            const OriginalRegExp = global.RegExp;
            const regExp = jest.spyOn(global, 'RegExp').mockImplementation((pattern, flags) => {
                if (pattern === '(?i)secret') {
                    throw new SyntaxError('invalid group specifier name');
                }
                return new OriginalRegExp(pattern, flags);
            });
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            try {
                chatSDK['compileDataMaskingRegex']();
            } finally {
                regExp.mockRestore();
                consoleError.mockRestore();
            }

            const message = chatSDK['transformMessage']({ content: 'SECRET secret' });
            expect(message.content).toBe('###### ######');
        });

        it('keeps the original expression when the engine accepts the modifier', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            const OriginalRegExp = global.RegExp;
            const regExp = jest.spyOn(global, 'RegExp').mockImplementation((pattern, flags) => {
                if (pattern === '(?i)secret') {
                    return new OriginalRegExp('secret', 'gi');
                }
                return new OriginalRegExp(pattern, flags);
            });
            chatSDK.dataMaskingRules = {
                rules: [{ id: 'case-insensitive', regex: '(?i)secret' }]
            };
            try {
                chatSDK['compileDataMaskingRegex']();
                expect(regExp).toHaveBeenCalledTimes(1);
                expect(regExp).toHaveBeenCalledWith('(?i)secret', 'g');
            } finally {
                regExp.mockRestore();
            }
            expect(chatSDK['transformMessage']({ content: 'SECRET' }).content).toBe('######');
        });

        it('reports an engine-rejected masking rule and still applies the other rules', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            const rejectedPattern = '(?<=prefix)secret';
            const OriginalRegExp = global.RegExp;
            const warning = jest.spyOn(AriaTelemetry, 'warn');
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            const regExp = jest.spyOn(global, 'RegExp').mockImplementation((pattern, flags) => {
                if (pattern === rejectedPattern) {
                    throw new SyntaxError(`invalid regex: ${rejectedPattern}`);
                }
                return new OriginalRegExp(pattern, flags);
            });

            try {
                chatSDK.dataMaskingRules = {
                    rules: [
                        { id: 'first', regex: 'alpha' },
                        { id: 'rejected', regex: rejectedPattern },
                        { id: 'last', regex: 'omega' }
                    ]
                };
                chatSDK['compileDataMaskingRegex']();
                expect(consoleError).toHaveBeenCalledWith('Error compiling data masking rule 1: SyntaxError');
                expect(JSON.stringify(consoleError.mock.calls)).not.toContain(rejectedPattern);
                expect(JSON.stringify(warning.mock.calls)).not.toContain(rejectedPattern);
            } finally {
                regExp.mockRestore();
                consoleError.mockRestore();
            }

            const message = chatSDK['transformMessage']({ content: 'alpha prefixsecret omega' });
            expect(message.content).toBe('##### prefixsecret #####');
            expect(warning).toHaveBeenCalledWith(
                {
                    ChatSDKRuntimeId: chatSDK.runtimeId,
                    Event: 'DataMaskingRuleCompilationFailed',
                    OrgId: omnichannelConfig.orgId,
                    OrgUrl: omnichannelConfig.orgUrl,
                    WidgetId: omnichannelConfig.widgetId,
                    RequestId: chatSDK.requestId,
                    RuleIndex: 1
                },
                expect.anything()
            );
            warning.mockRestore();
        });

        it('continues compiling rules when warning telemetry fails', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.dataMaskingRules = {
                rules: [
                    { id: 'invalid', regex: '[' },
                    { id: 'valid', regex: 'secret' }
                ]
            };
            const warning = jest.spyOn(AriaTelemetry, 'warn').mockImplementation(() => {
                throw new Error('telemetry failure');
            });
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            try {
                expect(() => chatSDK['compileDataMaskingRegex']()).not.toThrow();
                expect(chatSDK['transformMessage']({ content: 'secret' }).content).toBe('######');
                expect(consoleError).toHaveBeenCalledTimes(2);
            } finally {
                warning.mockRestore();
                consoleError.mockRestore();
            }
        });

        it('reports a rule when the case-insensitive fallback also fails', () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.dataMaskingRules = { rules: [{ id: 'invalid', regex: '(?i)[' }] };
            const warning = jest.spyOn(AriaTelemetry, 'warn');
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            try {
                chatSDK['compileDataMaskingRegex']();
                expect(warning).toHaveBeenCalledTimes(1);
                expect(warning).toHaveBeenCalledWith(
                    expect.objectContaining({ Event: 'DataMaskingRuleCompilationFailed', RuleIndex: 0 }),
                    expect.anything()
                );
            } finally {
                warning.mockRestore();
                consoleError.mockRestore();
            }
        });

        it('[LiveChatV2] ChatSDK.sendMessage() should mask phone numbers with complex regex pattern', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn(),
                sendTypingIndicator: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            chatSDK.chatSDKConfig = {
                dataMasking: {
                    disable: false,
                    maskingCharacter: '#'
                }
            }

            // Complex phone number regex with negative lookbehind and lookahead
            const phoneNumberMaskingRule : MaskingRule = {
                id: "PHONE_NUMBER",
                regex : "(?<!\\d)(?<!\\+)(?<!\\+\\d)(?<!\\+\\d{2})(?<!\\+\\d{3})(?<!\\+\\d\\s)(?<!\\+\\d{2}\\s)(?<!\\+\\d{3}\\s)(?:[1-9]\\d{2}[-\\s]?\\d{3}[-\\s]?\\d{3}|[1-9]\\d{8})(?!\\d)"
            };

            chatSDK.dataMaskingRules = { rules : [phoneNumberMaskingRule] } as MaskingRules;
            chatSDK['compileDataMaskingRegex']();

            // Test cases for phone numbers that should be masked
            const testCases = [
                {
                    input: 'Call me at 123-456-789',
                    expected: 'Call me at ###########',
                    description: 'hyphenated phone number'
                },
                {
                    input: 'My number is 123 456 789',
                    expected: 'My number is ###########',
                    description: 'space-separated phone number'
                },
                {
                    input: 'Contact: 123456789',
                    expected: 'Contact: #########',
                    description: 'continuous phone number'
                },
                {
                    input: 'Numbers: 987654321 and 123-456-789',
                    expected: 'Numbers: ######### and ###########',
                    description: 'multiple phone numbers'
                }
            ];

            for (const testCase of testCases) {
                const messageToSend = {
                    content: testCase.input
                };

                await chatSDK.sendMessage(messageToSend);

                const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[(chatSDK.conversation.sendMessage as jest.Mock).mock.calls.length - 1][0];
                expect(sentMessage.content).toBe(testCase.expected);
            }

            // Test cases for text that should NOT be masked
            const noMaskTestCases = [
                {
                    input: 'Phone +1234567890 should not mask international format',
                    description: 'international phone with plus prefix'
                },
                {
                    input: 'Number 0123456789 should not mask (starts with 0)',
                    description: 'phone number starting with 0'
                },
                {
                    input: 'ID 12345678901 should not mask (too long)',
                    description: 'number too long to be phone'
                },
                {
                    input: 'Code 12 should not mask (too short)',
                    description: 'number too short to be phone'
                }
            ];

            for (const testCase of noMaskTestCases) {
                const messageToSend = {
                    content: testCase.input
                };

                await chatSDK.sendMessage(messageToSend);

                const sentMessage = (chatSDK.conversation.sendMessage as jest.Mock).mock.calls[(chatSDK.conversation.sendMessage as jest.Mock).mock.calls.length - 1][0];
                expect(sentMessage.content).toBe(testCase.input); // Should remain unchanged
            }

            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(testCases.length + noMaskTestCases.length);
        });

        it('ChatSDK.sendTypingEvent() should call OCClient.sendTypingIndicator()', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                sendTypingIndicator: jest.fn().mockResolvedValue(undefined),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendTyping: jest.fn()
            }));

            await chatSDK.startChat();
            await chatSDK.sendTypingEvent();

            expect(chatSDK.OCClient.sendTypingIndicator).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation.sendTyping).toHaveBeenCalledTimes(1);
        });

        it('[LiveChatV2] ChatSDK.sendTypingEvent() should call conversation.sendTyping() even if OCClient.sendTypingIndicator() rejects', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                sendTypingIndicator: jest.fn().mockRejectedValue({ status: 404 }),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendTyping: jest.fn()
            }));

            await chatSDK.startChat();
            await chatSDK.sendTypingEvent();

            expect(chatSDK.OCClient.sendTypingIndicator).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation.sendTyping).toHaveBeenCalledTimes(1);
        });

        it('[LiveChatV2] ChatSDK.sendTypingEvent() should return early without throwing if conversation is null', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                sendTypingIndicator: jest.fn().mockRejectedValue({ status: 404 }),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve(undefined));

            await chatSDK.startChat();

            await expect(chatSDK.sendTypingEvent()).resolves.toBeUndefined();
        });

        it('[LiveChatV1] ChatSDK.uploadFileAttachment() should call conversation.sendFileData() & conversation.sendFileMessage()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();

            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockResolvedValue(Promise.resolve({
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                sendFileData: (fileInfo: IFileInfo, fileSharingProtocolType: FileSharingProtocolType) => {},
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                sendFileMessage: (fileMetaData: IFileMetadata, message: IMessage) => {}
            }));

            await chatSDK.startChat();

            jest.spyOn(chatSDK.conversation, 'sendFileData').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.conversation, 'sendFileMessage').mockResolvedValue(Promise.resolve());

            const fileInfo = {};
            await chatSDK.uploadFileAttachment(fileInfo);
            expect(chatSDK.conversation.sendFileData).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation.sendFileMessage).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.uploadFileAttachment() should call AMSClient.createObject, AMSClient.uploadDocument() & conversation.sendMessage()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn(),
                createObject: jest.fn(() => Promise.resolve({id: 'id'})),
                uploadDocument: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                sendMessage: jest.fn()
            }));

            await chatSDK.startChat();

            const fileInfo = {};
            await chatSDK.uploadFileAttachment(fileInfo);

            expect(chatSDK.AMSClient.createObject).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.uploadDocument).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation.sendMessage).toHaveBeenCalledTimes(1);
        });

        it('[LiveChatV1] ChatSDK.downloadFileAttachment() should call conversation.downloadFile()', async() => {

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();

            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            const mockOCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            };

            chatSDK.OCClient = mockOCClient;

            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockResolvedValue(Promise.resolve({
                downloadFile: () => {console.log("download")}
            }));

            await chatSDK.startChat();

            jest.spyOn(chatSDK.conversation, 'downloadFile').mockResolvedValue(Promise.resolve());

            const fileMetaData = {};
            await chatSDK.downloadFileAttachment(fileMetaData);
            expect(chatSDK.conversation.downloadFile).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.downloadFileAttachment() should call conversation.downloadFile()', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();

            chatSDK["isAMSClientAllowed"] = true;
            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn(),
                getViewStatus: jest.fn(() => Promise.resolve({view_location: 'view_location'})),
                getView: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue({ disconnect: jest.fn() });

            await chatSDK.startChat();

            const fileMetaData = {};
            await chatSDK.downloadFileAttachment(fileMetaData);

            expect(chatSDK.AMSClient.getViewStatus).toHaveBeenCalledTimes(1);
            expect(chatSDK.AMSClient.getView).toHaveBeenCalledTimes(1);
        });

        describe('downloadFileAttachment scan verdict', () => {
            const metadata = { id: 'file-id', type: 'image/png' };
            const verdicts: [unknown, string][] = [
                [{ status: 'malware' }, 'FileScanMalwareDetected'],
                [{ status: 'in progress' }, 'FileScanInProgress'],
                [undefined, 'FileScanVerdictMissing'],
                [{ status: 'unknown' }, 'FileScanVerdictMissing'],
                [{}, 'FileScanVerdictMissing']
            ];

            function downloadFixture(scan: unknown) {
                const sdk = new OmnichannelChatSDK(omnichannelConfig);
                const blob = new Blob(['image fixture'], { type: 'image/png' });
                const amsClient = {
                    getViewStatus: jest.fn().mockResolvedValue({ view_location: 'fixture-view', scan }),
                    getView: jest.fn().mockResolvedValue(blob)
                };
                sdk.isInitialized = true;
                sdk.liveChatVersion = LiveChatVersion.V2;
                sdk.chatToken = { chatId: 'fixture-chat' };
                sdk.conversation = { disconnect: jest.fn() };
                sdk.isAMSClientAllowed = true;
                sdk.getAMSClient = jest.fn().mockResolvedValue(amsClient);
                sdk.scenarioMarker = {
                    createScope: jest.fn().mockReturnThis(),
                    startScenario: jest.fn(),
                    completeScenario: jest.fn(),
                    failScenario: jest.fn()
                };
                return { sdk, amsClient, blob };
            }

            it.each([true, false])('attributes a delayed download to its original chat (success: %s)', async success => {
                const { sdk, amsClient, blob } = downloadFixture({ status: 'passed' });
                const original = { ChatId: sdk.chatToken.chatId, RequestId: sdk.requestId };
                amsClient.getView.mockImplementationOnce(async () => {
                    sdk.chatToken = { chatId: 'replacement' };
                    sdk.requestId = 'replacement-request';
                    if (!success) throw new Error('download failed');
                    return blob;
                });
                const download = sdk.downloadFileAttachment(metadata);
                if (success) await expect(download).resolves.toBe(blob);
                else await expect(download).rejects.toThrow('DownloadFileAttachmentFailed');
                const event = success ? sdk.scenarioMarker.completeScenario : sdk.scenarioMarker.failScenario;
                expect(event).toHaveBeenCalledWith(expect.any(String), expect.objectContaining(original));
            });

            it('uses the same passed status response to download the typed Blob', async () => {
                const { sdk, amsClient, blob } = downloadFixture({ status: 'passed' });
                amsClient.getViewStatus.mockResolvedValueOnce({ view_location: 'passed-view', scan: { status: 'passed' } })
                    .mockResolvedValue({ view_location: 'later-view', scan: { status: 'malware' } });

                await expect(sdk.downloadFileAttachment(metadata, { requireScanVerdict: true })).resolves.toBe(blob);

                expect(blob.type).toBe('image/png');
                expect(amsClient.getViewStatus).toHaveBeenCalledTimes(1);
                expect(amsClient.getView).toHaveBeenCalledWith(metadata, 'passed-view', undefined);
                expect(sdk.scenarioMarker.completeScenario).toHaveBeenCalledTimes(1);
                expect(sdk.scenarioMarker.failScenario).not.toHaveBeenCalled();
            });

            function framedDownloadClient(): FramedClient {
                const origin = 'https://iframe.example';
                const frame = Object.assign(new EventTarget(), {
                    location: new URL(`${origin}?clientId=fixture&telemetry=false`),
                    postMessage(data: unknown) {
                        frame.dispatchEvent(new MessageEvent('message', { data }));
                    }
                });
                const parent = {
                    location: new URL(origin),
                    addEventListener: jest.fn(),
                    removeEventListener: jest.fn(),
                    postMessage(data: unknown) {
                        const event = new MessageEvent('message', { data, origin });
                        return client.handleEvent(Object.defineProperty(event, 'source', { value: frame }));
                    }
                };
                Object.assign(global, { window: parent });
                const client = new FramedClient(undefined, { baseUrl: origin });
                // Replace only the iframe load and window boundary, not AMS request or response handling.
                Object.assign(client, { clientId: 'fixture', loadIframeState: LoadIframeState.Loaded, targetWindow: frame });
                Object.assign(global, { window: Object.assign(frame, { parent }) });
                jest.isolateModules(() => require('@microsoft/omnichannel-amsclient/lib/IframeCommunicator'));
                Object.assign(global, { window: parent });
                return client;
            }

            describe.each(['frameless', 'framed'])('%s V2 downloads after endChat', transport => {
                const originalWindow = global.window;
                const ams = 'https://ams.example';
                const expiry = 1700000000000;
                const token = `test.${btoa(JSON.stringify({ exp: expiry / 1000 }))}.signature`;
                const file = { ...metadata, id: 'file-A' };
                const requests: string[] = [];
                let credential: string;

                beforeEach(() => {
                    jest.useFakeTimers({ now: expiry - 1, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
                    credential = token;
                    requests.length = 0;
                    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
                        const url = String(input);
                        const auth = new Headers(init?.headers).get('authorization');
                        const owner = auth === `skype_token ${credential}` ? 'A' : auth === 'skype_token token-B' ? 'B' : 'unknown';
                        if (url.endsWith('/skypetokenauth')) return new Response();
                        const status = url.endsWith('/status');
                        requests.push(`${owner}:${status ? 'status' : 'bytes'}`);
                        if (!url.startsWith(`${ams}/v1/objects/file-${owner}/`)) return new Response(null, { status: 403 });
                        return status ? Response.json({ view_location: url.replace('/status', '/bytes'), scan: { status: 'passed' } })
                            : new Response(`file-${owner}`);
                    });
                });

                afterEach(() => {
                    global.window = originalWindow;
                    jest.useRealTimers();
                    jest.restoreAllMocks();
                });

                async function joinedChat() {
                    const sdk = new OmnichannelChatSDK(omnichannelConfig, { telemetry: { disable: true } });
                    sdk.getChatConfig = jest.fn();
                    sdk.isAMSClientAllowed = true;
                    sdk.createConfiguredAMSClient = jest.fn(async () => transport === 'framed' ? framedDownloadClient() : new FramedlessClient());
                    await sdk.initialize();
                    sdk.ACSClient.initialize = jest.fn();
                    sdk.ACSClient.joinConversation = jest.fn().mockResolvedValue({ disconnect: jest.fn() });
                    sdk.OCClient.sessionClose = jest.fn();
                    sdk.OCClient.getLWIDetails = jest.fn().mockResolvedValue({ State: 'Active' });
                    sdk.OCClient.createConversation = jest.fn().mockResolvedValue({
                        ChatId: 'chat-B', Token: 'token-B', RegionGtms: JSON.stringify({ ams })
                    });
                    await sdk.startChat({ liveChatContext: {
                        requestId: 'request-A', sessionId: 'session-A',
                        chatToken: { chatId: 'chat-A', token: credential, expiresIn: '86400', regionGTMS: { ams } }
                    } });
                    return sdk;
                }

                async function endedChat(isSessionEnded = false) {
                    const sdk = await joinedChat();
                    await sdk.endChat({ isSessionEnded });
                    return sdk;
                }

                it.each([
                    ['opaque', 'opaque-A'],
                    ['encrypted', 'header.encrypted.iv.cipher.tag'],
                    ['missing exp', `test.${btoa('{}')}.signature`],
                    ['string exp', `test.${btoa('{"exp":"1800000000"}')}.signature`],
                    ['non-finite exp', `test.${btoa('{"exp":1e999}')}.signature`],
                    ['out-of-range exp', `test.${btoa('{"exp":1e30}')}.signature`],
                    ['expired', `test.${btoa(JSON.stringify({ exp: expiry / 1000 - 1 }))}.signature`]
                ])('discards a token with %s at end without affecting active downloads or transcript routing', async (_, value) => {
                    credential = value;
                    const sdk = await joinedChat();
                    expect(await (await sdk.downloadFileAttachment(file)).text()).toBe('file-A');
                    await sdk.endChat();
                    expect(sdk.joinedDownloadToken).toBeUndefined();
                    sdk.OCClient.renewChatToken = jest.fn();
                    sdk.OCClient.getChatToken = jest.fn();
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    expect(requests).toEqual(['A:status', 'A:bytes']);
                    expect(sdk.createConfiguredAMSClient).toHaveBeenCalledTimes(1);
                    expect(sdk.OCClient.renewChatToken).not.toHaveBeenCalled();
                    expect(sdk.OCClient.getChatToken).not.toHaveBeenCalled();
                    sdk.OCClient.getChatTranscripts = jest.fn(async function (this: { sessionId: string }) { return this.sessionId; });
                    await expect(sdk.getLiveChatTranscript({ liveChatContext: {
                        requestId: 'request-A', chatToken: { chatId: 'chat-A', token: credential }
                    } })).resolves.toBe('session-A');
                    expect(sdk.OCClient.sessionId).toBeNull();
                });

                it('clears the credential at expiry without a download or a second end', async () => {
                    const sdk = await endedChat();
                    expect(sdk.joinedDownloadToken).toBeDefined();
                    jest.advanceTimersByTime(1);
                    expect(sdk.joinedDownloadToken).toBeUndefined();
                    expect(requests).toEqual([]);
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    expect(sdk.createConfiguredAMSClient).toHaveBeenCalledTimes(1);
                });

                it('keeps a long expiry across the maximum timer delay', async () => {
                    const lifetime = 30 * 86400000;
                    jest.setSystemTime(expiry - lifetime);
                    const sdk = await endedChat();
                    jest.advanceTimersByTime(lifetime - 1);
                    expect(await (await sdk.downloadFileAttachment(file)).text()).toBe('file-A');
                    jest.advanceTimersByTime(1);
                    expect(sdk.joinedDownloadToken).toBeUndefined();
                });

                it('does not let an old timer clear the next ended chat', async () => {
                    const sdk = await endedChat();
                    credential = `test.${btoa(JSON.stringify({ exp: expiry / 1000 + 60 }))}.signature`;
                    await sdk.startChat({ liveChatContext: {
                        requestId: 'request-A', chatToken: { chatId: 'chat-A', token: credential, regionGTMS: { ams } }
                    } });
                    await sdk.endChat({ isSessionEnded: true });
                    jest.advanceTimersByTime(1);
                    expect(await (await sdk.downloadFileAttachment(file)).text()).toBe('file-A');
                    jest.advanceTimersByTime(60000);
                    expect(sdk.joinedDownloadToken).toBeUndefined();
                });

                it.each([false, true])('allows only downloads until the next start (already ended: %p)', async alreadyEnded => {
                    const sdk = await endedChat(alreadyEnded);
                    await expect(sdk.getCurrentLiveChatContext()).resolves.toEqual({});
                    const blob = await sdk.downloadFileAttachment(file, { requireScanVerdict: true });
                    expect(await blob.text()).toBe('file-A');
                    await expect(sdk.uploadFileAttachment(new File(['data'], 'denied.txt'))).rejects.toMatchObject({
                        message: ChatSDKErrorName.AttachmentClientNotLoaded
                    });
                    expect(sdk.AMSClient).toBeNull();
                    expect(requests).toEqual(['A:status', 'A:bytes']);
                    await sdk.startChat();
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    const next = await sdk.downloadFileAttachment({ ...file, id: 'file-B' });
                    expect(await next.text()).toBe('file-B');
                    expect(requests).toEqual(['A:status', 'A:bytes', 'B:status', 'B:status', 'B:bytes']);
                });

                it('uses the absolute expiry, not the saved lifetime, without renewal', async () => {
                    const sdk = await endedChat();
                    sdk.OCClient.renewChatToken = jest.fn();
                    sdk.OCClient.getChatToken = jest.fn();
                    jest.setSystemTime(expiry);
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    expect(requests).toEqual([]);
                    expect(sdk.createConfiguredAMSClient).toHaveBeenCalledTimes(1);
                    expect(sdk.OCClient.renewChatToken).not.toHaveBeenCalled();
                    expect(sdk.OCClient.getChatToken).not.toHaveBeenCalled();
                });

                it.each(['expiry', 'next start'])('keeps a pending status request isolated across %s', async transition => {
                    const sdk = await endedChat();
                    let finishStatus!: (response: Response) => void;
                    const status = new Promise<Response>(resolve => { finishStatus = resolve; });
                    let signal!: () => void;
                    const started = new Promise<void>(resolve => { signal = resolve; });
                    jest.mocked(global.fetch).mockImplementationOnce(async (_, init) => {
                        expect(new Headers(init?.headers).get('authorization')).toBe(`skype_token ${token}`);
                        signal();
                        return status;
                    });
                    const transfer = sdk.downloadFileAttachment(file, { requireScanVerdict: true });
                    await started;
                    if (transition === 'expiry') jest.advanceTimersByTime(1);
                    else await sdk.startChat();
                    finishStatus(Response.json({ view_location: `${ams}/v1/objects/file-A/bytes`, scan: { status: 'passed' } }));
                    if (transition === 'expiry') {
                        await expect(transfer).rejects.toThrow('DownloadFileAttachmentFailed');
                        expect(requests).toEqual([]);
                    } else {
                        expect(await (await transfer).text()).toBe('file-A');
                        expect(requests).toEqual(['A:bytes']);
                        await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                        expect(requests).toEqual(['A:bytes', 'B:status']);
                    }
                });

                it('does not grant access to a failed join or restore the ended credential', async () => {
                    const sdk = await endedChat();
                    sdk.ACSClient.joinConversation.mockRejectedValueOnce(new Error('join failed'));
                    await expect(sdk.startChat()).rejects.toMatchObject({ message: ChatSDKErrorName.MessagingClientConversationJoinFailure });
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    await expect(sdk.downloadFileAttachment({ ...file, id: 'file-B' })).rejects.toThrow('DownloadFileAttachmentFailed');
                    expect(requests).toEqual([]);
                });

                it('revokes access before validation even if the next start fails', async () => {
                    const sdk = await endedChat();
                    let rejectLookup!: (error: Error) => void;
                    const lookup = new Promise((_, reject) => { rejectLookup = reject; });
                    sdk.OCClient.getLWIDetails.mockReturnValue(lookup);
                    const start = sdk.startChat({ liveChatContext: { requestId: 'request-B', chatToken: { chatId: 'chat-B', token: 'token-B' } } });
                    expect(sdk.joinedDownloadToken).toBeUndefined();
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    rejectLookup(new Error('lookup failed'));
                    await expect(start).rejects.toMatchObject({ message: ChatSDKErrorName.ConversationDetailsRetrievalFailure });
                    await expect(sdk.downloadFileAttachment(file)).rejects.toThrow('DownloadFileAttachmentFailed');
                    expect(requests).toEqual([]);
                    expect(sdk.createConfiguredAMSClient).toHaveBeenCalledTimes(1);
                });
            });

            describe.each(['frameless', 'framed'])(`%s AMS ${amsVersion} after a passed scan`, (transport) => {
                it.each([404, 500])('rejects HTTP %i without reading the error Blob', async (status) => {
                    const { sdk } = downloadFixture({ status: 'passed' });
                    const amsEndpoint = 'https://ams.example';
                    const view = `${amsEndpoint}/file`;
                    const response = new Response('error body', { status });
                    const originalWindow = global.window;
                    const fetch = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected AMS request'))
                        .mockResolvedValueOnce(Response.json({ view_location: view, scan: { status: 'passed' } }))
                        .mockResolvedValueOnce(response);
                    try {
                        const client = transport === 'framed' ? framedDownloadClient() : new FramedlessClient();
                        Object.assign(client, { chatToken: { chatId: 'fixture-chat', token: 'fixture', amsEndpoint } });
                        sdk.getAMSClient.mockResolvedValue(client);

                        const result = sdk.downloadFileAttachment(metadata, { requireScanVerdict: true });
                        await expect(result).rejects.toThrow('DownloadFileAttachmentFailed');
                        expect(fetch).toHaveBeenCalledTimes(2);
                        expect(fetch).toHaveBeenNthCalledWith(2, view, expect.objectContaining({ method: 'GET' }));
                        expect(response.bodyUsed).toBe(false);
                        expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
                        expect(sdk.scenarioMarker.completeScenario).not.toHaveBeenCalled();
                    } finally {
                        fetch.mockRestore();
                        global.window = originalWindow;
                    }
                });
            });

            it.each([true, false])('retains both overlapping outcomes when the first download succeeds=%p', async (firstSucceeds) => {
                const { sdk, amsClient, blob } = downloadFixture({ status: 'passed' });
                sdk.scenarioMarker = new ScenarioMarker(omnichannelConfig);
                sdk.scenarioMarker.setRuntimeId(sdk.runtimeId);
                sdk.scenarioMarker.useTelemetry(AriaTelemetry);
                const info = jest.spyOn(AriaTelemetry, 'info').mockImplementation(() => {});
                const error = jest.spyOn(AriaTelemetry, 'error').mockImplementation(() => {});
                let finishStatus!: (response: { view_location: string; scan: { status: string } }) => void;
                amsClient.getViewStatus
                    .mockResolvedValueOnce({ view_location: 'first-view', scan: { status: firstSucceeds ? 'passed' : 'malware' } })
                    .mockImplementationOnce(() => new Promise((resolve) => { finishStatus = resolve; }));

                try {
                    const first = sdk.downloadFileAttachment(metadata, { requireScanVerdict: true }).catch((failure: unknown) => failure);
                    const second = sdk.downloadFileAttachment(metadata, { requireScanVerdict: true }).catch((failure: unknown) => failure);
                    const firstResult = await first;
                    finishStatus({ view_location: 'second-view', scan: { status: firstSucceeds ? 'malware' : 'passed' } });
                    const secondResult = await second;

                    expect(firstSucceeds ? firstResult : secondResult).toBe(blob);
                    expect(firstSucceeds ? secondResult : firstResult).toMatchObject({
                        message: 'DownloadFileAttachmentFailed',
                        reason: 'FileScanMalwareDetected'
                    });
                    expect(info.mock.calls.filter(([properties]) => properties?.Event === 'DownloadFileAttachmentCompleted')).toHaveLength(1);
                    expect(error).toHaveBeenCalledTimes(1);
                    expect(error).toHaveBeenCalledWith(expect.objectContaining({
                        Event: 'DownloadFileAttachmentFailed',
                        ChatSDKRuntimeId: sdk.runtimeId,
                        ChatId: 'fixture-chat',
                        ExceptionDetails: 'FileScanMalwareDetected'
                    }), expect.anything());
                } finally {
                    info.mockRestore();
                    error.mockRestore();
                }
            });

            it.each(verdicts)('blocks scan %p without fetching file bytes', async (scan, reason) => {
                const { sdk, amsClient } = downloadFixture(scan);

                const error = await sdk.downloadFileAttachment(metadata, { requireScanVerdict: true }).catch((failure: unknown) => failure);

                expect(error).toBeInstanceOf(Error);
                expect(error).toMatchObject({
                    message: 'DownloadFileAttachmentFailed',
                    reason,
                    cause: expect.objectContaining({ name: reason })
                });
                expect(error.cause).toBeInstanceOf(Error);
                expect(amsClient.getViewStatus).toHaveBeenCalledTimes(1);
                expect(amsClient.getView).not.toHaveBeenCalled();
                expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
                expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledWith('DownloadFileAttachment', {
                    RequestId: sdk.requestId,
                    ChatId: 'fixture-chat',
                    ExceptionDetails: reason
                });
                expect(sdk.scenarioMarker.completeScenario).not.toHaveBeenCalled();
            });

            it.each([undefined, false])('keeps live downloads unchanged when requireScanVerdict is %p', async (requireScanVerdict) => {
                for (const scan of [{ status: 'passed' }, ...verdicts.map(([scan]) => scan)]) {
                    const { sdk, amsClient, blob } = downloadFixture(scan);
                    const result = requireScanVerdict === undefined
                        ? await sdk.downloadFileAttachment(metadata)
                        : await sdk.downloadFileAttachment(metadata, { requireScanVerdict });
                    expect(result).toBe(blob);
                    expect(amsClient.getView).toHaveBeenCalledTimes(1);
                    expect(sdk.scenarioMarker.failScenario).not.toHaveBeenCalled();
                }
            });

            it.each(['getViewStatus', 'getView'] as const)('does not label an ordinary %s failure as a scan failure', async (operation) => {
                for (const requireScanVerdict of [undefined, false, true]) {
                    const { sdk, amsClient } = downloadFixture({ status: 'passed' });
                    amsClient[operation].mockRejectedValue(new Error('network fixture'));

                    const request = requireScanVerdict === undefined
                        ? sdk.downloadFileAttachment(metadata)
                        : sdk.downloadFileAttachment(metadata, { requireScanVerdict });
                    const error = await request.catch((failure: unknown) => failure);

                    expect(error).toBeInstanceOf(Error);
                    expect(error.message).toBe('DownloadFileAttachmentFailed');
                    expect(error).not.toHaveProperty('reason');
                    expect(sdk.scenarioMarker.completeScenario).not.toHaveBeenCalled();
                    expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
                    expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledWith('DownloadFileAttachment', {
                        RequestId: sdk.requestId,
                        ChatId: 'fixture-chat'
                    });
                }
            });

            it('fails closed on V1 when a scan verdict is required', async () => {
                const { sdk, amsClient, blob } = downloadFixture(undefined);
                sdk.liveChatVersion = LiveChatVersion.V1;
                sdk.conversation = { downloadFile: jest.fn().mockResolvedValue(blob) };

                const error = await sdk.downloadFileAttachment(metadata, { requireScanVerdict: true }).catch((failure: unknown) => failure);

                expect(error).toBeInstanceOf(Error);
                expect(error).toMatchObject({
                    message: 'DownloadFileAttachmentFailed',
                    reason: 'FileScanVerdictMissing',
                    cause: expect.objectContaining({ name: 'FileScanVerdictMissing' })
                });
                expect(error.cause).toBeInstanceOf(Error);
                expect(sdk.conversation.downloadFile).not.toHaveBeenCalled();
                expect(amsClient.getViewStatus).not.toHaveBeenCalled();
                expect(amsClient.getView).not.toHaveBeenCalled();
                expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
                expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledWith('DownloadFileAttachment', {
                    RequestId: sdk.requestId,
                    ChatId: 'fixture-chat',
                    ExceptionDetails: 'FileScanVerdictMissing'
                });
                expect(sdk.scenarioMarker.completeScenario).not.toHaveBeenCalled();
            });

            it.each([undefined, false])('keeps V1 failure telemetry unchanged when requireScanVerdict is %p', async (requireScanVerdict) => {
                const { sdk } = downloadFixture(undefined);
                sdk.liveChatVersion = LiveChatVersion.V1;
                sdk.conversation = { downloadFile: jest.fn().mockRejectedValue(new Error('network fixture')) };
                const request = requireScanVerdict === undefined
                    ? sdk.downloadFileAttachment(metadata)
                    : sdk.downloadFileAttachment(metadata, { requireScanVerdict });

                const error = await request.catch((failure: unknown) => failure);

                expect(error).toBeInstanceOf(Error);
                expect(error.message).toBe('DownloadFileAttachmentFailed');
                expect(error).not.toHaveProperty('reason');
                expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledTimes(1);
                expect(sdk.scenarioMarker.failScenario).toHaveBeenCalledWith('DownloadFileAttachment', {
                    RequestId: sdk.requestId,
                    ChatId: 'fixture-chat'
                });
            });

            it.each([undefined, false])('keeps V1 downloads unchanged when requireScanVerdict is %p', async (requireScanVerdict) => {
                const { sdk, blob } = downloadFixture(undefined);
                sdk.liveChatVersion = LiveChatVersion.V1;
                sdk.conversation = { downloadFile: jest.fn().mockResolvedValue(blob) };

                const result = requireScanVerdict === undefined
                    ? await sdk.downloadFileAttachment(metadata)
                    : await sdk.downloadFileAttachment(metadata, { requireScanVerdict });

                expect(result).toBe(blob);
                expect(sdk.conversation.downloadFile).toHaveBeenCalledWith(metadata);
                expect(sdk.scenarioMarker.completeScenario).toHaveBeenCalledTimes(1);
                expect(sdk.scenarioMarker.failScenario).not.toHaveBeenCalled();
            });
        });

        it('ChatSDK.emailLiveChatTranscript() should call OCClient.emailTranscript()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'emailTranscript').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();

            const emailBody = {
                emailAddress: 'sample@microsoft.com',
                attachmentMessage: 'sample',
                locale: 'sample'
            };

            await chatSDK.emailLiveChatTranscript(emailBody);

            expect(chatSDK.OCClient.emailTranscript).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].EmailAddress).toBe(emailBody.emailAddress);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].DefaultAttachmentMessage).toBe(emailBody.attachmentMessage);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].CustomerLocale).toBe(emailBody.locale);
        });

        it('ChatSDK.emailLiveChatTranscript() should use ChatSDK.localeId if locale is not passed', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'emailTranscript').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();

            const emailBody = {
                emailAddress: 'sample@microsoft.com',
                attachmentMessage: 'sample'
            };

            await chatSDK.emailLiveChatTranscript(emailBody);

            expect(chatSDK.OCClient.emailTranscript).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].EmailAddress).toBe(emailBody.emailAddress);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].DefaultAttachmentMessage).toBe(emailBody.attachmentMessage);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].CustomerLocale).toBe(getLocaleStringFromId(chatSDK.localeId));
        });

        it('ChatSDK.emailLiveChatTranscript() with authenticatedUserToken should pass it to OCClient.emailTranscript()', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const optionalParams = {
                authenticatedUserToken: 'authenticatedUserToken'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatConfig').mockResolvedValue(Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {}
            }));

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'emailTranscript').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();
            chatSDK.authenticatedUserToken = optionalParams.authenticatedUserToken;

            const emailBody = {
                emailAddress: 'sample@microsoft.com',
                attachmentMessage: 'sample',
                CustomerLocale: 'sample'
            };

            const emailTranscriptOptionalParams = {
                authenticatedUserToken: optionalParams.authenticatedUserToken
            }

            await chatSDK.emailLiveChatTranscript(emailBody);

            expect(chatSDK.OCClient.emailTranscript).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][3]).toMatchObject(emailTranscriptOptionalParams);
        });

        it("chatSDK.emailLiveChatTranscript() with liveChatContext should email transcript from liveChatContext", async () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '[data-app-id]'
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const chatToken = {
                ChatId: 'ChatId',
                Token: 'Token',
                RegionGtms: '{}'
            };
            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve(chatToken));
            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve(chatToken));
            jest.spyOn(chatSDK.OCClient, 'emailTranscript').mockResolvedValue(Promise.resolve());

            const body = {
                emailAddress: "contoso@microsoft.com",
                attachmentMessage: "attachmentMessage",
                locale: "locale"
            };

            await chatSDK.startChat();
            await chatSDK.emailLiveChatTranscript(body);

            const liveChatContext = {
                requestId: 'requestId',
                chatToken: {
                    chatId: 'chatId',
                    token: 'token'
                }
            }

            await chatSDK.emailLiveChatTranscript(body, {liveChatContext});

            expect(chatSDK.OCClient.emailTranscript).toHaveBeenCalledTimes(2);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][0]).toBe(chatSDK.requestId);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][1]).toBe(chatToken.Token);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[0][2].ChatId).toBe(chatToken.ChatId);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[1][0]).toBe(liveChatContext.requestId);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[1][1]).toBe(liveChatContext.chatToken.token);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[1][2].ChatId).toBe(liveChatContext.chatToken.chatId);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[1][0]).not.toBe(chatSDK.requestId);
            expect(chatSDK.OCClient.emailTranscript.mock.calls[1][1]).not.toBe(chatToken.Token);
        });

        it('ChatSDK.getLiveChatTranscript() should call OCClient.getChatTranscripts()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 124,
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getChatTranscripts').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();
            await chatSDK.getLiveChatTranscript();

            expect(chatSDK.OCClient.getChatTranscripts).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.getLiveChatTranscript() with authenticatedUserToken should pass it to OCClient.getChatTranscripts()', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const optionalParams = {
                authenticatedUserToken: 'authenticatedUserToken'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatConfig').mockResolvedValue(Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {}
            }));

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 124,
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getChatTranscripts').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();
            chatSDK.authenticatedUserToken = optionalParams.authenticatedUserToken;

            await chatSDK.startChat();

            const getChatTranscriptOptionalParams = {
                authenticatedUserToken: optionalParams.authenticatedUserToken
            }

            await chatSDK.getLiveChatTranscript();

            expect(chatSDK.OCClient.getChatTranscripts).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[0][3]).toMatchObject(getChatTranscriptOptionalParams);
        });

        it("ChatSDK.getLiveChatTranscript() with liveChatContext should fetch transcript from liveChatContext", async () => {
            const omnichannelConfig = {
                orgUrl: '[data-org-url]',
                orgId: '[data-org-id]',
                widgetId: '[data-app-id]'
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const chatToken = {
                ChatId: 'ChatId',
                Token: 'Token',
                RegionGtms: '{}'
            };

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve(chatToken));
            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve(chatToken));
            jest.spyOn(chatSDK.OCClient, 'getChatTranscripts').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();
            await chatSDK.getLiveChatTranscript();

            const liveChatContext = {
                requestId: 'requestId',
                chatToken: {
                    chatId: 'chatId',
                    token: 'token'
                }
            }

            await chatSDK.getLiveChatTranscript({liveChatContext});

            expect(chatSDK.OCClient.getChatTranscripts).toHaveBeenCalledTimes(2);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[1][0]).toBe(liveChatContext.requestId);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[1][1]).toBe(liveChatContext.chatToken.chatId);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[1][2]).toBe(liveChatContext.chatToken.token);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[1][0]).not.toBe(chatSDK.requestId);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[1][1]).not.toBe(chatToken.ChatId);
            expect(chatSDK.OCClient.getChatTranscripts.mock.calls[1][2]).not.toBe(chatToken.Token);
        });

        it('ChatSDK.getPersistentChatHistory() should call OCClient.getPersistentChatHistory()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false
                }
            });

            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isPersistentChat"] = true;
            chatSDK.authenticatedUserToken = 'test-auth-token';
            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 124,
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getPersistentChatHistory').mockResolvedValue(Promise.resolve({
                chatMessages: [],
                nextPageToken: null
            }));

            await chatSDK.getPersistentChatHistory();

            expect(chatSDK.OCClient.getPersistentChatHistory).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getPersistentChatHistory.mock.calls[0][0]).toBe(chatSDK.requestId);
            expect(chatSDK.OCClient.getPersistentChatHistory.mock.calls[0][1]).toMatchObject({
                authenticatedUserToken: 'test-auth-token'
            });
        });

        it('ChatSDK.getPersistentChatHistory() should throw error if SDK is not initialized', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false
                }
            });
            chatSDK.isPersistentChat = true;
            chatSDK.authenticatedUserToken = 'test-auth-token';

            try {
                await chatSDK.getPersistentChatHistory();
                fail('Exception was expected');
            } catch (error: any) {
                expect(error).toBeInstanceOf(ChatSDKError);
                expect(error.message).toBe(ChatSDKErrorName.UninitializedChatSDK);
            }
        });

        it('ChatSDK.getPersistentChatHistory() should throw error if persistent chat is not enabled', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK.authenticatedUserToken = 'test-auth-token';
            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            try {
                await chatSDK.getPersistentChatHistory();
                fail('Exception was expected');
            } catch (error: any) {
                expect(error).toBeInstanceOf(ChatSDKError);
                expect(error.message).toBe(ChatSDKErrorName.NotPersistentChatEnabled);
            }
        });

        it('ChatSDK.getPersistentChatHistory() should throw error if persistent chat is disabled in config', async () => {
            const chatSDKConfig = {
                persistentChat: {
                    disable: true
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK.authenticatedUserToken = 'test-auth-token';

            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            try {
                await chatSDK.getPersistentChatHistory();
                fail('Exception was expected');
            } catch (error: any) {
                expect(error).toBeInstanceOf(ChatSDKError);
                expect(error.message).toBe(ChatSDKErrorName.NotPersistentChatEnabled);
            }
        });

        it('ChatSDK.getPersistentChatHistory() should throw error if authenticated user token is not found', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false
                }
            });
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isPersistentChat"] = true;
            chatSDK.authenticatedUserToken = undefined;

            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            try {
                await chatSDK.getPersistentChatHistory();
                fail('Exception was expected');
            } catch (error: any) {
                expect(error).toBeInstanceOf(ChatSDKError);
                expect(error.message).toBe(ChatSDKErrorName.AuthenticatedUserTokenNotFound);
            }
        });

        it('ChatSDK.getPersistentChatHistory() with optional parameters should pass them to OCClient.getPersistentChatHistory()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false
                }
            });
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isPersistentChat"] = true;

            chatSDK.authenticatedUserToken = 'test-auth-token';

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 124,
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getPersistentChatHistory').mockResolvedValue(Promise.resolve({
                chatMessages: [],
                nextPageToken: 'next-page-token'
            }));

            const optionalParams = {
                pageSize: 50,
                pageToken: 'page-token'
            };

            await chatSDK.getPersistentChatHistory(optionalParams);

            expect(chatSDK.OCClient.getPersistentChatHistory).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getPersistentChatHistory.mock.calls[0][0]).toBe(chatSDK.requestId);
            expect(chatSDK.OCClient.getPersistentChatHistory.mock.calls[0][1]).toMatchObject({
                authenticatedUserToken: 'test-auth-token',
                pageSize: 50,
                pageToken: 'page-token'
            });
        });

        it('ChatSDK.getPersistentChatHistory() should handle OCClient.getPersistentChatHistory() failure', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false
                }
            });
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isPersistentChat"] = true;

            chatSDK.authenticatedUserToken = 'test-auth-token';

            chatSDK.getChatConfig = jest.fn();

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 124,
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getPersistentChatHistory').mockRejectedValue(new Error('OCClient failure'));

            try {
                await chatSDK.getPersistentChatHistory();
                fail('Exception was expected');
            } catch (error: any) {
                expect(error).toBeInstanceOf(ChatSDKError);
                expect(error.message).toBe(ChatSDKErrorName.PersistentChatConversationRetrievalFailure);
            }
        });

        it('ChatSDK.getPersistentChatHistory() should generate requestId if not present', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, {
                persistentChat: {
                    disable: false
                }
            });
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;
            chatSDK["isPersistentChat"] = true;
            chatSDK.authenticatedUserToken = 'test-auth-token';
            chatSDK.requestId = '';

            chatSDK.getChatConfig = jest.fn();
            chatSDK["isPersistentChat"] = true;
            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: 124,
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getPersistentChatHistory').mockResolvedValue(Promise.resolve({
                chatMessages: [],
                nextPageToken: null
            }));

            await chatSDK.getPersistentChatHistory();

            expect(chatSDK.requestId).toBeTruthy();
            expect(chatSDK.requestId).not.toBe('');
            expect(chatSDK.OCClient.getPersistentChatHistory).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getPersistentChatHistory.mock.calls[0][0]).toBe(chatSDK.requestId);
        });

        it('[LiveChatV1] ChatSDK.getIC3Client() should return IC3Core if platform is Node', async () => {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const IC3SDKProvider = require('@microsoft/omnichannel-ic3core').SDKProvider;
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const platform = require('../src/utils/platform').default;
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const HostType = require('@microsoft/omnichannel-ic3core/lib/interfaces/HostType').default;

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            jest.spyOn(platform, 'isNode').mockReturnValue(true);
            jest.spyOn(platform, 'isReactNative').mockReturnValue(false);
            jest.spyOn(platform, 'isBrowser').mockReturnValue(false);
            jest.spyOn(chatSDK, 'getIC3Client');
            jest.spyOn(IC3SDKProvider, 'getSDK');
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            expect(chatSDK.getIC3Client).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3SDKProvider).toBeDefined();
            expect(IC3SDKProvider.getSDK).toHaveBeenCalledTimes(1);

            expect(IC3SDKProvider.getSDK.mock.calls[0][0].hostType).toBe(HostType.Page);
            expect(platform.isNode).toHaveBeenCalledTimes(1);
        });

        it('[LiveChatV1] ChatSDK.getIC3Client() should return IC3Core if platform is RN', async () => {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const IC3SDKProvider = require('@microsoft/omnichannel-ic3core').SDKProvider;
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const platform = require('../src/utils/platform').default;
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const HostType = require('@microsoft/omnichannel-ic3core/lib/interfaces/HostType').default;

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            jest.spyOn(platform, 'isNode').mockReturnValue(false);
            jest.spyOn(platform, 'isReactNative').mockReturnValue(true);
            jest.spyOn(platform, 'isBrowser').mockReturnValue(false);
            jest.spyOn(chatSDK, 'getIC3Client');
            jest.spyOn(IC3SDKProvider, 'getSDK');

            await chatSDK.initialize();

            expect(chatSDK.getIC3Client).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3SDKProvider).toBeDefined();
            expect(IC3SDKProvider.getSDK).toHaveBeenCalledTimes(1);

            expect(IC3SDKProvider.getSDK.mock.calls[0][0].hostType).toBe(HostType.Page);
            expect(platform.isReactNative).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.onNewMessage() should call conversation.registerOnNewMessage()', async() => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                registerOnNewMessage: jest.fn()
            }));

            await chatSDK.startChat();

            await chatSDK.onNewMessage(() => {});

            expect(chatSDK.conversation.registerOnNewMessage.mock.calls[0][1].disablePolling).toBe(false);
            expect(chatSDK.conversation.registerOnNewMessage).toHaveBeenCalledTimes(1);
        });

        it.each([0, 1])("distinguishes a V2 history failure after %i messages from an empty result", async count => {
            const sdk = new OmnichannelChatSDK(omnichannelConfig, { telemetry: { disable: true } });
            sdk.getChatConfig = jest.fn();
            await sdk.initialize();

            const next = jest.fn().mockRejectedValue(new Error("History unavailable"));
            if (count === 1) {
                next.mockResolvedValueOnce({
                    done: false,
                    value: {
                        id: "partial", type: "text", content: { message: "Partial history" }, createdOn: new Date(0),
                        sender: { kind: "communicationUser", communicationUserId: "other" }, metadata: {}
                    }
                });
            }
            const listMessages = jest.fn().mockReturnValueOnce({ next }).mockReturnValueOnce([].values());
            sdk.ACSClient.chatClient = {
                getChatThreadClient: () => ({ listMessages }), startRealtimeNotifications: jest.fn(), on: jest.fn()
            };
            sdk.conversation = await sdk.ACSClient.joinConversation({ id: "customer", threadId: "thread" });
            const started = jest.spyOn(sdk.scenarioMarker, "startScenario");
            const failed = jest.spyOn(sdk.scenarioMarker, "failScenario");
            const completed = jest.spyOn(sdk.scenarioMarker, "completeScenario");

            await expect(sdk.getMessages()).resolves.toBeUndefined();
            expect(next).toHaveBeenCalledTimes(count + 1);
            expect(listMessages).toHaveBeenCalledTimes(1);
            expect(started).toHaveBeenNthCalledWith(1, TelemetryEvent.GetMessages, expect.any(Object));
            expect(failed).toHaveBeenCalledWith(TelemetryEvent.GetMessages, expect.any(Object));
            expect(completed).not.toHaveBeenCalled();

            await expect(sdk.getMessages()).resolves.toStrictEqual([]);
            expect(listMessages).toHaveBeenCalledTimes(2);
            expect(started).toHaveBeenNthCalledWith(2, TelemetryEvent.GetMessages, expect.any(Object));
            expect(completed).toHaveBeenCalledWith(TelemetryEvent.GetMessages, expect.any(Object));
            expect(failed).toHaveBeenCalledTimes(1);
        });

        it.each(["customer", undefined])("keeps V2 message roles consistent across history and realtime for visitorId %p", async visitorId => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, { telemetry: { disable: true } });
            chatSDK.getChatConfig = jest.fn();
            await chatSDK.initialize();
            const cases = [
                { tags: '"public",translated', role: "agent" },
                { tags: "system,queueposition", role: "system" },
                { tags: "public,system", role: "system" },
                { tags: '["system","queueposition"]', role: "system" },
                { tags: "unpublished,notpublic,subsystem", role: "unknown" },
                { tags: "agent", senderDisplayName: "Agent", role: "unknown" },
                { tags: "agent,live", role: "unknown" },
                { tags: ["", 7, "system"], role: "system" },
                { tags: null, senderDisplayName: "Other", role: "unknown" },
                { tags: 42, senderDisplayName: "Other", role: "unknown" },
                { tags: [false, null], senderDisplayName: "Other", role: "unknown" },
                { tags: '["public"', senderDisplayName: "Other", role: "unknown" },
                { tags: "public", role: "agent" },
                { tags: "ChannelId-lcw,FromCustomer", role: "user", editedOn: new Date() },
                { senderId: visitorId ?? "teamsvisitor", role: "user", editedOn: new Date() },
                { senderDisplayName: "Bot", role: "bot" },
                { role: "unknown" }
            ];
            const events = cases.map(({ tags, senderDisplayName, senderId, editedOn }, index) => ({
                id: `live-${index}`, type: "Text", message: "hello", createdOn: new Date(), threadId: "thread",
                sender: { kind: "communicationUser", communicationUserId: senderId ?? "other" },
                ...(editedOn && { editedOn, version: "1720000000001" }),
                senderDisplayName, metadata: tags !== undefined ? { tags } : {}
            }));
            const history = events.map(({ message, ...event }, index) => ({
                ...event, id: `history-${index}`, type: "text", content: { message }
            })).reverse();
            const on = jest.fn();
            chatSDK.ACSClient.chatClient = {
                getChatThreadClient: () => ({ listMessages: () => history.values() }),
                startRealtimeNotifications: jest.fn(), on
            };
            chatSDK.chatToken.visitorId = visitorId;
            chatSDK.conversation = await chatSDK.ACSClient.joinConversation({ id: visitorId ?? "teamsvisitor", threadId: "thread" });
            const received: OmnichannelMessage[] = [];
            await chatSDK.onNewMessage((message: OmnichannelMessage) => received.push(message), {
                rehydrate: true, disablePolling: true
            });
            const receive = on.mock.calls.find(([name]) => name === "chatMessageReceived")![1];
            const edit = on.mock.calls.find(([name]) => name === "chatMessageEdited")![1];
            events.forEach(event => event.editedOn ? edit(event) : receive(event));

            const expected = cases.map(entry => entry.role);
            expect(received.map(message => message.role)).toEqual([...expected, ...expected]);
            expect(received.every(message => message.tags?.every(tag => typeof tag === "string" && tag.length))).toBe(true);
            const messages: OmnichannelMessage[] = await chatSDK.getMessages();
            expect(messages.map(message => message.role)).toEqual(expected.reverse());
        });

        it.each(["ChannelId-lcw,FromCustomer", '" FromCustomer "'])("delivers a tag-only customer edit after polling its original: %s", async tags => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, { telemetry: { disable: true } });
            chatSDK.getChatConfig = jest.fn();
            await chatSDK.initialize();
            const original = {
                id: "same", type: "text", content: { message: "Original" }, version: "1",
                sender: { kind: "communicationUser", communicationUserId: "other" },
                metadata: { tags }, createdOn: new Date()
            };
            const edit = { ...original, editedOn: new Date(), content: { message: "Correction" }, version: "2" };
            const listMessages = jest.fn().mockImplementationOnce(() => [original].values())
                .mockImplementation(() => [edit].values());
            chatSDK.ACSClient.chatClient = {
                getChatThreadClient: () => ({ listMessages }), startRealtimeNotifications: jest.fn(), on: jest.fn()
            };
            chatSDK.conversation = await chatSDK.ACSClient.joinConversation({ id: "teamsvisitor", threadId: "thread" });
            const incoming = jest.fn();
            jest.useFakeTimers();
            try {
                await chatSDK.onNewMessage(incoming);
                await jest.advanceTimersByTimeAsync(2000);
                expect(listMessages).toHaveBeenCalledTimes(3);
                expect(incoming).toHaveBeenCalledTimes(1);
                expect(incoming).toHaveBeenCalledWith(expect.objectContaining({
                    role: "user", content: "Correction", resourceType: "MessageUpdate"
                }));
            } finally {
                jest.useRealTimers();
            }
        });

        it.each(["chunk", "received"])("delivers a tagged final once per public subscription with %s first", async first => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, { telemetry: { disable: true } });
            chatSDK.getChatConfig = jest.fn();
            await chatSDK.initialize();
            const on = jest.fn();
            chatSDK.ACSClient.chatClient = {
                getChatThreadClient: jest.fn(), startRealtimeNotifications: jest.fn(), on
            };
            chatSDK.conversation = await chatSDK.ACSClient.joinConversation({ id: "customer", threadId: "thread" });
            const incoming = jest.fn();
            const streaming = jest.fn();
            await chatSDK.onNewMessage(incoming, { disablePolling: true });
            await chatSDK.onStreamingMessage(streaming);
            const chunk = on.mock.calls.find(([name]) => name === "streamingChatMessageChunkReceived")![1];
            const receive = on.mock.calls.find(([name]) => name === "chatMessageReceived")![1];
            const event = {
                id: "final", threadId: "thread", type: "Text", message: "Complete", editedOn: new Date(),
                sender: { kind: "communicationUser", communicationUserId: "other" },
                metadata: { tags: ["public"] },
                streamingMetadata: { streamingMessageType: "final", streamingSequenceNumber: 3, streamEndReason: "completed" }
            };
            if (first === "chunk") {
                chunk(event);
                receive(event);
            } else {
                receive(event);
                chunk(event);
            }

            expect(streaming).toHaveBeenCalledTimes(1);
            expect(streaming).toHaveBeenCalledWith(expect.objectContaining({
                role: "agent", content: "Complete", streamingMetadata: event.streamingMetadata
            }));
            expect(incoming).toHaveBeenCalledTimes(1);
            expect(incoming).toHaveBeenCalledWith(expect.objectContaining({ id: "final", role: "agent", content: "Complete" }));
            expect(incoming.mock.calls[0][0]).not.toHaveProperty("streamingMetadata");
            const edit = on.mock.calls.find(([name]) => name === "chatMessageEdited")![1];
            edit({ ...event, message: "Corrected" });
            expect(incoming).toHaveBeenCalledTimes(2);
            expect(incoming.mock.calls[1][0]).toMatchObject({ content: "Corrected", resourceType: "MessageUpdate" });
        });

        it('ChatSDK.onNewMessage() records a transformation error and keeps the WebSocket callback active', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            let registeredCallback: any;
            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                registerOnNewMessage: jest.fn((cb: any) => { registeredCallback = cb; })
            }));

            await chatSDK.startChat();

            chatSDK.liveChatVersion = LiveChatVersion.V2;
            // Spy on singleRecord (fire-and-forget): failScenario can't be used here
            // because the OnNewMessage scenario is already completed by the time the
            // callback fires, so it would short-circuit on its "not started" guard.
            jest.spyOn(chatSDK.scenarioMarker, 'singleRecord');
            jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

            const customerCallback = jest.fn();
            await chatSDK.onNewMessage(customerCallback);

            expect(registeredCallback).toBeDefined();

            const badEvent = { id: 'id', get content() { throw new Error("Unreadable event content"); } };

            // The wrapper must swallow the transformation error (no throw out of the callback)
            expect(() => registeredCallback(badEvent)).not.toThrow();

            // Telemetry is recorded via singleRecord (which always emits) and the
            // customer callback is not invoked with a bad message
            const singleRecordCall = chatSDK.scenarioMarker.singleRecord.mock.calls.find((c: any) => c[0] === 'OnNewMessage' && c[1] && c[1].ExceptionDetails);
            expect(singleRecordCall).toBeDefined();
            expect(customerCallback).not.toHaveBeenCalled();
            registeredCallback({ id: 'next', content: 'hello', metadata: { tags: 'public' } });
            expect(customerCallback).toHaveBeenCalledWith(expect.objectContaining({ id: 'next', role: 'agent' }));
        });

        it('ChatSDK.onNewMessage() with disablePolling flag should pass it to conversation.registerOnNewMessage()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                registerOnNewMessage: jest.fn()
            }));

            await chatSDK.startChat();

            await chatSDK.onNewMessage(() => {}, {disablePolling: true});

            expect(chatSDK.conversation.registerOnNewMessage.mock.calls[0][1].disablePolling).toBe(true);
            expect(chatSDK.conversation.registerOnNewMessage).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.onNewMessage() fills missing history roles without overwriting known roles or replaying duplicates', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {
                sessionInit: jest.fn(),
                createConversation: jest.fn()
            }

            chatSDK.AMSClient = {
                initialize: jest.fn()
            }

            jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                registerOnNewMessage: jest.fn(),
                getMessages: jest.fn()
            }));

            const messages = [
                {id: 2, role: "agent"},
                {id: 1, tags: ["system"]},
                {id: 1, tags: ["system"]},
                {id: 0}
            ]

            await chatSDK.startChat();

            jest.spyOn(chatSDK, 'getMessages').mockResolvedValue(messages);

            const callback = jest.fn();
            await chatSDK.onNewMessage(callback, {rehydrate: true});

            expect(callback.mock.calls.map(([message]) => message.role)).toEqual(["unknown", "system", "agent"]);
            expect(chatSDK.getMessages).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation.registerOnNewMessage).toHaveBeenCalledTimes(1);
        });

        describe("customer edit callbacks", () => {
            const editEvent = (version = "9007199254740993"): ChatMessageEditedEvent => ({
                id: "customer-message",
                threadId: "thread",
                sender: { kind: "communicationUser", communicationUserId: "customer" },
                recipient: { kind: "communicationUser", communicationUserId: "customer" },
                senderDisplayName: "Customer",
                message: "Synthetic customer correction",
                type: "Text",
                metadata: { tags: "ChannelId-lcw,FromCustomer" },
                createdOn: new Date(1720000000000),
                editedOn: new Date(1720000000001),
                version
            });

            const subscribe = async (
                callback: jest.Mock,
                history?: OmnichannelMessage[],
                optionalParams: OnNewMessageOptionalParams = {}
            ): Promise<(event: ChatMessageReceivedEvent | ChatMessageEditedEvent) => void> => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.getChatToken = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;
                await chatSDK.initialize();
                chatSDK.OCClient = { sessionInit: jest.fn(), createConversation: jest.fn() };
                chatSDK.AMSClient = { initialize: jest.fn() };
                let dispatch!: (event: ChatMessageReceivedEvent | ChatMessageEditedEvent) => void;
                jest.spyOn(chatSDK.ACSClient, "initialize").mockResolvedValue(undefined);
                jest.spyOn(chatSDK.ACSClient, "joinConversation").mockResolvedValue({
                    registerOnNewMessage: jest.fn((handler: typeof dispatch) => { dispatch = handler; })
                });
                await chatSDK.startChat();
                if (history) {
                    jest.spyOn(chatSDK, "getMessages").mockResolvedValue(history);
                }
                await chatSDK.onNewMessage(callback, {
                    rehydrate: history !== undefined,
                    disablePolling: true,
                    ...optionalParams
                });
                expect(chatSDK.conversation.registerOnNewMessage.mock.calls[0][1])
                    .toEqual({ disablePolling: true });
                return dispatch;
            };

            afterEach(() => {
                jest.restoreAllMocks();
            });

            it("delivers customer edits without an opt-in", async () => {
                const callback = jest.fn();
                const dispatch = await subscribe(callback);

                dispatch(editEvent());
                dispatch(editEvent("9007199254740994"));

                expect(callback).toHaveBeenCalledTimes(2);
                expect(callback.mock.calls[0][0].resourceType).toBe("MessageUpdate");
            });

            it("preserves explicit customer rehydration and subsequent edits", async () => {
                const callback = jest.fn();
                const customerHistory = createOmnichannelMessage(editEvent(), { liveChatVersion: LiveChatVersion.V2 });
                const unversionedHistory = { ...customerHistory, id: "original-customer-message" };
                const dispatch = await subscribe(callback, [unversionedHistory, customerHistory]);

                expect(callback.mock.calls.map(([message]) => message.id))
                    .toEqual(["customer-message", "original-customer-message"]);
                dispatch(editEvent("9007199254740994"));
                expect(callback).toHaveBeenCalledTimes(3);
            });

            it("keeps untagged customer history classified as user before and after rehydration", async () => {
                const callback = jest.fn();
                const history = createOmnichannelMessage({ ...editEvent(), metadata: {} }, { liveChatVersion: LiveChatVersion.V2 });
                expect(history.role).toBe("user");

                await subscribe(callback, [history]);

                expect(callback).toHaveBeenCalledTimes(1);
                expect(callback.mock.calls[0][0].role).toBe("user");
            });

            it("preserves explicitly requested unversioned customer history", async () => {
                const callback = jest.fn();
                const history = { ...createOmnichannelMessage(editEvent(), { liveChatVersion: LiveChatVersion.V2 }) };

                await subscribe(callback, [history]);

                expect(callback).toHaveBeenCalledTimes(1);
                expect(callback.mock.calls[0][0]).toBe(history);
            });

            it("suppresses original customer echoes while delivering edits", async () => {
                const callback = jest.fn();
                const dispatch = await subscribe(callback);
                const original = editEvent();
                Reflect.deleteProperty(original, "editedOn");

                dispatch(original);
                dispatch(editEvent());
                dispatch(original);

                expect(callback).toHaveBeenCalledTimes(1);
            });

            it("uses FromCustomer without a sender name to suppress echoes and deduplicate edits across replay", async () => {
                const callback = jest.fn();
                const edit = editEvent();
                Reflect.deleteProperty(edit, "senderDisplayName");
                const history = createOmnichannelMessage(edit, { liveChatVersion: LiveChatVersion.V2 });
                const dispatch = await subscribe(callback, [history]);
                const original = { ...edit, id: "new-customer-message" };
                Reflect.deleteProperty(original, "editedOn");

                dispatch(original);
                dispatch(edit);
                dispatch({ ...edit, version: "9007199254740992" });
                const next = { ...edit, version: "9007199254740994", message: "Latest correction" };
                dispatch(next);
                dispatch(next);

                expect(callback.mock.calls.map(([message]) => [message.role, message.content]))
                    .toEqual([["user", edit.message], ["user", next.message]]);
            });

            it("preserves agent arrivals and identifies their edits", async () => {
                const callback = jest.fn();
                const dispatch = await subscribe(callback);
                const agent = {
                    ...editEvent(),
                    id: "agent-message",
                    sender: { kind: "communicationUser" as const, communicationUserId: "agent" },
                    senderDisplayName: "Agent",
                    metadata: { tags: "public" }
                };
                Reflect.deleteProperty(agent, "editedOn");

                dispatch(agent);
                dispatch(agent);
                dispatch({ ...agent, editedOn: new Date(1720000000002) });

                expect(callback).toHaveBeenCalledTimes(2);
                expect(callback.mock.calls.map(([message]) => message.role)).toEqual(["agent", "agent"]);
                expect(callback.mock.calls[0][0]).not.toHaveProperty("resourceType");
                expect(callback.mock.calls[1][0].resourceType).toBe("MessageUpdate");
            });

            const metadataCases: Record<string, string>[] = [{}, { tags: "ChannelId-lcw,FromCustomer" }];
            it.each(metadataCases)(
                "preserves customer identity/role without logging the newly delivered edit body: %p",
                async (metadata) => {
                    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
                    const callback = jest.fn();
                    const dispatch = await subscribe(callback);
                    const event = { ...editEvent(), metadata };

                    dispatch(event);

                    expect(callback).toHaveBeenCalledTimes(1);
                    expect(callback.mock.calls[0][0]).toMatchObject({
                        id: "customer-message",
                        role: "user",
                        content: event.message,
                        sender: { id: "customer", displayName: "Customer" }
                    });
                    expect(callback.mock.calls[0][0]).not.toHaveProperty("version");
                    expect(JSON.stringify(log.mock.calls)).not.toContain(event.message);
                }
            );

            it("does not repeat same/older customer versions and still delivers distinct edits at the same timestamp", async () => {
                const callback = jest.fn();
                const dispatch = await subscribe(callback);

                dispatch(editEvent("9007199254740992"));
                dispatch(editEvent("9007199254740992"));
                dispatch(editEvent("9007199254740993"));
                dispatch(editEvent("9007199254740991"));

                expect(callback).toHaveBeenCalledTimes(2);
            });

            it("preserves history delivery and its exact version barrier through rehydration", async () => {
                const callback = jest.fn();
                const baseline = createOmnichannelMessage(editEvent("9007199254740992"), { liveChatVersion: LiveChatVersion.V2 });
                const dispatch = await subscribe(callback, [baseline]);
                expect(callback).toHaveBeenCalledTimes(1);

                dispatch(editEvent("9007199254740992"));
                dispatch(editEvent("9007199254740991"));
                expect(callback).toHaveBeenCalledTimes(1);
                dispatch(editEvent("9007199254740993"));

                expect(callback).toHaveBeenCalledTimes(2);
                expect(callback.mock.calls[1][0].id).toBe(baseline.id);
            });

            it("keeps a failed callback version retryable", async () => {
                const callback = jest.fn().mockImplementationOnce(() => { throw new Error("Synthetic callback failure"); });
                const dispatch = await subscribe(callback);

                expect(() => dispatch(editEvent())).toThrow("Synthetic callback failure");
                dispatch(editEvent());
                dispatch(editEvent());

                expect(callback).toHaveBeenCalledTimes(2);
            });

            it("rejects older edits after a callback failure while allowing the latest version to retry", async () => {
                const callback = jest.fn().mockImplementationOnce(() => { throw new Error("Synthetic callback failure"); });
                const dispatch = await subscribe(callback);
                const latest = editEvent("9007199254740993");

                expect(() => dispatch(latest)).toThrow("Synthetic callback failure");
                dispatch(editEvent("9007199254740992"));
                expect(callback).toHaveBeenCalledTimes(1);
                dispatch(latest);
                dispatch(latest);

                expect(callback).toHaveBeenCalledTimes(2);
            });
        });

        it('Ability to add multiple "onNewMessage" event handler', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                registerOnNewMessage: jest.fn()
            };

            const count = 3;
            for (let i = 0; i < count; i++) {
                chatSDK.onNewMessage(() => {});
            }

            expect(chatSDK.conversation.registerOnNewMessage).toHaveBeenCalledTimes(count);
        });

        it('[LiveChatV1] Ability to add multiple "onTypingEvent" event handler', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.IC3Client.initialize = jest.fn();
            chatSDK.IC3Client.joinConversation = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                registerOnNewMessage: jest.fn()
            };

            const count = 3;
            for (let i = 0; i < count; i++) {
                chatSDK.onTypingEvent(() => {});
            }

            expect(chatSDK.conversation.registerOnNewMessage).toHaveBeenCalledTimes(count);
        });

        it('Ability to add multiple "onAgentEndSession" event handler', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn()
            };

            const count = 3;
            for (let i = 0; i < count; i++) {
                chatSDK.onAgentEndSession(() => {});
            }

            expect(chatSDK.conversation.registerOnThreadUpdate).toHaveBeenCalledTimes(count);
        });

        it('onAgentEndSession callback should NOT fire when customer initiates endChat()', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            // Capture the callback registered via registerOnThreadUpdate
            const handlers: {captured: any} = { captured: null };
            const onAgentEndSessionSpy = jest.fn();

            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn((handler: any) => { handlers.captured = handler; }),
                // When disconnect() is called during endChat(), simulate the ACS
                // participantsRemoved event firing synchronously (as happens in practice
                // before the listener is unsubscribed). The isEndingChat flag should be
                // true at this point, suppressing the callback.
                disconnect: jest.fn(() => {
                    if (handlers.captured) {
                        handlers.captured({ participantsRemoved: [] });
                    }
                }),
                stopPolling: jest.fn()
            };

            await chatSDK.onAgentEndSession(onAgentEndSessionSpy);
            expect(handlers.captured).not.toBeNull();

            // Mock getConversationDetails to return Closed state (as it would after sessionClose)
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({ State: "Closed" });

            // Customer ends chat — disconnect() fires the captured handler while isEndingChat is true
            await chatSDK.endChat();

            expect(onAgentEndSessionSpy).not.toHaveBeenCalled();
        });

        it('onAgentEndSession callback SHOULD fire when agent ends session (isEndingChat is false)', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            // Capture the callback registered via registerOnThreadUpdate
            const handlers: {captured: any} = { captured: null };
            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn((handler: any) => { handlers.captured = handler; }),
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const onAgentEndSessionSpy = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSessionSpy);
            expect(handlers.captured).not.toBeNull();

            // Mock getConversationDetails to return WrapUp state (agent-initiated close)
            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({ State: "WrapUp" });

            // Do NOT call endChat — isEndingChat remains false (agent-initiated scenario)
            const mockEvent = { participantsRemoved: [{ id: "agent-id" }] };
            await handlers.captured(mockEvent);

            expect(onAgentEndSessionSpy).toHaveBeenCalledTimes(1);
            expect(onAgentEndSessionSpy).toHaveBeenCalledWith(mockEvent);
        });

        it('isEndingChat flag resets to false after endChat(), allowing new session onAgentEndSession to work', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            await chatSDK.endChat();

            // Flag should be reset after endChat completes
            expect((chatSDK as any).isEndingChat).toBe(false);

            // Start a new session
            const nextAMS = new FramedlessClient();
            nextAMS.initialize = jest.fn();
            jest.spyOn(chatSDK, 'createConfiguredAMSClient').mockResolvedValueOnce(nextAMS);
            await chatSDK.startChat();
            expect(nextAMS.initialize).toHaveBeenCalledTimes(1);

            // Register onAgentEndSession for the new session
            const handlers: {captured: any} = { captured: null };
            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn((handler: any) => { handlers.captured = handler; }),
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const onAgentEndSessionSpy = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSessionSpy);

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({ State: "WrapUp" });

            // Simulate agent-end event in new session — should fire
            await handlers.captured({ participantsRemoved: [] });

            expect(onAgentEndSessionSpy).toHaveBeenCalledTimes(1);
        });

        it('isEndingChat flag resets to false even when closeChat() throws', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn().mockRejectedValue(new Error("session close failed"));
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            try {
                await chatSDK.endChat();
            } catch (e) {
                // Expected to throw due to sessionClose failure
            }

            // Flag must be reset even after error
            expect((chatSDK as any).isEndingChat).toBe(false);
        });

        it('onAgentEndSession callback is only suppressed during endChat execution, not permanently', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            const handlers: {captured: any} = { captured: null };
            chatSDK.conversation = {
                registerOnThreadUpdate: jest.fn((handler: any) => { handlers.captured = handler; }),
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const onAgentEndSessionSpy = jest.fn();
            await chatSDK.onAgentEndSession(onAgentEndSessionSpy);

            jest.spyOn(chatSDK.OCClient, 'getLWIDetails').mockResolvedValue({ State: "WrapUp" });

            // isEndingChat is false initially — callback should fire
            expect((chatSDK as any).isEndingChat).toBe(false);
            await handlers.captured({ participantsRemoved: [] });
            expect(onAgentEndSessionSpy).toHaveBeenCalledTimes(1);

            // Now end the chat
            await chatSDK.endChat();

            // After endChat completes, flag should be false again
            expect((chatSDK as any).isEndingChat).toBe(false);
        });

        it('[LiveChatV1] ChatSDK.endChat() should end conversation', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.IC3Client.initialize = jest.fn();
            chatSDK.IC3Client.joinConversation = jest.fn();
            chatSDK.IC3Client.dispose = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const conversationDisconnectFn = jest.spyOn(chatSDK.conversation, 'disconnect');
            const ic3ClientDiposeFn = jest.spyOn(chatSDK.IC3Client, 'dispose');
            await chatSDK.endChat();

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(conversationDisconnectFn).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation).toBe(null);
            expect(chatSDK.chatToken).toMatchObject({});
            expect(ic3ClientDiposeFn).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client).toBe(null);
        });

        it('ChatSDK.endChat() should end conversation', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const conversationDisconnectFn = jest.spyOn(chatSDK.conversation, 'disconnect');
            await chatSDK.endChat();

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(conversationDisconnectFn).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation).toBe(null);
            expect(chatSDK.chatToken).toMatchObject({});
            expect(chatSDK.IC3Client).toBe(undefined);
        });

        it('ChatSDK.endChat() with optional params \'isSessionEnded\' set as \'true\' should not call sessionClose', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const conversationDisconnectFn = jest.spyOn(chatSDK.conversation, 'disconnect');
            await chatSDK.endChat({
                isSessionEnded: true
            });

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(0);
            expect(conversationDisconnectFn).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation).toBe(null);
            expect(chatSDK.chatToken).toMatchObject({});
            expect(chatSDK.IC3Client).toBe(undefined);
        });

        it('ChatSDK.endChat() with optional params \'isSessionEnded\' set as \'false\' should call sessionClose', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const conversationDisconnectFn = jest.spyOn(chatSDK.conversation, 'disconnect');
            await chatSDK.endChat({
                isSessionEnded: false
            });

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(conversationDisconnectFn).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation).toBe(null);
            expect(chatSDK.chatToken).toMatchObject({});
            expect(chatSDK.IC3Client).toBe(undefined);
        });

        it('ChatSDK.endChat() with optional params \'isSessionEnded\' set as \'undefined\' should call sessionClose', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();

            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const conversationDisconnectFn = jest.spyOn(chatSDK.conversation, 'disconnect');
            await chatSDK.endChat({
                isSessionEnded: undefined
            });

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(conversationDisconnectFn).toHaveBeenCalledTimes(1);
            expect(chatSDK.conversation).toBe(null);
            expect(chatSDK.chatToken).toMatchObject({});
            expect(chatSDK.IC3Client).toBe(undefined);
        });

        it('ChatSDK.endChat() should fail if OCClient.sessionClose() fails', async () => {
            const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.OCClient = {};
            chatSDK.OCClient.sessionInit = jest.fn();
            chatSDK.OCClient.createConversation = jest.fn();
            chatSDK.OCClient.sessionClose = jest.fn(() => Promise.reject());
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            await chatSDK.startChat();
            chatSDK.conversation = {
                stopPolling: jest.fn(),
                disconnect: jest.fn()
            };

            try {
                await chatSDK.endChat();
                fail("Exception was expected");
            } catch (error : any ) {
                expect(error.message).toBe('ConversationClosureFailure');
            }

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.endChat() with authenticatedUserToken should pass it to OCClient.sessionClose() call\'s optional parameters', async () => {
            const chatSDKConfig = {
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const optionalParams = {
                authenticatedUserToken: 'authenticatedUserToken'
            }

            jest.spyOn(chatSDK.OCClient, 'getChatConfig').mockResolvedValue(Promise.resolve({
                DataMaskingInfo: { setting: { msdyn_maskforcustomer: false } },
                LiveWSAndLiveChatEngJoin: { PreChatSurvey: { msdyn_prechatenabled: false } },
                LiveChatConfigAuthSettings: {}
            }));

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();

            chatSDK.authenticatedUserToken = optionalParams.authenticatedUserToken;
            chatSDK.conversation = {
                disconnect: jest.fn(),
                stopPolling: jest.fn()
            };

            const sessionCloseOptionalParams = {
                authenticatedUserToken: optionalParams.authenticatedUserToken
            }

            await chatSDK.endChat();
            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.sessionClose.mock.calls[0][1]).toMatchObject(sessionCloseOptionalParams);
        });

        it('ChatSDK.isPersistentChat should be true on Persistent Chat', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 1
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: {
                    setting: {
                        msdyn_maskforcustomer: 'false'
                    }
                },
                LiveWSAndLiveChatEngJoin: {
                    msdyn_conversationmode: ConversationMode.PersistentChat
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            await chatSDK.getChatConfig();

            expect(chatSDK.isPersistentChat).toBe(true);
        });

        it('ChatSDK.getChatToken() should pass reconnectId to OCClient.getChatToken() if any on Persistent Chat', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 1
                },
                useCreateConversation: {
                    disable: true
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isPersistentChat = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.reconnectId = 'reconnectId';

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            await chatSDK.getChatToken(false);

            expect(chatSDK.OCClient.getChatToken.mock.calls[0][1].reconnectId).toBe(chatSDK.reconnectId);
        });

        it('[LiveChatV1] ChatSDK.startChat() should call OCClient.getReconnectableChats() & setInterval() on Persistent Chat', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 1
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isPersistentChat = true;
            chatSDK.updateChatToken = jest.fn();
            chatSDK.liveChatVersion = LiveChatVersion.V1;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));
            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve({
                reconnectid: 'reconnectid'
            }));
            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.IC3Client, 'joinConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(global, 'setInterval');

            await chatSDK.startChat();

            expect(chatSDK.OCClient.getReconnectableChats).toHaveBeenCalledTimes(1);
            expect(global.setInterval).toHaveBeenCalledTimes(1);

            // Clean up
            clearInterval(chatSDK.refreshTokenTimer);
        });

        it.each([
            ['both customer-close gates are enabled', 'true', 'true', 'reconnectid', 'reconnectid'],
            ['the workstream gate is disabled', 'false', 'true', 'reconnectid', 'requestId'],
            ['the rollout gate is disabled', 'true', 'false', 'reconnectid', 'requestId'],
            ['there is no reconnectable chat', 'true', 'true', undefined, 'requestId']
        ])('ChatSDK.endChat() should use the expected session-close identifier on Persistent Chat when %s', async (
            _scenario,
            workstreamGate,
            rolloutGate,
            reconnectId,
            expectedIdentifier
        ) => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 1
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.isPersistentChat = true;
            const lcwFcbConfiguration = workstreamGate === 'false'
                ? Object.defineProperty({}, 'lcwPersistentChatCustomerEndEnabled', {
                    get: () => {
                        throw new Error('The rollout gate must not be read when the workstream gate is disabled');
                    }
                })
                : {
                    lcwPersistentChatCustomerEndEnabled: rolloutGate
                };
            chatSDK.liveChatConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_enablecustomerclosepersistentchat: workstreamGate
                },
                LcwFcbConfiguration: lcwFcbConfiguration
            };
            chatSDK.updateChatToken = jest.fn();
            global.setInterval = jest.fn() as unknown as typeof setInterval;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve(
                reconnectId ? { reconnectid: reconnectId } : {}
            ));
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());

            const requestId = chatSDK.requestId;
            expect(requestId).toBeTruthy();
            expect(requestId).not.toBe('reconnectid');
            await chatSDK.startChat();
            await chatSDK.endChat();

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.sessionClose.mock.calls[0][1].isPersistentChat).toBe(true);
            expect(chatSDK.OCClient.sessionClose.mock.calls[0][1].isReconnectChat).toBe(Boolean(reconnectId));
            expect(chatSDK.OCClient.sessionClose.mock.calls[0][0]).toBe(
                expectedIdentifier === 'reconnectid' ? expectedIdentifier : requestId
            );
        });

        it('[LiveChatV1] ChatSDK.updateChatToken() should initialize IC3Client with new session info', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                persistentChat: {
                    disable: false,
                    tokenUpdateTime: 1
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.isPersistentChat = true;
            chatSDK.liveChatVersion = LiveChatVersion.V1;
            global.setInterval = jest.fn() as unknown as typeof setInterval;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            const newToken = {};
            const newRegionGTMS = {};

            jest.spyOn(chatSDK.IC3Client, 'initialize').mockResolvedValue(Promise.resolve());

            await chatSDK.updateChatToken(newToken, newRegionGTMS);

            expect(chatSDK.IC3Client.initialize).toHaveBeenCalledTimes(1);
            expect(chatSDK.IC3Client.initialize.mock.calls[0][0].token).toBe(newToken);
            expect(chatSDK.IC3Client.initialize.mock.calls[0][0].regionGtms).toBe(newRegionGTMS);
        });

        it('ChatSDK.isChatReconnect should be true on Chat Reconnect', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: {
                    setting: {
                        msdyn_maskforcustomer: 'false'
                    }
                },
                LiveWSAndLiveChatEngJoin: {
                    msdyn_enablechatreconnect: true
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            await chatSDK.getChatConfig();

            expect(chatSDK.isChatReconnect).toBe(true);
        });

        it('ChatSDK.isChatReconnect should be false if msdyn_enablechatreconnect is false', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

            chatSDK.OCClient = {};
            chatSDK.OCClient.getChatConfig = jest.fn(() => Promise.resolve({
                DataMaskingInfo: {
                    setting: {
                        msdyn_maskforcustomer: 'false'
                    }
                },
                LiveWSAndLiveChatEngJoin: {
                    msdyn_enablechatreconnect: "false"
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: '1033',
                    msdyn_languagename: 'English - United States'
                }
            }));

            await chatSDK.getChatConfig();

            expect(chatSDK.isChatReconnect).toBe(false);
        });

        it('ChatSDK.getChatToken() should pass reconnectId to OCClient.getChatToken if any on Chat Reconnect', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.reconnectId = 'reconnectId';

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            await chatSDK.getChatToken(false);

            expect(chatSDK.OCClient.getChatToken.mock.calls[0][1].reconnectId).toBe(chatSDK.reconnectId);
        });

        it('ChatSDK.startChat() should pass reconnectId to OCClient.sessionInit if any on Chat Reconnect', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                },
                useCreateConversation: {
                    disable: true,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const reconnectId = 'reconnectId';

            jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                ChatId: '',
                Token: '',
                RegionGtms: '{}'
            }));

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat({
                reconnectId
            });

            expect(chatSDK.reconnectId).toBe(reconnectId);
            expect(chatSDK.OCClient.sessionInit.mock.calls[0][1].reconnectId).toBe(reconnectId);
        });

        it('ChatSDK.endChat() should pass isReconnectChat to OCClient.sessionClose() call \'s optional paramaters on Chat Reconnect', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.getChatToken = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.ACSClient.initialize = jest.fn();
            chatSDK.ACSClient.joinConversation = jest.fn();
            chatSDK.AMSClient.initialize = jest.fn();

            const reconnectId = 'reconnectId';
            chatSDK.reconnectId = reconnectId;

            jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve());
            jest.spyOn(chatSDK.OCClient, 'sessionClose').mockResolvedValue(Promise.resolve());

            await chatSDK.startChat();
            await chatSDK.endChat();

            expect(chatSDK.OCClient.sessionClose).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.sessionClose.mock.calls[0][1].isReconnectChat).toBe(true);
            expect(chatSDK.OCClient.sessionClose.mock.calls[0][0]).toBe(reconnectId);
        });

        it('ChatSDK.getChatReconnectContext() with authenticatedUserToken should call OCClient.getReconnectableChats() & return reconnectId if any', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK.authenticatedUserToken = 'token';
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            const mockedResponse = {
                reconnectid: 'reconnectid'
            };

            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve(mockedResponse));
            jest.spyOn(chatSDK.OCClient, 'getReconnectAvailability').mockResolvedValue(Promise.resolve());

            const context = await chatSDK.getChatReconnectContext();

            expect(chatSDK.OCClient.getReconnectableChats).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getReconnectAvailability).toHaveBeenCalledTimes(0);
            expect(context.reconnectId).toBe(mockedResponse.reconnectid);
        });

        it('ChatSDK.getChatReconnectContext() with authenticatedUserToken should not call OCClient.getReconnectableChats() & return redirectURL due to expired token', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };
            const params = {
                reconnectId: 'reconnectId'
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK.authenticatedUserToken = 'token';
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            const mockedResponse = {
                reconnectid: 'reconnectid'
            };

            const mockedResponseAvailability = {
                reconnectid: null,
                reconnectRedirectionURL: "www.microsoft.com",
                isReconnectAvailable: false
            };

            jest.spyOn(chatSDK.OCClient, 'getReconnectAvailability').mockResolvedValue(Promise.resolve(mockedResponseAvailability));
            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve(mockedResponse));

            const context = await chatSDK.getChatReconnectContext(params);

            expect(chatSDK.OCClient.getReconnectAvailability).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getReconnectableChats).toHaveBeenCalledTimes(0);
            expect(context.reconnectId).toBe(mockedResponseAvailability.reconnectid);
            expect(context.redirectURL).toBe(mockedResponseAvailability.reconnectRedirectionURL);
        });

        it('ChatSDK.getChatReconnectContext() with authenticatedUserToken should call OCClient.getReconnectableChats(), return redirectURL empty and return valid session', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };
            const params = {
                reconnectId: 'reconnectId'
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK.authenticatedUserToken = 'token';
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            const mockedResponse = {
                reconnectid: 'reconnectid'
            };

            const mockedResponseAvailability = {
                reconnectid: "12345",

            };

            jest.spyOn(chatSDK.OCClient, 'getReconnectAvailability').mockResolvedValue(Promise.resolve(mockedResponseAvailability));
            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.resolve(mockedResponse));

            const context = await chatSDK.getChatReconnectContext(params);

            expect(chatSDK.OCClient.getReconnectAvailability).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getReconnectableChats).toHaveBeenCalledTimes(1);
            expect(context.reconnectId).toBe(mockedResponse.reconnectid);
        });

        it('ChatSDK.getChatReconnectContext() should pass reconnectId to OCClient.getReconnectAvailability() & return reconnectId if valid & return redirectUrl with "null"', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getReconnectAvailability').mockResolvedValue(Promise.resolve());

            const params = {
                reconnectId: 'reconnectId'
            };

            const context = await chatSDK.getChatReconnectContext(params);

            expect(chatSDK.OCClient.getReconnectAvailability).toHaveBeenCalledTimes(1);
            expect(context.reconnectId).toBe(params.reconnectId);
            expect(context.redirectURL).toBe(null);
        });

        it('ChatSDK.getChatReconnectContext() should pass reconnectId to OCClient.getReconnectAvailability() & not return reconnectId if invalid & return redirectUrl if any', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            const mockedResponse = {
                isReconnectAvailable: false,
                reconnectRedirectionURL: 'reconnectRedirectionURL'
            }

            jest.spyOn(chatSDK.OCClient, 'getReconnectAvailability').mockResolvedValue(Promise.resolve(mockedResponse));

            const params = {
                reconnectId: 'reconnectId'
            };

            const context = await chatSDK.getChatReconnectContext(params);

            expect(chatSDK.OCClient.getReconnectAvailability).toHaveBeenCalledTimes(1);
            expect(context.reconnectId).toBe(null);
            expect(context.redirectURL).toBe(mockedResponse.reconnectRedirectionURL);
        });

        it('ChatSDK.getChatReconnectContext() should fail if OCClient.getReconnectableChats() fails', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK.authenticatedUserToken = 'token';
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getReconnectableChats').mockResolvedValue(Promise.reject());
            jest.spyOn(console, 'error');

            try {
                await chatSDK.getChatReconnectContext();
                fail("Exception was expected");
            } catch {
                expect(console.error).toHaveBeenCalled();
            }

            expect(chatSDK.OCClient.getReconnectableChats).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.getChatReconnectContext() should fail if OCClient.getReconnectAvailability() fails', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK.isChatReconnect = true;
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            jest.spyOn(chatSDK.OCClient, 'getReconnectAvailability').mockResolvedValue(Promise.reject());
            jest.spyOn(console, 'error');

            const params = {
                reconnectId: 'reconnectId'
            };

            try {
                await chatSDK.getChatReconnectContext(params);
                fail("Exception was expected");
            } catch {
                expect(console.error).toHaveBeenCalled();
            }

            expect(chatSDK.OCClient.getReconnectAvailability).toHaveBeenCalledTimes(1);
        });

        it('ChatSDK.getPostChatSurveyContext() should reject if post chat is disabled', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "false",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: ""
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId"
            });
            jest.spyOn(console, 'error');

            try {
                await chatSDK.getPostChatSurveyContext();
                fail("Exception was expected");
            } catch (ex) {
                expect(chatSDK.getConversationDetails).not.toHaveBeenCalled();
            }
        });

        it('ChatSDK.getPostChatSurveyContext() should reject if survey response is null', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: ""
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId",
                canRenderPostChat: "True"
            });
            jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink').mockResolvedValue(null);
            jest.spyOn(console, 'error');

            try {
                await chatSDK.getPostChatSurveyContext();
                fail("Exception was expected");
            } catch (ex) {
                expect(chatSDK.getConversationDetails).toHaveBeenCalledTimes(1);
                expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledTimes(1);
            }
        });

        it('ChatSDK.getPostChatSurveyContext() should reject if survey response is invalid', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: ""
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId",
                canRenderPostChat: "True"
            });
            jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink').mockResolvedValue({
                inviteList: [],
                formsProLocaleCode: "en-us"
            });
            jest.spyOn(console, 'error');

            try {
                await chatSDK.getPostChatSurveyContext();
                fail("Exception was expected");
            } catch (ex) {
                expect(chatSDK.getConversationDetails).toHaveBeenCalledTimes(1);
                expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledTimes(1);
            }
        });

        it('ChatSDK.getPostChatSurveyContext() should resolve if survey response is valid and CanRenderPostChat is True', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: ""
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId",
                canRenderPostChat: "True"
            });
            jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink').mockResolvedValue({
                inviteList: [
                    {
                        invitationLink: "dummy"
                    }
                ],
                formsProLocaleCode: "en-us"
            });
            jest.spyOn(console, 'error');

            const postChatContext = await chatSDK.getPostChatSurveyContext();
            expect(chatSDK.getConversationDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledTimes(1);
            expect(postChatContext.participantJoined).toBe(true);

        });

        it('ChatSDK.getPostChatSurveyContext() should resolve if survey response is valid and CanRenderPostChat is null', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: ""
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId"
            });
            jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink').mockResolvedValue({
                inviteList: [
                    {
                        invitationLink: "dummy"
                    }
                ],
                formsProLocaleCode: "en-us"
            });
            jest.spyOn(console, 'error');

            const postChatContext = await chatSDK.getPostChatSurveyContext();
            expect(chatSDK.getConversationDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledTimes(1);
            expect(postChatContext.participantJoined).toBeFalsy();

        });

        it('ChatSDK.getPostChatSurveyContext() should resolve if bot survey is being used', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    msfp_botsourcesurveyidentifier: "1",
                    postConversationSurveyOwnerId: "",
                    postConversationBotSurveyOwnerId: "2",
                    msdyn_surveyprovider: "MCS"
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId",
                canRenderPostChat: "True",
                participantType: "Bot"
            });
            jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink').mockResolvedValue({
                inviteList: [
                    {
                        invitationLink: "dummy"
                    }
                ],
                formsProLocaleCode: "en-us"
            });
            jest.spyOn(console, 'error');

            const postChatContext = await chatSDK.getPostChatSurveyContext();
            expect(chatSDK.getConversationDetails).toHaveBeenCalledTimes(1);
            expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledWith("2", {
                "FormId": "1",
                "ConversationId": "convId",
                "OCLocaleCode": "en-us",
                "SurveyProvider": "MCS",
                "WidgetId": "[data-app-id]"
            },
            expect.any(Object));
            expect(postChatContext.participantJoined).toBeTruthy();
            expect(postChatContext.participantType).toBe("Bot");
        });

        it("ChatSDK.getPostChatSurveyContext() should reject without calling OCClient.getSurveyInviteLink if provider is Customer Voice and msfp_sourcesurveyidentifier is empty", async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            jest.spyOn(chatSDK, 'getChatConfig').mockImplementation(() => {});
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: "",
                    msdyn_surveyprovider: "600990000"
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "convId",
                canRenderPostChat: "True"
            });
            const getSurveyInviteLinkSpy = jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink');

            await expect(chatSDK.getPostChatSurveyContext()).rejects.toMatch("GetPostChatSurveyContext : msfp_sourcesurveyidentifier is mandatory for survey provider 600990000.");
            expect(getSurveyInviteLinkSpy).not.toHaveBeenCalled();
        });

        it("ChatSDK.getPostChatSurveyContext() should reject without calling OCClient.getSurveyInviteLink if conversation ID is empty", async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            jest.spyOn(chatSDK, 'getChatConfig').mockImplementation(() => {});
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    postConversationSurveyOwnerId: ""
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
                state: "Active",
                conversationId: "",
                canRenderPostChat: "True"
            });
            const getSurveyInviteLinkSpy = jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink');

            await expect(chatSDK.getPostChatSurveyContext()).rejects.toMatch("GetPostChatSurveyContext : Conversation ID is mandatory.");
            expect(getSurveyInviteLinkSpy).not.toHaveBeenCalled();
        });

        it('ChatSDK.getAgentAvailability() should throw error if conversation already started', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                },
                getAuthToken: async () => {
                    return 'authenticatedUserToken'
                }
            };

            const dummyConfig = {
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();
            chatSDK.authSettings = {};
            chatSDK.authenticatedUserToken = {};
            chatSDK.conversation = {};
            jest.spyOn(console, 'error');

            chatSDK.liveChatConfig = dummyConfig;

            try {
                await chatSDK.getAgentAvailability();
                fail("Exception was expected");
            } catch (ex : any) {
                expect(ex?.message).toEqual("GetAgentAvailability can only be called before a chat has started.")
            }
        });

        it('ChatSDK.getAgentAvailability() should should return response in happy path', async () => {
            const chatSDKConfig = {
                telemetry: {
                    disable: true
                },
                chatReconnect: {
                    disable: false,
                }
            };

            const dummyConfig = {
                LiveWSAndLiveChatEngJoin: {
                    msdyn_postconversationsurveyenable: "true",
                    msfp_sourcesurveyidentifier: "",
                    msfp_botsourcesurveyidentifier: "1",
                    postConversationSurveyOwnerId: "",
                    postConversationBotSurveyOwnerId: "2"
                },
                ChatWidgetLanguage: {
                    msdyn_localeid: "1033"
                }
            };

            const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
            chatSDK.getChatConfig = jest.fn();
            chatSDK["isAMSClientAllowed"] = true;

            await chatSDK.initialize();

            chatSDK.liveChatConfig = dummyConfig;
            chatSDK.authSettings = {};
            chatSDK.authenticatedUserToken = {};
            chatSDK.conversation = null;

            jest.spyOn(chatSDK.OCClient, 'getAgentAvailability').mockResolvedValue({
                isAgentAvailable: true
            });

            const agentAvailability = await chatSDK.getAgentAvailability();
            expect(agentAvailability).toEqual({
                isAgentAvailable: true
            });

        });
    });

    describe('Mid-Conversation Authentication (MidAuth)', () => {
        const omnichannelConfig = {
            orgUrl: '[data-org-url]',
            orgId: '[data-org-id]',
            widgetId: '[data-app-id]'
        };

        beforeEach(() => {
            jest.clearAllMocks();
        });

        describe('startChat with deferInitialAuth', () => {
            it('ChatSDK.startChat() with deferInitialAuth=true should skip authentication even when authSettings is configured', async () => {
                const chatSDKConfig = {
                    getAuthToken: async () => {
                        return 'authenticatedUserToken'
                    }
                };

                const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.authSettings = { authenticationEndpoint: 'https://auth.endpoint' };
                chatSDK["isAMSClientAllowed"] = true;
                chatSDK.liveChatConfig = {
                    LiveWSAndLiveChatEngJoin: {
                        msdyn_authenticatedsigninoptional: 'true'
                    }
                };

                await chatSDK.initialize();

                jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));

                jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK, 'setAuthTokenProvider');

                chatSDK["deferInitialAuth"] = true;
                await chatSDK.startChat();

                // setAuthTokenProvider should NOT be called when deferInitialAuth is true
                expect(chatSDK.setAuthTokenProvider).not.toHaveBeenCalled();
                expect(chatSDK.authenticatedUserToken).toBe(null);
            });

            it('ChatSDK.startChat() with deferInitialAuth=false should call setAuthTokenProvider when authSettings is configured', async () => {
                const chatSDKConfig = {
                    getAuthToken: async () => {
                        return 'authenticatedUserToken'
                    }
                };

                const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.authSettings = { authenticationEndpoint: 'https://auth.endpoint' };
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));

                jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK, 'setAuthTokenProvider');

                await chatSDK.startChat();

                // setAuthTokenProvider should be called when deferInitialAuth is false (default)
                expect(chatSDK.setAuthTokenProvider).toHaveBeenCalled();
            });

            it('ChatSDK.startChat() without deferInitialAuth should call setAuthTokenProvider when authSettings is configured (default behavior)', async () => {
                const chatSDKConfig = {
                    getAuthToken: async () => {
                        return 'authenticatedUserToken'
                    }
                };

                const chatSDK = new OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.authSettings = { authenticationEndpoint: 'https://auth.endpoint' };
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));

                jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK, 'setAuthTokenProvider');

                await chatSDK.startChat();

                // setAuthTokenProvider should be called by default
                expect(chatSDK.setAuthTokenProvider).toHaveBeenCalled();
            });

            it('ChatSDK.startChat() with deferInitialAuth=true should record telemetry for deferred authentication', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.authSettings = { authenticationEndpoint: 'https://auth.endpoint' };
                chatSDK["isAMSClientAllowed"] = true;
                chatSDK.liveChatConfig = {
                    LiveWSAndLiveChatEngJoin: {
                        msdyn_authenticatedsigninoptional: 'true'
                    }
                };

                await chatSDK.initialize();

                jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());
                const singleRecordSpy = jest.spyOn(chatSDK.scenarioMarker, 'singleRecord');

                chatSDK["deferInitialAuth"] = true;
                await chatSDK.startChat();

                // Verify telemetry was recorded for deferred authentication
                expect(singleRecordSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        CustomProperties: JSON.stringify({
                            action: "DeferredInitialAuth",
                            deferInitialAuth: "true",
                            hasAuthToken: "false"
                        })
                    })
                );
            });
        });

        describe('authenticateChat', () => {
            it('ChatSDK.authenticateChat() should throw error if SDK is not initialized', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);

                try {
                    await chatSDK.authenticateChat('test-token');
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('UninitializedChatSDK');
                }
            });

            it('ChatSDK.authenticateChat() should throw error if no active conversation exists', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // conversation is null, chatToken.chatId is not set
                chatSDK.conversation = null;
                chatSDK.chatToken = {};

                try {
                    await chatSDK.authenticateChat('test-token');
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('InvalidConversation');
                }
            });

            it('ChatSDK.authenticateChat() should re-authenticate even if already authenticated', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = 'existing-token';

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());
                const completeSpy = jest.spyOn(chatSDK.scenarioMarker, 'completeScenario');

                await chatSDK.authenticateChat('new-token');

                // Should call midConversationAuthenticateChat and update token
                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledTimes(1);
                expect(chatSDK.authenticatedUserToken).toBe('new-token');
                expect(completeSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        RequestId: expect.any(String),
                        ChatId: 'test-chat-id'
                    })
                );
            });

            it('ChatSDK.authenticateChat() with string token should call OCClient.midConversationAuthenticateChat()', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());

                await chatSDK.authenticateChat('test-auth-token');

                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledTimes(1);
                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledWith(
                    chatSDK.requestId,
                    {
                        chatId: 'test-chat-id',
                        authenticatedUserToken: 'test-auth-token'
                    }
                );
                expect(chatSDK.authenticatedUserToken).toBe('test-auth-token');
            });

            it('ChatSDK.authenticateChat() with token provider function should resolve and call OCClient.midConversationAuthenticateChat()', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());

                const tokenProvider = async () => 'provider-auth-token';

                await chatSDK.authenticateChat(tokenProvider);

                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledTimes(1);
                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledWith(
                    chatSDK.requestId,
                    {
                        chatId: 'test-chat-id',
                        authenticatedUserToken: 'provider-auth-token'
                    }
                );
                expect(chatSDK.authenticatedUserToken).toBe('provider-auth-token');
            });

            it('ChatSDK.authenticateChat() should throw error if token provider throws', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                const tokenProvider = async () => { throw new Error('Token provider failed'); };
                const failScenarioSpy = jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

                try {
                    await chatSDK.authenticateChat(tokenProvider);
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('MidConversationAuthFailure');
                }

                expect(failScenarioSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        ExceptionDetails: expect.stringContaining('MidConversationAuthFailure')
                    })
                );
            });

            it('ChatSDK.authenticateChat() should throw error if token is empty', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                const failScenarioSpy = jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

                try {
                    await chatSDK.authenticateChat('');
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('MidConversationAuthFailure');
                }

                expect(failScenarioSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        ExceptionDetails: expect.stringContaining('MidConversationAuthFailure')
                    })
                );
            });

            it('ChatSDK.authenticateChat() should throw error if token is whitespace only', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                try {
                    await chatSDK.authenticateChat('   ');
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('MidConversationAuthFailure');
                }
            });

            it('ChatSDK.authenticateChat() should throw error if OCClient.midConversationAuthenticateChat is not available', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                // Remove the midConversationAuthenticateChat method
                chatSDK.OCClient.midConversationAuthenticateChat = undefined;

                try {
                    await chatSDK.authenticateChat('test-token');
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('MidConversationAuthFailure');
                }
            });

            it('ChatSDK.authenticateChat() should throw error if OCClient.midConversationAuthenticateChat() fails', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                const authError = new Error('Authentication failed on server');
                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockRejectedValue(authError);
                const failScenarioSpy = jest.spyOn(chatSDK.scenarioMarker, 'failScenario');

                try {
                    await chatSDK.authenticateChat('test-token');
                    fail("Exception was expected");
                } catch (e: any) {
                    expect(e.message).toBe('MidConversationAuthFailure');
                    expect(e.exceptionDetails.errorObject).toContain('Authentication failed on server');
                }

                expect(chatSDK.authenticatedUserToken).toBe(null);
                expect(failScenarioSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        ExceptionDetails: expect.stringContaining('Authentication failed on server')
                    })
                );
            });

            it('ChatSDK.authenticateChat() with refreshChatToken=true should refresh chat token after authentication', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK, 'getChatToken').mockResolvedValue(Promise.resolve({
                    chatId: 'refreshed-chat-id',
                    token: 'refreshed-token'
                }));

                await chatSDK.authenticateChat('test-token', { refreshChatToken: true });

                expect(chatSDK.getChatToken).toHaveBeenCalledWith(false);
                expect(chatSDK.authenticatedUserToken).toBe('test-token');
            });

            it('ChatSDK.authenticateChat() with refreshChatToken=false should NOT refresh chat token after authentication', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK, 'getChatToken');

                await chatSDK.authenticateChat('test-token', { refreshChatToken: false });

                expect(chatSDK.getChatToken).not.toHaveBeenCalled();
                expect(chatSDK.authenticatedUserToken).toBe('test-token');
            });

            it('ChatSDK.authenticateChat() should record telemetry on successful authentication', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());
                const startScenarioSpy = jest.spyOn(chatSDK.scenarioMarker, 'startScenario');
                const completeScenarioSpy = jest.spyOn(chatSDK.scenarioMarker, 'completeScenario');

                await chatSDK.authenticateChat('test-token');

                expect(startScenarioSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        RequestId: expect.any(String),
                        ChatId: 'test-chat-id'
                    })
                );
                expect(completeScenarioSpy).toHaveBeenCalledWith(
                    expect.any(String),
                    expect.objectContaining({
                        RequestId: expect.any(String),
                        ChatId: 'test-chat-id'
                    })
                );
            });
        });

        describe('End-to-End MidAuth Flow', () => {
            it('ChatSDK should support full MidAuth flow: startChat with deferInitialAuth -> authenticateChat', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.authSettings = { authenticationEndpoint: 'https://auth.endpoint' };
                chatSDK["isAMSClientAllowed"] = true;
                chatSDK.liveChatConfig = {
                    LiveWSAndLiveChatEngJoin: {
                        msdyn_authenticatedsigninoptional: 'true'
                    }
                };

                await chatSDK.initialize();

                jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue(Promise.resolve({
                    ChatId: 'test-chat-id',
                    Token: 'test-token',
                    RegionGtms: '{}'
                }));
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({ disconnect: jest.fn() }));
                jest.spyOn(chatSDK.AMSClient, 'initialize').mockResolvedValue(Promise.resolve());

                // Step 1: Start chat with deferred authentication
                chatSDK["deferInitialAuth"] = true;
                await chatSDK.startChat();

                // Verify chat started without authentication
                expect(chatSDK.authenticatedUserToken).toBe(null);
                expect(chatSDK.chatToken.chatId).toBe('test-chat-id');

                // Step 2: Authenticate the chat mid-conversation
                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());

                await chatSDK.authenticateChat('mid-conversation-token');

                // Verify authentication was successful
                expect(chatSDK.authenticatedUserToken).toBe('mid-conversation-token');
                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledWith(
                    chatSDK.requestId,
                    {
                        chatId: 'test-chat-id',
                        authenticatedUserToken: 'mid-conversation-token'
                    }
                );
            });

            it('ChatSDK should allow calling authenticateChat multiple times', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfig);
                chatSDK.getChatConfig = jest.fn();
                chatSDK["isAMSClientAllowed"] = true;

                await chatSDK.initialize();

                // Set up active conversation
                chatSDK.conversation = { disconnect: jest.fn() };
                chatSDK.chatToken = { chatId: 'test-chat-id' };
                chatSDK.authenticatedUserToken = null;

                chatSDK.OCClient.midConversationAuthenticateChat = jest.fn().mockResolvedValue(Promise.resolve());

                // First authentication
                await chatSDK.authenticateChat('token-1');
                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledTimes(1);
                expect(chatSDK.authenticatedUserToken).toBe('token-1');

                // Second authentication should also call through
                await chatSDK.authenticateChat('token-2');
                expect(chatSDK.OCClient.midConversationAuthenticateChat).toHaveBeenCalledTimes(2);

                // Token should be updated to second authentication
                expect(chatSDK.authenticatedUserToken).toBe('token-2');
            });
        });
    });

    describe('Read Receipts', () => {
        describe('getUnreadMessageCount', () => {
            it('ChatSDK.getUnreadMessageCount() should call OCClient.getUnreadMessageCount()', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();

                await chatSDK.initialize();

                chatSDK.authenticatedUserToken = 'validToken';
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockResolvedValue({
                        unreadMessageCount: 3,
                        mostRecentUnreadMessage: null,
                        hasActiveConversation: true
                    })
                };

                const result = await chatSDK.getUnreadMessageCount();
                expect(chatSDK.OCClient.getUnreadMessageCount).toHaveBeenCalledWith('validToken');
                expect(result).toEqual({
                    unreadMessageCount: 3,
                    mostRecentUnreadMessage: null,
                    hasActiveConversation: true
                });
            });

            it('ChatSDK.getUnreadMessageCount() should leave hasActiveConversation undefined when an older service omits it', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                await chatSDK.initialize();
                chatSDK.authenticatedUserToken = 'validToken';
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockResolvedValue({
                        unreadMessageCount: 0,
                        mostRecentUnreadMessage: null
                    })
                };

                const result = await chatSDK.getUnreadMessageCount();

                expect(result.hasActiveConversation).toBeUndefined();
            });

            it('ChatSDK.getUnreadMessageCount() should throw UndefinedAuthToken when no auth token', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();

                await chatSDK.initialize();

                chatSDK.authenticatedUserToken = null;

                try {
                    await chatSDK.getUnreadMessageCount();
                    fail('Should have thrown');
                } catch (error) {
                    expect(error).toBeInstanceOf(ChatSDKError);
                    expect((error as ChatSDKError).message).toBe(ChatSDKErrorName.UndefinedAuthToken);
                }
            });

            it('ChatSDK.getUnreadMessageCount() should throw InvalidConversation on 404', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();

                await chatSDK.initialize();

                chatSDK.authenticatedUserToken = 'validToken';
                const axiosError = new Error('Not Found');
                (axiosError as any).isAxiosError = true;
                (axiosError as any).response = { status: 404 };
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockRejectedValue(axiosError)
                };

                try {
                    await chatSDK.getUnreadMessageCount();
                    fail('Should have thrown');
                } catch (error) {
                    expect(error).toBeInstanceOf(ChatSDKError);
                    expect((error as ChatSDKError).message).toBe(ChatSDKErrorName.InvalidConversation);
                    expect((error as ChatSDKError).httpResponseStatusCode).toBe(404);
                }
            });

            it('ChatSDK.getUnreadMessageCount() should throw UninitializedChatSDK before making a request', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.authenticatedUserToken = 'validToken';
                const getUnreadMessageCount = jest.fn();
                chatSDK.OCClient = { getUnreadMessageCount };

                await expect(chatSDK.getUnreadMessageCount()).rejects.toMatchObject({
                    message: 'UninitializedChatSDK'
                });
                expect(getUnreadMessageCount).not.toHaveBeenCalled();
            });

            it.each([401, 403])('ChatSDK.getUnreadMessageCount() should throw AuthenticationFailure on HTTP %i', async (statusCode) => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                await chatSDK.initialize();
                chatSDK.authenticatedUserToken = 'validToken';

                const axiosError = Object.assign(new Error('Request failed'), {
                    isAxiosError: true,
                    response: { status: statusCode, data: {} }
                });
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockRejectedValue(axiosError)
                };

                await expect(chatSDK.getUnreadMessageCount()).rejects.toMatchObject({
                    message: 'AuthenticationFailure',
                    httpResponseStatusCode: statusCode
                });
            });

            it('ChatSDK.getUnreadMessageCount() should throw FeatureDisabled for the flat Unsupported 404 fault', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                await chatSDK.initialize();
                chatSDK.authenticatedUserToken = 'validToken';

                const axiosError = Object.assign(new Error('Request failed'), {
                    isAxiosError: true,
                    response: { status: 404, data: { code: 'Unsupported' } }
                });
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockRejectedValue(axiosError)
                };

                await expect(chatSDK.getUnreadMessageCount()).rejects.toMatchObject({
                    message: 'FeatureDisabled',
                    httpResponseStatusCode: 404
                });
            });

            it.each([429, 503])('ChatSDK.getUnreadMessageCount() should keep retrieval failure for HTTP %i', async (statusCode) => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                await chatSDK.initialize();
                chatSDK.authenticatedUserToken = 'validToken';

                const axiosError = Object.assign(new Error('Request failed'), {
                    isAxiosError: true,
                    response: { status: statusCode, data: {} }
                });
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockRejectedValue(axiosError)
                };

                await expect(chatSDK.getUnreadMessageCount()).rejects.toMatchObject({
                    message: 'UnreadMessageCountRetrievalFailure',
                    httpResponseStatusCode: statusCode
                });
            });

            it('ChatSDK.getUnreadMessageCount() should keep retrieval failure for a network error without a response', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                await chatSDK.initialize();
                chatSDK.authenticatedUserToken = 'validToken';
                chatSDK.OCClient = {
                    getUnreadMessageCount: jest.fn().mockRejectedValue(new Error('Network Error'))
                };

                await expect(chatSDK.getUnreadMessageCount()).rejects.toMatchObject({
                    message: 'UnreadMessageCountRetrievalFailure',
                    httpResponseStatusCode: undefined
                });
            });
        });

        describe('sendReadReceipt', () => {
            it('ChatSDK.sendReadReceipt() should call OCClient.sendReadReceipt() for authenticated chat', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.getChatToken = jest.fn();

                await chatSDK.initialize();

                chatSDK.OCClient = {
                    sessionInit: jest.fn(),
                    createConversation: jest.fn(),
                    sendReadReceipt: jest.fn().mockResolvedValue(undefined)
                };

                chatSDK.AMSClient = {
                    initialize: jest.fn()
                };

                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                    sendReadReceipt: jest.fn()
                }));

                await chatSDK.startChat();

                chatSDK.authenticatedUserToken = 'validToken';
                chatSDK.requestId = 'test-request-id';

                await chatSDK.sendReadReceipt('1777185788167');
                expect(chatSDK.OCClient.sendReadReceipt).toHaveBeenCalledWith('test-request-id', '1777185788167', 'validToken');
            });

            it('ChatSDK.sendReadReceipt() should call ACS directly for unauthenticated chat', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.getChatToken = jest.fn();

                await chatSDK.initialize();

                chatSDK.OCClient = {
                    sessionInit: jest.fn(),
                    createConversation: jest.fn()
                };

                chatSDK.AMSClient = {
                    initialize: jest.fn()
                };

                const mockSendReadReceipt = jest.fn().mockResolvedValue(undefined);
                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({
                    sendReadReceipt: mockSendReadReceipt
                }));

                await chatSDK.startChat();

                chatSDK.authenticatedUserToken = null;

                await chatSDK.sendReadReceipt('1777185788167');
                expect(mockSendReadReceipt).toHaveBeenCalledWith('1777185788167');
            });

            it('ChatSDK.sendReadReceipt() should throw SendReadReceiptInvalidParams when messageId is empty', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();
                chatSDK.getChatToken = jest.fn();

                await chatSDK.initialize();

                chatSDK.OCClient = {
                    sessionInit: jest.fn(),
                    createConversation: jest.fn()
                };

                chatSDK.AMSClient = {
                    initialize: jest.fn()
                };

                jest.spyOn(chatSDK.ACSClient, 'initialize').mockResolvedValue(Promise.resolve());
                jest.spyOn(chatSDK.ACSClient, 'joinConversation').mockResolvedValue(Promise.resolve({}));

                await chatSDK.startChat();

                try {
                    await chatSDK.sendReadReceipt('');
                    fail('Should have thrown');
                } catch (error) {
                    expect(error).toBeInstanceOf(ChatSDKError);
                    expect((error as ChatSDKError).message).toBe(ChatSDKErrorName.SendReadReceiptInvalidParams);
                }
            });

            it('ChatSDK.sendReadReceipt() should throw UninitializedChatSDK when not initialized', async () => {
                const chatSDK = new OmnichannelChatSDK(omnichannelConfigGlobal);
                chatSDK.getChatConfig = jest.fn();

                // Do NOT call initialize() — isInitialized remains false

                try {
                    await chatSDK.sendReadReceipt('1777185788167');
                    fail('Should have thrown');
                } catch (error) {
                    expect(error).toBeInstanceOf(ChatSDKError);
                    expect((error as ChatSDKError).message).toBe(ChatSDKErrorName.UninitializedChatSDK);
                }
            });
        });
    });
})