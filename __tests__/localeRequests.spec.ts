// eslint-disable-next-line @typescript-eslint/no-var-requires
const OmnichannelChatSDK = require('../src/OmnichannelChatSDK').default;

import LiveChatVersion from "../src/core/LiveChatVersion";
import { AWTLogManager } from "../src/external/aria/webjs/AriaSDK";

describe('French Canadian locale requests', () => {
    AWTLogManager.initialize = jest.fn();

    const config = {
        orgUrl: '[data-org-url]',
        orgId: '[data-org-id]',
        widgetId: '[data-app-id]'
    };

    it('sends fr-ca in session init for LCID 3084', async () => {
        const chatSDK = new OmnichannelChatSDK(config, { useCreateConversation: { disable: true } });
        chatSDK.getChatConfig = jest.fn();
        chatSDK["isAMSClientAllowed"] = true;
        await chatSDK.initialize();
        chatSDK.localeId = "3084";
        chatSDK.liveChatVersion = LiveChatVersion.V1;
        chatSDK.IC3Client = { initialize: jest.fn(), joinConversation: jest.fn() };
        jest.spyOn(chatSDK.OCClient, 'getChatToken').mockResolvedValue({
            ChatId: 'ChatId', Token: 'Token', RegionGtms: '{}'
        });
        jest.spyOn(chatSDK.OCClient, 'sessionInit').mockResolvedValue(undefined);

        await chatSDK.startChat();

        expect(chatSDK.OCClient.sessionInit).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ initContext: expect.objectContaining({ locale: 'fr-ca' }) })
        );
    });

    it('sends fr-ca in createConversation for LCID 3084', async () => {
        const chatSDK = new OmnichannelChatSDK(config);
        chatSDK.getChatConfig = jest.fn();
        chatSDK["isAMSClientAllowed"] = true;
        await chatSDK.initialize();
        chatSDK.localeId = "3084";
        chatSDK.liveChatVersion = LiveChatVersion.V1;
        chatSDK.IC3Client = { initialize: jest.fn(), joinConversation: jest.fn() };
        jest.spyOn(chatSDK.OCClient, 'createConversation').mockResolvedValue({
            ChatId: 'ChatId', Token: 'Token', RegionGtms: '{}'
        });

        await chatSDK.startChat();

        expect(chatSDK.OCClient.createConversation).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ initContext: expect.objectContaining({ locale: 'fr-ca' }) })
        );
    });

    it('sends fr-ca to the agent and bot survey requests for LCID 3084', async () => {
        const chatSDK = new OmnichannelChatSDK(config, { telemetry: { disable: true } });
        chatSDK.getChatConfig = jest.fn();
        chatSDK["isAMSClientAllowed"] = true;
        await chatSDK.initialize();
        chatSDK.localeId = "3084";
        chatSDK.liveChatConfig = {
            LiveWSAndLiveChatEngJoin: {
                msdyn_postconversationsurveyenable: "true",
                msfp_sourcesurveyidentifier: "agent-form",
                msfp_botsourcesurveyidentifier: "bot-form",
                postConversationSurveyOwnerId: "agent-owner",
                postConversationBotSurveyOwnerId: "bot-owner",
                msdyn_surveyprovider: "MCS"
            }
        };
        jest.spyOn(chatSDK, 'getConversationDetails').mockResolvedValue({
            state: "Active", conversationId: "convId", canRenderPostChat: "True", participantType: "Bot"
        });
        jest.spyOn(chatSDK.OCClient, 'getSurveyInviteLink').mockResolvedValue({
            inviteList: [{ invitationLink: "dummy" }], formsProLocaleCode: "fr-FR"
        });

        await chatSDK.getPostChatSurveyContext();

        expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledTimes(2);
        for (const owner of ['agent-owner', 'bot-owner']) {
            expect(chatSDK.OCClient.getSurveyInviteLink).toHaveBeenCalledWith(
                owner, expect.objectContaining({ OCLocaleCode: 'fr-ca' }), expect.any(Object)
            );
        }
    });
});
