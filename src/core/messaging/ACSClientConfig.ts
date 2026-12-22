import { ChatTokenUnauthorizedRecovery } from "../../utils/chatTokenUnauthorizedRecovery";
import type OmnichannelChatToken from "@microsoft/omnichannel-amsclient/lib/OmnichannelChatToken";

export interface UploadOwner {
    token: () => OmnichannelChatToken;
    sameSignIn: () => boolean;
    hasExplicitSignIn: boolean;
}

export default interface ACSClientConfig {
    token: string;
    environmentUrl: string;
    tokenRefresher?: () => Promise<string>;
    /** Recovers chat requests that fail with 401 while the token has not expired. */
    unauthorizedRecovery?: ChatTokenUnauthorizedRecovery;
    captureUpload?: () => UploadOwner;
}