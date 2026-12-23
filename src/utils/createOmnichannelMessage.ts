import { ChatMessageEditedEvent, ChatMessageReceivedEvent } from '@azure/communication-signaling';
import OmnichannelMessage, { IFileMetadata, IPerson, MessageType, PersonType, ResourceType } from "../core/messaging/OmnichannelMessage";

import { ChatMessage } from "@azure/communication-chat";
import IRawMessage from "@microsoft/omnichannel-ic3core/lib/model/IRawMessage";
import LiveChatVersion from '../core/LiveChatVersion';
import { getMessageRole } from './utilities';
import { isMessageEdited, retainMessageVersion } from './messageUpdates';
import { parseMessageTags } from '../core/messaging/MessageTags';

interface CreateOmnichannelMessageOptionalParams {
    liveChatVersion: LiveChatVersion;
    customerId?: string;
    debug?: boolean;
}

const createOmnichannelMessage = (message: IRawMessage | ChatMessageReceivedEvent | ChatMessageEditedEvent | ChatMessage, optionalParams: CreateOmnichannelMessageOptionalParams): OmnichannelMessage => {
    let omnichannelMessage = {} as OmnichannelMessage;
    omnichannelMessage.liveChatVersion = optionalParams.liveChatVersion || LiveChatVersion.V1;

    optionalParams.debug && console.log(message);

    if (optionalParams.liveChatVersion === LiveChatVersion.V2) {
        const { id, content, metadata, sender, senderDisplayName, createdOn, editedOn } = message as any;  // eslint-disable-line  @typescript-eslint/no-explicit-any

        omnichannelMessage.id = id;
        omnichannelMessage.messageid = undefined;
        omnichannelMessage.clientmessageid = undefined;
        omnichannelMessage.deliveryMode = undefined; // Backward compatibility
        omnichannelMessage.properties = {}; // Backward compatibility

        // Propagate the ACS message type so receivers (LiveChatWidget,
        // chat-widget) can honor html-typed agent messages (e.g. from the
        // D365 Edge agent desktop) instead of rendering the HTML body as
        // plain text. We read via a narrow cast to avoid widening the
        // existing `as any` above.
        //
        // The two V2 sources use different spellings for the same idea:
        //   - WebSocket signaling event (ChatMessageReceivedEvent /
        //     ChatMessageEditedEvent) — 'Text' / 'RichText/Html'
        //   - REST rehydrate (ChatMessage from ChatThreadClient.listMessages)
        //     — 'text' / 'html'
        // Normalize to lowercase 'text' / 'html' so consumers see a single
        // contract regardless of which path delivered the message.
        const incomingType = (message as { type?: string }).type;
        omnichannelMessage.contentType =
            typeof incomingType === 'string'
                ? (incomingType.toLowerCase() === 'richtext/html' ? 'html' : incomingType.toLowerCase())
                : '';

        omnichannelMessage.content = '';
        omnichannelMessage.tags = parseMessageTags(metadata?.tags);
        omnichannelMessage.properties.tags = typeof metadata?.tags === "string" && metadata.tags
            ? metadata.tags : omnichannelMessage.tags ?? [];
        omnichannelMessage.timestamp = editedOn ?? createdOn;
        if (isMessageEdited(message)) {
            omnichannelMessage.resourceType = ResourceType.MessageUpdate;
        }
        omnichannelMessage.messageType = MessageType.UserMessage; // Backward compatibility
        // `sender` can be null/undefined for system messages or certain ACS
        // event types. Use optional chaining so message transformation does not
        // throw a null reference exception and silently drop customer callbacks.
        // Surface a debug log (gated on the same `debug` flag used above) so
        // unexpected upstream null-sender cases remain observable.
        if (!sender) {
            optionalParams.debug && console.warn(`createOmnichannelMessage: message ${id} has no sender; sender.id will be undefined`);
        }
        omnichannelMessage.sender = {
            id: sender?.communicationUserId,
            displayName: senderDisplayName,
            type: PersonType.Bot
        } as IPerson;

        if (content) {
            if (typeof (content) === 'string') {
                omnichannelMessage.content = content;
            } else if (typeof (content) === 'object' && typeof (content?.message) === 'string') { // ChatMessage coming from ChatThreadClient.listMessages() API
                omnichannelMessage.content = content.message;
            }
        } else {
            if ((message as ChatMessageReceivedEvent).message) { // ChatMessageReceivedEvent coming from WS
                omnichannelMessage.content = (message as ChatMessageReceivedEvent).message;
            }
        }

        // extract the additional data from citations references
        if (metadata && metadata["pva:gpt-feedback"]){
            omnichannelMessage.citations = {
                "text" : metadata?.Text,
                "pva:gpt-feedback" : metadata["pva:gpt-feedback"],
                "feedbackLoop" : metadata?.feedbackLoop,
                "deliveryMode" : metadata?.deliveryMode
            };
        }

        if (metadata && metadata.amsMetadata && metadata.amsReferences || metadata?.amsreferences) {
            try {
                const data = JSON.parse(metadata.amsMetadata);

                // "amsreferences" takes precedence
                const references = JSON.parse(metadata.amsreferences || metadata?.amsReferences);
                const { fileName, contentType } = data[0];

                // fileMetadata should be defined only when there's an attachment
                omnichannelMessage.fileMetadata = {} as IFileMetadata; // Backward compatibility
                omnichannelMessage.fileMetadata.fileSharingProtocolType = 0;
                omnichannelMessage.fileMetadata.id = references[0];
                omnichannelMessage.fileMetadata.name = fileName;
                omnichannelMessage.fileMetadata.size = 0;
                omnichannelMessage.fileMetadata.type = contentType;
                omnichannelMessage.fileMetadata.url = '';
            } catch {
                // Suppress errors to keep chat flowing
            }
        }

        // OriginalMessageId is used to track the original message id from the source messaging channel before bridging and any retries
        if (metadata && metadata.OriginalMessageId) {
            omnichannelMessage.properties.originalMessageId = metadata.OriginalMessageId;
        } else {
            omnichannelMessage.properties.originalMessageId = id;
        }

        // Handle custom event metadata
        if (metadata && metadata.customEvent && metadata.customEventName && metadata.customEventValue) {
            omnichannelMessage.customEvent = {
                isCustomEvent: Boolean(metadata.customEvent),
                customEventName: metadata.customEventName,
                customEventValue: metadata.customEventValue
            };
        }

        retainMessageVersion(omnichannelMessage, message);
    } else {
        omnichannelMessage = { ...message } as OmnichannelMessage;
    }

    omnichannelMessage.role ??= getMessageRole(omnichannelMessage, optionalParams.customerId);
    // Keep the public V2 array contract after distinguishing malformed tags from an empty list.
    if (optionalParams.liveChatVersion === LiveChatVersion.V2) {
        omnichannelMessage.tags ??= [];
    }
    return omnichannelMessage;
}

export default createOmnichannelMessage;