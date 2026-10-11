import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingCalendar } from "../src/lib/calendar-invite";

const event = {
  id: "ce207056-d84b-4b1f-adc9-0904ec1d13df",
  summary: "Planning; forecast, and notes\r\nSTATUS:OTHER",
  location: "Meeting room \\ East",
  start: "2026-07-14T10:00:00+03:00",
  end: "2026-07-14T11:00:00+03:00",
  updatedAt: new Date("2026-07-01T10:00:00Z"),
  sequence: 1,
  status: "CONFIRMED" as const,
};

test("exports absolute UTC and a stable event identifier across updates", () => {
  const first = bookingCalendar(event);
  const updated = bookingCalendar({ ...event, sequence: 2, status: "CANCELLED" });
  const uid = `UID:booking-${event.id}@slotbook.local\r\n`;

  assert.ok(first.includes(uid));
  assert.ok(updated.includes(uid));
  assert.ok(first.includes("DTSTART:20260714T070000Z\r\nDTEND:20260714T080000Z\r\n"));
  assert.ok(updated.includes("SEQUENCE:2\r\n"));
  assert.ok(updated.includes("STATUS:CANCELLED\r\n"));
});

test("folds UTF-8 lines without splitting characters and escapes user text", () => {
  const summary = event.summary + " Șură ".repeat(20);
  const exported = bookingCalendar({ ...event, summary });
  const unfolded = exported.replace(/\r\n /g, "");

  assert.ok(exported.includes("\r\n "));
  assert.ok(exported.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(unfolded.includes("SUMMARY:Planning\\; forecast\\, and notes\\nSTATUS:OTHER Șură "));
  assert.ok(unfolded.includes("LOCATION:Meeting room \\\\ East\\, Furnir Coworking"));
  assert.equal(unfolded.includes("\r\nSTATUS:OTHER"), false);
});
