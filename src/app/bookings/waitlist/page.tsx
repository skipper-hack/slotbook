import type { Metadata } from "next";
import Link from "next/link";
import { listRooms } from "@/lib/bookings";
import { requireBookingMember } from "@/lib/member";
import { bookingDate, bookingHours, durations, hourLabel, workspaceDate } from "@/lib/schedule";
import { memberWaitlist } from "@/lib/waitlist";
import { workspace } from "@/lib/workspace";
import { addWaitlistEntry, updateWaitlistEntry } from "../attendance-actions";
import styles from "./waitlist.module.css";

export const metadata: Metadata = { title: "Room waitlist" };

const timeOptions = Array.from({ length: 18 }, (_, index) => hourLabel(9 * 60 + index * 30));

const notices: Record<string, string> = {
  joined: "You joined the waitlist.",
  withdrawn: "Waitlist entry withdrawn.",
  booked: "Offer accepted. Your booking is confirmed.",
  invalid: "Choose a future time during the room’s opening hours.",
  unavailable: "This room may already be available, you may already have the room booked, or you’re already on the waitlist.",
  stale: "This offer is no longer available.",
  overlap: "The room was booked before the offer could be accepted.",
};

const statuses = {
  waiting: "Waiting",
  offered: "Offer ready",
  booked: "Booked",
  expired: "Expired",
  withdrawn: "Withdrawn",
};

export default async function WaitlistPage({ searchParams }: {
  searchParams: Promise<{ room?: string; date?: string; time?: string; duration?: string; notice?: string }>;
}) {
  const query = await searchParams;
  const returnQuery = new URLSearchParams();
  for (const key of ["room", "date", "time", "duration"] as const) {
    const value = query[key];
    if (typeof value === "string" && value.length <= 100) returnQuery.set(key, value);
  }
  const returnTo = returnQuery.size ? `/bookings/waitlist?${returnQuery}` : "/bookings/waitlist";
  const [member, rooms] = await Promise.all([requireBookingMember(returnTo), listRooms()]);
  const entries = await memberWaitlist(member.id);
  const notice = query.notice && Object.hasOwn(notices, query.notice) ? notices[query.notice] : undefined;
  const success = ["joined", "withdrawn", "booked"].includes(query.notice ?? "");
  const today = workspaceDate();
  const now = new Date();

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Room waitlist</h1>
        <Link className="button secondary" href="/bookings">My bookings</Link>
      </div>
      {notice && <p className={`notice ${success ? "success" : "error"}`} role="status">{notice}</p>}
      <div className={styles.layout}>
        <section className={`paper account-panel ${styles.form}`} aria-labelledby="waitlist-join-title">
          <h2 id="waitlist-join-title">Join the queue</h2>
          <p>Choose an occupied room and time. If it opens up, accept the offer within its deadline to confirm the booking.</p>
          <form action={addWaitlistEntry} className="stack-form">
            <label>
              <span id="waitlist-room-label">Room</span>
              <select name="room" aria-labelledby="waitlist-room-label" required defaultValue={rooms.some(({ slug }) => slug === query.room) ? query.room : ""}>
                <option value="" disabled>Choose a room</option>
                {rooms.map((room) => <option value={room.slug} key={room.slug}>{room.name}</option>)}
              </select>
            </label>
            <label>
              Date
              <input name="date" type="date" defaultValue={query.date ?? today.toString()}
                min={today.toString()} max={today.add({ days: 29 }).toString()} required />
            </label>
            <label>
              <span id="waitlist-time-label">Start time (Bucharest)</span>
              <select name="time" aria-labelledby="waitlist-time-label" required defaultValue={timeOptions.includes(query.time ?? "") ? query.time : ""}>
                <option value="" disabled>Choose a time</option>
                {timeOptions.map((time) => <option key={time}>{time}</option>)}
              </select>
            </label>
            <label>
              <span id="waitlist-duration-label">Duration</span>
              <select name="duration" aria-labelledby="waitlist-duration-label" defaultValue={query.duration ?? "60"}>
                {durations.map((duration) => <option key={duration} value={duration}>{duration} minutes</option>)}
              </select>
            </label>
            <label>
              Purpose
              <input name="purpose" maxLength={120} required />
            </label>
            <button className="button primary" type="submit">Join waitlist</button>
          </form>
        </section>
        <section className="paper listings" aria-labelledby="waitlist-entries-title">
          <div className="panel-title"><h2 id="waitlist-entries-title">Your entries</h2></div>
          {entries.length ? (
            <ul className="booking-list">
              {entries.map((entry) => {
                const activeOffer = entry.status === "offered" && entry.expiresAt && entry.expiresAt > now;
                const status = entry.status === "offered" && !activeOffer ? "expired" : entry.status;
                return (
                  <li className="booking-row" key={entry.id}>
                    <div className="booking-row-body">
                      <div className="booking-row-title"><h3>{entry.purpose}</h3></div>
                      <div className="booking-metadata">
                        <span>{entry.room}</span>
                        <span>{bookingDate(entry.start)}</span>
                        <span>{bookingHours(entry.start, entry.end)}</span>
                      </div>
                      <p className="booking-member">{statuses[status]}</p>
                      {activeOffer && entry.offerStart && entry.offerEnd && entry.expiresAt && (
                        <p className="booking-member">
                          Offered {bookingHours(entry.offerStart, entry.offerEnd)} on {bookingDate(entry.offerStart)}.
                          {" "}Accept by {entry.expiresAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: workspace.timeZone })}.
                        </p>
                      )}
                    </div>
                    {(entry.status === "waiting" || activeOffer) && (
                      <form action={updateWaitlistEntry} className={`review-buttons ${styles.actions}`}>
                        <input type="hidden" name="id" value={entry.id} />
                        <button className="button secondary small" name="choice" value="withdraw">Withdraw</button>
                        {activeOffer && <button className="button primary small" name="choice" value="accept">Accept offer</button>}
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty-state">You haven’t joined a room waitlist yet.</p>
          )}
        </section>
      </div>
    </main>
  );
}
