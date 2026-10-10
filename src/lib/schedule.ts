import { Temporal } from "@js-temporal/polyfill";
import { workspace } from "./workspace";
export const durations = [30, 60, 90] as const;
export type Duration = (typeof durations)[number];

const openingMinutes = 9 * 60;
const closingMinutes = 18 * 60;
const bookingWindowDays = 30;

export const workspaceHoursLabel = `${hourLabel(openingMinutes)}–${hourLabel(closingMinutes)}`;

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
  day: Temporal.PlainDate,
  time: string,
  duration: Duration,
  now = new Date(),
) {
  const from = clockMinutes(time);
  return from === null ? null : workInterval(day, from, from + duration, now);
}

export function closureInterval(day: Temporal.PlainDate, start: string, end: string, now = new Date()) {
  const from = clockMinutes(start);
  const until = clockMinutes(end);
  return from === null || until === null ? null : workInterval(day, from, until, now);
}

export function openingSlots(
  day: Temporal.PlainDate,
  duration: Duration,
  reserved: { start: Date; end: Date }[],
  now = new Date(),
) {
  const slots = [];

  for (let minutes = openingMinutes; minutes + duration <= closingMinutes; minutes += 30) {
    const time = hourLabel(minutes);
    const interval = requestInterval(day, time, duration, now);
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
