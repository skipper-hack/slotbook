import { db } from "./database";

export type Room = {
  slug: string;
  name: string;
  floor: string;
  capacity: number;
  amenities: string[];
};

export type BookingStatus = "pending" | "approved" | "declined" | "cancelled";

type Interval = { start: Date; end: Date };

export type Booking = Interval & {
  id: string;
  room: string;
  purpose: string;
  status: BookingStatus;
  createdAt: Date;
  member: string;
};

const bookingColumns = `
  b.id, r.name AS room, b.purpose, b.status, b.starts_at AS start,
  b.ends_at AS end, b.created_at AS "createdAt", u.name AS member
`;

export async function listRooms() {
  const result = await db.query<Room>(
    "SELECT slug, name, floor, capacity, amenities FROM rooms ORDER BY name",
  );
  return result.rows;
}

export async function approvedIntervals(room: string, range: Interval) {
  const result = await db.query<Interval>(
    `SELECT starts_at AS start, ends_at AS end
     FROM bookings
     WHERE room_slug = $1 AND status = 'approved'
       AND tstzrange(starts_at, ends_at, '[)') && tstzrange($2, $3, '[)')`,
    [room, range.start, range.end],
  );
  return result.rows;
}

export async function memberBookings(user: string) {
  const result = await db.query<Booking>(
    `SELECT ${bookingColumns}
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     JOIN "user" u ON u.id = b.user_id
     WHERE b.user_id = $1
     ORDER BY b.created_at DESC`,
    [user],
  );
  return result.rows;
}

export async function reviewQueue() {
  const result = await db.query<Booking & { conflict: boolean }>(
    `SELECT ${bookingColumns},
       EXISTS (
         SELECT 1 FROM bookings confirmed
         WHERE confirmed.room_slug = b.room_slug AND confirmed.status = 'approved'
           AND tstzrange(confirmed.starts_at, confirmed.ends_at, '[)')
               && tstzrange(b.starts_at, b.ends_at, '[)')
       ) AS conflict
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     JOIN "user" u ON u.id = b.user_id
     WHERE b.status = 'pending' AND b.starts_at > now()
     ORDER BY b.created_at, b.id`,
  );
  return result.rows;
}

export async function recentDecisions() {
  const result = await db.query<Booking & { reviewedAt: Date; reviewer: string | null }>(
    `SELECT ${bookingColumns}, b.decided_at AS "reviewedAt", reviewer.name AS reviewer
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     JOIN "user" u ON u.id = b.user_id
     LEFT JOIN "user" reviewer ON reviewer.id = b.decided_by
     WHERE b.decided_at IS NOT NULL
     ORDER BY b.decided_at DESC, b.id DESC
     LIMIT 50`,
  );
  return result.rows;
}

type NewRequest = Interval & { user: string; room: string; purpose: string };

export async function createRequest({ user, room, purpose, start, end }: NewRequest) {
  const result = await db.query<{ id: string }>(
    `INSERT INTO bookings (user_id, room_slug, purpose, starts_at, ends_at)
     SELECT $1, r.slug, $3, $4, $5
     FROM rooms r
     WHERE r.slug = $2 AND $4::timestamptz > now()
       AND NOT EXISTS (
         SELECT 1 FROM bookings b
         WHERE b.room_slug = r.slug AND b.status = 'approved'
           AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange($4, $5, '[)')
       )
     ON CONFLICT (user_id, room_slug, starts_at, ends_at)
       WHERE status = 'pending' DO NOTHING
     RETURNING id`,
    [user, room, purpose, start, end],
  );
  return result.rows[0]?.id;
}

export async function cancelRequest(id: string, user: string) {
  const result = await db.query(
    `UPDATE bookings
     SET status = 'cancelled'
     WHERE id = $1 AND user_id = $2
       AND status IN ('pending', 'approved') AND starts_at > now()`,
    [id, user],
  );
  return result.rowCount === 1;
}

export async function decideRequest(id: string, admin: string, status: "approved" | "declined") {
  try {
    const result = await db.query(
      `UPDATE bookings
       SET status = $3, decided_at = now(), decided_by = $2
       WHERE id = $1 AND status = 'pending' AND starts_at > now()
         AND EXISTS (SELECT 1 FROM workspace_admins WHERE user_id = $2)`,
      [id, admin, status],
    );
    return result.rowCount === 1 ? "updated" : "unavailable";
  } catch (error) {
    if (
      typeof error === "object" && error !== null && "code" in error &&
      error.code === "23P01" && "constraint" in error && error.constraint === "no_approved_overlap"
    ) {
      return "overlap";
    }
    throw error;
  }
}
