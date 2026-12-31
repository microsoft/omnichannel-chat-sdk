# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Fixed

- Validate organization origins before configuration retrieval and restrict calling bundles to approved deployment origins.

## [2.2.0] - 2026-12-29

This release uses 2.2.0 because it retains existing entry points and error names and corrects how the SDK classifies saved-chat lookup failures. A transient failure does not invalidate a saved chat. Review the error mappings and the download limits after `endChat()` before upgrading.

Error-name summary for hosts that match `ChatSDKError` names. No error name is renamed or removed since 2.1.0. Three names are new: `AuthenticationExpired`, `AuthenticationFailure` and `ConversationClosureRetryable`. Three call paths change the name they throw: `getUnreadMessageCount()` (before initialization: `UninitializedChatSDK`, was `UndefinedAuthToken`; HTTP 401/403: `AuthenticationFailure`; HTTP 404 with `Unsupported`: `FeatureDisabled`), `startChat({ liveChatContext })` (conversation-details lookup failures other than HTTP 404: `ConversationDetailsRetrievalFailure`, was `InvalidConversation`), and `endChat()` (an HTTP 401 with session retention: `AuthenticationExpired`; a retryable closure failure: `ConversationClosureRetryable`; both were `ConversationClosureFailure`). The two `endChat()` names apply only when `authTokenPreflight.retainSessionOnAuthExpired` / `retainSessionOnRetryableCloseFailure` is set (both default to `false`); default behavior is unchanged.

### Added

