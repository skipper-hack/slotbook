import { db } from "./database";
import type { BookingStatus } from "./bookings";
import { parseDate } from "./schedule";

type Interval = { start: Date; end: Date };
export const recurringCounts = [2, 3, 4, 5] as const;
export type RecurringCount = typeof recurringCounts[number];

export function weeklyDates(date: string, count: RecurringCount) {
  const first = parseDate(date);
  return first
    ? Array.from({ length: count }, (_, index) => first.add({ weeks: index }))
    : [];
}

export async function recurringAvailability(member: string, room: string, intervals: Interval[]) {
  const result = await db.query<{ state: "blocked" | "requested" | "available" }>(
    `SELECT CASE
       WHEN EXISTS (
         SELECT 1 FROM room_occupancy o
         WHERE o.room_slug = $2 AND tstzrange(o.starts_at, o.ends_at, '[)')
           && tstzrange(i.starts_at, i.ends_at, '[)')
       ) THEN 'blocked'
       WHEN EXISTS (
         SELECT 1 FROM bookings b
         WHERE b.user_id = $1 AND b.room_slug = $2 AND b.status = 'pending'
           AND b.starts_at = i.starts_at AND b.ends_at = i.ends_at
       ) THEN 'requested'
       ELSE 'available'
     END AS state
     FROM unnest($3::timestamptz[], $4::timestamptz[]) WITH ORDINALITY AS i(starts_at, ends_at, position)
     ORDER BY i.position`,
    [member, room, intervals.map(({ start }) => start), intervals.map(({ end }) => end)],
  );
  return result.rows.map(({ state }) => state);
}

export async function createRecurringRequests(
  member: string, room: string, purpose: string, intervals: Interval[],
): Promise<{ series: string } | { unavailable: Interval[] }> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const created = await client.query<{ id: string }>(
      "INSERT INTO booking_series (user_id) VALUES ($1) RETURNING id",
      [member],
    );
    const series = created.rows[0].id;

    const inserted = await client.query<{ start: Date }>(
      `INSERT INTO bookings (series_id, user_id, room_slug, purpose, starts_at, ends_at)
       SELECT $1, $2, r.slug, $4, i.starts_at, i.ends_at
       FROM rooms r
       CROSS JOIN unnest($5::timestamptz[], $6::timestamptz[]) AS i(starts_at, ends_at)
       WHERE r.slug = $3 AND i.starts_at > now()
         AND NOT EXISTS (
           SELECT 1 FROM room_occupancy o
           WHERE o.room_slug = r.slug AND tstzrange(o.starts_at, o.ends_at, '[)')
             && tstzrange(i.starts_at, i.ends_at, '[)')
         )
       ON CONFLICT (user_id, room_slug, starts_at, ends_at) WHERE status = 'pending' DO NOTHING
       RETURNING starts_at AS start`,
      [series, member, room, purpose, intervals.map(({ start }) => start), intervals.map(({ end }) => end)],
    );

    if (inserted.rowCount !== intervals.length) {
      await client.query("ROLLBACK");
      const successful = new Set(inserted.rows.map(({ start }) => start.getTime()));
      return { unavailable: intervals.filter(({ start }) => !successful.has(start.getTime())) };
    }
    await client.query("COMMIT");
    return { series };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

type SeriesOccurrence = Interval & {
  id: string;
  roomSlug: string;
  room: string;
  purpose: string;
  status: BookingStatus;
  seriesId: string;
};

const columns = `b.id, r.name AS room, b.room_slug AS "roomSlug", b.purpose, b.status,
  b.starts_at AS start, b.ends_at AS end, b.series_id AS "seriesId"`;

export async function memberSeries(member: string) {
  const result = await db.query<SeriesOccurrence>(
    `SELECT ${columns}
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     JOIN (
       SELECT id, created_at FROM booking_series WHERE user_id = $1
       ORDER BY created_at DESC, id LIMIT 15
     ) s ON s.id = b.series_id
     WHERE b.user_id = $1
     ORDER BY s.created_at DESC, s.id, b.starts_at, b.id`,
    [member],
  );
  const series = new Map<string, SeriesOccurrence[]>();
  for (const occurrence of result.rows) {
    const group = series.get(occurrence.seriesId);
    if (group) group.push(occurrence);
    else series.set(occurrence.seriesId, [occurrence]);
  }
  return [...series.entries()];
}

export async function memberOccurrence(id: string, member: string) {
  const result = await db.query<SeriesOccurrence>(
    `SELECT ${columns}
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     WHERE b.id = $1 AND b.user_id = $2 AND b.series_id IS NOT NULL
       AND b.status = 'pending' AND b.starts_at > now()`,
    [id, member],
  );
  return result.rows[0];
}

export async function updateRecurringOccurrence(id: string, member: string, room: string, interval: Interval) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const changed = await client.query(
      `UPDATE bookings b SET room_slug = r.slug, starts_at = $4, ends_at = $5
       FROM rooms r
       WHERE b.id = $1 AND b.user_id = $2 AND r.slug = $3
         AND b.series_id IS NOT NULL AND b.status = 'pending' AND b.starts_at > now()
         AND $4::timestamptz > now()
         AND NOT EXISTS (
           SELECT 1 FROM room_occupancy o
           WHERE o.room_slug = r.slug AND tstzrange(o.starts_at, o.ends_at, '[)') && tstzrange($4, $5, '[)')
         )`,
      [id, member, room, interval.start, interval.end],
    );
    if (!changed.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      "UPDATE booking_alternatives SET status = 'superseded', responded_at = now() WHERE booking_id = $1 AND status = 'proposed'",
      [id],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return false;
    }
    throw error;
  } finally {
    client.release();
  }
}
