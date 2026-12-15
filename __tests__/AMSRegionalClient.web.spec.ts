/**
 * @jest-environment jsdom
 */

import createAMSClient from "@microsoft/omnichannel-amsclient";
import OmnichannelChatSDK from "../src/OmnichannelChatSDK";

jest.mock("@microsoft/omnichannel-amsclient", () => ({
    __esModule: true,
    default: jest.fn().mockResolvedValue({})
}));

jest.mock("../src/core/messaging/ACSClient", () => ({ __esModule: true, default: jest.fn() }));

it.each([
    [false, "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient"],
    [true, ""]
] as const)("passes the expected framed AMS base when disableAMSRegionBasedUrl is %s", async (disableAMSRegionBasedUrl, baseUrl) => {
    const sdk = new OmnichannelChatSDK(
        { orgUrl: "https://example.omnichannelengagementhub.com", orgId: "org-id", widgetId: "widget-id" },
        { telemetry: { disable: true }, internalConfig: { disableAMSRegionBasedUrl } }
    );
    sdk["widgetSnippetBaseUrl"] = "https://oc-cdn-public.azureedge.net";
    sdk["isAMSClientAllowed"] = true;
    await sdk["loadAmsClient"]();
    expect(createAMSClient).toHaveBeenLastCalledWith(expect.objectContaining({
        framedMode: true,
        baseUrl
    }));
});
