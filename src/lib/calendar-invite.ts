import { workspace } from "./workspace";

export type BookingCalendar = {
  id: string;
  summary: string;
  location: string;
  start: Date | string;
  end: Date | string;
  updatedAt: Date | string;
  sequence: number;
  status: "CONFIRMED" | "CANCELLED";
};

function dateTime(value: Date | string) {
  return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/[\r\n]+/g, "\\n").replace(/([,;])/g, "\\$1");
}

function fold(line: string) {
  let segment = "";
  let width = 0;
  const segments = [];

  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (width + bytes > 75) {
      segments.push(segment);
      segment = " ";
      width = 1;
    }
    segment += character;
    width += bytes;
  }

  return [...segments, segment].join("\r\n");
}

export function bookingCalendar(event: BookingCalendar) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Furnir Coworking//Slotbook//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:booking-${event.id}@slotbook.local`,
    `DTSTAMP:${dateTime(event.updatedAt)}`,
    `LAST-MODIFIED:${dateTime(event.updatedAt)}`,
    `DTSTART:${dateTime(event.start)}`,
    `DTEND:${dateTime(event.end)}`,
    `SEQUENCE:${event.sequence}`,
    `SUMMARY:${escapeText(event.summary)}`,
    `LOCATION:${escapeText(`${event.location}, ${workspace.name}`)}`,
    `STATUS:${event.status}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].map(fold).join("\r\n");
}
