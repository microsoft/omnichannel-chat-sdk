# Omnichannel Chat SDK 💬

[![npm version](https://badge.fury.io/js/%40microsoft%2Fomnichannel-chat-sdk.svg)](https://badge.fury.io/js/%40microsoft%2Fomnichannel-chat-sdk)
[![install size](https://packagephobia.com/badge?p=@microsoft/omnichannel-chat-sdk)](https://packagephobia.com/result?p=@microsoft/omnichannel-chat-sdk)
[![npm Release](https://github.com/microsoft/omnichannel-chat-sdk/actions/workflows/npm-release.yml/badge.svg)](https://github.com/microsoft/omnichannel-chat-sdk/actions/workflows/npm-release.yml)
![npm](https://img.shields.io/npm/dm/@microsoft/omnichannel-chat-sdk)

> [!IMPORTANT]
> * We recommend using official release versions in production as listed [here](#releases). Support will be provided only on official versions.
> * Microsoft provides this SDK to ensure a scaleable and secure use of our platform. Do not directly access the APIs used in this repository — you may experience breaking changes, and we will not be able to provide support for any issues.

Headless Chat SDK to build your own chat widget against Dynamics 365 Omnichannel Services.

Please make sure you have a chat widget configured before using this package or you can follow this [link](https://docs.microsoft.com/en-us/dynamics365/customer-service/add-chat-widget)

## Table of Contents

- [Live Chat Widget vs. Chat SDK](#live-chat-widget-vs-chat-sdk)
- [Releases](#releases)
- [Installation](#installation)
- [Installation on React Native](#installation-on-react-native)
- [SDK Methods](#sdk-methods)
  - [Initialization](#initialization)
  - [Start Chat](#start-chat)
  - [End Chat](#end-chat)
  - [Get Pre-Chat Survey](#get-pre-chat-survey)
  - [Get Live Chat Config](#get-live-chat-config)
  - [Get Current Live Chat Context](#get-current-live-chat-context)
  - [Get Data Masking Rules](#get-data-masking-rules)
  - [Get Chat Reconnect Context](#get-chat-reconnect-context)
  - [Get Conversation Details](#get-conversation-details)
  - [Get Chat Token](#get-chat-token)
  - [Get Calling Token](#get-calling-token)
  - [Get Messages](#get-messages)
  - [Send Messages](#send-messages)
  - [On New Message](#on-new-message)
  - [On Streaming Message](#on-streaming-message)
  - [On Chat Token Renewed](#on-chat-token-renewed)
  - [On Typing Event](#on-typing-event)
  - [On Agent End Session](#on-agent-end-session)
  - [Send Typing Event](#send-typing-event)
  - [Email Live Chat Transcript](#email-live-chat-transcript)
  - [Get Live Chat Transcript](#get-live-chat-transcript)
  - [Upload File Attachment](#upload-file-attachment)
  - [Download File Attachment](#download-file-attachment)
  - [Create Chat Adapter](#create-chat-adapter)
  - [Get Voice & Video Calling](#get-voice--video-calling)
  - [Get Post Chat Survey Context](#get-post-chat-survey-context)
  - [Get Persistent Chat History](#get-persistent-chat-history)
  - [Send Read Receipt](#send-read-receipt)
  - [Get Unread Message Count](#get-unread-message-count)
- [Common Scenarios](#common-scenarios)
  - [Using BotFramework-WebChat](#using-botframework-webchat)
  - [Escalation to Voice & Video](#escalation-to-voice--video)
  - [Pre-Chat Survey](#pre-chat-survey)
  - [Post-Chat Survey](#post-chat-survey)
  - [Reconnect to existing Chat](#reconnect-to-existing-chat)
  - [Authenticated Chat](#authenticated-chat)
  - [Persistent Chat](#persistent-chat)
  - [Persistent Chat History](#persistent-chat-history)
  - [Chat Reconnect with Authenticated User](#chat-reconnect-with-authenticated-user)
  - [Chat Reconnect with Unauthenticated User](#chat-reconnect-with-unauthenticated-user)
  - [Best Practices for Chat Session Management: Handling Disconnections and Network Instability](#best-practices-for-chat-session-management-handling-disconnections-and-network-instability)
  - [Operating Hours](#operating-hours)
  - [Single Sign-on for Bots](/docs/scenarios/SINGLE_SIGN_ON_FOR_BOTS.md)
- [Sample Apps](https://github.com/microsoft/omnichannel-chat-sdk-samples)
- [Feature Comparisons](#feature-comparisons)
- [Telemetry](#telemetry)
- [Development Guide](docs/DEVELOPMENT_GUIDE.md)
- [Troubleshooting Guide](docs/TROUBLESHOOTING_GUIDE.md)

## Live Chat Widget vs. Chat SDK

Omnichannel offers a live chat widget (LCW) by default. You can use the Chat SDK to build your custom chat widget if:

- You want to fully customize the user interface of the chat widget to conform with your branding.
- You want to integrate Omnichannel into your mobile app using React Native.
- You want to integrate additional functionalities that LCW does not offer.
- Some other cool ideas. Please share with us what you've achieved with the Chat SDK! 🙂

### Feature Comparisons

| Feature | Live Chat Widget | Chat SDK | Notes |
| -----  | ----- | ----- | ----- |
| Bring Your Own Widget | ❌ | ✔ | |
| Web Support | ✔ | ✔ ||
| React Native Support | ❌ | ✔ | |
| Escalation to Voice & Video | ✔ | ✔ | Only supported on Web |
| Co-browse | ✔ | 3rd party add-on | Only supported on Web |
| Screen Sharing | ✔ | 3rd party add-on | Only supported on Web |
| Authenticated Chat | ✔ | ✔ | |
| Pre-chat Survey | ✔ | ✔ | |
| Post-chat Survey | ✔ | ✔ | |
| Download Transcript | ✔ | ✔ | |
| Email Transcript | ✔ | ✔ | |
| Data Masking | ✔ | ✔ | |
| File Attachments | ✔ | ✔ | |
| Custom Context | ✔ | ✔ | |
| Proactive Chat | ✔ | BYOI **\*** | |
| Persistent Chat | ✔ | ✔ | |
| Chat Reconnect | ✔ | ✔ | |
| Operating Hours | ✔ | ✔ | |
| Get Agent Availability | ✔ | ✔ | |
| Queue Position | ✔ | ✔ | No SDK method. Handled as *system message* |
| Average Wait Time | ✔ | ✔ | No SDK method. Handled as *system message* |

**\*** BYOI: Bring Your Own Implementation

## Releases

New releases are published on a regular basis to ensure the product quality.

For a detailed tracking of the releases, please refer to the [Changelog document](https://github.com/microsoft/omnichannel-chat-sdk/blob/main/CHANGELOG.md)

_**Important Note:**_ Versions below 1.11.0 are no longer supported after November 1st, 2025. Please update to recent versions to ensure you have the latest features and bug fixes.

_**Known issue:**_ Versions earlier than 1.11.6 can start duplicate conversations when an application calls `startChat()` again before the previous call is complete. Upgrade to 1.11.8 or later. See [Concurrent `startChat()` calls in versions before 1.11.6](docs/KNOWN_ISSUE_CONCURRENT_STARTCHAT.md).

| Version | Docs | Release Date | End of Support | Deprecated |
| -- | -- | -- | -- | -- |
| 2.2.0 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v2.2.0) | Dec 23rd 2026 | Dec 23rd 2027 | |
| 2.1.0 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v2.1.0) | Nov 17th 2026 | Nov 17th 2027 | |
| 2.0.2 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v2.0.2) | Oct 20th 2026 | Oct 20th 2027 | |
| 2.0.1 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v2.0.1) | Oct 1st 2026 | Oct 1st 2027 | |
| 2.0.0 | [Migration Guide](docs/MIGRATION_2.0.md) / [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v2.0.0) | Aug 13th 2026 | Aug 13th 2027 | |
| 1.11.8 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v1.11.8) | Feb 2nd 2026 | Feb 2nd 2027 | |
| 1.11.4 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v1.11.4) | Jul 17th 2025 | Jul 17th 2026 | |
| 1.11.3 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v1.11.3) | Jul 14th 2025 | Jul 14th 2026 | |
| 1.11.2 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v1.11.2) | Jun 24th 2025 | Jun 24th 2026 | |
| 1.11.1 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v1.11.1) | Jun 5th 2025 | Jun 5th 2026 | |
| 1.11.0 | [Release Notes](https://github.com/microsoft/omnichannel-chat-sdk/releases/tag/v1.11.0) | May 27th 2025 | May 27th 2026 | |

### Upgrade to 2.0.0

Version `2.0.0` requires Node.js `>=22.12.0`. This requirement also applies to the official OC SDK and AMS client dependencies.

```bash
npm install @microsoft/omnichannel-chat-sdk@2.0.0 --save-exact
```

Main prereleases use the npm `next` dist-tag. An existing `latest` pointer does not change until a stable release. Use the exact stable version for production.

Regenerate the application lockfile after the update. Then run the application build and tests on Node.js 22.

Version `2.0.0` adds progressive bot-message streaming, read receipts, and unread-message counts. Existing `onNewMessage` handlers continue to receive final streaming messages.

See the [2.0 migration guide](docs/MIGRATION_2.0.md) for the complete upgrade and validation procedure.

## Installation

Node.js `>=22.12.0` is required.

```console
npm install @microsoft/omnichannel-chat-sdk --save
```

## Installation on React Native

***Important Note:***  
- For React Native versions **0.71 and above**: Steps 1, 2, 3 are **required only for iOS**. Not needed for Android.
- For React Native versions **below 0.71**: Steps 1, 2, 3 are **required for both Android and iOS**.
  
### Steps

1. Install `node-libs-react-native`

    ```console
    npm install node-libs-react-native --save-dev
    ```

2. Install `react-native-randombytes`
    ```console
    npm install react-native-randombytes --save-dev
    ```

3. Install `react-native-get-random-values`
    ```console
    npm install react-native-get-random-values --save-dev
    ```
    
4. Install `react-native-url-polyfill`

    ```console
    npm install react-native-url-polyfill --save-dev
    ```

5. Install `@azure/core-asynciterator-polyfill`

    ```console
    npm install @azure/core-asynciterator-polyfill --save-dev
    ```
**iOS and Android Platforms**

|  React Native Version |           Libraries            |   iOS   | Android   |
| ----------------------- | -------------------------------- | --------- | ----------- |
| 0.71 and above        |                                |         |          | 
|                       | node-libs-react-native         | ✅ Yes  | ❌ No     |
|                       | react-native-randombytes       | ✅ Yes  | ❌ No     |
|                       | react-native-get-random-values | ✅ Yes  | ❌ No     | 
|                       | react-native-url-polyfill      | ✅ Yes  |  ✅ Yes     |
|                       | @azure/core-asynciterator-polyfill     | ✅ Yes  |  ✅ Yes      |

Below 0.71 version you need to add all above libraries.

**Required file changes**
1. In metro.config.js
- Update *metro.config.js* to use React Native compatible Node Core modules.
    ```ts
    const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
    const nodeLibs = require('node-libs-react-native'); // Import node-libs-react-native
    const config = {
      resolver: {
        extraNodeModules: {
          ...nodeLibs,
          net: require.resolve('node-libs-react-native/mock/net'),
          tls: require.resolve('node-libs-react-native/mock/tls'),
        },
      },
    };
    ```
- If you encounter a crypto issue for iOS (e.g. error "crypto.getRandomValues() not supported") you should install crypto-browserify and stream-browserify, then add the following lines to your *metro.config.js* file.
   
   ```ts
    const config = {
      resolver: {
        extraNodeModules: {
          crypto: require.resolve("crypto-browserify"),
          stream: require.resolve("stream-browserify"),
        },
      },
    };
   ```
2. Add the following *import* on top of your entry point file

    ```ts
    import 'node-libs-react-native/globals';
    import 'react-native-get-random-values';
    import 'react-native-url-polyfill/auto';
    import '@azure/core-asynciterator-polyfill';
    ```

## SDK Methods

### Initialization

It handles the initialization of ChatSDK internal data.

```ts
import OmnichannelChatSDK from '@microsoft/omnichannel-chat-sdk';

const omnichannelConfig = {
    orgUrl: "",
    orgId: "",
    widgetId: ""
};

const chatSDKConfig = { // Optional
    dataMasking: {
        disable: false,
        maskingCharacter: '#'
    }
};

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

const optionalParams = {
    getLiveChatConfigOptionalParams: {
        sendCacheHeaders: false,// Whether to send Cache-Control HTTP header to GetChatConfig call
        useSequentialLoad: false // Whether to use sequential load for chat config, if not present, by default uses parallel load for faster initialization

    }
};


// For the case when the widget doesnt have enabled support for attachments, Upload/download operations wont be supported
await chatSDK.initialize(optionalParams);
```

## Passing cpsBotId on initialization

cpsBotId in UUID format, when present will use v4 for GetchatToken. (Limited to enabled orgs) establishing the connection with Copilot Bot specified.

### Scenarios

- if bot id is present and valid, SDK will use `V4` for `GetchatToken` establishing the connection with the dessired Copilot Bot.
- if bot Id is not present, flow will continue using `V2` for `GetchatToken`
- if bot Id is not in valid format, expect a `400 HTTP Response Error Code`
- if bot Id is not enabled for the workstream, expect `403 HTTP Response Error Code`

```ts

import OmnichannelChatSDK from '@microsoft/omnichannel-chat-sdk';

const omnichannelConfig = {
    orgUrl: "",
    orgId: "",
    widgetId: "",
    cpsBotId: ""
};

const chatSDKConfig = { // Optional
    dataMasking: {
        disable: false,
        maskingCharacter: '#'
    }
};

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);

const optionalParams = {
    getLiveChatConfigOptionalParams: {
        sendCacheHeaders: false // Whether to send Cache-Control HTTP header to GetChatConfig call
    }
};

await chatSDK.initialize(optionalParams);

```

### Start Chat

It starts an Omnichannel conversation. For a new chat, omit `liveChatContext`. If you use a [pre-chat survey](#pre-chat-survey), pass the submitted answers as `preChatResponse`.

```ts
const customContext = {
    'contextKey1': {'value': 'contextValue1', 'isDisplayable': true},
    'contextKey2': {'value': 12.34, 'isDisplayable': false},
    'contextKey3': {'value': true}
};

const optionalParams = {
    customContext, // Custom Context
    sendDefaultInitContext: true // Send default init context ⚠️ Web only
};

await chatSDK.startChat(optionalParams);
```

### End Chat

It ends the current conversation for non-persistent workstreams.

For persistent workstreams, will end the conversation only if this feature is enabled:

* The "Modern" UI has been created and set to active for the channel in use (See: [Configure a chat widget | Microsoft Learn](https://learn.microsoft.com/dynamics365/customer-service/administer/add-chat-widget))
* In channel setup, on the "Chat widget" tab, the option "Customer can end conversations" is set to On

```ts
await chatSDK.endChat();
```

### Get Pre-Chat Survey

It gets the Pre-Chat Survey from Live Chat Config. Pre-Chat Survey is in Adaptive Card format.

`Option 1`

```ts
const preChatSurvey = await chatSDK.getPreChatSurvey(); // Adaptive Cards JSON payload data
```

`Option 2`

```ts
const parseToJSON = false;
const preChatSurvey = await chatSDK.getPreChatSurvey(parseToJSON); // Adaptive Cards payload data as string
```

### Get Live Chat Config

It fetches the Live Chat Config.

```ts
const liveChatConfig = await chatSDK.getLiveChatConfig();
```

### Get Current Live Chat Context

It gets the current live chat context information to be used to reconnect to the same conversation.

```ts
const liveChatContext = await chatSDK.getCurrentLiveChatContext();
```

### Get Data Masking Rules

It gets the active data masking rules from Live Chat Config.
Returned type is defined as :

```ts

type MaskingRule = {
 id: string;
 regex: string;
}

type MaskingRules = {
 rules: MaskingRule[];
}
```

```ts
const dataMaskingRules : MaskingRules = await chatSDK.getDataMaskingRules();
```

### Get Chat Reconnect Context

It gets the current reconnectable chat context information to connect to a previous existing chat session.

`Reconnection options` is required. See [documentation](https://docs.microsoft.com/en-us/dynamics365/customer-service/configure-reconnect-chat?tabs=customerserviceadmincenter#enable-reconnection-to-a-previous-chat-session)

```ts
const optionalParams = {
    reconnectId: '', // reconnect Id
};

const chatReconnectContext = await chatSDK.getChatReconnectContext(optionalParams);
```

### Get Conversation Details

It gets the details of the current conversation such as its state & when the agent joined the conversation.

```ts
const optionalParams = {
    liveChatContext: {}, // EXISTING chat context data
};

const conversationDetails = await chatSDK.getConversationDetails(optionalParams);
```

### Get chat Token

It gets the chat token used to initiate a chat with Omnichannel messaging client.

```ts
const chatToken = await chatSDK.getChatToken();
```

### Get Calling Token

It gets the calling token used to initiate a Voice & Video Call.

```ts
const callingToken = await chatSDK.getCallingToken();
```

### Get Messages

It gets all the messages of the current conversation.

```ts
const messages = await chatSDK.getMessages();
```

### Send Messages

It sends a message to Omnichannel.

```ts
import {DeliveryMode, MessageContentType, MessageType, PersonType} from '@microsoft/omnichannel-chat-sdk';

...

const message = "Sample message from customer";
const messageToSend = {
    content: message
};

await chatSDK.sendMessage(messageToSend);
```

### On New Message

It subscribes to new incoming messages of the current conversation such as system messages, client messages, agent messages, adaptive cards and attachments.

```ts
const optionalParams = {
    rehydrate: true, // Rehydrate all previous messages of existing conversation (false by default)
}

chatSDK.onNewMessage((message) => {
    console.log(`[NewMessage] ${message.content}`);
    console.log(message);
}, optionalParams);
```

### On Streaming Message

It subscribes to progressive ACS bot-message updates.

Enable streaming when you start the conversation. Then register the handler after `startChat()` completes.

```ts
await chatSDK.initialize();
await chatSDK.startChat({
    supportsLcwStreaming: true
});

await chatSDK.onStreamingMessage((message) => {
    const { streamingMessageType, streamEndReason } = message.streamingMetadata;

    // Each event contains the full assembled content, not only the new text.
    renderStreamingMessage(message.id, message.content);

    if (message.policyViolation) {
        handlePolicyViolation(message.policyViolation.result);
    }

    if (streamingMessageType === "final") {
        completeStreamingMessage(message.id, streamEndReason);
    }
});
```

`streamingMessageType` can be `start`, `informative`, `streaming`, or `final`. A final message also reaches existing `onNewMessage` handlers.

Calling this method before `startChat()` throws `UninitializedConversation`. If the conversation does not use ACS, this method throws `UnsupportedLiveChatVersion`.

### On Chat Token Renewed

Subscribes to notifications after the SDK renews the chat token and updates the current live chat context.
If your application caches this context for page refresh or reconnect, save the updated context in the callback
so subsequent restores use the renewed credentials.

Register before `startChat()` to capture renewals during startup, including when restoring a saved chat.

```ts
const unsubscribe = chatSDK.onChatTokenRenewed(async () => {
    const liveChatContext = await chatSDK.getCurrentLiveChatContext();
    cache.saveChatContext(liveChatContext); // Custom logic to save chat context to cache
});

await chatSDK.startChat();
```

The listener remains registered across chats on the same SDK instance; call `unsubscribe()` during cleanup.
Token renewal works without a subscription.

While the current token has not expired, failed renewal attempts keep the 60-second retry cooldown so an outage that recovers shortly before expiry can still heal the chat. After expiry, the waits double with jitter, up to 10 minutes. HTTP 429 may extend either wait using `Retry-After` delta-seconds, up to the same maximum; HTTP-date values are not parsed.

Automatic renewal stops after 8 failures in a row (including before expiry), after 3 HTTP 400/401/403 responses in a row for an authenticated chat, or after a status that cannot succeed. The SDK keeps the last token, but `MaxFailures` can arrive after it has already expired. The notification is not an advance expiry warning and does not itself end the chat.

After a `MaxFailures` or `AuthRejected` stop, explicit request recovery shares at most 3 additional renewal attempts between ACS HTTP 401 and on-demand expired-token access, at least 60 seconds apart and respecting `Retry-After` delta-seconds up to the configured maximum. Expired-token access is included because the Azure credential can reject before an HTTP request is sent. Unrelated credential errors and already-aborted requests do not trigger this recovery.

Recovery still checks the authenticated host token, chat identity, token usability and the existing ACS request-replay/rejected-token protections. Only a different usable token for the same chat resets the stop and counters and resumes automatic renewal. If all 3 recovery attempts fail, renewal remains stopped; no periodic probes or unlimited retries are added. A `NonRetriableStatus` stop cannot be bypassed. The stop notification is emitted at most once per chat even if recovery later resumes renewal. `disableUnauthorizedRecovery` disables both request-recovery paths.

To decide how your application handles a stop, subscribe with `onChatTokenRenewalStopped`:

```ts
import { ChatTokenRenewalStopReason } from "@microsoft/omnichannel-chat-sdk";

const unsubscribe = chatSDK.onChatTokenRenewalStopped(({ reason }) => {
    if (reason === ChatTokenRenewalStopReason.MaxFailures) {
        // Custom recovery for a chat whose last token may already have expired.
    }
});
```

Set `chatSDKConfig.chatTokenRenewal.maxConsecutiveFailures`, `maxRetryCooldownInMs` or `maxConsecutiveAuthFailures` to change these limits.
These limits must be finite positive numbers; `0` or `Infinity` does not disable a limit. To disable renewal altogether, set `chatSDKConfig.chatTokenRenewal.disable` to `true`.

### On Typing Event

It subscribes to an agent typing event.

```ts
chatSDK.onTypingEvent(() => {
    console.log("Agent is typing...");
})
```

### On Agent End Session

It subscribes to an agent ending the session of the conversation.

```ts
chatSDK.onAgentEndSession(() => {
    console.log("Session ended!");
});
```

### Send Typing Event

It sends a customer typing event.

```ts
await chatSDK.sendTypingEvent();
```

### Email Live Chat Transcript

It sends an email of the live chat transcript.

```ts
const body = {
    emailAddress: 'contoso@microsoft.com',
    attachmentMessage: 'Attachment Message'
};
await chatSDK.emailLiveChatTranscript(body);
```

If `authenticateChat` changes the sign-in before dispatch, the SDK rejects the call with `AuthenticationFailure` and sends no email request.
After dispatch, the Chat SDK does not replay the email request after an authentication failure. The underlying OCSDK transport can retry a POST after an HTTP 503.
The promise can resolve even after an HTTP error. Resolution does not confirm delivery.

### Get Live Chat Transcript

It fetches the current conversation transcript data in JSON.

```ts
const optionalParams = {
    liveChatContext: {}, // EXISTING chat context data
};

await chatSDK.getLiveChatTranscript(optionalParams);
```

### Upload File Attachment

It sends a file attachment to the current conversation.

```ts
const fileInfo = {
    name: '',
    type: '',
    size: '',
    data: ''
};
await chatSDK.uploadFileAttachment(fileInfo);
```

In V2, an accepted upload stays with its original chat and sign-in through the final message. A new sign-in cannot retry that upload with the new credentials.

In a browser using the V2 AMS iframe, the SDK waits up to **2 minutes** to create the file reference. The byte transfer has a separate, size-based deadline. A missing reply rejects with `AttachmentClientNotLoaded` and `exceptionDetails.cancellationReason` set to `timeout`. The SDK does not send the attachment message after that timeout.

For both uploads and downloads, the byte deadline is **at least 10 minutes**. The SDK allows 2 minutes plus transfer time at 20 KiB/s, capped at **111 minutes 13.6 seconds** for the [128 MB attachment limit](https://learn.microsoft.com/en-us/dynamics365/customer-service/administer/enable-file-attachments). It uses the largest valid byte count from the file and its data buffer for uploads, or the attachment metadata and AMS view and content lengths for downloads. If no positive size is available, the SDK uses the maximum budget. These are deadlines for each response, not inactivity timers: AMS does not report progress.

If the final V2 message send fails, `uploadFileAttachment()` rejects with `ChatSDKSendMessageFailed` instead of resolving with an empty object. **Check `exceptionDetails.deliveryUnknown` before retrying.** When true, check the original conversation first to avoid duplicates. This includes a lost connection, HTTP 408, 499 or 5xx, a missing reply after **2 minutes** (`AttachmentSendTimeout`), and a response without a usable message ID (`AttachmentSendUnconfirmed`). A network error may have a transport `code` or no code at all. Aborting a request cannot recall a message already accepted by the service.

For a refusal such as HTTP 400, `deliveryUnknown` is false. The SDK preserves `httpResponseStatusCode`, `code` and `retryAfterMs` when available. It disables automatic transport retries for the final direct attachment message, without changing the existing credential recovery after a confirmed 401. Without `AbortController`, the SDK rejects with code `AttachmentSendUnavailable` before sending the final chat message. The file may already have uploaded to AMS.

### Download File Attachment

It downloads the file attachment of the incoming message as a Blob response.

With the V2 AMS iframe, the SDK waits up to **2 minutes** for view status and uses the [size-based deadline](#upload-file-attachment) for file bytes. A missing reply rejects with `DownloadFileAttachmentFailed` and no scan failure `reason`. A late status reply cannot start a download. Retry the download explicitly if the chat still has access.

Web Chat file transfers and scan polling use the same deadlines for replies from the shared AMS iframe. A timeout does not cancel another transfer or count as a passed scan. The iframe resets after outstanding work finishes and reloads on demand. These deadlines do not cover frameless HTTP requests, local file preparation, or the adapter's final message send.

With `ACSAdapter.fileScan.disabled: false`, if a scan passes but the file bytes cannot be retrieved, the scanner checks the verdict again before one automatic retry. After a second byte failure it stops polling that file. The existing placeholder remains unchanged; the scanner does not report a successful download or a malware verdict. Other files continue independently.

In V2, you can download attachments from the last joined chat after `endChat()` only if the SDK knows the token's absolute expiry. The SDK uses the numeric JWT `exp` and the renewal response's `ExpiresOn`, whichever comes first. It does not restart `ExpiresIn`. If the expiry is unknown, the SDK now discards the download credential at chat end. Download these files before you end the chat.

Access ends at expiry or at the next `startChat()` attempt, even if that attempt fails. AMS enforces access for each request. The SDK does not renew the ended token or use it for uploads.

```ts
const blobResponse = await chatsdk.downloadFileAttachment(message.fileMetadata);

...

// React Native implementation
const fileReaderInstance = new FileReader();
fileReaderInstance.readAsDataURL(blobResponse);
fileReaderInstance.onload = () => {
    const base64data = fileReaderInstance.result;
    return <Image source={{uri: base64data}}/>
}
```

For Live Chat V2, require a scan verdict before the SDK downloads file bytes:

```ts
const blobResponse = await chatsdk.downloadFileAttachment(message.fileMetadata, { requireScanVerdict: true });
```

The SDK uses the scan verdict and view URL from the same status response. Only `scan.status === 'passed'` permits the download. Malware, in-progress, absent, and unknown verdicts reject without a file request. The status read and file request are not atomic.

A passed scan permits the file request but does not guarantee a successful download. In both frameless and framed modes, AMS 1.0.0 rejects non-success HTTP responses before it reads the file bytes. The SDK reports `DownloadFileAttachmentFailed` without a scan failure reason.

Live Chat V1 cannot provide this verdict. With `requireScanVerdict: true`, V1 rejects with message `DownloadFileAttachmentFailed` and reason `FileScanVerdictMissing` before downloading bytes.

Failures keep the message `DownloadFileAttachmentFailed`. Scan failures also expose `reason`: `FileScanMalwareDetected`, `FileScanInProgress`, or `FileScanVerdictMissing`. The exported `FileScanFailureReason` const and `FileScanFailureReasonValue` type define these values.

The exported `FileAttachmentDownloadError` interface describes the error. Its optional `cause` has type `unknown`, as in native `Error`. Scan failures contain a named Error cause. Other failures have no scan reason. Without `requireScanVerdict`, live download behavior does not change.

### Create Chat Adapter

> :warning: Currently supported on web only

It creates a chat adapter to use with [BotFramework-WebChat](https://github.com/microsoft/BotFramework-WebChat).

```ts
const chatAdapter = await chatSDK.createChatAdapter();
```

### Get Voice & Video Calling

> :warning: Currently supported on web only

> :warning: Please ensure voice & video call is stopped before leveraging endChat SDK method

It fetches the SDK for Escalation to Voice & Video.

```ts
try {
    const VoiceVideoCallingSDK = await chatSDK.getVoiceVideoCalling();
    console.log("VoiceVideoCalling loaded");
} catch (e) {
    console.log(`Failed to load VoiceVideoCalling: ${e}`);

    if (e.message === 'UnsupportedPlatform') {
        // Voice Video Calling feature is not supported on this platform
    }

    if (e.message === 'FeatureDisabled') {
        // Voice Video Calling feature is disabled on admin side
    }
}
```

### Get Post Chat Survey Context

It gets the participant type that should be used for the survey and both the default and bot survey details.

```ts
const postChatSurveyContext = await chatSDK.getPostChatSurveyContext();
```

### Get Persistent Chat History

It fetches paginated chat history from previous persistent chat conversations for authenticated users. Returns messages in chronological order along with a pagination token to fetch the next page.

> :warning: Requires **persistent chat** to be enabled and the user must be **authenticated**.

```ts
const optionalParams = {
    pageSize: 25, // Number of messages per page (optional)
    pageToken: '' // Token from a previous response to fetch the next page (optional, omit for first call)
};

const response = await chatSDK.getPersistentChatHistory(optionalParams);

// response.chatMessages: PersistentChatHistoryMessage[] — Array of chat messages
// response.nextPageToken: string | null — Token to pass in the next call; null means no more history
```

### Get Agent Availability

It gets information on whether a queue is available, and whether there are agents available in that queue, as well as queue position and average wait time. This call only supports authenticated chat.

```ts
const agentAvailability = await chatSDK.getAgentAvailability();
```

### Send Read Receipt

Logs a particular message (and all previous messages) as read by the user. Read indicators will appear for Contact Center Representatives and Admins in the Admin Center.

Authenticated chat sends the receipt through Messaging Runtime. Unauthenticated chat sends the receipt through ACS.

```ts
await chatSDK.sendReadReceipt(messageId: string);
```

### Get Unread Message Count

Returns `GetUnreadMessageCountResponse` data for an authenticated user. An active chat session is not required. When no active conversation exists, the SDK returns HTTP 200 with `{ unreadMessageCount: 0, mostRecentUnreadMessage: null, hasActiveConversation: false }`; hosts should show zero unread messages without treating this state as an error.

Older MRT builds omit `hasActiveConversation`. An absent value means that the service version does not report conversation state, not that no conversation exists.

```ts
const response = await chatSDK.getUnreadMessageCount();

// response.unreadMessageCount: number
// response.mostRecentUnreadMessage: object | null
// response.hasActiveConversation: boolean | undefined
```

The call is authenticated-only. Handle errors as follows:

| Error name | Cause | Host action |
| --- | --- | --- |
| `UninitializedChatSDK` | The SDK has not been initialized. | Call `initialize()` before requesting the count. |
| `UndefinedAuthToken` | No authenticated user token is set. | Authenticate the user and provide a token. |
| `AuthenticationFailure` | The service rejected the token with HTTP 401 or 403. | Refresh or reacquire the token, then retry when authentication succeeds. |
| `FeatureDisabled` | HTTP 404 with fault code `Unsupported`; unread counts are not available from this MRT response. | Hide the count for now and check again later, such as on the next page load. |
| `InvalidConversation` | HTTP 404 without the `Unsupported` fault code. No active conversation returns HTTP 200; an empty 404 can mean missing chat or authentication settings, or an unavailable endpoint. | Do not retry. Check the widget's chat and authentication settings, and check that the MRT endpoint is available. |
| `UnreadMessageCountRetrievalFailure` | Any other HTTP, timeout, or network failure. | Apply the host's network and retry policy; do not treat it as an authentication failure. |

Each `ChatSDKError` includes `httpResponseStatusCode` when the service returned an HTTP response. It is `undefined` when no response status is available.

## Common Scenarios

### Pre-Chat Survey

After `chatSDK.initialize()`, render the [configured survey](https://learn.microsoft.com/dynamics365/customer-service/administer/configure-pre-chat-survey) with `adaptivecards`. This browser example uses `<div id="pre-chat"></div>` and starts a new chat when the customer submits the card.

```ts
import { AdaptiveCard, SubmitAction } from "adaptivecards";

const host = document.getElementById("pre-chat");
const survey = await chatSDK.getPreChatSurvey();
if (!host || !survey) throw new Error("Missing survey or pre-chat container.");

const card = new AdaptiveCard();
card.parse(survey);
card.onExecuteAction = async action => {
    if (!(action instanceof SubmitAction) || !action.data) return;
    try {
        await chatSDK.startChat({ preChatResponse: action.data });
        host.replaceChildren();
    } catch {
        host.textContent = "Unable to start chat. Please try again later.";
    }
};
const element = card.render();
if (!element) throw new Error("Unable to render the pre-chat survey.");
host.replaceChildren(element);
```

Pass the complete `action.data` object, not the card definition or a JSON string. It contains answers keyed by input ID (for example, `Topic: "Support"`) and any submit metadata such as `Type` and `Survey`. Preserve the original keys and values; the `{ value, isDisplayable }` format is for `customContext`, not survey answers.

`startChat` sends `preChatResponse` even when you also specify `initContext: { locale: "fr-fr" }`. An explicit `initContext.preChatResponse` takes precedence, including `undefined` to omit the response. To check what the SDK sent, inspect `preChatResponse` in the new conversation or session initialization request body, not in redacted logs.

### Post-Chat Survey

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/configure-post-conversation-survey?tabs=customerserviceadmincenter> on how to set up post-conversation surveys

__NOTE : It should be called ONLY when the chat contains a post-survey as part of their configuration, otherwise it will throw an error.__

> ❗ `chatSDK.getPostChatSurveyContext()` needs to be called before `chatSDK.endChat()` is called.

```ts
// 1. Start chat
await chatSDK.startChat();

// 2. Save post chat survey context before ending chat
try {
    const context = await chatSDK.getPostChatSurveyContext();
    if (context.participantJoined) { // participantJoined will be true if an agent has joined the conversation, or a bot has joined the conversation and the bot survey flag has been turned on the admin side.
        // formsProLocale is the default language you have set on the CustomerVoice portal. You can override this url parameter with any locale that CustomerVoice supports.
        // If "&lang=" is not set on the url, the locale will be English.
        const link = context.participantType === "Bot" ? context.botSurveyInviteLink : context.surveyInviteLink;
        const locale = context.participantType === "Bot" ? context.botFormsProLocale : context.formsProLocale;
        const linkToSend = link + "&lang=" + locale;
        // This link is accessible and will redirect to the survey page. Use it as you see fit.
    }
} catch (ex) {
    // If the post chat should not be shown for any reason (e.g. post chat is not enabled), promise will be rejected.
}

// 3. End chat
await chatSDK.endChat();

// 4. Display Post Chat
```

### Reconnect to existing Chat

```ts
await chatSDK.startChat(); // Starts NEW chat

const liveChatContext = await chatSDK.getCurrentLiveChatContext(); // Gets chat context

cache.saveChatContext(liveChatContext); // Custom logic to save chat context to cache

...

// Page/component reloads, ALL previous states are GONE

...

const liveChatContext = cache.loadChatContext() // Custom logic to load chat context from cache

const optionalParams = {};
optionalParams.liveChatContext = liveChatContext;

await chatSDK.startChat(optionalParams); // Reconnects to EXISTING chat

...

const messages = await chatSDK.getMessages(); // Gets all messages from EXISTING chat
messages.reverse().forEach((message: any) => renderMessage(message)); // Logic to render all messages to UI
```

### Authenticated Chat

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/create-chat-auth-settings?tabs=customerserviceadmincenter#create-a-chat-authentication-setting-record> on how to set up an authenticated chat

```ts
const chatSDKConfig = {
    getAuthToken: async () => {
        const response = await fetch("http://contosohelp.com/token");
        if (response.ok) {
            return await response.text();
        }
        else {
            return null
        }
    }
}

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();

// from this point, this acts like a regular chat widget
```

### Persistent Chat

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/persistent-chat> on how to set up persistent chat

```ts
const chatSDKConfig = {
    persistentChat: {
        disable: false,
        tokenUpdateTime: 21600000
    },
    getAuthToken: async () => {
        const response = await fetch("http://contosohelp.com/token");
        if (response.ok) {
            return await response.text();
        }
        else {
            return null
        }
    }
}

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();

// from this point, this acts like a persistent chat
```

### Persistent Chat History

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/persistent-chat> on how to set up persistent chat

When persistent chat is enabled, you can retrieve the chat history from previous conversations using `getPersistentChatHistory()`. This method returns paginated results, allowing you to load history incrementally (e.g., as the user scrolls up).

> :warning: **Prerequisites:**
> - Persistent chat must be **enabled** in the admin portal (conversation mode set to Persistent Chat) and in the SDK config (`persistentChat.disable: false`)
> - The user must be **authenticated** (`getAuthToken` must be configured)
> - `chatSDK.initialize()` and `chatSDK.startChat()` must be called before fetching history
> - Chat history is available for up to **12 months**

#### Page Size

The `pageSize` parameter controls how many messages are returned per call.

| | Value |
| --- | --- |
| **Default** | `50` (used when `pageSize` is omitted) |
| **Minimum** | `1` |
| **Maximum** | `100` |

If `pageSize` is not provided, the backend defaults to **50**. Values outside the 1–100 range will be rejected with an error.

#### How Pagination Works

| Call | `pageToken` param | What happens |
| --- | --- | --- |
| **First call** | Omit or `undefined` | Fetches the most recent page of messages. The response includes `nextPageToken` if older messages exist. |
| **Subsequent calls** | Pass the `nextPageToken` from the previous response | Fetches the next (older) page. Again returns `nextPageToken` if more messages remain. |
| **Last page** | Pass the `nextPageToken` from the previous response | Returns the remaining messages. `nextPageToken` is `null`, indicating there are no more messages in the history. |

In short: keep passing the `nextPageToken` from each response into the next call until the backend returns `nextPageToken: null` — that signals the entire history has been retrieved.

#### Basic Usage

```ts
const chatSDKConfig = {
    persistentChat: {
        disable: false,
        tokenUpdateTime: 21600000
    },
    getAuthToken: async () => {
        const response = await fetch("http://contosohelp.com/token");
        if (response.ok) {
            return await response.text();
        }
        else {
            return null
        }
    }
}

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();

await chatSDK.startChat();

// Fetch the first page of chat history
const history = await chatSDK.getPersistentChatHistory({
    pageSize: 25
});

if (history) {
    // Render messages
    history.chatMessages.forEach((message) => {
        console.log(`[${message.createdDateTime}] ${message.content}`);
    });

    // Check if more history is available
    if (history.nextPageToken) {
        console.log("More history available");
    }
}
```

#### Pagination — Loading More History on Scroll Up

After the first call returns a `nextPageToken`, you can fetch older pages on demand — for example, each time the customer scrolls up in the chat window. The loop below shows fetching all remaining history, but in practice you would call `getPersistentChatHistory` once per scroll-up action, passing the `nextPageToken` from the previous response.

```ts
// After the first call (Basic Usage above), save the nextPageToken
let pageToken: string | undefined = history?.nextPageToken ?? undefined;

// Example: fetch the next page when the customer scrolls up
const loadMoreHistory = async () => {
    if (!pageToken) {
        console.log("No more history to load");
        return;
    }

    const response = await chatSDK.getPersistentChatHistory({
        pageSize: 25,
        pageToken
    });

    if (response && response.chatMessages.length > 0) {
        // Render the older messages in the chat UI
        response.chatMessages.forEach((message) => {
            console.log(`[${message.createdDateTime}] ${message.content}`);
        });

        // Update the token for the next scroll-up action
        pageToken = response.nextPageToken ?? undefined;
    }
};

// Bind to your scroll-up event (e.g., user reaches the top of the chat container)
chatContainer.addEventListener('scroll', () => {
    if (chatContainer.scrollTop === 0) {
        loadMoreHistory();
    }
});
```

Alternatively, to fetch all history at once in a loop:

```ts
let token: string | undefined = history?.nextPageToken ?? undefined;
let allMessages = [...(history?.chatMessages ?? [])];

while (token) {
    const response = await chatSDK.getPersistentChatHistory({
        pageSize: 25,
        pageToken: token
    });

    if (response && response.chatMessages.length > 0) {
        allMessages = [...allMessages, ...response.chatMessages];
        token = response.nextPageToken ?? undefined;
    } else {
        break;
    }
}

console.log(`Total messages retrieved: ${allMessages.length}`);
```

#### Response Shape

The response type is exported from the SDK and can be imported for TypeScript usage:

```ts
import { GetPersistentChatHistoryResponse } from '@microsoft/omnichannel-chat-sdk';
```

```ts
type GetPersistentChatHistoryResponse = {
    chatMessages: PersistentChatHistoryMessage[];
    nextPageToken: string | null; // null when no more pages
}

type PersistentChatHistoryMessage = {
    content: string;                  // Message text
    contentType: number;              // Content type identifier
    createdDateTime: string;          // ISO 8601 timestamp
    from: {
        application: {                // Sender application info
            displayName: string;      // e.g., agent name or bot name
            id: string;
        } | null;
    };
    id: string;                       // Unique message identifier
    attachments: unknown[];           // File attachments if any
    additionalData: {
        deliveryMode: string;         // Delivery channel
        ConversationId: string;       // Conversation the message belongs to
        tags: string;                 // Message tags
    };
}
```

#### Error Handling

```ts
try {
    const history = await chatSDK.getPersistentChatHistory({ pageSize: 25 });
    // Process messages...
} catch (error) {
    if (error.message === 'ChatSDKNotInitialized') {
        // SDK not initialized — call chatSDK.initialize() first
    }
    if (error.message === 'PersistentChatNotEnabled') {
        // Persistent chat is not enabled for this widget
    }
    if (error.message === 'AuthenticatedUserTokenNotFound') {
        // User is not authenticated — configure getAuthToken
    }
    if (error.message === 'PersistentChatConversationRetrievalFailure') {
        // Server error fetching history — retry or handle gracefully
    }
}
```

### Chat Reconnect with Authenticated User

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/configure-reconnect-chat?tabs=customerserviceadmincenter#enable-reconnection-to-a-previous-chat-session> on how to set up chat reconnect

```ts
const chatSDKConfig = {
    chatReconnect: {
        disable: false,
    },
    getAuthToken: async () => {
        const response = await fetch("http://contosohelp.com/token");
        if (response.ok) {
            return await response.text();
        }
        else {
            return null
        }
    }
}

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();

...

const chatReconnectContext = await chatSDK.getChatReconnectContext();

if (chatReconnectContext.reconnectId) {
    // Add UX with options to reconnect to previous existing chat or start new chat
}

// Reconnect chat option
const optionalParams = {};
optionalParams.reconnectId = chatReconnectContext.reconnectId;
chatSDK.startChat(optionalParams);

// Start new chat option
chatSDK.startChat();
```

### Chat Reconnect with Unauthenticated User

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/configure-reconnect-chat?tabs=customerserviceadmincenter#enable-reconnection-to-a-previous-chat-session> on how to set up chat reconnect

```ts
const chatSDKConfig = {
    chatReconnect: {
        disable: false,
    },
}

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();

....

const optionalParams: any = {};

// Retrieve reconnect id from the URL
const urlParams = new URLSearchParams(window.location.search);
const reconnectId = urlParams.get('oc.reconnectid');

const params = {
    reconnectId
};

// Validate reconnect id
const chatReconnectContext = await chatSDK.getChatReconnectContext(params);

// If the reconnect id is invalid or expired, redirect URL if there is any URL set in the configuration
if (chatReconnectContext.redirectURL) {
    window.location.replace(chatReconnectContext.redirectURL);
}

// Valid reconnect id, reconnect to previous chat
if (chatReconnectContext.reconnectId) {
    await chatSDK.startChat({
        reconnectId: chatReconnectContext.reconnectId
    });
} else {  // Reconnect id from URL is not valid, start new chat session
    await chatSDK.startChat();
}
```

### Operating Hours

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/create-operating-hours?tabs=customerserviceadmincenter> on how to set up operating hours

```ts
const chatConfig = await chatSDK.getLiveChatConfig();
const {LiveWSAndLiveChatEngJoin: liveWSAndLiveChatEngJoin} = liveChatConfig;
const {OutOfOperatingHours: outOfOperatingHours} = liveWSAndLiveChatEngJoin;

if (outOfOperatingHours === "True") {
    // Handles UX on Out of Operating Hours
} else {
    await chatSDK.startChat();
    // Renders Custom Chat Widget
}
```

### Best Practices for Chat Session Management: Handling Disconnections and Network Instability

> When users switch away from a browser tab or move an browser app to the background, it's important to check if the chat session is still active before allowing message sending when user resumes. This applies to both mobile and desktop environments, as sessions can expire or disconnect when not actively used

```ts
// 1. Register a listener for visbilitychange event
window.addEventListener("visibilitychange", async () => {
// 2. verify if the browser is in the foreground by checking the document.hidden property
    if (!document.hidden)  {
//3. Check conversation state by making a call to getConversationDetails
        const optionalParams = {
            liveChatContext: {}, // EXISTING chat context data
        };
        const conversationDetails = await chatSDK.getConversationDetails(optionalParams);
         if (conversationDetails?.state === "WrapUp" || conversationDetails?.state === "Closed") {
//4. Show disconnect notification to customer and disable the input box so that user cannot send a message            
         }
                   
    }
});



window.addEventListener('online', async () => {
  // Re-establish chat connection
   const optionalParams = {
        liveChatContext: {}, // EXISTING chat context data
    };
    const conversationDetails = await chatSDK.getConversationDetails(optionalParams);
    if (conversationDetails?.state === "WrapUp" || conversationDetails?.state === "Closed") {
          
    }
});

window.addEventListener('offline', () => {
  // Inform user of connectivity issues
});


```

### Using [BotFramework-WebChat](https://github.com/microsoft/BotFramework-WebChat)
>
> :warning: Currently supported on web only

Minimum Requirement Checklist

1. [ ] Initialize ChatSDK
1. [ ] Start new conversation
1. [ ] Create Chat Adapter
1. [ ] Create WebChat store with default middlewares
    1. [ ] Send Default Channel Message Tags using Store Middleware (See [here](/docs//DEVELOPMENT_GUIDE.md#send-default-channel-message-tags-using-store-middleware)) ❗ Required
1. [ ] Render WebChat

```ts
import OmnichannelChatSDK from '@microsoft/omnichannel-chat-sdk';
import ReactWebChat, {createStore} from 'botframework-webchat';

// 1. ChatSDK Initialization
const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig);
await chatSDK.initialize();

// 2. Start new conversation
await chatSDK.startChat();

// 3. Create chat adapter
const chatAdapter = await chatSDK.createChatAdapter();

// 4. Create WebChat store with middlewares
const store = createStore(
    {}, // initial state
    sendDefaultMessagingTagsMiddleware // ❗ Required
);

// 5. Render WebChat
<ReactWebChat
    store={store}
    userID="teamsvisitor"
    directLine={chatAdapter}
    sendTypingIndicator={true}
/>
```

### Escalation to Voice & Video
>
> :warning: Currently supported on web only

> See <https://docs.microsoft.com/en-us/dynamics365/customer-service/call-options-visual-engagement> on how to set up calling options

```ts
import OmnichannelChatSDK from '@microsoft/omnichannel-chat-sdk';

...

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();

let VoiceVideoCallingSDK;
try {
    VoiceVideoCallingSDK = await chatSDK.getVoiceVideoCalling();
    console.log("VoiceVideoCalling loaded");
} catch (e) {
    console.log(`Failed to load VoiceVideoCalling: ${e}`);

    if (e.message === 'UnsupportedPlatform') {
        // Voice Video Calling feature is not supported on this platform
    }

    if (e.message === 'FeatureDisabled') {
        // Voice Video Calling feature is disabled on admin side
    }
}

await chatSDK.startChat();

const chatToken: any = await chatSDK.getChatToken();

// Initialize only if VoiceVideoCallingSDK is defined
if (VoiceVideoCallingSDK) {
    try {
        await VoiceVideoCallingSDK.initialize({
            chatToken,
            selfVideoHTMLElementId: 'selfVideo', // HTML element id where video stream of the agent will be rendered
            remoteVideoHTMLElementId: 'remoteVideo', // HTML element id where video stream of the customer will be rendered
            OCClient: chatSDK.OCClient
        });
    } catch (e) {
        console.error("Failed to initialize VoiceVideoCalling!");
    }

    // Triggered when there's an incoming call
    VoiceVideoCallingSDK.onCallAdded(() => {
        ...
    });

    // Triggered when local video stream is available (e.g.: Local video added succesfully in selfVideoHTMLElement)
    VoiceVideoCallingSDK.onLocalVideoStreamAdded(() => {
        ...
    });

    // Triggered when local video stream is unavailable (e.g.: Customer turning off local video)
    VoiceVideoCallingSDK.onLocalVideoStreamRemoved(() => {
        ...
    });

    // Triggered when remote video stream is available (e.g.: Remote video added succesfully in remoteVideoHTMLElement)
    VoiceVideoCallingSDK.onRemoteVideoStreamAdded(() => {
        ...
    });

    // Triggered when remote video stream is unavailable (e.g.: Agent turning off remote video)
    VoiceVideoCallingSDK.onRemoteVideoStreamRemoved(() => {
        ...
    });

    // Triggered when current call has ended or disconnected regardless the party
    VoiceVideoCalling.onCallDisconnected(() => {
        ...
    });

    // Check if microphone is muted
    const isMicrophoneMuted = VoiceVideoCallingSDK.isMicrophoneMuted();

    // Check if remote video is available
    const isRemoteVideoEnabled = VoiceVideoCallingSDK.isRemoteVideoEnabled();

    // Check if local video is available
    const isLocalVideoEnabled = VoiceVideoCallingSDK.isLocalVideoEnabled();

    // Accepts incoming call
    const acceptCallConfig = {
        withVideo: true // Accept call with/without video stream
    };
    await VoiceVideoCallingSDK.acceptCall(acceptCallConfig);

    // Rejects incoming call
    await VoiceVideoCallingSDK.rejectCall();

    // Ends/Stops current call
    await VoiceVideoCallingSDK.stopCall();

    // Mute/Unmute current call
    await VoiceVideoCallingSDK.toggleMute()

    // Display/Hide local video of current call
    await VoiceVideoCallingSDK.toggleLocalVideo()

    // Clean up VoiceVideoCallingSDK (e.g.: Usually called when customer ends chat session)
    VoiceVideoCallingSDK.close();
}
```

## Feature Comparisons

### Web

| | Custom Control | WebChat Control |
| --- | --- | --- |
| **Features** | | |
| Chat Widget UI | Not provided | Basic chat client provided |
| Data Masking | Embedded | Requires `Data Masking Middleware` implementation |
| Send Typing indicator | Embedded | Requires `sendTypingIndicator` flag set to `true` |
| PreChat Survey | Requires Adaptive Cards renderer | Requires Adaptive Cards renderer|
| Display Attachments | Requires implementation | Basic interface provided & Customizable |
| Incoming messages handling | IC3 protocol message data | DirectLine activity data |

### React Native

| | Custom Control | Gifted Chat Control | WebChat Control |
| --- | --- | --- | --- |
| **Features** | | | Currently not supported |
| Chat Widget UI | Not provided | Basic chat client provided | X |
| Data Masking | Embedded | Embedded | X |
| Send Typing indicator | Embedded | Requires Implementation | X |
| PreChat Survey | Requires Adaptive Cards renderer | Requires Adaptive Cards renderer | X |
| Display Attachments | Requires implementation| Embedded | X |
| Incoming messages handling |IC3 protocol message data | IC3 protocol message data | X |

## Telemetry

Omnichannel Chat SDK collects telemetry by default to improve the feature’s capabilities, reliability, and performance over time by helping Microsoft understand usage patterns, plan new features, and troubleshoot and fix problem areas.

Some of the data being collected are the following:

| Field | Sample |
| --- | --- |
| Organization Id | `e00e67ee-a60e-4b49-b28c-9d279bf42547` |
| Organization Url | `org60082947.crm.oc.crmlivetie.com` |
| Widget Id | `1893e4ae-2859-4ac4-9cf5-97cffbb9c01b` |
| Browser Name | `Edge` |
| Os Name | `Windows` |
| Anonymized IP Address (last octet redacted) | `19.207.000.000` |

If your organization is concerned about the data collected by the Chat SDK, you have the option to turn off automatic data collection by adding a flag in the `ChatSDKConfig`.

```ts
const omnichannelConfig = {
    orgUrl: "",
    orgId: "",
    widgetId: ""
};

const chatSDKConfig = {
    telemetry: {
        disable: true // Disable telemetry
    }
};

const chatSDK = new OmnichannelChatSDK.OmnichannelChatSDK(omnichannelConfig, chatSDKConfig);
await chatSDK.initialize();
```

## Releasing

See [docs/RELEASING.md](docs/RELEASING.md) for development builds, official npm and GitHub releases, release notes, and hotfixes.

## Contributing

This project welcomes contributions and suggestions.  Most contributions require you to agree to a
Contributor License Agreement (CLA) declaring that you have the right to, and actually do, grant us
the rights to use your contribution. For details, visit <https://cla.opensource.microsoft.com>.

When you submit a pull request, a CLA bot will automatically determine whether you need to provide
a CLA and decorate the PR appropriately (e.g., status check, comment). Simply follow the instructions
provided by the bot. You will only need to do this once across all repos using our CLA.

This project has adopted the [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/).
For more information see the [Code of Conduct FAQ](https://opensource.microsoft.com/codeofconduct/faq/) or
contact [opencode@microsoft.com](mailto:opencode@microsoft.com) with any additional questions or comments.
