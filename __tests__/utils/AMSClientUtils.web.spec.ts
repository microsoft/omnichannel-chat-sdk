/**
 * @jest-environment jsdom
 */

import { whitelistedUrls, isUrlWhitelisted, shouldUseFramedMode, regionBasedSupportedUrls, isRegionBasedUrlSupported, retrieveRegionBasedUrl } from "../../src/utils/AMSClientUtils";
import * as AMSFramedClient from "@microsoft/omnichannel-amsclient/lib/FramedClient";

jest.mock("@microsoft/omnichannel-amsclient/lib/FramedClient", () => ({
    ...jest.requireActual("@microsoft/omnichannel-amsclient/lib/FramedClient"),
    supportsRegionalVersionedIframe: false
}));

describe("AMSClientUtils", () => {
    const { location } = window;

    afterAll((): void => {
        (window as any).location = location;
    });

    it("isUrlWhitelisted() should return 'true' if URL is whitelisted", () => {
        for (const url of whitelistedUrls) {
            expect(isUrlWhitelisted(url)).toBe(true);
        }
    });

    it("isUrlWhitelisted() should return 'false' if URL is not whitelisted", () => {
        const url = "https://contoso.com";
        expect(isUrlWhitelisted(url)).toBe(false);
    });

    it("shouldUseFramedMode() should return 'false' if URL is whitelisted", () => {
        for (const url of whitelistedUrls) {
            delete (window as any).location;
            (window as any).location = {
                origin: url,
            };
            expect(shouldUseFramedMode(false)).toBe(false);
        }
    });

    it("shouldUseFramedMode() should return 'true' if whitelisted URLs check is disabled", () => {
        for (const url of whitelistedUrls) {
            delete (window as any).location;
            (window as any).location = {
                origin: url,
            };
            expect(shouldUseFramedMode(true)).toBe(true);
        }
    });

    it("shouldUseFramedMode() should return 'true' if URL is not whitelisted", () => {
        const url = "https://contoso.com";
        delete (window as any).location;
        (window as any).location = {
            origin: url,
        };
        expect(shouldUseFramedMode(false)).toBe(true);
    });

    it("shouldUseFramedMode() should still return 'true' if URL is not whitelisted & whitelisted URLs check is disabled", () => {
        const url = "https://contoso.com";
        delete (window as any).location;
        (window as any).location = {
            origin: url,
        };
        expect(shouldUseFramedMode(true)).toBe(true);
    });

    it("isRegionBasedUrlSupported() should return 'true' if URL is supported", () => {
        for (const url of regionBasedSupportedUrls) {
            const isSupported = isRegionBasedUrlSupported(url);
            expect(isSupported).toBe(true);
        }
    });

    it("isRegionBasedUrlSupported() should return 'false' if URL is not supported", () => {
        const unsupportedUrl = [
            "https://microsoft.com",
            "https://bing.com",
            "https://contoso.com"
        ];

        for (const url of unsupportedUrl) {
            const isSupported = isRegionBasedUrlSupported(url);
            expect(isSupported).toBe(false);
        }
    });

    it("retrieveRegionBasedUrl() with '' as widget snippet base url should return ''", () => {
        const widgetSnippetBaseUrl = "";
        const regionBasedUrl = retrieveRegionBasedUrl(widgetSnippetBaseUrl);
        expect(regionBasedUrl).toBe("");
    });

    it("retrieveRegionBasedUrl() should return region based url accordingly", () => {
        Reflect.set(AMSFramedClient, "supportsRegionalVersionedIframe", true);
        for (const url of regionBasedSupportedUrls) {
            const widgetSnippetBaseUrl = url;
            const regionBasedUrl = retrieveRegionBasedUrl(widgetSnippetBaseUrl);
            expect(regionBasedUrl).toBe(`${widgetSnippetBaseUrl}/livechatwidget/amsclient`);
        }
        Reflect.set(AMSFramedClient, "supportsRegionalVersionedIframe", false);
    });

    it("retrieveRegionBasedUrl() should return '' if widget snippet base url is not supported", () => {
        const unsupportedUrl = [
            "https://microsoft.com",
            "https://bing.com",
            "https://contoso.com"
        ];

        for (const url of unsupportedUrl) {
            const regionBasedUrl = retrieveRegionBasedUrl(url);
            expect(regionBasedUrl).toBe("");
        }
    });

    it("retrieveRegionBasedUrl() selects the regional path for capable AMS versions", () => {
        const url = regionBasedSupportedUrls[0];
        Reflect.set(AMSFramedClient, "supportsRegionalVersionedIframe", true);
        for (const version of ['0.1.8', '0.1.10', '0.1.11', '0.1.12', '0.2.0']) {
            jest.replaceProperty(require('@microsoft/omnichannel-amsclient/package.json'), 'version', version);
            const regionBasedUrl = retrieveRegionBasedUrl(url);
            expect(regionBasedUrl).toBe(`${url}/livechatwidget/amsclient`);
        }
        Reflect.set(AMSFramedClient, "supportsRegionalVersionedIframe", false);
        jest.restoreAllMocks();
    });

    it("keeps the fallback for the installed AMS client without regional version support", () => {
        const installedClient = jest.requireActual("@microsoft/omnichannel-amsclient/lib/FramedClient");
        expect(Reflect.get(installedClient, "supportsRegionalVersionedIframe")).toBeUndefined();
        expect(retrieveRegionBasedUrl(regionBasedSupportedUrls[0])).toBe("");
    });
});