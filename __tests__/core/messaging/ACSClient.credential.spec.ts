import { AzureCommunicationTokenCredential } from "@azure/communication-common";
import ACSClient from "../../../src/core/messaging/ACSClient";

describe("ACSClient credential initialization", () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it("initializes with an undecodable token using the real ACS credential", async () => {
        const client = new ACSClient();

        await client.initialize({
            token: "malformed-token",
            environmentUrl: "https://example.invalid"
        });

        expect(Reflect.get(client, "tokenCredential")).toBeInstanceOf(AzureCommunicationTokenCredential);
        expect(client.getChatClient()).not.toBeNull();
    });
});
