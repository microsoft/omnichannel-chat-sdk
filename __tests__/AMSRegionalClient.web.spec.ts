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

jest.mock("@microsoft/omnichannel-amsclient/lib/FramedClient", () => ({
    __esModule: true,
    supportsRegionalVersionedIframe: true
}));

it("passes the regional base to a capable framed AMS client without appending latest", async () => {
    const sdk = new OmnichannelChatSDK(
        { orgUrl: "https://example.omnichannelengagementhub.com", orgId: "org-id", widgetId: "widget-id" },
        { telemetry: { disable: true } }
    );
    sdk["widgetSnippetBaseUrl"] = "https://oc-cdn-public.azureedge.net";
    sdk["isAMSClientAllowed"] = true;
    await sdk["loadAmsClient"]();
    expect(createAMSClient).toHaveBeenCalledWith(expect.objectContaining({
        framedMode: true,
        baseUrl: "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient"
    }));
    const config = jest.mocked(createAMSClient).mock.calls[0][0];
    expect(config.baseUrl).not.toContain("latest");
});
