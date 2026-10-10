import { db } from "./database";
import type { Room } from "./bookings";

type Interval = { start: Date; end: Date };

export type RebookingSource = Interval & {
  id: string;
  roomSlug: string;
  room: string;
  capacity: number;
  amenities: string[];
  purpose: string;
  member: string;
};

export async function rebookingSource(id: string) {
  const result = await db.query<RebookingSource>(
    `SELECT b.id, b.room_slug AS "roomSlug", b.starts_at AS start, b.ends_at AS end,
       b.purpose, r.name AS room, r.capacity, r.amenities, u.name AS member
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     JOIN "user" u ON u.id = b.user_id
     WHERE b.id = $1 AND b.status = 'pending' AND b.starts_at > now()`,
    [id],
  );

  return result.rows[0];
}

export async function equivalentRooms(source: RebookingSource, interval: Interval) {
  const result = await db.query<Room & { occupied: { start: string; end: string }[] }>(
    `SELECT r.slug, r.name, r.floor, r.capacity, r.amenities,
       COALESCE((
         SELECT json_agg(json_build_object('start', o.starts_at, 'end', o.ends_at))
         FROM room_occupancy o
         WHERE o.room_slug = r.slug
           AND tstzrange(o.starts_at, o.ends_at, '[)') && tstzrange($3, $4, '[)')
       ), '[]'::json) AS occupied
     FROM rooms r
     WHERE r.capacity >= $1 AND r.amenities @> $2::text[]
     ORDER BY r.name`,
    [source.capacity, source.amenities, interval.start, interval.end],
  );
  return result.rows.map((room) => ({
    ...room,
    occupied: room.occupied.map(({ start, end }) => ({ start: new Date(start), end: new Date(end) })),
  }));
}

export type BookingAlternative = Interval & {
  id: string;
  purpose: string;
  room: string;
  originalRoom: string;
  originalStart: Date;
  originalEnd: Date;
  status: "proposed" | "accepted" | "declined" | "superseded" | "closed";
};

const alternativeStatus = `CASE WHEN a.status = 'proposed' AND (
  b.status <> 'pending' OR b.starts_at <= now() OR a.starts_at <= now()
) THEN 'closed' ELSE a.status END`;

export async function listMemberAlternatives(member: string) {
  const result = await db.query<BookingAlternative>(
    `SELECT a.id, b.purpose, r.name AS room,
       original.name AS "originalRoom", a.original_starts_at AS "originalStart",
       a.original_ends_at AS "originalEnd", a.starts_at AS start, a.ends_at AS end,
       (${alternativeStatus}) AS status
     FROM booking_alternatives a
     JOIN bookings b ON b.id = a.booking_id
     JOIN rooms r ON r.slug = a.room_slug
     JOIN rooms original ON original.slug = a.original_room_slug
     WHERE b.user_id = $1
     ORDER BY (${alternativeStatus} = 'proposed') DESC, a.created_at DESC, a.id
     LIMIT 30`,
    [member],
  );
  return result.rows;
}

export async function proposeAlternative(id: string, admin: string, room: string, interval: Interval) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const booking = await client.query<{ id: string }>(
      `SELECT b.id
       FROM bookings b
       JOIN rooms original ON original.slug = b.room_slug
       JOIN rooms destination ON destination.slug = $3
       WHERE b.id = $1 AND b.status = 'pending' AND b.starts_at > now()
         AND EXISTS (SELECT 1 FROM workspace_admins WHERE user_id = $2)
         AND destination.capacity >= original.capacity
         AND destination.amenities @> original.amenities
         AND $4::timestamptz > now()
         AND $5::timestamptz - $4::timestamptz = b.ends_at - b.starts_at
         AND (destination.slug <> b.room_slug OR $4::timestamptz <> b.starts_at)
       FOR UPDATE OF b`,
      [id, admin, room, interval.start, interval.end],
    );
    if (!booking.rowCount) {
      await client.query("ROLLBACK");
      return "unavailable";
    }

    const busy = await client.query(
      `SELECT 1 FROM room_occupancy
       WHERE room_slug = $1
         AND tstzrange(starts_at, ends_at, '[)') && tstzrange($2, $3, '[)')
       LIMIT 1`,
      [room, interval.start, interval.end],
    );
    if (busy.rowCount) {
      await client.query("ROLLBACK");
      return "overlap";
    }

    await client.query(
      "UPDATE booking_alternatives SET status = 'superseded', responded_at = now() WHERE booking_id = $1 AND status = 'proposed'",
      [id],
    );
    await client.query(
      `INSERT INTO booking_alternatives (
         booking_id, proposed_by, room_slug, starts_at, ends_at,
         original_room_slug, original_starts_at, original_ends_at
       )
       SELECT b.id, $2, $3, $4, $5, b.room_slug, b.starts_at, b.ends_at
       FROM bookings b WHERE b.id = $1`,
      [id, admin, room, interval.start, interval.end],
    );
    await client.query("COMMIT");
    return "proposed";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function respondToAlternative(id: string, member: string, decision: "accepted" | "declined") {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // All changes lock the parent booking before changing an offer.
    const booking = await client.query<{ id: string }>(
      `SELECT b.id FROM bookings b
       JOIN booking_alternatives a ON a.booking_id = b.id
       WHERE a.id = $1 AND b.user_id = $2 AND b.status = 'pending' AND b.starts_at > now()
       FOR UPDATE OF b`,
      [id, member],
    );
    if (!booking.rowCount) {
      await client.query("ROLLBACK");
      return "unavailable";
    }

    const updated = await client.query(
      `UPDATE booking_alternatives SET status = $2, responded_at = now()
       WHERE id = $1 AND status = 'proposed' AND starts_at > now()`,
      [id, decision],
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      return "unavailable";
    }

    if (decision === "accepted") {
      await client.query(
        `UPDATE bookings b SET room_slug = a.room_slug, starts_at = a.starts_at, ends_at = a.ends_at,
           status = 'approved', decided_at = now(), decided_by = a.proposed_by
         FROM booking_alternatives a
         WHERE a.id = $1 AND a.booking_id = b.id`,
        [id],
      );
    }
    await client.query("COMMIT");
    return decision;
  } catch (error) {
    await client.query("ROLLBACK");
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23P01") {
      return "overlap";
    }
    throw error;
  } finally {
    client.release();
  }
}
