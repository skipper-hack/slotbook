import { Temporal } from "@js-temporal/polyfill";
import { workspace } from "./workspace";
export const durations = [30, 60, 90] as const;
export type Duration = (typeof durations)[number];

const openingMinutes = 9 * 60;
const closingMinutes = 18 * 60;
const bookingWindowDays = 30;

// Monday through Friday, in Bucharest local time.
export const roomWeekdayHours: Readonly<Record<string, readonly (readonly [number, number])[] | undefined>> = {
  "the-boardroom": [[11, 14], [9, 18], [10, 16], [9, 17], [10, 14.5]],
  "the-nook": [[10, 14.5], [9, 17.5], [9.5, 16.5], [10, 18], [9, 15]],
  "the-studio": [[11.5, 15], [9.5, 18], [9, 17], [10, 15], [9, 16.5]],
  "project-room": [[10.5, 14.5], [9, 17], [11, 17.5], [9, 18], [10, 15.5]],
};

export function roomHours(room: string, weekday: number) {
  const hours = Object.hasOwn(roomWeekdayHours, room) ? roomWeekdayHours[room]?.[weekday - 1] : undefined;
  return hours ? { opens: hours[0] * 60, closes: hours[1] * 60 }
    : { opens: openingMinutes, closes: closingMinutes };
}

export function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  try {
    return Temporal.PlainDate.from(value);
  } catch {
    return null;
  }
}

export function workspaceDate(now = new Date()) {
  return Temporal.Instant.fromEpochMilliseconds(now.getTime())
    .toZonedDateTimeISO(workspace.timeZone)
    .toPlainDate();
}

export function withinBookingWindow(day: Temporal.PlainDate, now = new Date()) {
  const today = workspaceDate(now);
  return (
    Temporal.PlainDate.compare(day, today) >= 0 &&
    Temporal.PlainDate.compare(day, today.add({ days: bookingWindowDays - 1 })) <= 0
  );
}

export function dayBounds(day: Temporal.PlainDate) {
  return {
    start: new Date(day.toZonedDateTime(workspace.timeZone).epochMilliseconds),
    end: new Date(day.add({ days: 1 }).toZonedDateTime(workspace.timeZone).epochMilliseconds),
  };
}

export function hourLabel(minutes: number) {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

function clockMinutes(time: string) {
  if (!/^([01]\d|2[0-3]):(00|30)$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function workInterval(day: Temporal.PlainDate, from: number, until: number, now: Date) {
  if (day.dayOfWeek > 5 || !withinBookingWindow(day, now) ||
      from < openingMinutes || until > closingMinutes || from >= until) return null;

  const start = new Date(day.toZonedDateTime({
    timeZone: workspace.timeZone,
    plainTime: { hour: Math.floor(from / 60), minute: from % 60 },
  }).epochMilliseconds);

  if (start <= now) return null;

  return { start, end: new Date(start.getTime() + (until - from) * 60_000) };
}

export function requestInterval(
  room: string,
  day: Temporal.PlainDate,
  time: string,
  duration: Duration,
  now = new Date(),
) {
  const from = clockMinutes(time);
  const { opens, closes } = roomHours(room, day.dayOfWeek);
  if (from === null || from < opens || from + duration > closes) return null;
  return workInterval(day, from, from + duration, now);
}

export function closureInterval(day: Temporal.PlainDate, start: string, end: string, now = new Date()) {
  const from = clockMinutes(start);
  const until = clockMinutes(end);
  return from === null || until === null ? null : workInterval(day, from, until, now);
}

export function openingSlots(
  room: string,
  day: Temporal.PlainDate,
  duration: Duration,
  reserved: { start: Date; end: Date }[],
  now = new Date(),
) {
  const slots = [];
  const { opens, closes } = roomHours(room, day.dayOfWeek);

  for (let minutes = opens; minutes + duration <= closes; minutes += 30) {
    const time = hourLabel(minutes);
    const interval = workInterval(day, minutes, minutes + duration, now);
    const available = !!interval && !reserved.some(
      ({ start, end }) => start < interval.end && end > interval.start,
    );

    slots.push({ time, available });
  }

  return slots;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: workspace.timeZone,
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", timeZone: workspace.timeZone,
});

export function bookingDate(start: Date) {
  return dayFormat.format(start);
}

export function bookingTime(date: Date) {
  return timeFormat.format(date);
}

export function bookingHours(start: Date, end: Date) {
  return `${bookingTime(start)}–${bookingTime(end)}`;
}
