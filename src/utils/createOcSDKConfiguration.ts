import type ISDKConfiguration from "@microsoft/ocsdk/lib/Interfaces/ISDKConfiguration";
import type ChatSDKConfig from "../core/ChatSDKConfig";
import { getOmnichannelChatSdkVersion } from "./version";
import ocSDKConfiguration from "../config/ocSDKConfiguration";

const createOcSDKConfiguration = (
    useCoreServices: boolean,
    customUserAgent?: string[],
    chatConfigRetryOn429?: ChatSDKConfig["chatConfigRetryOn429"]
): Partial<ISDKConfiguration> => {
    const version = getOmnichannelChatSdkVersion();
    const chatSdkUserAgent = `omnichannel-chat-sdk/${version}`;

    // Combine custom user agents with the chat SDK user agent
    const userAgents = customUserAgent ? [...customUserAgent, chatSdkUserAgent] : [chatSdkUserAgent];

    const configuration: Partial<ISDKConfiguration> = {
        ...ocSDKConfiguration,
        ocUserAgent: userAgents
    };

    if (chatConfigRetryOn429?.disable === true) {
        configuration.getChatConfigRetryOn429 = false;
    }

    if (useCoreServices) {
        configuration.useUnauthReconnectIdSigQueryParam = true;
    }

    return configuration;
};

export default createOcSDKConfiguration;