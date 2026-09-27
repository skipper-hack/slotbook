import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { createTestPool } from "./database";

const db = createTestPool();

async function register(context: BrowserContext, origin: string, email: string) {
  const response = await context.request.post("/api/auth/sign-up/email", {
    headers: { origin },
    data: { name: "Calendar test member", email, password: "calendar-test-passphrase" },
  });
  await expect(response).toBeOK();
}

test.afterAll(() => db.end());

test("only the booking owner can download an iCalendar invitation", async ({ browser, baseURL }) => {
  const marker = randomUUID();
  const emails = [`calendar-owner-${marker}@example.com`, `calendar-guest-${marker}@example.com`];
  const room = `calendar-room-${marker}`;
  const origin = baseURL ?? "http://localhost:3000";
  const owner = await browser.newContext({ baseURL: origin });
  const guest = await browser.newContext({ baseURL: origin });
  const anonymous = await browser.newContext({ baseURL: origin });

  try {
    await Promise.all([
      register(owner, origin, emails[0]),
      register(guest, origin, emails[1]),
      db.query(
        `INSERT INTO rooms (slug, name, description, floor, capacity, amenities)
         VALUES ($1, 'Calendar Room', '', '', 1, '{}')`,
        [room],
      ),
    ]);

    const { rows: [booking] } = await db.query<{ id: string }>(
      `INSERT INTO bookings (user_id, room_slug, purpose, starts_at, ends_at, status, decided_at)
       SELECT id, $2, 'Calendar access test', now() + interval '1 day',
         now() + interval '1 day 1 hour', 'approved', now()
       FROM "user" WHERE email = $1 RETURNING id`,
      [emails[0], room],
    );
    const path = `/bookings/${booking.id}/calendar`;

    const [download, other, signedOut] = await Promise.all([
      owner.request.get(path),
      guest.request.get(path),
      anonymous.request.get(path),
    ]);
    await expect(download).toBeOK();
    expect(download.headers()["content-type"]).toContain("text/calendar");
    expect(download.headers()["cache-control"]).toContain("no-store");
    expect(await download.text()).toContain(`UID:booking-${booking.id}@slotbook.local`);
    expect(other.status()).toBe(404);
    expect(signedOut.status()).toBe(401);

    const inbox = await owner.newPage();
    await inbox.goto("/bookings/notifications");
    await expect(inbox.getByRole("link", { name: "Calendar file" })).toHaveAttribute("href", path);

    const guestInbox = await guest.newPage();
    await guestInbox.goto("/bookings/notifications");
    await expect(guestInbox.getByText("No booking updates yet.")).toBeVisible();
  } finally {
    await Promise.all([owner.close(), guest.close(), anonymous.close()]);
    await db.query('DELETE FROM "user" WHERE email = ANY($1::text[])', [emails]);
    await db.query("DELETE FROM rooms WHERE slug = $1", [room]);
  }
});
