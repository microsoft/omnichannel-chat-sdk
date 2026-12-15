/**
 * @jest-environment jsdom
 */

import createAMSClient from "@microsoft/omnichannel-amsclient";
import { ChatSDKErrorName } from "../src/core/ChatSDKError";
import OmnichannelChatSDK from "../src/OmnichannelChatSDK";
import TelemetryEvent from "../src/telemetry/TelemetryEvent";
import { AMSClientLoadStates } from "../src/utils/AMSClientLoadStates";

jest.mock("@microsoft/omnichannel-amsclient", () => ({
    __esModule: true,
    default: jest.fn().mockResolvedValue({})
}));

jest.mock("../src/core/messaging/ACSClient", () => ({ __esModule: true, default: jest.fn() }));

const config = { orgUrl: "https://example.omnichannelengagementhub.com", orgId: "org-id", widgetId: "widget-id" };

beforeEach(() => {
    jest.mocked(createAMSClient).mockClear();
});

it.each([
    [false, "https://oc-cdn-public.azureedge.net/livechatwidget/amsclient"],
    [true, ""]
] as const)("passes the expected framed AMS base when disableAMSRegionBasedUrl is %s", async (disableAMSRegionBasedUrl, baseUrl) => {
    const sdk = new OmnichannelChatSDK(
        { ...config },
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

it("records a rejected background handshake without rejecting parallel initialization or retrying on another host", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["widgetSnippetBaseUrl"] = "https://oc-cdn-public.azureedge.net";
    sdk["isAMSClientAllowed"] = true;
    const failure = jest.spyOn(sdk["scenarioMarker"], "failScenario");
    let rejectHandshake!: (error: Error) => void;
    jest.mocked(createAMSClient).mockImplementationOnce(() => new Promise((_, reject) => {
        rejectHandshake = reject;
    }));

    await sdk.initialize({ useParallelLoad: true });
    expect(sdk["AMSClientLoadCurrentState"]).toBe(AMSClientLoadStates.LOADING);
    rejectHandshake(new Error("iframe handshake timed out"));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(sdk["AMSClientLoadCurrentState"]).toBe(AMSClientLoadStates.ERROR);
    expect(failure).toHaveBeenCalledTimes(1);
    expect(failure).toHaveBeenCalledWith(TelemetryEvent.InitializeMessagingClient, expect.objectContaining({
        ExceptionDetails: expect.stringContaining(ChatSDKErrorName.MessagingClientCreationFailure)
    }));
    expect(createAMSClient).toHaveBeenCalledTimes(1);
});

it("rejects sequential initialization when the default AMS iframe handshake fails", async () => {
    const sdk = new OmnichannelChatSDK({ ...config }, { telemetry: { disable: true } });
    sdk["getChatConfig"] = jest.fn();
    sdk["isAMSClientAllowed"] = true;
    jest.mocked(createAMSClient).mockRejectedValueOnce(new Error("iframe handshake timed out"));

    await expect(sdk.initialize()).rejects.toMatchObject({ message: ChatSDKErrorName.MessagingClientCreationFailure });
    expect(createAMSClient).toHaveBeenCalledWith(expect.objectContaining({ framedMode: true, baseUrl: "" }));
    expect(createAMSClient).toHaveBeenCalledTimes(1);
});
