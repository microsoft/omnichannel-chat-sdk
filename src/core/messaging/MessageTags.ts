export const channelIdTag = 'ChannelId-lcw'; // Tag for PVA bot to return proper response for live chat channel
export const customerMessageTag = 'FromCustomer'; // Tag to support transcript analytics feature
export const defaultMessageTags = [channelIdTag, customerMessageTag];

// Undefined means malformed metadata, not the empty tag list used for bot messages.
export const parseMessageTags = (raw: unknown): string[] | undefined => {
    if (raw === undefined || raw === "") return [];
    let values = raw;
    if (typeof raw === "string") {
        if (raw.trim().startsWith("[")) {
            try {
                values = JSON.parse(raw);
            } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
                return undefined;
            }
        } else {
            values = raw.split(",");
        }
    }
    if (!Array.isArray(values)) return undefined;
    const tags = values.filter((tag): tag is string => typeof tag === "string")
        .map(tag => tag.trim().replace(/^"|"$/g, "").trim())
        .filter(Boolean);
    return values.length > 0 && tags.length === 0 ? undefined : tags;
};

