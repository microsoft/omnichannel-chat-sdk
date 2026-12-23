/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHttpHeaders, createPipelineRequest, SendRequest } from "@azure/core-rest-pipeline";
import {
    ChatTokenUnauthorizedRecovery,
    ChatTokenUnauthorizedRecoveryCredential,
    chatTokenUnauthorizedRecoveryPolicyName,
    createChatTokenUnauthorizedRecovery,
    createChatTokenUnauthorizedRecoveryPolicy,
    UnauthorizedRecoverySource
} from "../../src/utils/chatTokenUnauthorizedRecovery";

const nowInMs = 1_700_000_000_000;

const createJwt = (expiresInSeconds: number, nonce = ""): string => {
    const encode = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    return `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ exp: nowInMs / 1000 + expiresInSeconds, nonce })}.signature`;
};

const initialToken = createJwt(3600);
const renewedToken = createJwt(86400);

const createHeaders = (initial: Record<string, string> = {}) => {
    const values = new Map(Object.entries(initial));
    return {
        get: (name: string) => values.get(name),
        set: (name: string, value: string) => { values.set(name, value); }
    };
};

const createRequest = (token: string | undefined, body?: unknown) => ({
    headers: createHeaders(token ? { Authorization: `Bearer ${token}` } : {}),
    body
});

