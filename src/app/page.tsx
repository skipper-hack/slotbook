import Link from "next/link";
import { redirect } from "next/navigation";
import { Armchair, ChevronDown, ChevronLeft, ChevronRight, Clock3, DoorOpen, Layers, Monitor, Users } from "lucide-react";
import type { Temporal } from "@js-temporal/polyfill";
import { approvedIntervals, listRooms } from "@/lib/bookings";
import { currentMember } from "@/lib/member";
import { workspace } from "@/lib/workspace";
import {
  dayBounds, durations, hourLabel, openingSlots, parseDate, requestInterval, roomHours, withinBookingWindow,
  workspaceDate,
} from "@/lib/schedule";
import { RequestForm } from "@/components/booking-forms";

type Search = { room?: string; date?: string; duration?: string; time?: string; seats?: string };

function roomUrl(room: string, day: Temporal.PlainDate, duration: number, time?: string, seats?: string) {
  const params = new URLSearchParams({ room, date: day.toString(), duration: String(duration) });
  if (time) params.set("time", time);
  if (seats) params.set("seats", seats);
  return `/?${params}`;
}

export default async function RoomsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [member, query] = await Promise.all([currentMember(), searchParams]);
  if (member?.admin) redirect("/admin");

  const allRooms = await listRooms();
  const seats = ["4", "6", "10"].includes(query.seats ?? "") ? query.seats! : "";
  const rooms = allRooms.filter((item) => !seats || item.capacity >= Number(seats));
  const room = rooms.find(({ slug }) => slug === query.room) ?? rooms[0];

  if (!room) {
    return (
      <main id="main" className="container content-page">
        <h1>Book a room</h1>
        <p>No rooms match this capacity.</p>
        <Link className="button secondary" href="/">Show all rooms</Link>
      </main>
    );
  }

  const now = new Date();
  const today = workspaceDate(now);
  const nextWorkday = today.dayOfWeek > 5 ? today.add({ days: 8 - today.dayOfWeek }) : today;
  const requested = typeof query.date === "string" ? parseDate(query.date) : null;
  const day = requested && requested.dayOfWeek <= 5 && withinBookingWindow(requested, now)
    ? requested
    : nextWorkday;
  const { opens, closes } = roomHours(room.slug, day.dayOfWeek);
  const duration = durations.find((value) => String(value) === query.duration) ?? 60;
  const monday = day.subtract({ days: day.dayOfWeek - 1 });
  const dates = Array.from({ length: 7 }, (_, index) => monday.add({ days: index }));
  const previous = monday.subtract({ days: 7 });
  const next = monday.add({ days: 7 });
  const sunday = dates[6];
  const reserved = await approvedIntervals(room.slug, {
    start: dayBounds(monday).start,
    end: dayBounds(sunday).end,
  });
  const week = dates.map((date) => {
    const bookable = date.dayOfWeek <= 5 && withinBookingWindow(date, now);
    const slots = bookable ? openingSlots(room.slug, date, duration, reserved, now) : [];
    return { date, bookable, slots, count: slots.filter(({ available }) => available).length };
  });
  const { slots, count } = week[day.dayOfWeek - 1];
  const selected = slots.find(({ time, available }) => available && time === query.time);
  const monthLabel = monday.month === sunday.month
    ? day.toLocaleString("en-GB", { month: "long", year: "numeric" })
    : `${monday.toLocaleString("en-GB", { month: "short", year: "numeric" })} – ${sunday.toLocaleString("en-GB", { month: "short", year: "numeric" })}`;
  const fullDay = day.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const currentUrl = roomUrl(room.slug, day, duration, selected?.time, seats);
  const loginUrl = `/auth?returnTo=${encodeURIComponent(currentUrl)}`;
  const start = selected?.time.split(":").map(Number);
  const finish = start ? hourLabel(start[0] * 60 + start[1] + duration) : "";

  return (
    <main id="main" className="container room-page">
      <div className="page-heading booking-heading">
        <div>
          <h1>Book a room</h1>
          <p>{workspace.timeZoneLabel}</p>
        </div>
      </div>

      <div className="room-grid">
        <section className="rooms-panel" aria-labelledby="room-list-title">
          <div className="room-directory-heading">
            <h2 id="room-list-title">Meeting rooms</h2>
            <span>{rooms.length} {rooms.length === 1 ? "room" : "rooms"}</span>
          </div>
          <form action="/" className="room-filter">
            <label htmlFor="capacity-filter">Minimum capacity</label>
            <input type="hidden" name="room" value={room.slug} />
            <input type="hidden" name="date" value={day.toString()} />
            <input type="hidden" name="duration" value={duration} />
            <div>
              <div className="capacity-select">
                <select id="capacity-filter" name="seats" key={seats} defaultValue={seats}>
                  <option value="">Any capacity</option>
                  {[4, 6, 10].map((value) => <option key={value} value={value}>{value}+ seats</option>)}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </div>
              <button className="button secondary small" type="submit">Apply</button>
            </div>
          </form>
          <ul className="room-list">
            {rooms.map((item) => (
              <li key={item.slug}>
                <Link
                  className="room-option"
                  href={roomUrl(item.slug, day, duration, undefined, seats)}
                  scroll={false}
                  aria-current={item.slug === room.slug ? "true" : undefined}
                >
                  <span className="room-card-icon"><DoorOpen size={19} aria-hidden="true" /></span>
                  <span className="room-card-copy">
                    <strong>{item.name}</strong>
                    <span><Users size={14} aria-hidden="true" /> {item.capacity} seats</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <section className="room-details-card" aria-label="Selected room details">
            <h3>{room.name}</h3>
            <p>{room.description}</p>
            <ul className="room-specs">
              <li><Armchair size={16} aria-hidden="true" /> {room.capacity} seats</li>
              <li><Layers size={16} aria-hidden="true" /> {room.floor}</li>
            </ul>
            {room.amenities.length > 0 && (
              <div className="room-equipment">
                <h4><Monitor size={15} aria-hidden="true" /> Equipment</h4>
                <ul>{room.amenities.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            )}
          </section>
        </section>

        <section className="schedule-panel paper" aria-labelledby="calendar-title">
          <div className="panel-title">
            <h2 id="calendar-title">Availability</h2>
            <span>{room.name}</span>
          </div>
          <div className="schedule-body">
            <div className="week-heading">
              <strong>{monthLabel}</strong>
              <div className="week-controls" aria-label="Week navigation">
                {withinBookingWindow(previous.add({ days: 4 }), now) ? (
                  <Link className="icon-button" href={roomUrl(room.slug, withinBookingWindow(previous, now) ? previous : nextWorkday, duration, undefined, seats)} scroll={false} aria-label="Previous week">
                    <ChevronLeft size={17} aria-hidden="true" />
                  </Link>
                ) : (
                  <button className="icon-button" disabled aria-label="Previous week"><ChevronLeft size={17} aria-hidden="true" /></button>
                )}
                {withinBookingWindow(next, now) ? (
                  <Link className="icon-button" href={roomUrl(room.slug, next, duration, undefined, seats)} scroll={false} aria-label="Next week">
                    <ChevronRight size={17} aria-hidden="true" />
                  </Link>
                ) : (
                  <button className="icon-button" disabled aria-label="Next week"><ChevronRight size={17} aria-hidden="true" /></button>
                )}
              </div>
            </div>
            <ul className="day-strip" aria-label="Choose a date">
              {week.map(({ date, bookable, count }) => {
                const label = date.toLocaleString("en-GB", { weekday: "short" });
                const availability = bookable ? `${count} free` : date.dayOfWeek > 5 ? "Closed" : "";
                const content = (
                  <>
                    <span>{label}</span>
                    <strong>{date.day}</strong>
                    <small>{availability}</small>
                  </>
                );
                const accessibleDate = date.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long" });

                return (
                  <li key={date.toString()}>
                    {bookable ? (
                      <Link
                        className="day"
                        href={roomUrl(room.slug, date, duration, undefined, seats)}
                        aria-label={`${accessibleDate}, ${count} available start times`}
                        aria-current={date.equals(day) ? "date" : undefined}
                        scroll={false}
                      >{content}</Link>
                    ) : (
                      <button className="day" disabled aria-label={`${accessibleDate}, unavailable`}>{content}</button>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="slots-heading">
              <div>
                <h3>Start time</h3>
                <p className="room-hours">
                  <Clock3 size={14} aria-hidden="true" />
                  <span>{day.toLocaleString("en-GB", { weekday: "long" })} hours · {hourLabel(opens)}–{hourLabel(closes)}</span>
                </p>
              </div>
              <ul className="duration-control" aria-label="Booking duration">
                {durations.map((value) => (
                  <li key={value}>
                    <Link
                      href={roomUrl(room.slug, day, value, undefined, seats)}
                      aria-current={value === duration ? "true" : undefined}
                      scroll={false}
                    >{value} min</Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="slot-legend" aria-hidden="true">
              <span><i className="legend-available" /> Available</span>
              <span><i className="legend-unavailable" /> Unavailable</span>
            </div>
            <ul className="time-grid" aria-label="Choose a start time">
              {slots.map(({ time, available }) => (
                <li key={time}>
                  {available ? (
                    <Link
                      className="time-slot"
                      href={roomUrl(room.slug, day, duration, time, seats)}
                      aria-current={selected?.time === time ? "time" : undefined}
                      scroll={false}
                    >{time}</Link>
                  ) : (
                    <button className="time-slot" type="button" disabled aria-label={`${time}, unavailable`}>{time}</button>
                  )}
                </li>
              ))}
            </ul>

            <div aria-live="polite">
              {selected && (
                <div className="booking-summary">
                  <h3>{fullDay} · <span className="time-range">{selected.time}–{finish}</span></h3>
                  <p>Bookings require approval.</p>
                  {member ? (
                    <RequestForm key={currentUrl} room={room.slug} date={day.toString()} time={selected.time} duration={duration} />
                  ) : (
                    <Link className="button primary" href={loginUrl}>Sign in to request</Link>
                  )}
                </div>
              )}
            </div>
            {!count && <p className="availability-note">No times available. Try another date or room.</p>}
            {slots.some(({ time, available }) => !available && requestInterval(room.slug, day, time, duration, now)) && (
              <Link
                className="text-action calendar-waitlist"
                href={`/bookings/waitlist?${new URLSearchParams({ room: room.slug, date: day.toString(), duration: String(duration) })}`}
              >Join the waitlist for a booked time</Link>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