- Added the `downloadFileAttachment` option `requireScanVerdict` to reject malware, in-progress, missing, or unknown V2 scan verdicts before downloading bytes, with an additive scan failure `reason`. V1 rejects the option because it cannot provide a verdict.
- `sendMessage` failures (`ChatSDKSendMessageFailed`) now set `httpResponseStatusCode` when the transport reports one, and add optional bounded `code` and `retryAfterMs` fields to `ChatSDKError`. Retry delays are capped at 2147483647 milliseconds to avoid timer overflow; no retries are added. Hosts that classify errors by HTTP status will see send failures move into their status-based branches.
- Added authenticated-token preflight. For authenticated chats that provide `getAuthToken`, the SDK calls `getAuthToken` before authenticated Omnichannel calls when the current JWT expires within `chatSDKConfig.authTokenPreflight.refreshMarginInMs` (default 60 seconds; tokens without a readable expiry are left unchanged). After an HTTP 401, these calls are sent once more with a fresh token: `createConversation`, `sessionInit`, `sessionClose`, `getReconnectableChats`, `validateAuthChatRecord`, `getConversationDetails`, `getUnreadMessageCount`, `sendReadReceipt`, post-chat survey links and persistent chat history. `getChatToken` and `emailLiveChatTranscript` refresh before the request but do not use this authentication retry. Hosts that set `authTokenPreflight.retainSessionOnAuthExpired: true` get `AuthenticationExpired` from `endChat` when it gets a 401 and no fresh token can be obtained, and the session is kept so `endChat` can be retried after sign-in; otherwise `endChat` keeps throwing `ConversationClosureFailure`. If an agent leaves and every status lookup fails with HTTP 401, the SDK keeps one pending check for that chat and fires `onAgentEndSession` only if a later successful lookup (or up to 3 retries after a new token arrives, including from `authenticateChat`) reports the conversation as closed. If that closed result arrives while `endChat` is running and `endChat` then keeps the session, `onAgentEndSession` fires once after `endChat` rejects; if `endChat` ends the session, the result is discarded. Hosts can opt out with `authTokenPreflight.disable: true`.
- Added `authTokenPreflight.retainSessionOnRetryableCloseFailure` (default `false`). For authenticated chats that provide `getAuthToken` (unless `authTokenPreflight.disable` is set), when `endChat` fails to close the session with no response (network error or timeout; not a cancelled request or a bad request setup) or HTTP 401, 408, 424, 429, 499, 5xx, or HTTP 400 "Invalid public key configuration" (the service could not fetch or use the customer's public key; this can be temporary or a configuration error), it throws `ConversationClosureRetryable` and keeps the session, so `endChat` can be retried with the same request id. An HTTP 401 throws `AuthenticationExpired` instead when `retainSessionOnAuthExpired` is also set. Other failures still throw `ConversationClosureFailure` and release the session. If an agent leaves while that `endChat` is running and the session is kept, the SDK checks the conversation status again after `endChat` rejects and fires `onAgentEndSession` if the conversation is closed. Hosts must bound the retries; to stop, call `endChat({ isSessionEnded: true })`, which releases the session without another close request.

### Changed

- OCSDK 1.0.0 uses a 30-second total retry budget for `getChatConfig`. Time spent on the initial request counts against the budget, but the budget does not cap that request's timeout.
- **V2 attachments:** Direct calls, Web Chat transfers and scan polling now bound AMS iframe replies, allowing extra time for large or unknown-size files. After a passed scan and failed download, the opt-in Web Chat scanner rechecks the verdict before one automatic retry, then stops polling that file if the bytes still cannot be retrieved. Catch `AttachmentClientNotLoaded` on a direct iframe upload timeout and `DownloadFileAttachmentFailed` on a download timeout. The final direct message disables automatic transport retries and rejects with `ChatSDKSendMessageFailed` instead of resolving with `{}` on failure. If `exceptionDetails.deliveryUnknown` is true (including network errors, timeouts or missing message IDs), check the original conversation before retrying to avoid duplicates. Without `AbortController`, the SDK rejects with code `AttachmentSendUnavailable` before sending the chat message.
- If an explicit sign-in change cancels `emailLiveChatTranscript` before dispatch, the promise rejects with `AuthenticationFailure`. The SDK sends no request. After dispatch, an HTTP error can still resolve the promise. OCSDK can retry transport failures such as HTTP 503.
- **Breaking change for hosts with a restrictive Content Security Policy (CSP):** AMS Client 1.0.0 loads `livechatwidget/amsclient/1.0.0/iframe.html` from the supported regional widget snippet origin. Standard Live Chat Widget hosts that already allow that origin in `frame-src` need no change for this iframe. Permission in `script-src` alone does not permit the iframe. Before upgrading, allow that origin in `frame-src`. For missing or unsupported snippets or `disableAMSRegionBasedUrl: true`, allow `https://oc-cdn-ocprod.azureedge.net` instead. The old `comms.omnichannelengagementhub.com` origin alone no longer works. A blocked iframe can cause sequential SDK initialization to fail. Parallel initialization continues and records the attachment client failure.
- **Saved chat recovery:** If `startChat({ liveChatContext })` reports `ConversationDetailsRetrievalFailure` after a transient non-404 lookup failure, keep the nonempty saved context. On reload, retry the same chat with that context. Clear it only for a confirmed invalid chat (including HTTP 404) or a closed chat.
- Updated the SDK development tools, the local `axios` and `js-yaml` overrides, and the Playwright harness Babel and YAML dependencies.
- Main prereleases now publish with the npm `next` dist-tag and create a GitHub prerelease. Stable release tags use `latest`. Existing versions are not retagged.
- Release builds validate version metadata as data, use lockfile-only installation, and isolate OIDC permission to tarball publishing.
- Main prerelease versions include the workflow run number (`X.Y.Z-main.<run>.g<sha>`), so newer builds sort higher. A main publish is skipped when `main` has moved to a newer commit or `next` already has a build from the same or a later run, so re-runs cannot move `next` backwards.
- Prerelease `v*-*` tags no longer start the npm or package release workflows.
- The stable release-notes check no longer counts Setext underlines, reference-title lines, HTML entities, or empty-text links as notes.
- Updated supported Azure Communication and test dependencies, and patched vulnerable transitive dependencies in this repository's install.
- Compared with Chat SDK 2.1.0, OCSDK changes from `0.6.0-main.316a2fa` to [1.0.0](https://github.com/microsoft/omnichannel-sdk/releases/tag/v1.0.0) and AMS Client from `0.2.0` to `1.0.0`. IC3Core changes from `^0.1.5` to [0.1.6](https://github.com/microsoft/omnichannel-ic3core/releases/tag/v0.1.6). All three versions are exact.
- `@azure/communication-common` changes from `2.4.2` to `2.5.0`. Version 2.5.0 accepts non-empty undecodable chat tokens as opaque values and assigns a fallback expiry. The SDK does not validate token format during initialization, so ACS can reject an unusable token on a later request. Empty tokens also construct. The credential reports an error when it refreshes them.
- The `axios`, `follow-redirects`, and `js-yaml` overrides apply only to this repository's install. They do not fix consumers' installs.
- Updated the Playwright test harness dev dependencies (`esbuild` 0.25, plus patched `brace-expansion`, `minimatch`, `picomatch`, `browserslist` and Babel packages in `playwright/package-lock.json`). Dev-only; the published package is unchanged.
- After participant removal, failed lookups record `ConversationDetailsLookupFailed` telemetry. HTTP 401 retains the existing pending check when authenticated-token preflight is enabled. Other non-404 failures keep polling without a pending authentication check, even when preflight is off or disabled.
- `getUnreadMessageCount` now requires initialization and returns a typed result with optional `hasActiveConversation`. Hosts that match error names must update their handlers. Calls before initialization change from `UndefinedAuthToken` to `UninitializedChatSDK`. HTTP 401/403 changes from `UnreadMessageCountRetrievalFailure` to `AuthenticationFailure`. HTTP 404 with `Unsupported` changes from `InvalidConversation` to `FeatureDisabled`. Other failures keep their previous names.
- `sendMessage` failures no longer copy raw error text into `exceptionDetails.errorObject` or the `SendMessages` and ACS `SendMessage` failure telemetry. Both failure events report validated status in `HttpStatus` (`"None"` when unavailable), without logging transport codes, payloads or headers.
- Clarified [bot sign-in](docs/scenarios/SINGLE_SIGN_ON_FOR_BOTS.md) and when to use the interactive sign-in card instead of silent SSO.

### Fixed

- `startChat` preserves pre-chat answers across authentication retries and when `initContext` omits `preChatResponse`, without modifying caller inputs.
- Persistent reconnect discovery and pending authentication now preserve the new sign-in's nonce. A late renewal cannot replace an accepted upload's credential after chat end or replacement.
- A sign-in change now isolates pending authentication, renewal, and authenticated requests. Explicit saved reads can finish after a same-user chat replacement without changing the new session. Direct and Web Chat uploads keep the original sign-in through AMS transfer and the final ACS send. A failed upload cannot retry as the new user.
- Concurrent `getChatToken(false)` calls in the same chat return the first successful refresh without overwriting its session key or nonce. Overlapping authentication refreshes across sessions report separate telemetry results.
- A same-chat token refresh keeps a newer authentication nonce from a receipt or details response. Conversation details use the nonce at dispatch, including after an authentication retry. A saved-context lookup can finish after the active chat ends without changing its credentials.
- Late token, conversation details and read receipt responses no longer change the next chat's credentials. Read receipts cannot retry against a replacement chat.
- When the Web Chat adapter ends or the SDK retires its conversation, the adapter stops polling and discards late poll results and errors. This also applies when the next chat reuses the thread ID.
- Retired ACS conversations stop notifications and release their credentials. Rejected AMS downloads record a separate failure without interrupting an active download's telemetry.
- An accepted V2 attachment upload keeps its original chat credential through the final message send. Chat replacement and chat end do not wait for the upload.
- Include the configuration and response declarations in the npm package so TypeScript can resolve the public types, including `GetUnreadMessageCountResponse`.
- Authenticated restores keep the candidate chat's nonce separate until the SDK switches sessions. Failed ownership checks and failed V2 joins leave the active chat's nonce intact.
- V2 downloads after `endChat()` stop at token expiry or the next `startChat()` attempt. If the absolute expiry is unknown, download files before `endChat()`. The SDK now discards that download credential at chat end. Post-chat access does not permit uploads or token renewal.
- A direct V2 replacement no longer sends the previous chat's session key to `createConversation`. If the response has no key, the new chat stays keyless. When `useCreateConversation.disable` is true, a direct V2 replacement requests its own token before `sessionInit` and joins with that token.
- Preserve success and scan-failure telemetry for overlapping attachment downloads.
- Overlapping AMS recovery attempts across chat sessions now report separate `InitializeMessagingClient` results and elapsed times. Each sequential `initialize()` call reports its own result even when it shares a handshake.
- Overlapping sequential `initialize()` calls now wait for the same AMS handshake so `startChat()` can initialize the attachment client with the chat token.
- FRE, GCC First Release and GCC widget snippets now load the AMS iframe from their own CDN instead of the public default. Allow the matching origin in `frame-src`: `https://oc-cdn-fre.azureedge.net`, `https://oc-cdn-gccfre.azureedge.us` or `https://oc-cdn-ocprod.azureedge.us`.
- After an AMS iframe timeout, the next attachment request or explicit sequential initialization retries the same origin. Concurrent attachment requests share one retry. If the chat token changes during recovery, the attachment client uses the renewed token before it handles requests.
- Bug 6868921: Apply two masking rules without lookbehind on engines that reject them. Report other rejected rules in telemetry and support a leading `(?i)` modifier.
- After exhausted transient agent-end lookups, make one additional check batch after 10 seconds. Released or replaced sessions discard it.
- Preserve valid `errorCode` when `code` is malformed, and recognize `retry-after-ms` alongside `x-ms-retry-after-ms` and `Retry-After` on send failures.
- Retain renewed ACS chat tokens regardless of their expiry relative to the previous token.
- When `startChat` cleans up after a conversation join failure, the session is now always released, even if the cleanup close fails with `AuthenticationExpired` or `ConversationClosureRetryable`. Previously a 401 during this cleanup with `retainSessionOnAuthExpired` kept the failed session's request id and chat token.
- Conversation details and transcript requests keep the selected chat's session key across token refresh and retries. Nonpersistent restores use the saved reconnect ID or the caller's explicit fallback. ACS keeps the previous chat active until the saved chat joins. A new ACS session ignores late renewals and agent-end results from the previous session, even when the IDs match. Pending transfers keep their original credentials. Retired attachment scanners stop polling even with no files. A stalled persistent token refresh no longer blocks chat start or end. With OCSDK 1.0.0, the next scheduled refresh can retry after an empty HTTP success. A reconnect 204 still stops the timer. Legacy IC3 applies the validated identity before initialization. As before, a failed IC3 join leaves the previous conversation in place.
- Conversation-details lookup failures no longer end the chat or stop polling after participant removal, regardless of authentication-preflight configuration. Only HTTP 404 or a confirmed `WrapUp`/`Closed` state ends the chat. Restoring saved context now throws `ConversationDetailsRetrievalFailure` for lookup failures instead of `InvalidConversation`; HTTP 404 still throws `InvalidConversation`. Public `getConversationDetails()` keeps its existing empty-result fallback.
- Agent-end checks ignore terminal responses from an ending or replaced chat. A retained session gets a fresh check after `endChat` rejects. A replaced session discards the old check.
- Pending agent-end checks now treat HTTP 404 during token-refresh reconciliation as terminal only for the current chat.
- **Behavior changes for [message roles](docs/DEVELOPMENT_GUIDE.md#message-roles):** V2 messages with neither a sender name nor tags now use `unknown` instead of `bot` unless the SDK identifies the customer. For non-customer messages, `system` takes precedence over `public`. Role detection and `isSystemMessage()` match whole tags, so `notpublic` and `subsystem` no longer match. `isCustomerMessage()` also recognizes `FromCustomer` or `role: "user"`. V1 `getMessages()` returns shallow copies with missing roles filled in.
- A final lookup failure during `endChat` now preserves a fresh agent-end check if the close failure retains the same session.
- Bug 6876298: Replace every matched masking span at its own position and evaluate fallback filters against unchanged input for each rule.
- When `lcwRegionalLocaleFallbackEnabled` is `true`, chat starts and Customer Voice invites use a supported regional fallback. Setting `liveChatSurveyRegionalLocaleFallbackEnabled` to `false` disables it only for surveys.

## [2.1.0] - 2026-11-17

### Added

- Added `onChatTokenRenewed(listener)` to notify host applications after the active chat context is updated with a renewed token. Notifications contain no tokens or credentials, and the method returns an unsubscribe function. Listener failures do not interrupt renewal; ended or replaced sessions do not notify listeners.
- Added automatic ACS chat token renewal for long-running Live Chat V2 conversations using `renewChatToken` from `@microsoft/ocsdk`. If the renewal API is not deployed, returns an error, times out, or returns an invalid token, the SDK keeps the current token and the existing flow is unchanged. Reconnected chats are renewed by their reconnect id. Authenticated chats retry renewal after an authentication failure (HTTP 400, 401 or 403) once the retry cooldown passes, and renew only when `getAuthToken` returns a valid token at renewal time. Set `chatSDKConfig.chatTokenRenewal.disable` to `true` to turn renewal off.
- After a chat token renewal, the attachment client now uses the renewed token, so file uploads and downloads keep working after the original token expires. If updating the attachment client fails, attachments keep using the previous token.
- Added `onChatTokenRenewalStopped(listener)` and the exported `ChatTokenRenewalStopReason` enum. A stop records `ChatTokenRenewalStopped` telemetry and notifies listeners once with `{ reason }` only (`NonRetriableStatus`, `AuthRejected` or `MaxFailures`); ended or replaced chats do not report a renewal failure or stop.
- When chat token renewal is enabled, ACS chat requests that fail with `401 Unauthorized` before the token expires (for example, after the token was revoked) now get a renewed token and are sent once more. This applies to sending and polling messages and real-time notifications. Attachment uploads and downloads aren't retried, but they use the renewed token once it is in place. Renewal after a `401` runs at most once a minute per chat and stops for the chat after ACS rejects 3 renewed tokens in a row. When no new token is available, the original `401` is returned unchanged. Recovery is reported as successful only after ACS accepts the renewed token. Set `chatSDKConfig.chatTokenRenewal.disableUnauthorizedRecovery` to `true` to turn this off.

### Changed

- Automatic chat token renewal no longer retries indefinitely: it stops after 8 failures in a row, or after 3 HTTP 400/401/403 responses in a row for an authenticated chat. After either failure-limit stop, ACS HTTP 401 and on-demand expired-token access share at most 3 additional recovery attempts, at least 60 seconds apart and respecting capped `Retry-After`. A different usable token for the same chat resets the stop and counts and resumes automatic renewal; hard non-retriable stops remain final. No periodic probes are added. Failures keep the 60-second cooldown while the current token is unexpired; after expiry, later waits double with up to 20% jitter, to a maximum of 10 minutes. `MaxFailures` may be reported after the token expires. Set `chatSDKConfig.chatTokenRenewal.maxConsecutiveFailures`, `maxRetryCooldownInMs` or `maxConsecutiveAuthFailures` to change the finite limits.
- ACS `onNewMessage` now delivers customer-message edits without an opt-in. All ACS message edits, including agent edits and edited polling/history snapshots, carry the existing `resourceType: "MessageUpdate"` marker. Custom consumers must upsert by message ID, inserting a first-seen edited message in timestamp order when necessary, without generating new-message notifications, sounds, or unread increments.
- Updated `@microsoft/ocsdk` to `0.6.0-main.316a2fa`, which adds `renewChatToken` for ACS chat token renewal. This version also includes two earlier `@microsoft/ocsdk` changes: `getChatConfig` now retries HTTP 429 responses by default with jittered backoff, and default headers are copied per request, so headers such as `Oc-Sessionid` or `AuthenticatedUserToken` set by an earlier call are no longer re-sent on later calls.

### Fixed

- Applied the full chat configuration after a core-services network error falls back successfully to the original organization URL, and preserved caller-provided user agents on that fallback request.
- Forwarded same-ID customer message edits, including masking and ordinary corrections, through ACS realtime and polling callbacks while filtering original customer echoes and duplicate or older edit versions.
- Preserved polling pause/resume and initial history-before-realtime callback ordering while listening for edits during the first poll. Disconnect still stops polling and discards buffered callbacks.
- Applied the shared ACS 401 recovery policy to real-time signaling configuration as well as REST requests. When recovery is enabled, restoring saved chat context can now renew a credential rejected during signaling setup, before any message is sent. Concurrent REST and signaling failures share the same renewal coordinator rather than starting separate renewals.
- Failed real-time starts now reset Azure's notification startup state through its public stop API, so a later start attempts to establish notifications instead of incorrectly appearing to succeed. Cleanup preserves the original startup error, and no automatic startup retry loop is added. Existing startup behavior is preserved when recovery is disabled.
- `getLiveChatTranscript` and `emailLiveChatTranscript` after `endChat` now send the ended chat's session key (`Oc-Sessionid`) when `liveChatContext` has no `sessionId`. Since `@microsoft/ocsdk` `0.6.0-main.316a2fa`, these calls sent no key, and the service returned `401 Unauthorized` when session key validation is on. The key is sent only for the ended chat's `chatId`, only on that request (it is not left on the shared client while the request waits), and is cleared when the next chat starts. A `sessionId` passed in `liveChatContext` also applies to that request only.
- The voice and video call-ended event sent after a call disconnects no longer causes an unhandled promise rejection when the request fails (for example, `401` after `endChat`). The failure is logged and reported in telemetry.
- When an authenticated persistent chat is restored with `startChat({ liveChatContext })` (for example, after a page reload), the SDK now restores the chat's session key from `liveChatContext.sessionId`. Before, this path restored the chat token and request ID but not the key, so `getLiveChatTranscript` and `emailLiveChatTranscript` sent no `Oc-Sessionid` and the service returned `401 Unauthorized` when session key validation is on. `getCurrentLiveChatContext` now also returns the key again, so it survives a second reload.

### Upgrade guidance

Existing `startChat()` and `endChat()` usage remains unchanged. Applications that do not persist live chat
context need no new subscription for automatic token renewal.

Applications that cache live chat context for page refresh or reconnect should subscribe to
`onChatTokenRenewed` before `startChat()`, including when restoring saved context, to capture renewals during
startup. In the callback, read `getCurrentLiveChatContext()` and save the complete result through the existing
cache writer, preserving the application's storage expiration policy. The SDK updates its in-memory context,
not application-owned storage; upgrading alone does not update previously saved context.

Register once per SDK instance. The listener remains registered across `endChat()` and subsequent
`startChat()` calls on that instance. Call the returned unsubscribe function during host teardown or before
replacing the listener; this removes only the listener and does not disable renewal.
See the [token renewal example](README.md#on-chat-token-renewed).

## [2.0.2] - 2026-10-20

### Security

- Telemetry no longer logs the untranslated `OriginalMessageText` that real-time translation adds to message metadata (message payloads are unchanged). ACS adapter telemetry (`CustomProperties`, `Description`, `ExceptionDetails`) now also redacts JWTs and sensitive URL parameter values (for example `workspace`, `sig`, `token`, `code`, `client_secret`), including percent-encoded and HTML-escaped links. Earlier versions can send these values to telemetry, so upgrade if your agents or customers use real-time translation.

### Added

- Added a known-issue document for concurrent `startChat()` calls in versions earlier than `1.11.6`, with upgrade steps.
- Added version `1.11.8` to the README Releases table (supported until February 2, 2027).

## [2.0.1] - 2026-10-01

### Fixed

- Used the reconnect identifier when an enabled persistent-chat customer closes a reconnected conversation.

### Changed

- Corrected the version `2.0.0` feature documentation.
- Removed redundant "Live Chat version 2" wording from the 2.0 migration guide and related API notes.

### Added

- **Internal use only, not consumer API.** `getChatConfig` can now adopt a live chat config the caller already fetched, instead of issuing a duplicate request. The parameters are deliberately absent from the exported `GetLiveChatConfigOptionalParams` type and are unsupported for external callers — they exist for first-party loaders and may change or be withdrawn without notice. The payload is treated as untrusted: it is adopted only when the caller's attestation, the payload's own identity, and its shape all match the SDK instance, and any rejection or failure while applying it falls back to the normal network fetch. Sound only while the config stays inside the realm that fetched it.

## [2.0.0] - 2026-08-13

### Changes published to npm after v1.11.6

GitHub Release automation started with `v2.0.0`. Versions `1.11.7` and `1.11.8` were published to npm without corresponding GitHub Releases, so their changes are included here for continuity.

#### 1.11.8 - 2026-01-29

- **Fixed:** Corrected conversational survey handling when a customer ends a conversation in React Native.
- **Security:** Fixed eight npm audit vulnerabilities.
- **Security:** Upgraded `@babel/helpers`, `brace-expansion`, `js-yaml`, and ESLint to patched versions.
- **Changed:** Updated `@microsoft/ocsdk` to `0.5.21`.
- **Changed:** Upgraded the TypeScript ESLint packages and added the `globals` development dependency.
- **Changed:** Migrated to the ESLint 9 flat configuration and removed obsolete disable directives.
- **Changed:** Added a pull-request build step to detect TypeScript compilation errors before merge.

#### 1.11.7 - 2026-01-23

- **Added:** Added edited-message handling to `ChatSDK.onNewMessage()`.
- **Added:** Added `ChatSDK.getPersistentChatHistory()` for authenticated chats.
- **Added:** Added V2 data-masking coverage, including the parallel-initialization path.
- **Added:** Added failure logging for file-attachment downloads.
- **Fixed:** Corrected SDK version information for React Native and other bundled platforms.
- **Fixed:** Corrected chat-token refresh timer cleanup to avoid a potential infinite loop.
- **Fixed:** Prevented data-masking crashes from invalid or zero-width regular expressions.
- **Changed:** Migrated `package-lock.json` from lockfile version 2 to version 3.
- **Changed:** Parallelized survey-invite link requests in `getPostChatSurveyContext()`.
- **Changed:** Removed V1 `onAgentEndSession` logic.
- **Changed:** Updated `@microsoft/omnichannel-amsclient` to `0.1.12` and `@microsoft/ocsdk` to `^0.5.20`.

### Breaking

- Raised the supported consumer runtime to Node.js `>=22.12.0`, matching the remediated OC SDK and AMS client dependencies. This support-policy change requires a major release.

### Added

- Added `onStreamingMessage` public API for progressive bot message rendering via ACS streaming
- Added `OmnichannelStreamingMessage`, `StreamingMetadata`, `PolicyViolation`, `OnStreamingMessageOptionalParams` exported types
- Added streaming message telemetry events: `StreamingMessageReceived`, `StreamingDuplicateFinal`, `StreamingChunkNoContent`, `StreamingChunkAfterFinal`, `StreamingPolicyViolation`, `StreamingMetadataMissingType`, `StreamingFinalMissingReason`, `StreamingCounterEvicted`, `StreamingHandlerThrew`, `StreamingHandlerAsyncRejected`
- Added `StreamingMessagePrinter` for structured telemetry logging of streaming events
- Added duplicate final detection and LRU-bounded sequence counter management in `createOmnichannelStreamingMessage`
- Added `getUnreadMessageCount` public method to fetch unread message count for authenticated users (auth-only, pre-session badge use case)
- Added `sendReadReceipt` public method to mark messages as read (authenticated: via MRT, unauthenticated: via ACS directly)
- Added `sendReadReceipt` to `ACSClient` for direct ACS read receipt delivery (unauthenticated path)
- Added `GetUnreadMessageCount` and `SendReadReceipt` telemetry events
- Added `SendReadReceiptFailure`, `SendReadReceiptInvalidParams`, `UnreadMessageCountRetrievalFailure` to `ChatSDKErrorName` enum
- Added throw helpers in `exceptionThrowers.ts` for read receipt error handling
- HTTP error mapping: 404 → `InvalidConversation`, 400 → `SendReadReceiptInvalidParams`, others → retrieval/send failure
- Added `en-AU` (Australian English) locale code `3081` to locale mapping

### Changed

- Standardized local, pull-request, release, and consumer runtime support on Node.js `>=22.12.0`.
- Updated `@microsoft/ocsdk` to `0.6.0` and `@microsoft/omnichannel-amsclient` to `0.2.0`.
- Hardened official releases with tag validation, scoped GitHub permissions, and one tarball shared by npm and GitHub Releases.
- Added public migration guidance and API examples for streaming messages and read-state APIs.
- Added a complete `2.0.0` migration, validation, deployment, and rollback guide.
- Documented streaming and read-state prerequisites for the new public APIs.
- Replaced the obsolete release-agent prompt with the canonical pull-request and tag workflow.
- Removed unused direct Axios, `form-data`, and `follow-redirects` dependencies; the remediated OC SDK now owns the patched HTTP dependency floor.
- Removed the obsolete brace-expansion override after the regenerated lockfile resolved patched dev-only versions.
- Pinned `@microsoft/botframework-webchat-adapter-azure-communication-chat` to exact version `0.0.1-beta.8` (removed caret). The previous `^0.0.1-beta.6` range resolved (per semver §11) to the rogue prerelease `0.0.1-beta-1`, which ships an older adapter build whose 15s polling watchdog caused a ~15s delay before the first bot reply rendered in LCW. Pinning forces npm to install the intended `beta.8` build, which contains the fast-poll fix (`iteration <= 45 ? 1000 : delaytm`).
- Added a `github.repository` guard to release workflows to prevent them from running on forks
- Switched npm publishing to GitHub Actions OIDC trusted publishing (no NPM_TOKEN needed)
- Configured dev versions to publish automatically on pushes to main (for example, `1.11.9-main.abc1234`)
- Added the `hotfix/**` branch trigger to the npm release workflow
- Published GitHub Releases with changelog notes and the exact npm `.tgz` for `v*` tags

### Fixed

- Corrected ACS adapter telemetry to report the installed `0.0.1-beta.8` version.
- Fixed streaming final messages not delivered to `onStreamingMessage` when ACS sends them as `chatMessageReceived` (event 200) instead of `streamingChatMessageChunkReceived` (event 251)
- Fixed `streamingMessageType` never being `"start"` — ACS sends `"streaming"` for start events; SDK now overrides to `"start"` based on event name
- Preserved backward compatibility by continuing to deliver the final complete message to `onNewMessage`
- Fixed an unhandled exception in the WebSocket `onNewMessage` callback wrapper in `OmnichannelChatSDK`. Transformation failures are now recorded and the bad message is skipped, which keeps message reception active.
- Fixed silent error handling in the `ACSClient` polling path. Message-processing failures now record a `MessageProcessingError` fail scenario while the polling loop continues.
- Fixed a null reference in `createOmnichannelMessage` when the ACS message `sender` is absent
- Fixed V2 `onNewMessage` and `getMessages` losing the ACS message-type field. The SDK now normalizes signaling and REST values to lowercase `text` or `html`.
- Fixed `sendTypingEvent` for authenticated and persistent chat when `OCClient.sendTypingIndicator()` returns `404`
- Fixed prerelease npm publishing by adding `--tag latest`
- Used `npx npm@11.12.1` to support OIDC trusted publishing
- Fixed `onAgentEndSession` firing during customer-initiated `endChat()`
- Fixed `onAgentEndSession` missing agent-ended sessions while the backend state transitions
- Fixed duplicate `onAgentEndSession` callbacks
- Reset the `isEndingChat` flag at the start of `internalStartChat()`
- Added unit coverage for customer-close suppression, agent-close delivery, flag reset, and error cleanup

### Security

- Updated Azure Communication dependencies and constrained vulnerable Axios, `form-data`, `follow-redirects`, and Babel runtime dependencies to patched versions through their owning packages and local development overrides.
- Azure Communication Signaling still declares UUID 8 because no compatible fixed release exists; its only UUID call is `uuidv4()` without the vulnerable buffer argument. First-party consumers continue to pin UUID 14.

## [1.11.8] - 2026-01-29

### Fixed

- Fixed conversational survey handling when customer ends conversation in React Native

### Security

- Fixed all npm audit vulnerabilities (8 total)
- Upgraded @babel/helpers to ^7.26.10 (fixed RegExp complexity vulnerability)
- Upgraded brace-expansion to ^2.0.2 (fixed ReDoS vulnerability)
- Upgraded js-yaml to ^4.1.0 (fixed prototype pollution vulnerability)
- Upgraded eslint to ^9.26.0 (fixed stack overflow vulnerability)

### Changed

- Uptake [@microsoft/ocsdk@0.5.21](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.21)
- Upgraded @typescript-eslint/eslint-plugin from ^5.4.2 to ^8.18.2
- Upgraded @typescript-eslint/parser from ^5.4.2 to ^8.18.2
- Added globals ^15.14.0 as devDependency
- Migrated from .eslintrc.js to eslint.config.js (ESLint v9 flat config format)
- Removed 38 unused eslint-disable directives across codebase
- Added build step to pull request workflow to catch TypeScript compilation errors before merge

## [1.11.7] - 2026-01-23

### Added

- Added handling for edited messages in `ChatSDK.onNewMessage()`
- Added `ChatSDK.getPersistentChatHistory()` to retrieve persistent chat history for authenticated chats
- Added comprehensive V2 sendMessage data masking tests to ensure proper coverage for all masking scenarios
- Added comprehensive V2 sendMessage data masking tests to parallel initialization test suite for complete test coverage
- Enhanced logging for failures during DownloadFileAttachmentFailed event

### Fixed

- Fixed version information not being passed to backend for React Native and other platforms by implementing robust version detection that works in both development and bundled environments
- Fixed timer cleanup logic, if getChatToken refresh mechanisam failed to potentially avoid infinite loop
- Fixed data masking crash when invalid regex patterns or zero-width match patterns are configured

### Changed

- Migrated package-lock.json from lockfileVersion 2 to lockfileVersion 3
- Parallelize survey invite link requests in getPostChatSurveyContext method for improved performance
- Remove V1 logic for onAgentEndSession
- Uptake [@microsoft/omnichannel-amsclient@0.1.12](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.12)
- Uptake ocsdk "@microsoft/ocsdk": "^0.5.20"

## [1.11.6] - 2025-08-08

### Fixed

- Implement mutex pattern to prevent race conditions between startChat() and endChat() operations that could lead to state corruption

### Changed

- uptake amsclient  "@microsoft/omnichannel-amsclient": "^0.1.11"

## [1.11.5] - 2025-07-31

### Fixed

- Fix Error object serialization in ACSAdapterLogger.failScenario() to prevent JSON.stringify errors when ExceptionDetails contains Error instances
- Validate request payload passed to `OCClient.getSurveyInviteLink` in `ChatSDK.getPostChatSurveyContext()`

### Changed

- Add `customEvent` property to `OmnichannelMessage` to support custom event metadata propagation to mobile SDKs (Android/iOS).

## [1.11.4] 2025-07-17

### Changed

- When a exception is detected during AMS initialization, the chat will log the error and continue with the chat initialization.

## [1.11.3] 2025-07-14

### Fixed

- Fix conversation cleanup when MessagingClientConversationJoinFailure occurs to prevent orphaned conversations

### Changed

- Clean up `ChatSDK.sendTypingEvent()` unused code path
- Add `HttpRequestResponseTime` property to OCSDKLogData and OCSDKContract Interfaces for HTTP request duration tracking
- Uptake [@microsoft/ocsdk@0.5.18](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.18)
- Update `regionBasedSupportedUrls` to include GCC

## [1.11.2] - 2025-06-24

### Changed

- Enable Region Based Attachment Client Support
- Uptake [@microsoft/botframework-webchat-adapter-azure-communication-chat@0.0.1-beta.4](https://www.npmjs.com/package/@microsoft/botframework-webchat-adapter-azure-communication-chat/v/0.0.1-beta.4)
- Uptake [@microsoft/ocsdk@0.5.17](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.17)

## [1.11.1] - 2025-06-05

### Changed

- Uptake [@microsoft/omnichannel-amsclient@0.1.10](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.10)
- Attachment client performance load improvements on whitelisted urls & region based url

## [1.11.0] - 2025-05-27

### Fixed

- added failure exception details to initialize parallel
- Uptake new oc sdk with changes  to requestId
- Added Finally to solve cleanup issues while closing chat
- Update new OC sdk for correlation id implementation

### Added

- Mapped id to OriginalMessage ID for backward compatibility once the bridging is removed
- Added additions details to endChat ExceptionDetails
- Splited sessionInit promize to its own to avoid ACS initialize

### Changed

- Uptake [@microsoft/omnichannel-amsclient@0.1.9](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.9)

## [1.10.19] - 2025-05-02

### Added

- Turned on new conversation api by default
- Added additional details from underlying component for sendMessage failure
- Added "role" attribute for received messages

## [1.10.18] 2025-04-09

### Added

- Uptake [@microsoft/ocsdk@0.5.14](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.14)
- Support for multibot

## [1.10.17] 2025-04-07

### Added

- Load AMS based on config.

### Fixed

- Fix for methods receiving exceptionDetails , but not logging it in telemetry
- Fix to prevent double load of AMS
- Fix to prevent startchat to finish before AMS client loads. (latency detected, future work to be part of AMS client enhancements)

## [1.10.16] - 2025-03-27

### Added

- Added exception details for telemetry for SendMessage
- Expose `OriginalMessageId` to `ChatSDK.onNewMessage()` to handle message ordering
- Update `ChatSDK.sendMessage()` to return `OmnichannelMessage`

### Changed

- Uptake [@microsoft/ocsdk@0.5.13](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.13)

## [1.10.15] - 2025-03-11

### Security

- Uptake [@microsoft/ocsdk@0.5.12](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.12)
- Uptake [@microsoft/omnichannel-ic3core@0.1.5](https://www.npmjs.com/package/@microsoft/omnichannel-ic3core/v/0.1.5)

### Added

- Added support for createConversation api which eleminates need for 2 api's when starting a conversation.
- Adding telemetry around receive message mechanisms, Rest, Websocket and Polling

### Fixed

- Additional types for stored timer Id.

## [1.10.14] - 2025-03-06

### Changed

- Updated getLivechatTranscript livechatcontect check for persistent chat

### Added

- Add check for getConversation details before call onAgentEndSession call back since participant removed is not reliable

## [1.10.13] - 2025-03-04

### Added

- Add `disablePolling` flag for `onNewMessage` to stop polling

### Changed

- Updake [@microsoft/botframework-webchat-adapter-azure-communication-chat@0.0.1-beta.2](https://www.npmjs.com/package/@microsoft/botframework-webchat-adapter-azure-communication-chat/v/0.0.1-beta.2)

### Fixed

- Update `ACSAdapterVersion` to reflect the correct version

## [1.10.12] - 2025-02-21

### Added

- Enabling LongPolling to continue after websocket is set, to prevent messages lost. Polling will stop when conversation ends.
- Added stopPolling method to stop the long polling when ending the chat.

## [1.10.11] - 2025-02-20

### Added

- Reduce polling interval with exponential backoff

## [1.10.10] - 2025-02-18

### Changed

- Uptake [@microsoft/omnichannel-amsclient@0.1.8](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.8)

## [1.10.9] - 2025-02-06

### Changed

- migrate [acs_webchat-chat-adapter@0.0.35-beta.30.1](https://www.npmjs.com/package/acs_webchat-chat-adapter/v/0.0.35-beta.30.1) to [@microsoft/botframework-webchat-adapter-azure-communication-chat@0.0.1-beta.1](https://www.npmjs.com/package/@microsoft/botframework-webchat-adapter-azure-communication-chat/v/0.0.1-beta.1)

## [1.10.8] - 2025-02-05

### Fixed

- Fix `ChatSDK.onNewMessages()` calling `createOmnichannelMessages()` twice during polling

### Changed

- Uptake [@microsoft/omnichannel-amsclient@0.1.7](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.7)

## [1.10.7] - 2025-01-30

### Added

- Added push notification properties to session init optional params

## [1.10.6] - 2025-01-28

### Added

- Fix for ACS client preventing new messages from being populated in the new message callback.
- Updated chat adapter dependecy ,also created new logic for PI data scrubbing

## [1.10.5] - 2025-16-01

### Added

- Update of missing telemetry events for exposed API's
- Adding exception details for telemetry for Email Transcript
- Adding exception details for telemetry for GetMessages / SendMessages
- Adding validation to exposed API's to require validations before to be executed.

## Changed

- Uptake [@microsoft/ocsdk@0.5.10](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.10)

## [1.10.4] - 2024-12-19

### Fixed

- types not included in external exports.

## [1.10.3] - 2024-12-19

### Fixed

- Missing type definitions for public API's responses, removing any as response type
- Defining explicit response types for void functions.
- Defining a type for MaskingRules
- Restructure for ChatConfig initialization and build of entities around it.

## [1.10.2] - 2024-12-06

### Added

- Adding optional params for end chat to allow decide internally when to call close session backend.

### Fixed

- Added console log when the given widget id is no longer found in the system

### Changed

- uptake [azure/communication-chat@1.5.0](https://www.npmjs.com/package/@azure/communication-chat/v/1.5.0)
- uptake [azure/communication-common@2.3.1](https://www.npmjs.com/package/@azure/communication-common/v/2.3.1)
- uptake [acs_webchat-chat-adapter@0.0.35-beta.30](https://www.npmjs.com/package/acs_webchat-chat-adapter/v/0.0.35-beta.30)
- Uptake [@microsoft/ocsdk@0.5.9](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.9)

## [1.10.1] - 2024-11-11

### Fixed

- Add `requestId` to `OCClient.getReconnectableChats()` parameters
- Load ACS Chat adapter as npm dependency, instead of download it from unpkg host.

## [1.10.0] - 2024-10-31

### Changed

- Uptake [@microsoft/ocsdk@0.5.8](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.8)

## [1.9.10] - 2024-10-25

### Changed

- Uptake [@microsoft/ocsdk@0.5.7](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.7)

## [1.9.9] - 2024-10-21

### Fixed

- Fix `CoreServices` orgUrl conversion for `crm9` orgs

## [1.9.8] - 2024-10-18

### Changed

- Updating dev libraries and unit tests

## [1.9.7] - 2024-10-16

### Changed

- Added to new versioned path to callingbundle.js

## [1.9.6] - 2024-09-19

### Added

- Adding mechanism to initialize SDK using parallel threads for a faster load, still supporting sequential load

### Changed

- core service url regex to include crmtest
- Uptake [@microsoft/ocsdk@0.5.6](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.6)

## [1.9.5] - 2024-08-30

### Security

- Uptake [@microsoft/ocsdk@0.5.5](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.5)
- Uptake [@microsoft/omnichannel-ic3core@0.1.4](https://www.npmjs.com/package/@microsoft/omnichannel-ic3core/v/0.1.4)

## [1.9.3] - 2024-07-12

### Added

- Add `crm9` as part of `CoreServicesGeoNamesMapping`

### Changed

- Log `error` object on failures on sending message and send typing
- Update `retrieveCollectorUri()` to detect `GCCDomainPatterns` to return `GCCCollectorUri`

## [1.9.2] - 2024-06-25

### Fixed

- Remove internal overrides of the original message contracts to add `content` property with `Object.assign()` causing side effects on ChatAdapter

## [1.9.1] - 2024-06-20

### Changed

- Uptake [@microsoft/ocsdk@0.5.3](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.3)

## [1.9.0] - 2024-05-22

### Added

- Enable the ability to use `CoreServices` orgUrl dynamically at runtime

### Changed

- Uptake [@microsoft/ocsdk@0.5.2](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.2)

## [1.8.3] - 2024-05-15

### Added

- Add `RequestHeaders` telemetry base property to `OCSDKContract`
- Add ability to send `ocUserAgent`

### Changed

- Uptake [@microsoft/ocsdk@0.5.1](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.5.1)

## [1.8.2] - 2024-05-07

### Fixed

- Fix path for util function uuidv4 that was causing conflicts with pipeline

## [1.8.1] - 2024-04-24

### Added

- Adding new externalRuntimeId, allows to pass external runtimeId to ChatSDK and keep in sync sessions for telemetry.
- Add ability to use `CoreServices` orgUrl dynamically at runtime

## [1.8.0] - 2024-03-29

### Changed

- Updated `OCClient.getSurveyInviteLink` request payload to support Copilot Survey

## [1.7.2] - 2024-03-20

### Fixed

- Remove override block for follow-redirect, which was causing conflicts with ACS libs in LCW

## [1.7.1] - 2024-03-18

### Changed

- Fix ChatSDK.getPostConversationContext() to reject promise when conversation is not found

## [1.7.0] - 2024-03-07

### Added

- Add ability to use `ChatSDK.emailLiveChatTranscript()` to email live chat transcript from `liveChatContext`
- Handling the lifecycle of `sessionId` if it exists

### Changed

- Throw exception when `ChatSDK.startChat()` fails with `ChatSDKConfig.getAuthToken()` failures
- Uptake [@microsoft/ocsdk@0.4.3](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.4.3)

## [1.6.3] - 2024-01-30

### Changed

- Reduce number of `config` calls on loading `Escalation to Voice & Video` library by retrieving the config from runtime cache

## [1.6.2] - 2023-12-12

### Fixed

- Add `supportedImagesMimeTypes` to support `MIME` types `image/heic` & `image/webp` as images

## [1.6.1] - 2023-12-07

### Added

- Exported `ChatSDKErrorName` and `ChatSDKError` for downstream component to use

### Fixed

- Subscribe to `chatMessageEdited` events within `onNewMessage()` for queue position message updates

### Changed

- Uptake [@microsoft/ocsdk@0.4.2](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.4.2)

## [1.6.0] - 2023-12-04

### Changed

- Added "httpResponseStatusCode" attribute in the error object thrown

## [1.5.7] - 2023-11-20

### Changed

- Uptake [@microsoft/omnichannel-amsclient@0.1.6](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.6)

## [1.5.6] - 2023-11-13

### Added

- Add `RequestPayload`, `RequestPath`, `RequestMethod`, `ResponseStatusCode` telemetry base property to `OCSDKContract`
- Update Jest configuration and tests to support new libraries

### Security

- Uptake [@microsoft/omnichannel-ic3core@0.1.3](https://www.npmjs.com/package/@microsoft/omnichannel-ic3core/v/0.1.3)
- Uptake [@microsoft/ocsdk@0.4.1](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.4.1)

### Changed

- Use `parseLowerCaseString()` on chat config properties to protect text case change

## [1.5.5] - 2023-10-31

### Added

- Add ability to pass custom `ariaCollectorUri`

### Fixed

- Add missing `PACS` URL for `EUDomainNames`
- Fixed an issue where startChat failed due to optionalParam being null

## [1.5.4] - 2023-10-20

### Fixed

- Fix `AriaTelemetry._configuration` not being passed to `AriaTelemetry._logger`

## [1.5.3] - 2023-10-18

### Fixed

- Fix `ChatSDK.emailLiveChatTranscript()` calling `OCClient.emailTranscript()` without waiting until its completion
- Fix `EU` orgs telemetry to flow to the proper `EU` location

## [1.5.2] - 2023-10-14

### Changed

- Disable `tokenRefresher` temporarily

## [1.5.1] - 2023-10-11

### Fixed

- Modify `getChatReconnectContext` to return redirection URL when reconnection ID is not longer Valid for Auth Chats.

## [1.5.0] - 2023-09-29

### Added

- Add `Attachment File Scan` to `ChatSDK.createChatAdapter()`

## [1.4.7] - 2023-09-13

### Changed

- Supporting getAgentAvailable SDK method for unauthenticated chat widget

## [1.4.6] - 2023-08-15

### Fixed

- Fix `tokenRefresher` to update `chatToken` properly on expiry through reinitialization of AMSClient

## [1.4.5] - 2023-08-02

### Changed

- Upgraded ACSAdapter to version beta.20

## [1.4.4] - 2023-07-19

### Added

- Add `tokenRefresher` mechanism to retrieve chat token on expiry

### Changed

- Add `ocSDKConfiguration` to reduce `chatToken` retries to 2
- Uptake [@microsoft/ocsdk@0.4.0](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.4.0)
- Remove redundant call to create of `participantsMapping`

### Fixed

- Set `enableSenderDisplayNameInTypingNotification` to true to include display name on sending typing notification
- Add `async` to `ChatSDK.getLiveChatTranscript()` internal call

## [1.4.3] - 2023-06-15

### Fixed

- [Perf] Make sessionInit, AcsClientInit/Ic3ClientInit and AmsClientInit calls in parallel

## [1.4.2] - 2023-05-19

### Fixed

- Fixed null check on startChat failure

## [1.4.1] - 2023-05-05

### Fixed

- Skipped empty string or null context variables (parity with v1)

## [1.4.0] - 2023-05-02

### Added

- Add ability to use `ChatSDK.getLiveChatTranscript()` to fetch live chat transcript from `liveChatContext`
- Add ability to use `ChatSDK.getConversationDetails()` to fetch conversation details from `liveChatContext`
- Add `AuthContactIdNotFoundFailure` to `ExceptionThrower`

### Changed

- Update `ChatSDKErrors` to include standard ChatSDK errors to be more predictable

## [1.3.0] - 2023-04-05

### Added

- Add ability to use `ChatSDK.createChatAdapter()` for `DirectLine` protocol
- Add `CreateACSAdapter` telemetry event
- Improve `ChatSDK.createChatAdapter()` with retries using exponential backoff & additional details on failures
- Add `GetAgentAvailability` SDK method for auth chat
- Pass `logger` to AMSClient
- Add `portalContactId` in `StartChatOptionalParams` and `GetAgentAvailabilityOptionalParams`
- Added exception on initialization failure
- Upgraded ACSAdapter to version beta.17
- Added `botSurveyInviteLink` and `botFormsProLocale` the `getPostChatSurveyContext()` response

### Fixed

- Fix `ChatAdapterOptionalParams.ACSAdapter.options.egressMiddleware` being used as `ingressMiddleware`
- Fix `ChatSDK.onTypingEvent()` being triggered on current user typing
- Update `ChatSDK.liveChatVersion` to be `V2` by default

### Changed

- Uptake [@microsoft/omnichannel-amsclient@0.1.4](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.4)
- Uptake [acs_webchat-chat-adapter@0.0.35-beta.17](https://unpkg.com/acs_webchat-chat-adapter@0.0.35-beta.17/dist/chat-adapter.js)
- Uptake [@microsoft/ocsdk@0.3.4](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.3.4)

## [1.2.0] - 2022-11-11

### Added

- Add `sendDefaultInitContext` optional parameter to `ChatSDK.startChat()` to automatically populate `browser`, `device`, `originurl` & `os` as default init context on web
- Add `sendCacheHeaders` as optional paramater to `ChatSDK.initialize()` and `ChatSDK.getLiveChatConfig()`
- Add `validateAuthChatRecord` call on `ChatSDK.startChat()` with `liveChatContext` for all authenticated chat scenarios
- Pass `ChatClient` during `ACSAdapter` initialization
- Pass `multiClient` to `AMSClient` on initialization to support `ChatSDK` multi-client

### Fixed

- Prevent `AMSFileManager.getFileIds()` & `AMSFileManager.getFileMetadata()` to be triggered on all activities with null checks
- Add `LiveChatVersion` check on `ChatSDK.updateChatToken()`
- Use `amsreferences` property instead of `amsReferences` by default
- Fix attachment download to use MIME types instead of file extensions
- Remove `fileMetadata` property on messages not containing any attachment

### Changed

- Uptake [@microsoft/ocsdk@0.3.1](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.3.1)
- Uptake [acs_webchat-chat-adapter@0.0.35-beta.8](https://unpkg.com/acs_webchat-chat-adapter@0.0.35-beta.8/dist/chat-adapter.js)
- Uptake [acs_webchat-chat-adapter@0.0.35-beta.9](https://unpkg.com/acs_webchat-chat-adapter@0.0.35-beta.9/dist/chat-adapter.js)
- Uptake [acs_webchat-chat-adapter@0.0.35-beta.12](https://unpkg.com/acs_webchat-chat-adapter@0.0.35-beta.12/dist/chat-adapter.js)
- Uptake [@microsoft/omnichannel-amsclient@0.1.2](https://www.npmjs.com/package/@microsoft/omnichannel-amsclient/v/0.1.2)
- Uptake [@microsoft/ocsdk@0.3.2](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.3.2)

## [1.1.0] - 2022-04-15

### Added

- Add `getPostChatSurveyContext` API method
- Add `GetPostChatSurveyContext` telemetry event
- Add `widgetId` & `clientMessageId` as metadata on sending message
- Update `ChatConfig` interface with `LiveChatVersion`, `allowedFileExtensions` & `maxUploadFileSize` properties
- Add ability to automatically detect locale from chat config
- Add `runtimeId` attribute in `OmnichannelChatSDK` & `ChatSDKRuntimeId` field in telemetry
- Add ability to automatically pass locale from chat config on calling `ChatSDK.emailLiveChatTranscript()`
- Bubble up `WidgetUseOutsideOperatingHour` exception
- Add `acs_webchat-chat-adapter` middleware to add default `channelData.tags` & `channelData.metadata`
- Update `ChatConfig` interface with `msdyn_enablemarkdown` property
- Throw exception on `ChatSDK.getVoiceVideoCalling()` if feature is disabled or platform is not supported
- Add `participantType` & `canRenderPostChat` as response of getConversationDetails() API
- Add support for separate bot post chat survey feature
- Pass `logger` to `acs_webchat-chat-adapter`

### Fixed

- Add `acs_webchat-chat-adapter` middlewares to format `channelData.tags`
- Skip `session init` call on existing conversation
- Fix `chat reconnect` not ending the conversation on calling `ChatSDK.endChat()`
- Fix on messaging client not sending heartbeat on new conversations subsequent to the first conversation
- Fix `ChatSDK.getConversationDetails()` not passing `authenticatedUserToken`
- Fix `IC3Client.dispose()` called when `IC3Client` is `undefined`

### Changed

- README: added examples on usages of the post chat APIs.
- Uptake [@azure/communication-chat@1.1.1](https://www.npmjs.com/package/@azure/communication-chat/v/1.1.1)
- Uptake [acs_webchat-chat-adapter@0.0.35-beta.2](https://unpkg.com/acs_webchat-chat-adapter@0.0.35-beta.2/dist/chat-adapter.js)
- Update `locale` property in `ChatTranscriptBody` interface to be optional
- Uptake [acs_webchat-chat-adapter@0.0.35-beta.4](https://unpkg.com/acs_webchat-chat-adapter@0.0.35-beta.4/dist/chat-adapter.js)

## [1.0.0] - 2021-10-08

### Added

- Add `GetAuthToken` & `GetPreChatSurvey` telemetry events
- Add `Domain` telemetry base property
- Add `GetCurrentLiveChatContext`, `GetMessages`, `SendMessages`, `OnNewMessage` & `OnTypingEvent` telemetry events
- Live Chat V2 Support
- Add `PlatformDetails` telemetry event

### Changed

- Uptake [@microsoft/ocsdk@0.3.0](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.3.0)
- Uptake [@microsoft/omnichannel-ic3core@0.1.2](https://www.npmjs.com/package/@microsoft/omnichannel-ic3core/v/0.1.2)

### Fixed

- `onNewMessage` with `rehydrate` flag set to `true` crashing when `getMessages` returns `undefined`
- Fix `AriaTelemetry` unable to read property `logEvent` of undefined on `React Native`
- Fix `Escalation to Voice & Video` library not being imported properly

## [0.3.0] - 2021-09-03

### Added

- Persistent Chat Support
- Chat Reconnect Support
- Operating Hours Documentation

### Changed

- Uptake [@microsoft/ocsdk@0.2.0](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.2.0)
- Add `getCallingToken`
- Send `ChannelId-lcw` message tag
- Uptake [IC3Client@2021.08.14.1](https://comms.omnichannelengagementhub.com/release/2021.08.14.1/Scripts/SDK/SDK.min.js)
- Uptake [botframework-webchat-adapter-ic3@0.1.0-master.2dba07b](https://www.npmjs.com/package/botframework-webchat-adapter-ic3/v/0.1.0-master.2dba07b)
- Uptake [jest@27.1.0](https://www.npmjs.com/package/jest/v/27.1.0)
- Update [@types/jest@27.0.1](https://www.npmjs.com/package/@types/jest/v/27.0.1)
- Uptake [ts-jest@27.0.5](https://www.npmjs.com/package/ts-jest/v/27.0.5)

### Fixed

- `msdyn_enablechatreconnect` not being parsed properly
- Fix unable to start multiple conversations with same instance due to chat client being disposed
- Pass logger to adapter

## [0.2.0] - 2021-04-30

### Added

- React Native sample app using Omnichannel Chat SDK with [react-native-gifted-chat](https://github.com/FaridSafi/react-native-gifted-chat)
- Escalation to Voice & Video support (Web Only)
- React sample app using Omnichannel Chat SDK with [BotFramework-WebChat](https://github.com/microsoft/BotFramework-WebChat)
- Expose `sessiontInit`'s `initContext` on `startChat`'s optional paramaters
- Add ability to use custom `ic3Config` & `chatAdapterConfig`
- Add telemetry
- Add `rehydrate` flag for `onNewMessage` to rehydrate all messages of existing conversation
- Add `getConversationDetails`
- Add ability to pass custom `ariaTelemetryKey`

### Changed

- Uptake [@microsoft/ocsdk@0.1.1](https://www.npmjs.com/package/@microsoft/ocsdk/v/0.1.1)
- Uptake [@microsoft/omnichannel-ic3core@0.1.1](https://www.npmjs.com/package/@microsoft/omnichannel-ic3core/v/0.1.1)
- Uptake [jest@26.6.3](https://www.npmjs.com/package/jest/v/26.6.3)
- Uptake [ts-jest@26.5.1](https://www.npmjs.com/package/ts-jest/v/26.5.1)
- Uptake [IC3Client@2021.03.02.1](https://comms.omnichannelengagementhub.com/release/2021.03.02.1/Scripts/SDK/SDK.min.js)
- Uptake [botframework-webchat-adapter-ic3@0.1.0-master.f4dfd7d](https://www.npmjs.com/package/botframework-webchat-adapter-ic3/v/0.1.0-master.f4dfd7d)

### Fixed

- onAgentEndSession triggered on accept voice & video call
- Fix multiple instances of IC3Client initialized
- `uploadFileAttachment` failing on Web

### Security

- Fix eslint errors

## [0.1.0] - 2020-10-26

### Added

- Initial release of Omnichannel Chat SDK v0.1.0
