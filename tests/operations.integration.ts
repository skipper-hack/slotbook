import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { approvedIntervals, createRequest, decideRequest } from "../src/lib/bookings";
import { db } from "../src/lib/database";
import { closeRoom, reopenRoom, workspaceActivity } from "../src/lib/operations";
import { workspaceDate } from "../src/lib/schedule";
import { roomUtilization } from "../src/lib/utilization";
import { workspace } from "../src/lib/workspace";

after(() => db.end());

async function withRoom(run: (room: string, member: string, admin: string) => Promise<void>) {
  const room = `operations-${randomUUID()}`;
  const member = randomUUID();
  const admin = randomUUID();
  const people = [member, admin];

  try {
    await db.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       SELECT id, 'Operations fixture', id || '@example.test', false, now(), now()
       FROM unnest($1::text[]) AS id`,
      [people],
    );
    await db.query("INSERT INTO workspace_admins (user_id) VALUES ($1)", [admin]);
    await db.query(
      "INSERT INTO rooms (slug, name, description, floor, capacity, amenities) VALUES ($1, 'Operations room', '', '', 4, '{}')",
      [room],
    );
    await run(room, member, admin);
  } finally {
    await db.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [people]);
    await db.query("DELETE FROM room_closures WHERE room_slug = $1", [room]);
    await db.query("DELETE FROM rooms WHERE slug = $1", [room]);
  }
}

test("a closure and an approval cannot concurrently occupy the same room", async () => {
  await withRoom(async (room, member, admin) => {
    const start = new Date(Date.now() + 25 * 60 * 60_000);
    const end = new Date(start.getTime() + 60 * 60_000);
    const booking = await createRequest({ user: member, room, purpose: "Planning", start, end });
    assert.ok(booking);
    assert.equal(await closeRoom({ room, start, end, reason: "Maintenance", admin: member }), "unavailable");

    const [closed, approved] = await Promise.all([
      closeRoom({ room, start, end, reason: "Maintenance", admin }),
      decideRequest(booking, admin, "approved"),
    ]);
    assert.ok(
      (closed === "closed" && approved === "overlap") ||
      (closed === "overlap" && approved === "updated"),
    );
    assert.equal((await approvedIntervals(room, { start, end })).length, 1);

    if (closed === "closed") {
      const blocks = await db.query<{ id: string }>("SELECT id FROM room_closures WHERE room_slug = $1", [room]);
      assert.equal(await reopenRoom(blocks.rows[0].id, member), false);
      assert.equal(await reopenRoom(blocks.rows[0].id, admin), true);
      assert.equal(await decideRequest(booking, admin, "approved"), "updated");
      assert.ok((await workspaceActivity()).some(({ label, event }) => label === "Maintenance" && event === "room reopened"));
    }
  });
});

test("utilization excludes closures and distinguishes reserved time, observed use and no-shows", async () => {
  await withRoom(async (room, member, admin) => {
    const recent = workspaceDate().subtract({ days: 6 });
    const day = recent.dayOfWeek > 5 ? recent.subtract({ days: recent.dayOfWeek - 5 }) : recent;
    const time = (plainTime: string) => new Date(day.toZonedDateTime({ timeZone: workspace.timeZone, plainTime }).epochMilliseconds);

    await db.query(
      `INSERT INTO bookings (user_id, room_slug, purpose, starts_at, ends_at, status, checked_in_at, checked_out_at, no_show_at)
       VALUES ($1, $2, 'Used', $3, $4, 'approved', $5, $6, NULL),
              ($1, $2, 'Released', $7, $8, 'cancelled', NULL, NULL, $9)`,
      [member, room, time("09:00"), time("10:00"), time("09:05"), time("09:50"), time("10:00"), time("11:00"), time("10:15")],
    );
    await db.query(
      "INSERT INTO room_closures (room_slug, starts_at, ends_at, reason, created_by) VALUES ($1, $2, $3, 'Maintenance', $4)",
      [room, time("12:00"), time("13:30"), admin],
    );
    const metrics = (await roomUtilization(day.toString(), day.add({ days: 1 }).toString()))
      .find(({ slug }) => slug === room);
    assert.deepEqual(metrics, {
      slug: room, name: "Operations room", bookableMinutes: 450,
      reservedMinutes: 75, usedMinutes: 45, checkIns: 1, noShows: 1,
    });
  });
});
