import ACSParticipantDisplayName from "../core/messaging/ACSParticipantDisplayName";
import LiveChatVersion from "../core/LiveChatVersion";
import MessageType from "@microsoft/omnichannel-ic3core/lib/model/MessageType";
import { Role } from "../core/messaging/OmnichannelMessage";
import { customerMessageTag, parseMessageTags } from "../core/messaging/MessageTags";
import { uuidv4 } from "@microsoft/ocsdk";

interface MessageRoleSource {
    liveChatVersion?: LiveChatVersion;
    messageType?: MessageType;
    role?: string;
    properties?: Record<string, unknown>;
    tags?: string[] | string;
    sender?: { id?: string; displayName?: string };
}

const roleTags = ({ liveChatVersion, messageType, properties, tags }: MessageRoleSource): string[] | undefined => {
    const direct = parseMessageTags(tags);
    // Converted ACS messages already carry the normalized metadata. IC3 may supply either field.
    if (liveChatVersion === LiveChatVersion.V2 && direct?.length) return direct;
    if (messageType !== MessageType.UserMessage || properties?.tags === undefined) return direct;
    const propertyTags = parseMessageTags(properties.tags);
    if (!direct?.length) return propertyTags;
    return propertyTags ? direct.concat(propertyTags) : direct;
};

export const isSystemMessage = (message: any): boolean => roleTags(message)?.includes("system") ?? false; // eslint-disable-line @typescript-eslint/no-explicit-any

const hasCustomerIdentity = ({ role, sender }: MessageRoleSource, tags: string[] | undefined, customerId?: string): boolean =>
    role === Role.User || sender?.displayName === ACSParticipantDisplayName.Customer ||
    (typeof sender?.id === "string" && (sender.id.includes("contacts/8:") || (Boolean(customerId) && sender.id === customerId))) ||
    tags?.includes(customerMessageTag) === true;

export const isCustomerMessage = (message: any): boolean => hasCustomerIdentity(message, roleTags(message)); // eslint-disable-line @typescript-eslint/no-explicit-any

export const getMessageRole = (message: MessageRoleSource, customerId?: string): Role => {
    const tags = roleTags(message);
    if (hasCustomerIdentity(message, tags, customerId)) return Role.User;
    if (tags?.includes("system")) return Role.System;
    if (tags?.includes("public")) return Role.Agent;
    // ACS also creates an empty tag list for history with no sender name or role evidence.
    if (message.liveChatVersion === LiveChatVersion.V2 && !message.sender?.displayName) return Role.Unknown;
    if (message.messageType === MessageType.UserMessage && message.tags?.length === 0 && tags?.length === 0) {
        return Role.Bot;
    }
    return Role.Unknown;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const isClientIdNotFoundErrorMessage = (e: any): boolean => {
    return e?.response?.status === 401
        && e?.response?.headers?.message === "UserId not found";
}

export const isNotEmpty = (value: string | null) : boolean => {
    return value !== null && value !== undefined && value.trim() !== '';
}

export const getRuntimeId = (externalRuntimeId : string | null ): string => {
    if (externalRuntimeId !== null && isNotEmpty(externalRuntimeId)) {
        return externalRuntimeId;
    }
    return uuidv4();
}

export const isJsonObject = (input: string) => {
    try {
        JSON.parse(input);
        return true;
    } catch {
        return false;
    }
}

export const messageContentMetadata = (message: string): string => {
    if (!message || message.length === 0) {
        // If the message is empty or null, return '0'
        return '0';
    }
    const first = message?.charAt(0);
    const last = message?.charAt(message?.length - 1);
    const size = message?.length;
    return `${first}${size}${last}`;
}

