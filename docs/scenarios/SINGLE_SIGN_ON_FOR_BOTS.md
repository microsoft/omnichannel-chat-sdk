# Single sign-on for bots

**If the bot sends an OAuth card with `tokenPostResource: {}`, show the original card and let the customer select Sign In.** There is no token-post URL for silent sign-in. `tokenExchangeResource.uri` identifies a resource, not a substitute endpoint. Don't post a token to it, to the sign-in button URL, or as a chat message.

## Which authentication setting applies?

| Integration | What it does |
| --- | --- |
| [Authenticated chat](../../README.md#authenticated-chat) | `chatSDKConfig.getAuthToken` authenticates the customer to an Omnichannel workstream configured for authenticated chat. Enabling authentication only on the bot doesn't cause the SDK to call this provider. |
| Live Chat Widget | [`setBotAuthTokenProvider`](https://learn.microsoft.com/en-us/dynamics365/customer-service/develop/reference/methods/setBotAuthTokenProvider) is a widget API, not a Chat SDK method. |
| Custom Chat SDK client | The bot (agent) requests sign-in with a card. The SDK doesn't automatically exchange a token. Your UI can use interactive sign-in or implement SSO if the bot supplies a trusted `content.tokenPostResource.sasUrl` and accepts a token for the signed-in customer. |

If you need SSO but the URL is missing, check the bot's OAuth connection and token-post support with the bot owner. For Azure Bot Service on .NET, use `Microsoft.Bot.Builder.Dialogs` and `Microsoft.Bot.Builder.Integration.AspNet.Core` version **4.17.2 or later**.

## Using Bot Framework Web Chat Control

For interactive sign-in, use the [standard Web Chat setup](../../README.md#using-botframework-webchat) without intercepting the card. If you customize attachment rendering, [pass OAuth and sign-in cards to Web Chat](../DEVELOPMENT_GUIDE.md#render-adaptive-cards-using-attachment-middleware) so their buttons still work.

For optional SSO, add the following browser middleware to that setup. It intercepts a standalone bot sign-in card **before** Web Chat queues it. On failure, the original queue action reaches Web Chat so it can update both the transcript and suggested actions. Messages with other content pass through unchanged.

Supply these **application functions**, not SDK options:

- `getCurrentSession()` returns the same immutable object for the current conversation and signed-in account. Include the account and conversation identifiers, `signal` from a fresh `AbortController`, `oauthOrigin` and `isNewConversation`. **Abort the controller before sign-out, account or conversation changes, or store disposal.** Never reuse the object, even if the same customer returns.
- `isTrustedPrompt(session, activity, signInId, sasUrl)` must return `true` synchronously only after verifying the sender, connection and signed URL belong to this bot, customer, conversation and prompt. Use trusted configuration to check the exact HTTPS origin and allowed path. Card fields alone aren't proof of trust. If you can't verify them, use interactive sign-in.
- `getBotToken(session, signal)` obtains a token for the **captured account** and configured bot connection from your trusted identity provider, or returns `null` if interaction is required. Honor the abort signal. Don't use a mutable default account or assume the workstream JWT is valid for the bot. Never log tokens, signed URLs, card payloads or raw errors.

Set `oauthOrigin` from the bot's trusted configuration, for example `https://token.botframework.com` or `https://europe.token.botframework.com` for a [regional endpoint](https://learn.microsoft.com/en-us/azure/bot-service/ref-oauth-redirect-urls?view=azure-bot-service-4.0). This is the sign-in button origin, not authorization to post a token.

Set `isNewConversation` to `true` only for the first store of a new chat. On [reconnect or restore](../../README.md#reconnect-to-existing-chat), including a reload or store replacement, set it to `false` to use interactive sign-in. The in-memory set prevents duplicate posts for a sign-in ID within one store, not across reloads.

```js
function readPrompt(session, activity, isTrustedPrompt) {
    const cards = activity?.attachments;
    if (activity?.type !== "message" || activity.from?.role !== "bot" ||
        activity.text || activity.speak || activity.summary || activity.suggestedActions ||
        !Array.isArray(cards) || cards.length !== 1) {
        return null;
    }

    const card = cards[0];
    const buttons = card?.content?.buttons;
    const sasUrl = card?.content?.tokenPostResource?.sasUrl;
    if (!["application/vnd.microsoft.card.oauth", "application/vnd.microsoft.card.signin"].includes(card?.contentType) ||
        !Array.isArray(buttons) || buttons.length !== 1 || buttons[0]?.type !== "signin" ||
        typeof buttons[0].value !== "string" || typeof sasUrl !== "string") {
        return null;
    }

    try {
        const signIn = new URL(buttons[0].value);
        const post = new URL(sasUrl);
        const ids = signIn.searchParams.getAll("signin");
        if (signIn.protocol !== "https:" || signIn.origin !== session.oauthOrigin ||
            signIn.pathname !== "/api/oauth/signin" ||
            signIn.username || signIn.password || signIn.hash || ids.length !== 1 || !ids[0].trim() ||
            post.protocol !== "https:" || post.username || post.password || post.hash || !post.search) {
            return null;
        }
        return isTrustedPrompt(session, activity, ids[0], post.href) === true
            ? { signInId: ids[0], sasUrl: post.href }
            : null;
    } catch {
        console.warn("Could not validate the bot sign-in prompt.");
        return null;
    }
}

function botSignInMiddleware(getCurrentSession, isTrustedPrompt, getBotToken) {
    const session = getCurrentSession();
    const isCurrent = () => session?.signal?.aborted === false && getCurrentSession() === session;
    const handled = new Set();

    async function handlePrompt({ signInId, sasUrl }, action, next) {
        if (handled.has(signInId)) {
            return;
        }
        handled.add(signInId); // Reserve before awaiting the token or a replay could post twice.

        try {
            const signal = AbortSignal.any([session.signal, AbortSignal.timeout(10000)]);
            const token = await getBotToken(session, signal);
            if (typeof token === "string" && token.trim() && !signal.aborted && isCurrent()) {
                const response = await fetch(sasUrl, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ token }),
                    credentials: "omit",
                    redirect: "error",
                    referrerPolicy: "no-referrer",
                    signal
                });
                if (response.status === 200) {
                    return;
                }
            }
        } catch {
            if (isCurrent()) {
                console.warn("Bot SSO failed. Using interactive sign-in.");
            }
        }
        if (isCurrent()) {
            return next(action);
        }
    }

    return () => next => action => {
        const prompt = action.type === "DIRECT_LINE/QUEUE_INCOMING_ACTIVITY" &&
            session?.isNewConversation === true && isCurrent() &&
            readPrompt(session, action.payload?.activity, isTrustedPrompt);
        return prompt ? handlePrompt(prompt, action, next) : next(action);
    };
}
```

Create the store once for that session, not on every render. Keep the [required message tags middleware](../DEVELOPMENT_GUIDE.md#send-default-channel-message-tags-using-store-middleware). Pass `store` and the unmodified adapter from `await chatSDK.createChatAdapter()` as the `store` and `directLine` props of `ReactWebChat`.

```js
const store = createStore(
    {},
    sendDefaultMessagingTagsMiddleware,
    botSignInMiddleware(getCurrentSession, isTrustedPrompt, getBotToken)
);
```

To check the fallback, try a card with an empty `tokenPostResource`, then simulate a rejected token request or a non-200 response. In each case the original Sign In button should remain usable. HTTP 200 should leave no sign-in prompt. Switch accounts while a token request is pending: the old attempt must not post or show its card in the new session.
