# Single sign-on for bots

**If the bot sends an OAuth card with `tokenPostResource: {}`, show the original card and let the customer select Sign In.** There is no token-post URL for silent sign-in. `tokenExchangeResource.uri` identifies a resource, not a substitute endpoint. Don't post a token to it, to the sign-in button URL, or as a chat message.

## Which authentication setting applies?

| Integration | What it does |
| --- | --- |
| [Authenticated chat](../../README.md#authenticated-chat) | `chatSDKConfig.getAuthToken` authenticates the customer to an Omnichannel workstream configured for authenticated chat. Enabling authentication only on the bot doesn't cause the SDK to call this provider. |
| Live Chat Widget | [`setBotAuthTokenProvider`](https://learn.microsoft.com/en-us/dynamics365/customer-service/develop/reference/methods/setBotAuthTokenProvider) is a widget API, not a Chat SDK method. |
| Custom Chat SDK client | The bot (agent) requests sign-in with a card. The SDK doesn't automatically exchange a token. Your UI can use interactive sign-in or implement SSO if the bot supports it. |

## Using Bot Framework Web Chat Control

Use the [standard Web Chat setup](../../README.md#using-botframework-webchat) for interactive sign-in. Pass the adapter returned by `await chatSDK.createChatAdapter()` directly to Web Chat as `directLine`. No bot token provider or custom sign-in middleware is needed.

If you customize attachment rendering, [pass OAuth and sign-in cards to Web Chat](../DEVELOPMENT_GUIDE.md#render-adaptive-cards-using-attachment-middleware). Keep the entire activity, including any text, buttons and suggested actions. The customer can then follow the bot's sign-in instructions.

## Prerequisites for optional bot SSO

For the token-post flow, check the bot's OAuth connection and token-post support with the bot owner. For Azure Bot Service on .NET, use `Microsoft.Bot.Builder.Dialogs` and `Microsoft.Bot.Builder.Integration.AspNet.Core` version **4.17.2 or later**.

Your application needs both a trusted `attachment.content.tokenPostResource.sasUrl` and a token for the signed-in customer that the bot's connection accepts. Don't assume the workstream JWT is valid for the bot.

- Verify the bot, connection, prompt and signed HTTPS endpoint against trusted configuration before obtaining or posting a token. The sign-in button can use a [regional OAuth origin](https://learn.microsoft.com/en-us/azure/bot-service/ref-oauth-redirect-urls?view=azure-bot-service-4.0). That origin does not authorize a token post.
- Bind the token request to the original account and conversation. Cancel pending work on sign-out, conversation changes or disposal, and recheck the session before posting. Don't repeat a token post for a replayed or restored prompt.
- Send the token only to the verified `sasUrl` as a JSON `POST` with a `token` field. Don't follow redirects or log tokens, signed URLs or card payloads.
- Keep interactive sign-in available if the URL or token is missing, the card is unsupported or malformed, or the token post fails. Don't hide the card while deciding whether SSO is possible.
