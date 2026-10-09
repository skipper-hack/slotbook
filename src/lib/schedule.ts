import { Temporal } from "@js-temporal/polyfill";

export const workspaceZone = "Europe/Bucharest";
export const workspaceZoneLabel = "Bucharest time";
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
    .toZonedDateTimeISO(workspaceZone)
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
    start: new Date(day.toZonedDateTime(workspaceZone).epochMilliseconds),
    end: new Date(day.add({ days: 1 }).toZonedDateTime(workspaceZone).epochMilliseconds),
  };
}

export function hourLabel(minutes: number) {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

export function requestInterval(
  day: Temporal.PlainDate,
  time: string,
  duration: Duration,
  now = new Date(),
) {
  if (!/^\d{2}:(00|30)$/.test(time) || day.dayOfWeek > 5 || !withinBookingWindow(day, now)) {
    return null;
  }

  const [hours, minutes] = time.split(":").map(Number);
  const from = hours * 60 + minutes;
  if (from < openingMinutes || from + duration > closingMinutes) return null;

  const start = new Date(day.toZonedDateTime({
    timeZone: workspaceZone,
    plainTime: { hour: hours, minute: minutes },
  }).epochMilliseconds);

  if (start <= now) return null;

  return { start, end: new Date(start.getTime() + duration * 60_000) };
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
  weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: workspaceZone,
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", timeZone: workspaceZone,
});

export function bookingDate(start: Date) {
  return dayFormat.format(start);
}

export function bookingHours(start: Date, end: Date) {
  return `${timeFormat.format(start)}–${timeFormat.format(end)}`;
}
