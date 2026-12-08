import { ChatSDKErrorDiagnostics } from "../core/ChatSDKError";

interface SendErrorDiagnostics extends ChatSDKErrorDiagnostics {
    httpResponseStatusCode?: number;
}

const toRecord = (value: unknown): Record<string, unknown> | undefined =>
    value !== null && typeof value === "object" ? value as Record<string, unknown> : undefined;

const toHttpStatus = (value: unknown): number | undefined => {
    const status = typeof value === "string" && /^\d{3}$/.test(value) ? Number(value) : value;
    return typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
        ? status : undefined;
};

// Larger delays overflow browser and Node timers and can fire almost immediately.
const maxRetryAfterMs = 2147483647;
const toDelay = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.min(value, maxRetryAfterMs) : undefined;

const toTransportCode = (value: unknown): string | undefined =>
    typeof value === "string" && /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(value) ? value : undefined;

const readHeader = (headers: Record<string, unknown> | undefined, name: string, canonicalName: string): unknown => {
    if (typeof headers?.get === "function") {
        return headers.get(name);
    }
    return headers?.[name] ?? headers?.[canonicalName];
};

const toMilliseconds = (value: unknown, multiplier: number): number | undefined => {
    const number = typeof value === "string" && /^\s*\d+(\.\d+)?\s*$/.test(value) ? Number(value) : value;
    return typeof number === "number" ? toDelay(number * multiplier) : undefined;
};

/**
 * Extracts only structured send-failure diagnostics, never request/response bodies or raw error text.
 */
export const getSendErrorDiagnostics = (error: unknown): SendErrorDiagnostics => {
    const record = toRecord(error);
    const response = toRecord(record?.response);
    const headers = toRecord(response?.headers);
    const httpResponseStatusCode = [
        record?.statusCode, response?.status, record?.httpResponseStatusCode, record?.status, record?.httpStatusCode
    ].map(toHttpStatus).find(status => status !== undefined);
    const code = [record?.code, record?.errorCode].map(toTransportCode).find(value => value !== undefined);
    let retryAfterMs = toDelay(record?.retryAfterMs)
        ?? toMilliseconds(readHeader(headers, "retry-after-ms", "Retry-After-Ms"), 1)
        ?? toMilliseconds(readHeader(headers, "x-ms-retry-after-ms", "X-Ms-Retry-After-Ms"), 1);
    if (retryAfterMs === undefined) {
        const retryAfter = readHeader(headers, "retry-after", "Retry-After");
        retryAfterMs = toMilliseconds(retryAfter, 1000);
        if (retryAfterMs === undefined && typeof retryAfter === "string"
            && /^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(retryAfter)) {
            const retryAt = Date.parse(retryAfter);
            if (Number.isFinite(retryAt)) {
                retryAfterMs = toDelay(Math.max(0, retryAt - Date.now()));
            }
        }
    }
    return { httpResponseStatusCode, code, retryAfterMs };
};
