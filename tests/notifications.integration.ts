import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { db } from "../src/lib/database";
import { deliverDueNotifications } from "../src/lib/notifications";

after(() => db.end());

test("booking notifications are transactional, deduplicated and retry using the same message identifier", async () => {
  const client = await db.connect();
  const member = randomUUID();
  const room = `notification-room-${member}`;
  try {
    await client.query("BEGIN");
    await client.query("CREATE TEMP TABLE booking_notifications (LIKE public.booking_notifications INCLUDING ALL) ON COMMIT DROP");
    await client.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1, 'Outbox member', $2, false, now(), now())`,
      [member, `${member}@example.test`],
    );
    await client.query(
      `INSERT INTO rooms (slug, name, description, floor, capacity, amenities)
       VALUES ($1, 'Test room', '', '', 1, '{}')`,
      [room],
    );

    const { rows: [booking] } = await client.query<{ id: string }>(
      `INSERT INTO bookings (user_id, room_slug, purpose, starts_at, ends_at)
       VALUES ($1, $2, 'Booking for test', now() + interval '1 day', now() + interval '1 day 1 hour')
       RETURNING id`,
      [member, room],
    );
    await client.query(
      `INSERT INTO booking_alternatives (
         booking_id, room_slug, starts_at, ends_at, original_room_slug, original_starts_at, original_ends_at
       )
       SELECT id, room_slug, starts_at + interval '2 hours', ends_at + interval '2 hours',
         room_slug, starts_at, ends_at FROM bookings WHERE id = $1`,
      [booking.id],
    );
    await client.query(
      `UPDATE bookings SET status = 'approved', decided_at = now(),
       starts_at = starts_at + interval '2 hours', ends_at = ends_at + interval '2 hours' WHERE id = $1`,
      [booking.id],
    );
    await client.query("UPDATE bookings SET status = 'approved' WHERE id = $1", [booking.id]);
    await client.query(
      "UPDATE bookings SET status = 'cancelled', no_show_at = starts_at + interval '10 minutes' WHERE id = $1",
      [booking.id],
    );
    await client.query(
      "SELECT enqueue_booking_notification($1, 'waitlist-offered', 'Room available', 'Claim your offer', $2)",
      [member, `waitlist:${member}:offered`],
    );
    await client.query(
      "SELECT enqueue_booking_notification($1, 'waitlist-offered', 'Room available', 'Claim your offer', $2)",
      [member, `waitlist:${member}:offered`],
    );

    const { rows: notices } = await client.query<{
      kind: string;
      body: string;
      calendar: { sequence: number; status: string; start: string } | null;
    }>(
      "SELECT kind, body, calendar FROM booking_notifications WHERE user_id = $1 ORDER BY kind",
      [member],
    );
    assert.deepEqual(notices.map(({ kind }) => kind), [
      "alternative-proposed", "approved", "cancelled", "requested", "waitlist-offered",
    ]);
    const [, approved, cancelled] = notices;
    assert.equal(approved.calendar?.status, "CONFIRMED");
    assert.equal(cancelled.calendar?.status, "CANCELLED");
    assert.ok(cancelled.calendar!.sequence > approved.calendar!.sequence);
    assert.ok(cancelled.body.includes("nobody checked in"));
    const { rows: [selected] } = await client.query<{ start: Date }>(
      "SELECT starts_at AS start FROM booking_alternatives WHERE booking_id = $1",
      [booking.id],
    );
    assert.equal(new Date(approved.calendar!.start).getTime(), selected.start.getTime());

    assert.deepEqual(await deliverDueNotifications(client, null), {
      mode: "preview", sent: 0, retried: 0, failed: 0,
    });
    let notificationId = "";
    const first = await deliverDueNotifications(client, async ({ id, kind }) => {
      if (kind === "requested") {
        notificationId = id;
        return { sent: false, retry: true, reason: "Simulated timeout" };
      }
      return { sent: true, providerId: `test-${id}` };
    });
    assert.equal(first.sent, 4);
    assert.equal(first.retried, 1);
    assert.ok(notificationId);

    await client.query(
      "UPDATE booking_notifications SET next_attempt_at = now() - interval '1 second' WHERE id = $1",
      [notificationId],
    );
    const second = await deliverDueNotifications(client, async ({ id }) => {
      assert.equal(id, notificationId);
      return { sent: true, providerId: `test-${id}` };
    });
    assert.equal(second.sent, 1);
    const { rows: [retried] } = await client.query<{ attempts: number; sent: boolean }>(
      "SELECT attempts, sent_at IS NOT NULL AS sent FROM booking_notifications WHERE id = $1",
      [notificationId],
    );
    assert.deepEqual(retried, { attempts: 2, sent: true });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
