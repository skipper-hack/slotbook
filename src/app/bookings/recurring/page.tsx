import type { Metadata } from "next";
import Link from "next/link";
import { RecurringRequestForm } from "@/components/rebooking-forms";
import styles from "@/components/rebooking.module.css";
import { listRooms } from "@/lib/bookings";
import { requireBookingMember } from "@/lib/member";
import { memberSeries, recurringAvailability, recurringCounts, weeklyDates } from "@/lib/recurring";
import { bookingDate, bookingHours, durations, parseDate, requestInterval, workspaceDate } from "@/lib/schedule";
import { workspace } from "@/lib/workspace";

export const metadata: Metadata = { title: "Recurring requests" };

type Query = {
  preview?: string;
  room?: string;
  date?: string;
  time?: string;
  duration?: string;
  count?: string;
  purpose?: string;
  notice?: string;
};

const statusLabel = { pending: "Awaiting review", approved: "Approved", declined: "Declined", cancelled: "Cancelled" };

export default async function RecurringRequests({ searchParams }: { searchParams: Promise<Query> }) {
  const [member, query] = await Promise.all([requireBookingMember("/bookings/recurring"), searchParams]);
  const [rooms, history] = await Promise.all([listRooms(), memberSeries(member.id)]);
  const now = new Date();
  const today = workspaceDate(now);
  const tomorrow = today.add({ days: 1 });
  const firstWorkday = tomorrow.dayOfWeek <= 5 ? tomorrow : tomorrow.add({ days: 8 - tomorrow.dayOfWeek });
  const max = today.add({ days: 29 }).toString();
  const preview = query.preview === "1";
  const room = rooms.find(({ slug }) => slug === query.room) ?? rooms[0];
  const date = typeof query.date === "string" ? parseDate(query.date)?.toString() : undefined;
  const time = typeof query.time === "string" && /^\d{2}:(00|30)$/.test(query.time) ? query.time : "10:00";
  const duration = durations.find((value) => String(value) === query.duration) ?? 60;
  const count = recurringCounts.find((value) => String(value) === query.count) ?? 3;
  const purpose = typeof query.purpose === "string" ? query.purpose.trim().slice(0, 120) : "";
  const occurrences = preview && room && date
    ? weeklyDates(date, count).map((day) => ({
        date: day.toString(),
        time,
        label: day.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
        interval: requestInterval(room.slug, day, time, duration, now),
      }))
    : [];
  const valid = occurrences.flatMap(({ interval }) => interval ? [interval] : []);
  const availability = room && valid.length > 0 ? await recurringAvailability(member.id, room.slug, valid) : [];
  let intervalIndex = 0;
  const positions = occurrences.map(({ interval, ...position }) => ({
    ...position,
    state: interval ? availability[intervalIndex++] : "invalid" as const,
  }));
  const success = query.notice === "requested" ? "The series was sent for approval."
    : query.notice === "updated" ? "The occurrence was updated."
    : "";

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <div><h1>Recurring requests</h1><p>{workspace.timeZoneLabel}</p></div>
        <Link href="/bookings" className="button secondary">My bookings</Link>
      </div>
      {success && <p className="notice success" role="status">{success}</p>}
      <section className={`paper ${styles.formPanel}`} aria-labelledby="create-series">
        <h2 id="create-series">Set up a weekly request</h2>
        <p className="booking-member">Each occurrence is reviewed separately.</p>
        {room ? (
          <form action="/bookings/recurring">
            <input type="hidden" name="preview" value="1" />
            <div className={styles.fields}>
              <label>
                Room
                <select name="room" required defaultValue={room.slug}>
                  {rooms.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
                </select>
              </label>
              <label>First date <input name="date" type="date" min={today.toString()} max={max} defaultValue={date ?? firstWorkday.toString()} required /></label>
              <label>Start time <input name="time" type="time" min="09:00" max="17:30" step="1800" defaultValue={time} required /></label>
              <label>
                Duration
                <select name="duration" defaultValue={duration} required>
                  {durations.map((value) => <option key={value} value={value}>{value} min</option>)}
                </select>
              </label>
              <label>
                Weekly occurrences
                <select name="count" defaultValue={count} required>
                  {recurringCounts.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <div className={styles.actions}><button className="button secondary">Check availability</button></div>
          </form>
        ) : <p className="booking-member">No rooms are available to request.</p>}
      </section>

      {preview && room && positions.length > 0 && (
        <section className={`paper ${styles.formPanel}`} aria-labelledby="occurrence-preview">
          <h2 id="occurrence-preview">{room.name} · {duration} min</h2>
          <p className="booking-member">Change any date or time below before sending the requests.</p>
          <RecurringRequestForm
            key={`${room.slug}|${date}|${time}|${duration}|${count}`}
            room={room.slug}
            duration={duration}
            count={count}
            purpose={purpose}
            positions={positions}
            min={today.toString()}
            max={max}
          />
        </section>
      )}

      <section className={styles.section} aria-labelledby="saved-series">
        <h2 id="saved-series">Your series</h2>
        <div className={`${styles.section} ${styles.history}`}>
          {history.length ? history.map(([id, entries]) => (
            <div className="paper" key={id}>
              <div className="panel-title"><h2>{entries[0].purpose}</h2><span>{entries.length} occurrences</span></div>
              <ul className="booking-list">
                {entries.map((entry) => (
                  <li className="booking-row" key={entry.id}>
                    <div className="booking-row-body">
                      <div className="booking-row-title">
                        <span className="status" data-status={entry.status}>
                          {entry.status === "pending" && entry.start <= now ? "Expired" : statusLabel[entry.status]}
                        </span>
                        <strong>{bookingDate(entry.start)}</strong>
                      </div>
                      <p className="booking-member">{entry.room} · {bookingHours(entry.start, entry.end)}</p>
                    </div>
                    {entry.status === "pending" && entry.start > now && (
                      <Link className="button secondary small" href={`/bookings/recurring/${entry.id}`}>Edit occurrence</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )) : <p className="empty-state">No recurring requests yet.</p>}
        </div>
      </section>
    </main>
  );
}
