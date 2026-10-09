import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { approvedIntervals, cancelRequest, createRequest, decideRequest, memberBookings, recentDecisions, reviewQueue } from "../src/lib/bookings";
import { db } from "../src/lib/database";

after(() => db.end());

test("PostgreSQL serializes overlapping approvals and preserves member authorization", async () => {
  const room = `test-${randomUUID()}`;
  const admin = randomUUID();
  const first = randomUUID();
  const second = randomUUID();
  const ids = [admin, first, second];
  const start = new Date(Date.now() + 24 * 60 * 60 * 1_000);
  const end = new Date(start.getTime() + 60 * 60 * 1_000);
  const overlap = new Date(start.getTime() + 30 * 60 * 1_000);
  const request = { room, purpose: "Integration test", start, end };

  try {
    await db.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       SELECT id, 'Test', id || '@example.test', false, now(), now()
       FROM unnest($1::text[]) AS id`,
      [ids],
    );
    await db.query("INSERT INTO workspace_admins (user_id) VALUES ($1)", [admin]);
    await db.query(
      "INSERT INTO rooms (slug, name, description, floor, capacity, amenities) VALUES ($1, 'Test room', '', '', 1, '{}')",
      [room],
    );

    const a = await createRequest({ ...request, user: first });
    const b = await createRequest({ ...request, start: overlap, user: second });

    assert.ok(a && b);
    assert.equal(await createRequest({ ...request, user: first }), undefined);
    assert.equal(await decideRequest(a, second, "approved"), "unavailable");
    assert.equal(await cancelRequest(a, second), false);
    assert.deepEqual((await memberBookings(first)).map(({ id }) => id), [a]);

    const decisions = await Promise.all([
      decideRequest(a, admin, "approved"),
      decideRequest(b, admin, "approved"),
    ]);
    assert.deepEqual(decisions.slice().sort(), ["overlap", "updated"]);

    const winner = decisions[0] === "updated" ? { id: a, user: first } : { id: b, user: second };
    const loser = winner.id === a ? b : a;
    assert.equal((await approvedIntervals(room, request)).length, 1);
    assert.equal((await reviewQueue()).find(({ id }) => id === loser)?.conflict, true);
    assert.equal((await recentDecisions()).find(({ id }) => id === winner.id)?.status, "approved");
    assert.equal(await cancelRequest(winner.id, winner.user), true);
    assert.equal((await reviewQueue()).find(({ id }) => id === loser)?.conflict, false);
    assert.equal(await decideRequest(loser, admin, "approved"), "updated");
    assert.equal((await approvedIntervals(room, request)).length, 1);
  } finally {
    await db.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [ids]);
    await db.query("DELETE FROM rooms WHERE slug = $1", [room]);
  }
});
