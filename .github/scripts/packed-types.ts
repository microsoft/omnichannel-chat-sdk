import type { GetUnreadMessageCountResponse, OmnichannelChatSDK, Setting } from "@microsoft/omnichannel-chat-sdk";

declare const sdk: OmnichannelChatSDK;
declare const setting: Setting;
const mask: boolean = setting.msdyn_maskforcustomer;
// @ts-expect-error Masking flags must be boolean.
const invalidMask: number = setting.msdyn_maskforcustomer;

const unread: GetUnreadMessageCountResponse = { unreadMessageCount: 1, mostRecentUnreadMessage: null };
const result: Awaited<ReturnType<typeof sdk.getUnreadMessageCount>> = unread;
// @ts-expect-error The method must return a numeric count.
const invalidCount: string = result.unreadMessageCount;
// @ts-expect-error The optional conversation flag must be boolean.
const invalidFlag: GetUnreadMessageCountResponse = { ...unread, hasActiveConversation: 1 };