describe("chatTokenUnauthorizedRecovery", () => {
    let currentTime: number;

    const setup = (refreshToken: () => Promise<string>, options: { initial?: string } = {}) => {
        const params = {
            initialToken: options.initial ?? initialToken,
            refreshToken: jest.fn(refreshToken),
            onStart: jest.fn(),
            onSuccess: jest.fn(),
            onFailure: jest.fn(),
            minRenewalIntervalInMs: 60000,
            now: () => currentTime
        };

        return { params, recovery: createChatTokenUnauthorizedRecovery(params) };
    };

    beforeEach(() => {
        currentTime = nowInMs;
    });

    describe("createChatTokenUnauthorizedRecovery", () => {
        it("renews the token after a 401 with the current token", async () => {
            const { params, recovery } = setup(async () => renewedToken);

            await expect(recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest)).resolves.toBe(renewedToken);
            expect(params.refreshToken).toHaveBeenCalledTimes(1);
            expect(params.onStart).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest);
            expect(params.onSuccess).not.toHaveBeenCalled();
            expect(recovery.selectToken(initialToken)).toBe(renewedToken);
        });

        it.each([600, 3600, 7200])("retains a backend renewal with %s seconds lifetime despite stale credential reads", async expiresInSeconds => {
            const replacement = createJwt(expiresInSeconds, "renewed");
            const { recovery } = setup(async () => replacement);

            await recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            recovery.reportTokenResult(replacement, true);
            expect(recovery.selectToken(initialToken)).toBe(replacement);
        });

        it.each([600, 3600, 7200])("records a backend refresher result with %s seconds lifetime", expiresInSeconds => {
            const { recovery } = setup(async () => renewedToken);
            const observed = createJwt(expiresInSeconds, "proactive");

            recovery.observeToken(observed);

            expect(recovery.selectToken(initialToken)).toBe(observed);
        });

        it("uses the backend renewal response even when an observed token expires later", async () => {
            let finishRenewal!: (token: string) => void;
            const { recovery } = setup(() => new Promise<string>(resolve => { finishRenewal = resolve; }));
            const pending = recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            recovery.observeToken(renewedToken);
            const replacement = createJwt(600, "delayed");
            finishRenewal(replacement);
            await expect(pending).resolves.toBe(replacement);

            expect(recovery.selectToken(initialToken)).toBe(replacement);
            expect(recovery.selectToken(renewedToken)).toBe(replacement);
        });

        it.each([600, 3600, 7200])("retains successive backend renewals with %s seconds lifetime over the original credential", async expiresInSeconds => {
            let renewals = 0;
            const { params, recovery } = setup(async () => createJwt(expiresInSeconds, `renewed-${++renewals}`));
            let current = initialToken;

            for (let i = 0; i < 3; i++) {
                const replacement = await recovery.recover(current, UnauthorizedRecoverySource.ChatRequest);
                if (!replacement) {
                    throw new Error("Expected a renewed token.");
                }
                recovery.reportTokenResult(replacement, true);
                expect(recovery.selectToken(initialToken)).toBe(replacement);
                current = replacement;
                currentTime += 60000;
            }

            expect(params.refreshToken).toHaveBeenCalledTimes(3);
        });

        it("reports success only when ACS accepts the renewed token", async () => {
            const { params, recovery } = setup(async () => renewedToken);

            await recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            recovery.reportTokenResult(initialToken, true);
            expect(params.onSuccess).not.toHaveBeenCalled();

            recovery.reportTokenResult(renewedToken, true);
            recovery.reportTokenResult(renewedToken, true);
            expect(params.onSuccess).toHaveBeenCalledTimes(1);
            expect(params.onSuccess).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest, false);
            expect(params.onFailure).not.toHaveBeenCalled();
        });

        it("reports a failure when ACS rejects the renewed token", async () => {
            const { params, recovery } = setup(async () => renewedToken);

            await recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            recovery.reportTokenResult(renewedToken, false);

            expect(params.onFailure).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest, "RenewedTokenRejected");
            expect(params.onSuccess).not.toHaveBeenCalled();
        });

        it("stops renewing after ACS rejects 3 renewed tokens in a row", async () => {
            let renewals = 0;
            const { params, recovery } = setup(async () => createJwt(86400 + ++renewals, `${renewals}`));
            const policy = createChatTokenUnauthorizedRecoveryPolicy(recovery).policy;
            const next = jest.fn(async () => ({ status: 401 }));

            for (let i = 0; i < 5; i++) {
                currentTime += 61000;
                const response = await policy.sendRequest(createRequest(recovery.selectToken(initialToken), "{}") as any, next as any);
                expect(response.status).toBe(401);
            }

            expect(params.refreshToken).toHaveBeenCalledTimes(3);
            expect(params.onFailure).toHaveBeenCalledTimes(3);
            expect(params.onFailure).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest, "RenewedTokenRejected");
            expect(params.onSuccess).not.toHaveBeenCalledWith(expect.anything(), false);
        });

        it("resets the rejected renewal count when ACS accepts a renewed token", async () => {
            let renewals = 0;
            const { params, recovery } = setup(async () => createJwt(86400 + ++renewals, `${renewals}`));
            const rejectNextRenewal = async () => {
                currentTime += 61000;
                const token = recovery.selectToken(initialToken);
                const renewed = await recovery.recover(token, UnauthorizedRecoverySource.ChatRequest);
                recovery.reportTokenResult(renewed as string, false);
            };

            await rejectNextRenewal();
            await rejectNextRenewal();
            currentTime += 61000;
            const accepted = await recovery.recover(recovery.selectToken(initialToken), UnauthorizedRecoverySource.ChatRequest);
            recovery.reportTokenResult(accepted as string, true);
            await rejectNextRenewal();
            await rejectNextRenewal();
            await rejectNextRenewal();
            currentTime += 61000;

            await expect(recovery.recover(recovery.selectToken(initialToken), UnauthorizedRecoverySource.ChatRequest)).resolves.toBeUndefined();
            expect(params.refreshToken).toHaveBeenCalledTimes(6);
            expect(params.onSuccess).toHaveBeenCalledTimes(1);
        });

        it("settles a renewed token on its next request when the retry did not complete", async () => {
            const { params, recovery } = setup(async () => renewedToken);
            const policy = createChatTokenUnauthorizedRecoveryPolicy(recovery).policy;
            const failingNext = jest.fn().mockResolvedValueOnce({ status: 401 }).mockRejectedValueOnce(new Error("network"));

            await expect(policy.sendRequest(createRequest(initialToken, "{}") as any, failingNext as any)).rejects.toThrow("network");
            expect(params.onSuccess).not.toHaveBeenCalled();

            await policy.sendRequest(createRequest(initialToken, "{}") as any, jest.fn(async () => ({ status: 200 })) as any);
            expect(params.onSuccess).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest, false);
        });

        it("reuses a newer token without renewing again", async () => {
            const { params, recovery } = setup(async () => renewedToken);
            recovery.observeToken(renewedToken);

            await expect(recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest)).resolves.toBe(renewedToken);
            expect(params.refreshToken).not.toHaveBeenCalled();
            expect(params.onSuccess).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest, true);
        });

        it("renews once for concurrent 401s", async () => {
            let resolveRefresh: (token: string) => void = () => undefined;
            const { params, recovery } = setup(() => new Promise<string>((resolve) => { resolveRefresh = resolve; }));

            const first = recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            const second = recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            resolveRefresh(renewedToken);

            await expect(Promise.all([first, second])).resolves.toEqual([renewedToken, renewedToken]);
            expect(params.refreshToken).toHaveBeenCalledTimes(1);
        });

        it("renews at most once per interval", async () => {
            const secondRenewedToken = createJwt(90000);
            const refreshToken = jest.fn().mockResolvedValueOnce(renewedToken).mockResolvedValueOnce(secondRenewedToken);
            const { recovery } = setup(refreshToken);

            await recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            await expect(recovery.recover(renewedToken, UnauthorizedRecoverySource.ChatRequest)).resolves.toBeUndefined();
            expect(refreshToken).toHaveBeenCalledTimes(1);

            currentTime += 60000;
            await expect(recovery.recover(renewedToken, UnauthorizedRecoverySource.ChatRequest)).resolves.toBe(secondRenewedToken);
            expect(refreshToken).toHaveBeenCalledTimes(2);
        });

        it.each([
            ["the same token", async () => initialToken],
            ["an expired token", async () => createJwt(-10)],
            ["an invalid token", async () => "abc"],
            ["an error", async () => { throw new Error("failed"); }]
        ])("gives up when renewal returns %s", async (_, refreshToken) => {
            const { params, recovery } = setup(refreshToken as () => Promise<string>);

            await expect(recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest)).resolves.toBeUndefined();
            expect(params.onFailure).toHaveBeenCalledWith(UnauthorizedRecoverySource.ChatRequest, "NoNewToken");
            expect(recovery.selectToken(initialToken)).toBe(initialToken);
        });

        it("does not fail when telemetry callbacks throw", async () => {
            const recovery = createChatTokenUnauthorizedRecovery({
                initialToken,
                refreshToken: async () => renewedToken,
                onStart: () => { throw new Error("telemetry"); },
                onSuccess: () => { throw new Error("telemetry"); },
                now: () => currentTime
            });

            await expect(recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest)).resolves.toBe(renewedToken);
        });

        it("keeps usable backend refresher results and ignores invalid or expired results", () => {
            const { recovery } = setup(async () => renewedToken);
            const observed = createJwt(600, "proactive");

            recovery.observeToken(observed);
            recovery.observeToken("abc");
            recovery.observeToken(createJwt(-10));
            expect(recovery.selectToken(initialToken)).toBe(observed);

            recovery.observeToken(renewedToken);
            expect(recovery.selectToken(initialToken)).toBe(renewedToken);
            expect(recovery.selectToken(createJwt(90000))).toBe(renewedToken);
        });
    });

    describe("createChatTokenUnauthorizedRecoveryPolicy", () => {
        const createRecovery = (overrides: Partial<ChatTokenUnauthorizedRecovery> = {}): ChatTokenUnauthorizedRecovery => ({
            selectToken: jest.fn((token: string) => token),
            observeToken: jest.fn(),
            recover: jest.fn(async () => renewedToken),
            reportTokenResult: jest.fn(),
            ...overrides
        });

        it.each([600, 3600, 7200])("keeps a backend renewal with %s seconds lifetime on subsequent sends", async expiresInSeconds => {
            const replacement = createJwt(expiresInSeconds, "renewed");
            const { params, recovery } = setup(async () => replacement);
            const policy = createChatTokenUnauthorizedRecoveryPolicy(recovery).policy;
            const statuses: number[] = [];
            const next: SendRequest = async request => {
                const status = request.headers.get("Authorization") === `Bearer ${replacement}` ? 201 : 401;
                statuses.push(status);
                return { request, status, headers: createHttpHeaders() };
            };
            const send = () => policy.sendRequest(createPipelineRequest({
                url: "https://example.invalid/chat/messages",
                method: "POST",
                headers: createHttpHeaders({ Authorization: `Bearer ${initialToken}` }),
                body: "{}"
            }), next);

            const recovered = await send();
            expect(recovery.selectToken(initialToken)).toBe(replacement);
            const following = await send();

            expect(statuses).toEqual([401, 201, 201]);
            expect([recovered.status, following.status]).toEqual([201, 201]);
            expect(params.refreshToken).toHaveBeenCalledTimes(1);
        });

        it("does not replay an attachment send that timed out during 401 recovery", async () => {
            const controller = new AbortController();
            const recovery = createRecovery({ recover: async () => {
                controller.abort();
                return renewedToken;
            } });
            const request = createPipelineRequest({
                url: "https://example.invalid/chat/messages",
                method: "POST",
                headers: createHttpHeaders({ Authorization: `Bearer ${initialToken}` }),
                body: "{}",
                abortSignal: controller.signal
            });
            const next = jest.fn(async () => ({ request, status: 401, headers: createHttpHeaders() }));
            const response = await createChatTokenUnauthorizedRecoveryPolicy(recovery).policy.sendRequest(request, next);

            expect(response.status).toBe(401);
            expect(next).toHaveBeenCalledTimes(1);
        });

        it("runs on every attempt", () => {
            const { policy, position } = createChatTokenUnauthorizedRecoveryPolicy(createRecovery());

            expect(position).toBe("perRetry");
            expect(policy.name).toBe(chatTokenUnauthorizedRecoveryPolicyName);
        });

        it("sends the newest token", async () => {
            const recovery = createRecovery({ selectToken: jest.fn(() => renewedToken) });
            const request = createRequest(initialToken);
            const next = jest.fn(async () => ({ status: 200 }));

            await createChatTokenUnauthorizedRecoveryPolicy(recovery).policy.sendRequest(request as any, next as any);

            expect(request.headers.get("Authorization")).toBe(`Bearer ${renewedToken}`);
            expect(next).toHaveBeenCalledTimes(1);
            expect(recovery.recover).not.toHaveBeenCalled();
        });

        it("resends a request that failed with 401 once with a renewed token", async () => {
            const recovery = createRecovery();
            const request = createRequest(initialToken, "{}");
            const next = jest.fn().mockResolvedValueOnce({ status: 401 }).mockResolvedValueOnce({ status: 401 });

            const response = await createChatTokenUnauthorizedRecoveryPolicy(recovery).policy.sendRequest(request as any, next as any);

            expect(recovery.recover).toHaveBeenCalledWith(initialToken, UnauthorizedRecoverySource.ChatRequest);
            expect(recovery.reportTokenResult).toHaveBeenNthCalledWith(1, initialToken, false);
            expect(recovery.reportTokenResult).toHaveBeenNthCalledWith(2, renewedToken, false);
            expect(next).toHaveBeenCalledTimes(2);
            expect(request.headers.get("Authorization")).toBe(`Bearer ${renewedToken}`);
            expect(response.status).toBe(401);
        });

        it.each([
            ["no token is available", createRequest(initialToken), async () => undefined],
            ["the same token is returned", createRequest(initialToken), async () => initialToken],
            ["the body cannot be sent again", createRequest(initialToken, { stream: true }), async () => renewedToken],
            ["the request has no bearer token", createRequest(undefined), async () => renewedToken]
        ])("returns the 401 when %s", async (_, request, recover) => {
            const recovery = createRecovery({ recover: jest.fn(recover as () => Promise<string | undefined>) });
            const next = jest.fn(async () => ({ status: 401 }));

            const response = await createChatTokenUnauthorizedRecoveryPolicy(recovery).policy.sendRequest(request as any, next as any);

            expect(response.status).toBe(401);
            expect(next).toHaveBeenCalledTimes(1);
        });

        it.each([200, 403, 429, 500])("does not recover on %s", async (status) => {
            const recovery = createRecovery();
            const next = jest.fn(async () => ({ status }));

            await createChatTokenUnauthorizedRecoveryPolicy(recovery).policy.sendRequest(createRequest(initialToken) as any, next as any);

            expect(recovery.recover).not.toHaveBeenCalled();
            expect(next).toHaveBeenCalledTimes(1);
        });
    });

    describe("ChatTokenUnauthorizedRecoveryCredential", () => {
        it.each([600, 3600, 7200])("returns a backend renewal with %s seconds lifetime instead of a stale inner credential", async expiresInSeconds => {
            const replacement = createJwt(expiresInSeconds, "renewed");
            const expiresOnTimestamp = nowInMs + expiresInSeconds * 1000;
            const inner = {
                getToken: jest.fn(async () => ({ token: initialToken, expiresOnTimestamp: nowInMs + 3600 * 1000 })),
                dispose: jest.fn()
            };
            const { recovery } = setup(async () => replacement);
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);
            await recovery.recover(initialToken, UnauthorizedRecoverySource.ChatRequest);
            recovery.reportTokenResult(replacement, true);
            await expect(credential.getToken()).resolves.toEqual({ token: replacement, expiresOnTimestamp });
            credential.dispose();
            expect(inner.dispose).toHaveBeenCalledTimes(1);
        });

        it.each(["Network error", "Invalid token format"])("does not recover unrelated credential errors: %s", async message => {
            const error = new Error(message);
            const inner = { getToken: jest.fn(async () => { throw error; }), dispose: jest.fn() };
            const refreshToken = jest.fn(async () => renewedToken);
            const recovery = createChatTokenUnauthorizedRecovery({ initialToken, refreshToken, now: () => currentTime });
            jest.spyOn(recovery, "recover");
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);

            await expect(credential.getToken()).rejects.toBe(error);
            expect(refreshToken).not.toHaveBeenCalled();
            expect(recovery.recover).not.toHaveBeenCalled();
        });

        it("does not recover an expired credential for an already-aborted request", async () => {
            const error = new Error("The token returned from the tokenRefresher is expired.");
            const inner = { getToken: jest.fn(async () => { throw error; }), dispose: jest.fn() };
            const refreshToken = jest.fn(async () => renewedToken);
            const recovery = createChatTokenUnauthorizedRecovery({ initialToken, refreshToken, now: () => currentTime });
            jest.spyOn(recovery, "recover");
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);
            const controller = new AbortController();
            controller.abort();

            await expect(credential.getToken({ abortSignal: controller.signal })).rejects.toBe(error);
            expect(refreshToken).not.toHaveBeenCalled();
            expect(recovery.recover).not.toHaveBeenCalled();
        });

        it("does not recover through a disposed credential", async () => {
            const error = new Error("The token returned from the tokenRefresher is expired.");
            const inner = { getToken: jest.fn(async () => { throw error; }), dispose: jest.fn() };
            const recovery = createChatTokenUnauthorizedRecovery({
                initialToken, refreshToken: async () => renewedToken, now: () => currentTime
            });
            jest.spyOn(recovery, "recover");
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);
            credential.dispose();

            await expect(credential.getToken()).rejects.toBe(error);
            expect(recovery.recover).not.toHaveBeenCalled();
            expect(inner.dispose).toHaveBeenCalledTimes(1);
        });

        it.each(["invalid", createJwt(-10)])("preserves the expiry error when recovery returns an unusable token", async token => {
            const error = new Error("The token returned from the tokenRefresher is expired.");
            const inner = { getToken: jest.fn(async () => { throw error; }), dispose: jest.fn() };
            const recovery = {
                selectToken: (value: string) => value,
                observeToken: jest.fn(),
                recover: jest.fn(async () => token),
                reportTokenResult: jest.fn()
            };
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);

            await expect(credential.getToken()).rejects.toBe(error);
            expect(recovery.recover).toHaveBeenCalledWith(undefined, UnauthorizedRecoverySource.TokenExpired);
        });

        it.each(["aborted", "disposed"])("does not return a recovered token when the request is %s in flight", async state => {
            const clock = jest.spyOn(Date, "now").mockImplementation(() => currentTime);
            const error = new Error("The token returned from the tokenRefresher is expired.");
            const inner = { getToken: jest.fn(async () => { throw error; }), dispose: jest.fn() };
            let complete: (token: string) => void = () => undefined;
            let signalStarted: () => void = () => undefined;
            const started = new Promise<void>(resolve => { signalStarted = resolve; });
            const recovery = {
                selectToken: (value: string) => value,
                observeToken: jest.fn(),
                recover: jest.fn(() => {
                    signalStarted();
                    return new Promise<string>(resolve => { complete = resolve; });
                }),
                reportTokenResult: jest.fn()
            };
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);
            const controller = new AbortController();
            try {
                const result = credential.getToken({ abortSignal: controller.signal });
                await started;
                if (state === "aborted") {
                    controller.abort();
                } else {
                    credential.dispose();
                }
                complete(renewedToken);

                await expect(result).rejects.toBe(error);
                expect(recovery.recover).toHaveBeenCalledTimes(1);
            } finally {
                clock.mockRestore();
            }
        });

        it("returns the newest token with its expiry", async () => {
            const inner = { getToken: jest.fn(async () => ({ token: initialToken, expiresOnTimestamp: 1 })), dispose: jest.fn() };
            const recovery = createChatTokenUnauthorizedRecovery({ initialToken, refreshToken: async () => renewedToken, now: () => currentTime });
            const credential = new ChatTokenUnauthorizedRecoveryCredential(inner, recovery);

            await expect(credential.getToken()).resolves.toEqual({ token: initialToken, expiresOnTimestamp: 1 });

            recovery.observeToken(renewedToken);
            await expect(credential.getToken()).resolves.toEqual({ token: renewedToken, expiresOnTimestamp: nowInMs + 86400 * 1000 });

            credential.dispose();
            expect(inner.dispose).toHaveBeenCalled();
        });
    });
});
