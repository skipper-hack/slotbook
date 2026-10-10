import { db } from "./database";

type Interval = { start: Date; end: Date };

export type CalendarEntry = Interval & {
  id: string;
  room: string;
  label: string;
  kind: "approved" | "pending" | "closure";
};

export async function calendarEntries({ start, end }: Interval) {
  const result = await db.query<CalendarEntry>(
    `SELECT id, room_slug AS room, purpose AS label, status::text AS kind,
            starts_at AS start, ends_at AS end
     FROM bookings
     WHERE (status = 'approved' OR (status = 'pending' AND starts_at > now()))
       AND starts_at < $2 AND ends_at > $1
     UNION ALL
     SELECT id, room_slug, reason, 'closure', starts_at, ends_at
     FROM room_closures
     WHERE released_at IS NULL AND starts_at < $2 AND ends_at > $1
     ORDER BY start, label, id`,
    [start, end],
  );
  return result.rows;
}

export async function closeRoom({ room, start, end, reason, admin }: Interval & {
  room: string;
  reason: string;
  admin: string;
}) {
  try {
    const result = await db.query(
      `INSERT INTO room_closures (room_slug, starts_at, ends_at, reason, created_by)
       SELECT r.slug, $2, $3, $4, $5
       FROM rooms r
       WHERE r.slug = $1 AND $2::timestamptz > now()
         AND EXISTS (SELECT 1 FROM workspace_admins WHERE user_id = $5)`,
      [room, start, end, reason, admin],
    );
    return result.rowCount === 1 ? "closed" : "unavailable";
  } catch (error) {
    if (
      typeof error === "object" && error !== null && "code" in error &&
      error.code === "23P01" && "constraint" in error && error.constraint === "no_room_occupancy_overlap"
    ) return "overlap";
    throw error;
  }
}

export async function reopenRoom(id: string, admin: string) {
  const result = await db.query(
    `UPDATE room_closures
     SET released_at = now(), released_by = $2
     WHERE id = $1 AND released_at IS NULL AND ends_at > now()
       AND EXISTS (SELECT 1 FROM workspace_admins WHERE user_id = $2)`,
    [id, admin],
  );
  return result.rowCount === 1;
}

export type ActivityEntry = Interval & {
  key: string;
  actor: string | null;
  room: string;
  label: string;
  event: string;
  at: Date;
};

export async function workspaceActivity() {
  const result = await db.query<ActivityEntry>(
    `SELECT 'booking-' || a.id AS key, u.name AS actor, COALESCE(r.name, a.room_slug) AS room, b.purpose AS label,
            a.event, a.occurred_at AS at, a.starts_at AS start, a.ends_at AS end
     FROM booking_activity a
     JOIN bookings b ON b.id = a.booking_id
     LEFT JOIN rooms r ON r.slug = a.room_slug
     LEFT JOIN "user" u ON u.id = a.actor_id
     UNION ALL
     SELECT 'closed-' || c.id, u.name, r.name, c.reason, 'room closed',
            c.created_at, c.starts_at, c.ends_at
     FROM room_closures c
     JOIN rooms r ON r.slug = c.room_slug
     LEFT JOIN "user" u ON u.id = c.created_by
     UNION ALL
     SELECT 'reopened-' || c.id, u.name, r.name, c.reason, 'room reopened',
            c.released_at, c.starts_at, c.ends_at
     FROM room_closures c
     JOIN rooms r ON r.slug = c.room_slug
     LEFT JOIN "user" u ON u.id = c.released_by
     WHERE c.released_at IS NOT NULL
     UNION ALL
     SELECT 'proposed-' || a.id, u.name, r.name, b.purpose, 'alternative proposed',
            a.created_at, a.starts_at, a.ends_at
     FROM booking_alternatives a
     JOIN bookings b ON b.id = a.booking_id
     JOIN rooms r ON r.slug = a.room_slug
     LEFT JOIN "user" u ON u.id = a.proposed_by
     UNION ALL
     SELECT 'responded-' || a.id, u.name, r.name, b.purpose, 'alternative ' || a.status,
            a.responded_at, a.starts_at, a.ends_at
     FROM booking_alternatives a
     JOIN bookings b ON b.id = a.booking_id
     JOIN rooms r ON r.slug = a.room_slug
     LEFT JOIN "user" u ON u.id = b.user_id
     WHERE a.status IN ('accepted', 'declined')
     ORDER BY at DESC, key DESC
     LIMIT 100`,
  );
  return result.rows;
}
