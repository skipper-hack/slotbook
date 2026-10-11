import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { listRooms } from "@/lib/bookings";
import { requireAdmin } from "@/lib/member";
import { calendarEntries } from "@/lib/operations";
import { bookingHours, dayBounds, parseDate, workspaceDate } from "@/lib/schedule";
import { workspace } from "@/lib/workspace";
import { CloseRoomForm, ReopenRoomForm } from "./closure-forms";

export const metadata: Metadata = { title: "Room calendar" };

type Search = { week?: string; room?: string; seats?: string; status?: string };
const statuses = ["approved", "pending", "closure"];
const labels = { approved: "Approved", pending: "Pending", closure: "Closed" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [, query] = await Promise.all([requireAdmin("/admin/calendar"), searchParams]);
  const now = new Date();
  const today = workspaceDate(now);
  const requested = typeof query.week === "string" ? parseDate(query.week) : null;
  const day = requested && Math.abs(today.until(requested).days) < 730 ? requested : today;
  const monday = day.subtract({ days: day.dayOfWeek - 1 });
  const friday = monday.add({ days: 4 });
  const dates = Array.from({ length: 5 }, (_, i) => monday.add({ days: i }));
  const [rooms, entries] = await Promise.all([
    listRooms(),
    calendarEntries({ start: dayBounds(monday).start, end: dayBounds(friday).end }),
  ]);
  const room = rooms.find(({ slug }) => slug === query.room)?.slug ?? "";
  const seats = ["4", "6", "10"].includes(query.seats ?? "") ? query.seats! : "";
  const status = statuses.includes(query.status ?? "") ? query.status! : "";
  const shown = rooms.filter((item) => (!room || item.slug === room) && (!seats || item.capacity >= Number(seats)));

  function weekLink(date: string) {
    return `/admin/calendar?${new URLSearchParams({ week: date, room, seats, status })}`;
  }

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Room calendar</h1>
        <p>{workspace.timeZoneLabel}</p>
      </div>
      <section className="paper operations-calendar" aria-labelledby="operating-week">
        <div className="panel-title">
          <h2 id="operating-week">
            {monday.toLocaleString("en-GB", { day: "numeric", month: "short" })}–
            {friday.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
          </h2>
          <div className="week-controls">
            <Link href={weekLink(monday.subtract({ days: 7 }).toString())} className="icon-button" aria-label="Previous week">
              <ChevronLeft size={17} aria-hidden="true" />
            </Link>
            <Link href={weekLink(monday.add({ days: 7 }).toString())} className="icon-button" aria-label="Next week">
              <ChevronRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <form action="/admin/calendar" className="calendar-filters">
          <input type="hidden" name="week" value={monday.toString()} />
          <label>Room
            <select name="room" defaultValue={room}>
              <option value="">All rooms</option>
              {rooms.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
          <label>Capacity
            <select name="seats" defaultValue={seats}>
              <option value="">Any capacity</option>
              {[4, 6, 10].map((size) => <option key={size} value={size}>{size}+ seats</option>)}
            </select>
          </label>
          <label>Status
            <select name="status" defaultValue={status}>
              <option value="">All statuses</option>
              {statuses.map((kind) => <option key={kind} value={kind}>{labels[kind as keyof typeof labels]}</option>)}
            </select>
          </label>
          <button className="button secondary small">Apply filters</button>
        </form>
        {shown.length ? (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Weekly room calendar, scroll for all dates">
            <table className="room-calendar-table">
              <thead>
                <tr>
                  <th scope="col">Room</th>
                  {dates.map((date) => (
                    <th scope="col" key={date.toString()}>
                      <time dateTime={date.toString()}>
                        {date.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                      </time>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={item.slug}>
                    <th scope="row">{item.name}<span>{item.capacity} seats</span></th>
                    {dates.map((date) => {
                      const dayEntries = entries.filter((entry) => entry.room === item.slug &&
                        workspaceDate(entry.start).equals(date) && (!status || entry.kind === status));
                      return (
                        <td key={date.toString()}>
                          {dayEntries.length ? (
                            <ul className="room-calendar-events">
                              {dayEntries.map((entry) => (
                                <li key={entry.id} data-kind={entry.kind}>
                                  <time dateTime={entry.start.toISOString()}>{bookingHours(entry.start, entry.end)}</time>
                                  <strong>{entry.label}</strong>
                                  <span>{labels[entry.kind]}</span>
                                  {entry.kind === "closure" && entry.end > now && (
                                    <ReopenRoomForm id={entry.id} name={item.name} />
                                  )}
                                </li>
                              ))}
                            </ul>
                          ) : <span className="calendar-empty" aria-label="No matching events">—</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="empty-state">No rooms match those filters.</p>}
      </section>
      {!!rooms.length && (
        <section className="paper calendar-closure" aria-labelledby="block-room">
          <div className="panel-title"><h2 id="block-room">Block a room</h2></div>
          <CloseRoomForm rooms={rooms} today={today.toString()} lastDay={today.add({ days: 29 }).toString()} />
        </section>
      )}
    </main>
  );
}
