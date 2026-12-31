import OmnichannelChatSDK from "../src/OmnichannelChatSDK";
import { getTrustedCallingOrigin, isTrustedOrgUrl } from "../src/utils/trustedHosts";
import * as WebUtils from "../src/utils/WebUtils";
import platform from "../src/utils/platform";
import { SDKProvider } from "@microsoft/ocsdk";
import createVoiceVideoCalling from "../src/api/createVoiceVideoCalling";

jest.mock("../src/api/createVoiceVideoCalling", () => ({
    __esModule: true,
    default: jest.fn().mockResolvedValue({ useScenarioMarker: jest.fn() })
}));

const unsafeOrigins = [
    "https://unapproved.example",
    "https://unapproved.example\\tenant.omnichannelengagementhub.com",
    "https://user:password@m-org.us.omnichannelengagementhub.com",
    "https://m-org.us.omnichannelengagementhub.com:443",
    "https://m-org.us.omnichannelengagementhub.com:8443",
    "https://m-org.us.omnichannelengagementhub.com/path",
    "https://m-org.us.omnichannelengagementhub.com?query",
    "https://m-org.us.omnichannelengagementhub.com#fragment",
    "https://m-org.us.omnichannelengagementhub.com.",
    "https://m-org.us.omnichannelengagementhub.com\n"
];

type CallingTestSDK = {
    isInitialized: boolean;
    callingOption: number;
    setWidgetSnippetBaseUrl(config: { msdyn_widgetsnippet: string }): Promise<void>;
};

function createSDK(orgUrl = "https://m-org.us.omnichannelengagementhub.com"): OmnichannelChatSDK {
    return new OmnichannelChatSDK({ orgId: "org", widgetId: "widget", orgUrl }, { telemetry: { disable: true } });
}

afterEach(() => jest.restoreAllMocks());

describe("trusted configuration and calling boundaries", () => {
    it.each(unsafeOrigins)("rejects raw unsafe configuration origins before provider initialization: %s", async orgUrl => {
        const provider = jest.spyOn(SDKProvider, "getSDK").mockImplementation(() => {
            throw new Error("Unexpected provider initialization");
        });
        expect(isTrustedOrgUrl(orgUrl)).toBe(false);
        await expect(createSDK(orgUrl).initialize()).rejects.toThrow();
        expect(provider).not.toHaveBeenCalled();
    });

    it.each(["us", "eu", "za", "se", "preprod", "test"])("accepts supported regional configuration origins: %s", geo => {
        expect(isTrustedOrgUrl(`https://m-org.${geo}.omnichannelengagementhub.com`)).toBe(true);
    });

    it.each(["unapproved.example\\tenant", "tenant/other", "tenant@other", "tenant.other"])("rejects organization labels before legacy authority conversion: %s", async orgId => {
        const provider = jest.spyOn(SDKProvider, "getSDK").mockImplementation(() => {
            throw new Error("Unexpected provider initialization");
        });
        const sdk = new OmnichannelChatSDK({
            orgId,
            widgetId: "widget",
            orgUrl: "https://tenant-crm4.omnichannelengagementhub.com"
        }, { telemetry: { disable: true } });
        await expect(sdk.initialize()).rejects.toThrow();
        expect(provider).not.toHaveBeenCalled();
    });

    it("accepts a sovereign configuration origin", () => {
        expect(isTrustedOrgUrl("https://m-org.gov.omnichannelengagementhub.us")).toBe(true);
    });

    it.each(["crm10", "crmtest"])("preserves a known legacy test configuration origin: %s", location => {
        expect(isTrustedOrgUrl(`https://tenant-${location}.oc.crmlivetie.com`)).toBe(true);
    });

    it.each([undefined, null, {}, "", '<script src="not a URL"></script>'])("rejects malformed snippet data without coercion: %s", snippet => {
        expect(getTrustedCallingOrigin(snippet)).toBe("");
    });

    it.each([
        "https://unapproved.example",
        "https://unapproved.azureedge.net",
        "https://oc-cdn-public.azureedge.net:443",
        "https://user@oc-cdn-public.azureedge.net",
        "https://oc-cdn-public-zaf-unapproved.b01.azurefd.net"
    ])("does not append a calling script for an unapproved snippet origin: %s", origin => {
        expect(getTrustedCallingOrigin(`<script src="${origin}/livechatwidget/scripts/LiveChatBootstrapper.js"></script>`)).toBe("");
    });

    it("fails calling without script insertion and clears a previously trusted snippet", async () => {
        const sdk = createSDK();
        const internal = sdk as unknown as CallingTestSDK;
        internal.isInitialized = true;
        internal.callingOption = 1;
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        jest.spyOn(platform, "isReactNative").mockReturnValue(false);
        const load = jest.spyOn(WebUtils, "loadScript").mockImplementation(async (_source, onLoad) => {
            await onLoad?.();
        });
        await internal.setWidgetSnippetBaseUrl({ msdyn_widgetsnippet: '<script src="https://oc-cdn-public.azureedge.net/livechatwidget/scripts/LiveChatBootstrapper.js"></script>' });
        await internal.setWidgetSnippetBaseUrl({ msdyn_widgetsnippet: '<script src="https://unapproved.example/livechatwidget/scripts/LiveChatBootstrapper.js"></script>' });
        await expect(sdk.getVoiceVideoCalling()).rejects.toThrow("VoiceVideoCallingLoadFailed");
        expect(load).not.toHaveBeenCalled();
    });

    it.each([
        "https://oc-cdn-public.azureedge.net",
        "https://oc-cdn-public-eur.azureedge.net",
        "https://oc-cdn-fre.azureedge.net",
        "https://ocprodocprodnamgs.blob.core.usgovcloudapi.net",
        "https://oc-cdn-public-zaf-fmaveufmg8hub4ft.b01.azurefd.net",
        "https://oc-cdn-public-swe-h8ghefatadcnbgbh.b01.azurefd.net"
    ])("loads normal calling from the exact supported deployment origin: %s", origin => {
        const source = `${origin}/livechatwidget/scripts/LiveChatBootstrapper.js`;
        expect(getTrustedCallingOrigin(`<script src="${source}"></script>`)).toBe(origin);
    });

    it("uses a fixed release path for normal calling", async () => {
        const sdk = createSDK();
        const internal = sdk as unknown as CallingTestSDK;
        internal.isInitialized = true;
        internal.callingOption = 1;
        jest.spyOn(platform, "isNode").mockReturnValue(false);
        jest.spyOn(platform, "isReactNative").mockReturnValue(false);
        const load = jest.spyOn(WebUtils, "loadScript").mockImplementation(async (_source, onLoad) => {
            await onLoad?.();
        });
        await internal.setWidgetSnippetBaseUrl({ msdyn_widgetsnippet: '<script src="https://oc-cdn-public.azureedge.net/livechatwidget/scripts/LiveChatBootstrapper.js"></script>' });
        await sdk.getVoiceVideoCalling();
        expect(load.mock.calls[0][0]).toMatch(/^https:\/\/oc-cdn-public\.azureedge\.net\/livechatwidget\/v2scripts\/callingsdk\/[^/]+\/CallingBundle\.js$/);
        expect(createVoiceVideoCalling).toHaveBeenCalled();
    });
});
