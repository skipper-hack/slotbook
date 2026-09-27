import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { createRequest, memberBookings } from "../src/lib/bookings";
import { db } from "../src/lib/database";
import { listMemberAlternatives, proposeAlternative, rebookingSource, respondToAlternative } from "../src/lib/rebooking";
import {
  createRecurringRequests, memberSeries, recurringAvailability, updateRecurringOccurrence, weeklyDates,
} from "../src/lib/recurring";
import { requestInterval, workspaceDate } from "../src/lib/schedule";

after(() => db.end());

async function fixture() {
  const identities = [randomUUID(), randomUUID(), randomUUID()];
  const rooms = ["original", "equivalent", "small"].map((type) => `test-${type}-${randomUUID()}`);
  const [admin, member, other] = identities;
  const [original, equivalent, small] = rooms;
  await db.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     SELECT id, 'Feature test', id || '@example.test', false, now(), now()
     FROM unnest($1::text[]) AS id`,
    [identities],
  );
  await db.query("INSERT INTO workspace_admins (user_id) VALUES ($1)", [admin]);
  await db.query(
    `INSERT INTO rooms (slug, name, description, floor, capacity, amenities)
     VALUES ($1, 'Original test room', '', '', 5, '{Display}'),
       ($2, 'Equivalent test room', '', '', 6, '{Display,Whiteboard}'),
       ($3, 'Small test room', '', '', 2, '{Display}')`,
    rooms,
  );
  let day = workspaceDate().add({ days: 2 });
  if (day.dayOfWeek > 5) day = day.add({ days: 8 - day.dayOfWeek });
  return {
    admin, member, other, original, equivalent, small, day,
    async close() {
      await db.query("DELETE FROM room_closures WHERE room_slug = ANY($1::text[])", [rooms]);
      await db.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [identities]);
      await db.query("DELETE FROM rooms WHERE slug = ANY($1::text[])", [rooms]);
    },
  };
}

test("an alternative rechecks occupancy and can be accepted only by the member who requested it", async () => {
  const { admin, member, other, original, equivalent, small, day, close } = await fixture();
  const interval = requestInterval(original, day, "10:00", 60)!;
  try {
    const id = await createRequest({ user: member, room: original, purpose: "Alternative integration test", ...interval });
    assert.ok(id);
    assert.equal(await proposeAlternative(id, other, equivalent, interval), "unavailable");
    assert.equal(await proposeAlternative(id, admin, small, interval), "unavailable");
    assert.equal(await proposeAlternative(id, admin, equivalent, interval), "proposed");
    const [offer] = await listMemberAlternatives(member);
    assert.equal(offer.room, "Equivalent test room");
    assert.equal(await respondToAlternative(offer.id, other, "accepted"), "unavailable");

    const lock = await db.query<{ id: string }>(
      `INSERT INTO room_closures (room_slug, starts_at, ends_at, reason, created_by)
       VALUES ($1, $2, $3, 'Maintenance', $4) RETURNING id`,
      [equivalent, interval.start, interval.end, admin],
    );
    assert.equal(await respondToAlternative(offer.id, member, "accepted"), "overlap");
    assert.equal((await listMemberAlternatives(member))[0].status, "proposed");
    assert.equal((await rebookingSource(id))?.room, "Original test room");

    await db.query("DELETE FROM room_closures WHERE id = $1", [lock.rows[0].id]);
    const accepted = await Promise.all([
      respondToAlternative(offer.id, member, "accepted"),
      respondToAlternative(offer.id, member, "accepted"),
    ]);
    assert.deepEqual(accepted.sort(), ["accepted", "unavailable"]);
    const [updated] = await memberBookings(member);
    assert.equal(updated.id, id);
    assert.equal(updated.status, "approved");
    assert.equal(updated.room, "Equivalent test room");
    const [history] = await listMemberAlternatives(member);
    assert.equal(history.originalRoom, "Original test room");
    assert.equal(history.status, "accepted");
  } finally {
    await close();
  }
});

test("recurring request creation leaves no partial series and edits only the chosen occurrence", async () => {
  const { admin, member, other, original, equivalent, day, close } = await fixture();
  const days = weeklyDates(day.toString(), 3);
  const intervals = days.map((date) => requestInterval(original, date, "11:00", 60)!);
  const blocked = intervals[1];
  try {
    const closure = await db.query<{ id: string }>(
      `INSERT INTO room_closures (room_slug, starts_at, ends_at, reason, created_by)
       VALUES ($1, $2, $3, 'Maintenance', $4) RETURNING id`,
      [original, blocked.start, blocked.end, admin],
    );
    assert.deepEqual(await recurringAvailability(member, original, intervals), ["available", "blocked", "available"]);
    assert.deepEqual(await createRecurringRequests(member, original, "Series integration test", intervals), { unavailable: [blocked] });
    assert.deepEqual(await memberSeries(member), []);

    await db.query("DELETE FROM room_closures WHERE id = $1", [closure.rows[0].id]);
    const result = await createRecurringRequests(member, original, "Series integration test", intervals);
    assert.ok("series" in result);
    const [[seriesId, initial]] = await memberSeries(member);
    assert.equal(seriesId, result.series);
    assert.equal(initial.length, 3);

    const change = requestInterval(equivalent, days[1], "13:00", 30)!;
    assert.equal(await updateRecurringOccurrence(initial[1].id, other, equivalent, change), false);
    assert.equal(await updateRecurringOccurrence(initial[1].id, member, equivalent, change), true);
    const [[, updated]] = await memberSeries(member);
    assert.deepEqual(updated.map(({ roomSlug, start }) => [roomSlug, start]), [
      [original, intervals[0].start], [equivalent, change.start], [original, intervals[2].start],
    ]);
  } finally {
    await close();
  }
});
