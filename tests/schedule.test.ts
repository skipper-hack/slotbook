import assert from "node:assert/strict";
import { test } from "node:test";
import { dayBounds, openingSlots, parseDate, requestInterval, workspaceDate } from "../src/lib/schedule";

const now = new Date("2026-03-26T12:00:00Z");
const monday = parseDate("2026-03-30")!;

test("booking times and day bounds use Bucharest's daylight saving rules", () => {
  const interval = requestInterval(monday, "09:00", 60, now);
  assert.equal(interval?.start.toISOString(), "2026-03-30T06:00:00.000Z");
  assert.equal(interval?.end.toISOString(), "2026-03-30T07:00:00.000Z");

  const transition = dayBounds(parseDate("2026-03-29")!);
  assert.equal(transition.end.getTime() - transition.start.getTime(), 23 * 60 * 60 * 1000);
  assert.equal(workspaceDate(new Date("2026-03-30T21:15:00Z")).toString(), "2026-03-31");
});

test("rejects malformed, past, weekend, off-hours and out-of-window selections", () => {
  assert.equal(parseDate("2026-02-30"), null);
  assert.equal(requestInterval(monday, "09:15", 30, now), null);
  assert.equal(requestInterval(monday, "17:30", 60, now), null);
  assert.equal(requestInterval(parseDate("2026-03-29")!, "09:00", 30, now), null);
  assert.equal(requestInterval(parseDate("2026-03-26")!, "09:00", 30, now), null);
  assert.equal(requestInterval(parseDate("2026-05-04")!, "09:00", 30, now), null);
});

test("blocks partial overlaps and keeps directly adjacent slots available", () => {
  const reserve = requestInterval(monday, "10:00", 60, now)!;
  const slots = openingSlots(monday, 60, [reserve], now);
  assert.equal(slots.find(({ time }) => time === "09:00")?.available, true);
  assert.equal(slots.find(({ time }) => time === "09:30")?.available, false);
  assert.equal(slots.find(({ time }) => time === "10:30")?.available, false);
  assert.equal(slots.find(({ time }) => time === "11:00")?.available, true);
});
