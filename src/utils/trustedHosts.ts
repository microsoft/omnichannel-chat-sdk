import { regionBasedSupportedUrls } from "./AMSClientUtils";

/** Validate raw origins before parsing or legacy geo conversion. */
export function isTrustedOrgUrl(value: unknown): value is string {
    if (typeof value !== "string" || value !== value.trim() || !/^https:\/\/[a-z0-9.-]+\/?$/i.test(value)) {
        return false;
    }
    const host = value.slice(8).replace(/\/$/, "").toLowerCase();
    return host.length <= 253 &&
        host.split(".").every(label => label.length <= 63 && /^[a-z0-9-]+$/i.test(label) && !label.startsWith("-") && !label.endsWith("-")) &&
        ([".omnichannelengagementhub.com", ".omnichannelengagementhub.us"].some(suffix => host.endsWith(suffix)) ||
            /^[a-z0-9-]+-(?:crm10|crmtest)\.oc\.crmlivetie\.com$/.test(host));
}

// Exact deployment endpoints only; never trust a CDN-provider suffix.
const callingOrigins = new Set([
    ...regionBasedSupportedUrls,
    "https://oc-cdn-fre.azureedge.net",
    "https://oc-cdn-public-zaf-fmaveufmg8hub4ft.b01.azurefd.net",
    "https://oc-cdn-public-swe-h8ghefatadcnbgbh.b01.azurefd.net"
]);

/** Select only an approved canonical script origin from the server's snippet. */
export function getTrustedCallingOrigin(snippet: unknown): string {
    if (typeof snippet !== "string") return "";
    const match = /\bsrc\s*=\s*(["'])([^"']+)\1/i.exec(snippet);
    const source = match?.[2];
    if (!source || source !== source.trim() || !/^https:\/\/[a-z0-9.-]+\/[^\s\\]*$/i.test(source)) {
        return "";
    }
    try {
        const url = new URL(source);
        return callingOrigins.has(url.origin) ? url.origin : "";
    } catch {
        return "";
    }
}
