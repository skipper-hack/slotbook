"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin, requireBookingMember } from "@/lib/member";
import { proposeAlternative, rebookingSource, respondToAlternative } from "@/lib/rebooking";
import { createRecurringRequests, recurringCounts, updateRecurringOccurrence } from "@/lib/recurring";
import { bookingDate, bookingHours, durations, parseDate, requestInterval } from "@/lib/schedule";

export type RebookingFormState = { error?: string };

const slug = z.string().regex(/^[a-z0-9-]{1,60}$/);
const selection = z.object({
  room: slug,
  date: z.string(),
  time: z.string(),
  duration: z.literal(durations),
});
const offerSelection = z.object({
  room: slug,
  date: z.string(),
  time: z.string(),
});
const recurrence = z.object({
  room: slug,
  duration: z.literal(durations),
  purpose: z.string().trim().min(1).max(120),
  count: z.literal(recurringCounts),
});

function refreshBookingRoutes() {
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/admin/calendar");
  revalidatePath("/bookings");
  revalidatePath("/bookings/alternatives");
  revalidatePath("/bookings/recurring");
}

export async function sendAlternative(_previous: RebookingFormState, data: FormData): Promise<RebookingFormState> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(data.get("id"));
  const value = typeof data.get("choice") === "string" ? String(data.get("choice")).split("|") : [];
  const choice = offerSelection.safeParse({ room: value[0], date: value[1], time: value[2] });
  if (!id.success || !choice.success) return { error: "Select an available alternative." };

  const source = await rebookingSource(id.data);
  if (!source) return { error: "This booking request is no longer available for an alternative." };
  const duration = durations.find((value) => source.end.getTime() - source.start.getTime() === value * 60_000);
  const day = parseDate(choice.data.date);
  const interval = duration && day && requestInterval(choice.data.room, day, choice.data.time, duration);
  if (!interval) return { error: "Select a future time during the room’s opening hours." };

  const result = await proposeAlternative(id.data, admin.id, choice.data.room, interval);
  if (result === "overlap") return { error: "That room is no longer available. Choose another option." };
  if (result !== "proposed") return { error: "The proposal could not be sent for this request." };

  refreshBookingRoutes();
  redirect("/admin?notice=alternative");
}

export async function answerAlternative(_previous: RebookingFormState, data: FormData): Promise<RebookingFormState> {
  const member = await requireBookingMember("/bookings/alternatives");
  const id = z.uuid().safeParse(data.get("id"));
  const decision = z.enum(["accepted", "declined"]).safeParse(data.get("decision"));
  if (!id.success || !decision.success) return { error: "Choose an offer and a response." };

  const result = await respondToAlternative(id.data, member.id, decision.data);
  if (result === "overlap") {
    return { error: "This room was taken before you confirmed it. The original request is still open." };
  }
  if (result === "unavailable") return { error: "This offer is no longer active." };

  refreshBookingRoutes();
  redirect(`/bookings/alternatives?notice=${result}`);
}

export async function submitRecurring(_previous: RebookingFormState, data: FormData): Promise<RebookingFormState> {
  const member = await requireBookingMember("/bookings/recurring");
  const group = recurrence.safeParse({
    room: data.get("room"),
    duration: Number(data.get("duration")),
    purpose: data.get("purpose"),
    count: Number(data.get("count")),
  });
  if (!group.success) return { error: "Choose a room and enter a purpose for the recurring request." };

  const { room, duration, purpose, count } = group.data;
  const slots = [];
  for (let index = 0; index < count; index += 1) {
    const date = data.get(`date-${index}`);
    const time = data.get(`time-${index}`);
    const day = typeof date === "string" ? parseDate(date) : null;
    const interval = day && typeof time === "string" && requestInterval(room, day, time, duration);
    if (!interval) {
      return { error: `Occurrence ${index + 1} needs a time during the room’s opening hours in the next 30 days.` };
    }
    slots.push(interval);
  }
  if (new Set(slots.map(({ start }) => start.getTime())).size !== slots.length) {
    return { error: "Give each occurrence its own date and time." };
  }

  const result = await createRecurringRequests(member.id, room, purpose, slots);
  if ("unavailable" in result) {
    const blocked = result.unavailable.map(({ start, end }) => `${bookingDate(start)} at ${bookingHours(start, end)}`);
    return { error: `These times can’t be requested: ${blocked.join(", ")}. Change those occurrences and try again.` };
  }

  refreshBookingRoutes();
  redirect("/bookings/recurring?notice=requested");
}

export async function editOccurrence(_previous: RebookingFormState, data: FormData): Promise<RebookingFormState> {
  const member = await requireBookingMember("/bookings/recurring");
  const id = z.uuid().safeParse(data.get("id"));
  const choice = selection.safeParse({
    room: data.get("room"),
    date: data.get("date"),
    time: data.get("time"),
    duration: Number(data.get("duration")),
  });
  if (!id.success || !choice.success) return { error: "Choose a room, date and time." };

  const day = parseDate(choice.data.date);
  const interval = day && requestInterval(choice.data.room, day, choice.data.time, choice.data.duration);
  if (!interval) return { error: "Choose a time during the room’s opening hours in the next 30 days." };

  if (!(await updateRecurringOccurrence(id.data, member.id, choice.data.room, interval))) {
    return { error: "This occurrence is no longer editable or the new time is unavailable." };
  }
  refreshBookingRoutes();
  redirect("/bookings/recurring?notice=updated");
}
