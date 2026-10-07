import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Clock3,
  DoorOpen, House, MapPin, Users,
} from "lucide-react";
import type { Temporal } from "@js-temporal/polyfill";
import { approvedIntervals, listRooms } from "@/lib/bookings";
import { currentMember } from "@/lib/member";
import {
  dayBounds, durations, hourLabel, openingSlots, parseDate, withinBookingWindow,
  workspaceDate, workspaceZoneLabel,
} from "@/lib/schedule";
import { RequestForm } from "@/components/booking-forms";

type Search = { room?: string; date?: string; duration?: string; time?: string };

function roomUrl(room: string, day: Temporal.PlainDate, duration: number, time?: string) {
  const params = new URLSearchParams({ room, date: day.toString(), duration: String(duration) });
  if (time) params.set("time", time);
  return `/?${params}`;
}

export default async function RoomsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [rooms, member, query] = await Promise.all([listRooms(), currentMember(), searchParams]);
  const room = rooms.find(({ slug }) => slug === query.room) ?? rooms[0];

  if (!room) {
    return (
      <main id="main" className="container content-page">
        <h1>Find a room</h1>
        <p>No meeting rooms have been set up for this workspace yet.</p>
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
  const duration = durations.find((value) => String(value) === query.duration) ?? 60;
  const monday = day.subtract({ days: day.dayOfWeek - 1 });
  const dates = Array.from({ length: 7 }, (_, index) => monday.add({ days: index }));
  const previous = monday.subtract({ days: 7 });
  const next = monday.add({ days: 7 });
  const reserved = await approvedIntervals(room.slug, dayBounds(day));
  const slots = openingSlots(day, duration, reserved, now);
  const selected = slots.find(({ time, available }) => available && time === query.time);
  const totalAvailable = slots.filter(({ available }) => available).length;
  const sunday = dates[6];
  const monthLabel = monday.month === sunday.month
    ? day.toLocaleString("en-GB", { month: "long", year: "numeric" })
    : `${monday.toLocaleString("en-GB", { month: "short", year: "numeric" })} – ${sunday.toLocaleString("en-GB", { month: "short", year: "numeric" })}`;
  const fullDay = day.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const currentUrl = roomUrl(room.slug, day, duration, selected?.time);
  const loginUrl = `/auth?returnTo=${encodeURIComponent(currentUrl)}`;
  const start = selected?.time.split(":").map(Number);
  const finish = start ? hourLabel(start[0] * 60 + start[1] + duration) : "";

  return (
    <main id="main" className="container room-page">
      <section className="workspace-hero" aria-labelledby="room-finder-title">
        <div className="hero-copy">
          <h1 id="room-finder-title">A room for your<br className="hero-break" /> next meeting.</h1>
          <p>Find a space that fits, choose a time and send a booking request to your workspace team.</p>
          <span className="hero-location"><MapPin size={16} aria-hidden="true" /> Bucharest workspace</span>
        </div>
        <div className="hero-photo">
          <Image
            src="/workspace.webp"
            alt="Walnut meeting table and amber chairs in the demo coworking space"
            fill
            preload
            sizes="(max-width: 700px) 90vw, (max-width: 1200px) 44vw, 545px"
          />
        </div>
      </section>

      <div className="section-lead">
        <div>
          <h2>Find a room</h2>
          <p>Pick a room and check the available times.</p>
        </div>
        <span className="timezone"><Clock3 size={16} aria-hidden="true" /> {workspaceZoneLabel}</span>
      </div>

      <div className="room-grid">
        <section className="rooms-panel paper" aria-labelledby="room-list-title">
          <div className="panel-title">
            <h3 id="room-list-title"><House size={18} aria-hidden="true" /> Meeting rooms</h3>
            <span>{rooms.length} rooms</span>
          </div>
          <ul className="room-list">
            {rooms.map((item) => (
              <li key={item.slug}>
                <Link
                  className="room-option"
                  href={roomUrl(item.slug, day, duration)}
                  scroll={false}
                  aria-current={item.slug === room.slug ? "true" : undefined}
                >
                  <span className="room-icon"><DoorOpen size={19} aria-hidden="true" /></span>
                  <span className="room-info">
                    <strong>{item.name}</strong>
                    <span><Users size={14} aria-hidden="true" /> {item.capacity} seats <span aria-hidden="true">·</span> {item.floor}</span>
                  </span>
                  <ArrowUpRight size={17} className="room-arrow" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <div className="room-details">
            <p>{room.description}</p>
            <ul aria-label="Room amenities">
              {room.amenities.map((amenity) => <li key={amenity}>{amenity}</li>)}
            </ul>
          </div>
        </section>

        <section className="schedule-panel paper" aria-labelledby="calendar-title">
          <div className="panel-title calendar-heading">
            <h3 id="calendar-title"><CalendarDays size={18} aria-hidden="true" /> Availability</h3>
            <span>{room.name}</span>
          </div>
          <div className="schedule-body">
            <div className="week-heading">
              <strong>{monthLabel}</strong>
              <div className="week-controls" aria-label="Week navigation">
                {withinBookingWindow(previous.add({ days: 4 }), now) ? (
                  <Link className="icon-button" href={roomUrl(room.slug, withinBookingWindow(previous, now) ? previous : nextWorkday, duration)} scroll={false} aria-label="Previous week">
                    <ChevronLeft size={17} aria-hidden="true" />
                  </Link>
                ) : (
                  <button className="icon-button" disabled aria-label="Previous week"><ChevronLeft size={17} aria-hidden="true" /></button>
                )}
                {withinBookingWindow(next, now) ? (
                  <Link className="icon-button" href={roomUrl(room.slug, next, duration)} scroll={false} aria-label="Next week">
                    <ChevronRight size={17} aria-hidden="true" />
                  </Link>
                ) : (
                  <button className="icon-button" disabled aria-label="Next week"><ChevronRight size={17} aria-hidden="true" /></button>
                )}
              </div>
            </div>
            <ul className="day-strip" aria-label="Choose a date">
              {dates.map((date) => {
                const label = date.toLocaleString("en-GB", { weekday: "short" });
                const content = <><span>{label}</span><strong>{String(date.day).padStart(2, "0")}</strong></>;
                const accessibleDate = date.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long" });

                return (
                  <li key={date.toString()}>
                    {date.dayOfWeek <= 5 && withinBookingWindow(date, now) ? (
                      <Link
                        className="day"
                        href={roomUrl(room.slug, date, duration)}
                        aria-label={accessibleDate}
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
                <h4>Start time</h4>
                <p>{totalAvailable ? `${totalAvailable} available · ${fullDay}` : `No times available · ${fullDay}`}</p>
              </div>
              <ul className="duration-control" aria-label="Booking duration">
                {durations.map((value) => (
                  <li key={value}>
                    <Link
                      href={roomUrl(room.slug, day, value)}
                      aria-current={value === duration ? "true" : undefined}
                      scroll={false}
                    >{value} min</Link>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="time-grid" aria-label="Choose a start time">
              {slots.map(({ time, available }) => (
                <li key={time}>
                  {available ? (
                    <Link
                      className="time-slot"
                      href={roomUrl(room.slug, day, duration, time)}
                      aria-current={selected?.time === time ? "time" : undefined}
                      scroll={false}
                    >{time}</Link>
                  ) : (
                    <button className="time-slot" type="button" disabled aria-label={`${time}, unavailable`}>{time}</button>
                  )}
                </li>
              ))}
            </ul>

            <div className="booking-summary" aria-live="polite">
              {selected ? (
                <>
                  <h4>{selected.time}–{finish} · {room.name}</h4>
                  <p>Your workspace team will review this request before confirming the booking.</p>
                  {member ? (
                    <RequestForm key={currentUrl} room={room.slug} date={day.toString()} time={selected.time} duration={duration} />
                  ) : (
                    <Link className="button primary" href={loginUrl}>
                      Sign in to request <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  )}
                </>
              ) : (
                <p><Clock3 size={16} aria-hidden="true" /> {totalAvailable ? "Select a start time to request this room." : "Choose another day or a different room."}</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
