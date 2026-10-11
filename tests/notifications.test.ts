import assert from "node:assert/strict";
import { test } from "node:test";
import { createResendTransport } from "../src/lib/notifications";

test("provider retries keep the idempotency key and payload without surfacing provider diagnostics", async () => {
  const request = [] as RequestInit[];
  const diagnostic = "provider trace containing private recipient details";
  const send = createResendTransport(
    { key: "test-key", from: "workspace@example.test", baseUrl: "https://slotbook.example.test" },
    async (url, init) => {
      assert.equal(url, "https://api.resend.com/emails");
      assert.ok(init);
      request.push(init);
      return request.length === 1
        ? Response.json({ message: diagnostic }, { status: 503 })
        : Response.json({ id: "provider-test-id" });
    },
  );

  const message = {
    id: "f131726e-0e22-4b2f-a476-0cfb240d391e",
    recipient: "recipient@example.test",
    kind: "approved",
    subject: "Booking approved",
    body: "Your room is reserved.",
    calendar: null,
  };
  const failed = await send(message);
  const successful = await send(message);

  assert.deepEqual(failed, { sent: false, retry: true, reason: "Provider returned HTTP 503" });
  assert.equal(JSON.stringify(failed).includes(diagnostic), false);
  assert.deepEqual(successful, { sent: true, providerId: "provider-test-id" });
  assert.equal(new Headers(request[0].headers).get("Idempotency-Key"), `slotbook-notification/${message.id}`);
  assert.deepEqual(request[0].headers, request[1].headers);
  assert.equal(request[0].body, request[1].body);
});
