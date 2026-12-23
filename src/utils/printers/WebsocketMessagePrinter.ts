import { ChatMessageEditedEvent, ChatMessageReceivedEvent } from "@azure/communication-chat";

import { PrintableMessage } from "./types/PrintableMessageType";
import { SupportedAdaptiveCards } from "./interfaces/SupportedAdaptiveCards";
import { messageContentMetadata } from "../utilities";
import { parseMessageTags } from "../../core/messaging/MessageTags";

export class WebSocketMessagePrinter {

    static printify(event: ChatMessageReceivedEvent | ChatMessageEditedEvent): PrintableMessage {
        const result: PrintableMessage = {} as PrintableMessage;
        if (event) {
            result.id = event.id;
            result.tags = parseMessageTags(event.metadata?.tags) ?? [];
            result.bot = !result.tags.includes("public");
            result.card = Object.values(SupportedAdaptiveCards).some(type => event?.message?.includes(type));
            if (!result.card && event?.message) {
                result.content = messageContentMetadata(event?.message);
            }
            result.created = event.createdOn;
        }
        return result;
    }
}
