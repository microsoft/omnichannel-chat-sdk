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

For optional SSO, add the following browser middleware to that setup. It handles only a single bot card with one Bot Framework sign-in button. It forwards other actions unchanged and suppresses the prompt only on HTTP 200. A replay of the same sign-in ID shares the first attempt's outcome: one post at most, and one original card on failure.

Supply two **application functions**, not SDK options:

- `isTrustedPrompt(activity, signInId, sasUrl)` must return `true` synchronously only after verifying the sender, connection and signed URL belong to this bot, customer and prompt. Use trusted configuration to check the exact HTTPS origin and allowed path. Card fields alone aren't proof of trust. If you can't verify them, use interactive sign-in.
- `getBotToken(signal)` obtains a token for the configured bot connection from your trusted identity provider, or returns `null` if interaction is required. Honor the abort signal. Don't assume the workstream JWT is valid for the bot. Never log tokens, signed URLs, card payloads or raw errors.

```js
function readPrompt(activity, isTrustedPrompt) {
    const cards = activity?.attachments;
    if (activity?.type !== "message" || activity.from?.role !== "bot" ||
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
        if (signIn.origin !== "https://token.botframework.com" || signIn.pathname !== "/api/oauth/signin" ||
            signIn.username || signIn.password || signIn.hash || ids.length !== 1 || !ids[0].trim() ||
            post.protocol !== "https:" || post.username || post.password || post.hash || !post.search) {
            return null;
        }
        return isTrustedPrompt(activity, ids[0], post.href) === true
            ? { signInId: ids[0], sasUrl: post.href }
            : null;
    } catch {
        console.warn("Could not validate the bot sign-in prompt.");
        return null;
    }
}

function botSignInMiddleware(isTrustedPrompt, getBotToken) {
    const handled = new Set();

    async function handlePrompt({ signInId, sasUrl }, action, next) {
        if (handled.has(signInId)) {
            return;
        }
        handled.add(signInId); // Reserve before awaiting the token or a replay could post twice.

        try {
            const signal = AbortSignal.timeout(10000);
            const token = await getBotToken(signal);
            if (typeof token === "string" && token.trim() && !signal.aborted) {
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
            console.warn("Bot SSO failed. Using interactive sign-in.");
        }
        return next(action);
    }

    return () => next => action => {
        const prompt = action.type === "DIRECT_LINE/INCOMING_ACTIVITY" &&
            readPrompt(action.payload?.activity, isTrustedPrompt);
        return prompt ? handlePrompt(prompt, action, next) : next(action);
    };
}
```

Create the store **once per conversation**, not on every render. Keep the [required message tags middleware](../DEVELOPMENT_GUIDE.md#send-default-channel-message-tags-using-store-middleware). Pass `store` and the unmodified adapter from `await chatSDK.createChatAdapter()` as the `store` and `directLine` props of `ReactWebChat`.

```js
const store = createStore(
    {},
    sendDefaultMessagingTagsMiddleware,
    botSignInMiddleware(isTrustedPrompt, getBotToken)
);
```

To check the fallback, try a card with an empty `tokenPostResource`, then simulate a rejected token request or a non-200 response. In each case the original Sign In button should remain usable. A successful post should leave no sign-in prompt.
