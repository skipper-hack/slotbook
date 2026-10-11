import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { checkInBooking, checkOutBooking, memberAttendance } from "../src/lib/attendance";
import { runAttendanceJobs } from "../src/lib/attendance-worker";
import { db } from "../src/lib/database";
import { acceptWaitlistOffer, joinWaitlist, memberWaitlist } from "../src/lib/waitlist";

after(() => db.end());

const minute = 60 * 1000;

async function withRoom(run: (fixture: { room: string; owner: string; first: string; second: string }) => Promise<void>) {
  const room = `test-${randomUUID()}`;
  const users = [randomUUID(), randomUUID(), randomUUID()];
  const [owner, first, second] = users;

  try {
    await db.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       SELECT id, 'Attendance fixture', id || '@example.test', false, now(), now()
       FROM unnest($1::text[]) AS id`,
      [users],
    );
    await db.query(
      "INSERT INTO rooms (slug, name, description, floor, capacity, amenities) VALUES ($1, 'Test room', '', '', 1, '{}')",
      [room],
    );
    await run({ room, owner, first, second });
  } finally {
    await db.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [users]);
    await db.query("DELETE FROM rooms WHERE slug = $1", [room]);
  }
}

async function approve(user: string, room: string, start: Date, end: Date) {
  const result = await db.query<{ id: string }>(
    `INSERT INTO bookings (user_id, room_slug, starts_at, ends_at, purpose, status)
     VALUES ($1, $2, $3, $4, 'Test booking', 'approved') RETURNING id`,
    [user, room, start, end],
  );
  return result.rows[0].id;
}

test("attendance is restricted to the booking owner and recorded in the audit trail", async () => {
  await withRoom(async ({ room, owner, first }) => {
    const start = new Date(Date.now() - 3 * minute);
    const end = new Date(start.getTime() + 60 * minute);
    const id = await approve(owner, room, start, end);

    assert.equal(await checkInBooking(id, first), false);
    assert.equal(await checkInBooking(id, owner), true);
    assert.equal(await checkInBooking(id, owner), false);
    assert.equal(await checkOutBooking(id, first), false);
    assert.equal(await checkOutBooking(id, owner), true);
    assert.equal(await checkOutBooking(id, owner), false);
    assert.equal((await runAttendanceJobs(room)).released, 0);

    const [attendance] = await memberAttendance(owner);
    assert.ok(attendance.checkedInAt && attendance.checkedOutAt);
    assert.equal(attendance.noShowAt, null);
    const audit = await db.query<{ event: string }>(
      "SELECT event FROM booking_activity WHERE booking_id = $1 ORDER BY id", [id],
    );
    assert.deepEqual(audit.rows.slice(-2).map(({ event }) => event), ["checked in", "checked out"]);
  });
});

test("a missed check-in releases the room and offers the remaining half-hour slot", async () => {
  await withRoom(async ({ room, owner, first }) => {
    const upcoming = (Math.floor(Date.now() / (30 * minute)) + 1) * 30 * minute;
    const start = new Date(upcoming - 60 * minute);
    const end = new Date(upcoming + 30 * minute);
    const id = await approve(owner, room, start, end);
    await db.query(
      `INSERT INTO booking_waitlist (user_id, room_slug, starts_at, ends_at, purpose, created_at)
       VALUES ($1, $2, $3, $4, 'Use the remaining time', $3::timestamptz - interval '1 day')`,
      [first, room, start, end],
    );

    assert.equal(await checkInBooking(id, owner), false);
    const job = await runAttendanceJobs(room);
    assert.equal(job.released, 1);
    assert.equal(job.offered, 1);

    const [missed] = await memberAttendance(owner);
    assert.ok(missed.noShowAt);
    const [offer] = await memberWaitlist(first);
    assert.equal(offer.offerStart?.getTime(), upcoming);
    assert.equal(offer.offerEnd?.getTime(), end.getTime());
    assert.equal(offer.status, "offered");
    assert.equal(await acceptWaitlistOffer(offer.id, first), "booked");
    const occupancy = await db.query<{ booking_id: string }>(
      "SELECT booking_id FROM room_occupancy WHERE room_slug = $1", [room],
    );
    assert.equal(occupancy.rows.length, 1);
    assert.notEqual(occupancy.rows[0].booking_id, id);
  });
});

test("waitlist is offered in order, advances after expiration, and reserves once", async () => {
  await withRoom(async ({ room, owner, first, second }) => {
    const grid = 30 * minute;
    const start = new Date(Math.ceil(Date.now() / grid) * grid + 5 * grid);
    const end = new Date(start.getTime() + 60 * minute);
    const request = { room, purpose: "Use the room", start, end };

    assert.equal(await joinWaitlist({ ...request, user: first }), undefined);
    const blocked = await approve(owner, room, start, end);
    const oldest = await joinWaitlist({ ...request, user: first });
    assert.ok(oldest);
    assert.equal(await joinWaitlist({ ...request, user: first }), undefined);
    const next = await joinWaitlist({ ...request, user: second });
    assert.ok(next);
    assert.equal((await runAttendanceJobs(room)).offered, 0);

    await db.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [blocked]);
    const jobs = await Promise.all([runAttendanceJobs(room), runAttendanceJobs(room)]);
    assert.equal(jobs.reduce((sum, job) => sum + job.offered, 0), 1);
    assert.equal((await memberWaitlist(first))[0].status, "offered");
    assert.equal((await memberWaitlist(second))[0].status, "waiting");
    assert.equal(await acceptWaitlistOffer(oldest, second), "unavailable");

    await db.query(
      `UPDATE booking_waitlist
       SET offered_at = now() - interval '15 minutes', offer_expires_at = now() - interval '5 minutes'
       WHERE id = $1`,
      [oldest],
    );
    const job = await runAttendanceJobs(room);
    assert.equal(job.expired, 1);
    assert.equal(job.offered, 1);
    assert.equal((await memberWaitlist(first))[0].status, "expired");
    const accepted = await Promise.all([
      acceptWaitlistOffer(next, second),
      acceptWaitlistOffer(next, second),
    ]);
    assert.deepEqual(accepted.sort(), ["booked", "unavailable"]);

    const deliveries = await db.query<{ id: string }>(
      "SELECT id FROM booking_notifications WHERE kind = 'waitlist-offered' AND user_id = ANY($1::text[])",
      [[first, second]],
    );
    assert.equal(deliveries.rows.length, 2);
    const activity = await db.query(
      `SELECT 1 FROM booking_activity a JOIN booking_waitlist w ON a.booking_id = w.booking_id
       WHERE w.id = $1 AND a.event = 'waitlist accepted' AND a.actor_id = $2`,
      [next, second],
    );
    assert.equal(activity.rowCount, 1);
  });
});

test("accepting an offer rechecks calendar occupancy after a room is closed", async () => {
  await withRoom(async ({ room, owner, first }) => {
    const grid = 30 * minute;
    const start = new Date(Math.ceil(Date.now() / grid) * grid + 3 * grid);
    const end = new Date(start.getTime() + 60 * minute);
    const original = await approve(owner, room, start, end);
    const offer = await joinWaitlist({ user: first, room, start, end, purpose: "Wait for the room" });
    assert.ok(offer);
    await db.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [original]);
    await runAttendanceJobs(room);

    const closed = await db.query<{ id: string }>(
      "INSERT INTO room_closures (room_slug, starts_at, ends_at, reason) VALUES ($1, $2, $3, 'Maintenance') RETURNING id",
      [room, start, end],
    );
    assert.equal(await acceptWaitlistOffer(offer, first), "overlap");
    assert.equal((await memberWaitlist(first))[0].status, "offered");
    await db.query("UPDATE room_closures SET released_at = now() WHERE id = $1", [closed.rows[0].id]);
    assert.equal(await acceptWaitlistOffer(offer, first), "booked");
  });
});
