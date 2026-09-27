"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkInBooking, checkOutBooking } from "@/lib/attendance";
import { requireBookingMember } from "@/lib/member";
import { acceptWaitlistOffer, joinWaitlist, waitlistInterval, withdrawWaitlist } from "@/lib/waitlist";

export async function recordAttendance(form: FormData) {
  const member = await requireBookingMember("/bookings/check-in");
  const parsed = z.object({
    id: z.uuid(),
    direction: z.enum(["in", "out"]),
  }).safeParse(Object.fromEntries(form));

  if (!parsed.success) redirect("/bookings/check-in?notice=unavailable");
  const { id, direction } = parsed.data;
  const changed = direction === "in"
    ? await checkInBooking(id, member.id)
    : await checkOutBooking(id, member.id);

  revalidatePath("/bookings/check-in");
  redirect(`/bookings/check-in?notice=${changed ? direction : "unavailable"}`);
}

export async function addWaitlistEntry(form: FormData) {
  const member = await requireBookingMember("/bookings/waitlist");
  const parsed = z.object({
    room: z.string().min(1).max(100),
    date: z.string(),
    time: z.string(),
    duration: z.string(),
    purpose: z.string().trim().min(1).max(120),
  }).safeParse(Object.fromEntries(form));

  if (!parsed.success) redirect("/bookings/waitlist?notice=invalid");
  const { room, date, time, duration, purpose } = parsed.data;
  const interval = waitlistInterval(room, date, time, duration);
  if (!interval) redirect("/bookings/waitlist?notice=invalid");

  const id = await joinWaitlist({ user: member.id, room, purpose, ...interval });
  revalidatePath("/bookings/waitlist");
  redirect(`/bookings/waitlist?notice=${id ? "joined" : "unavailable"}`);
}

export async function updateWaitlistEntry(form: FormData) {
  const member = await requireBookingMember("/bookings/waitlist");
  const parsed = z.object({
    id: z.uuid(),
    choice: z.enum(["accept", "withdraw"]),
  }).safeParse(Object.fromEntries(form));

  if (!parsed.success) redirect("/bookings/waitlist?notice=stale");
  const { id, choice } = parsed.data;
  if (choice === "withdraw") {
    const changed = await withdrawWaitlist(id, member.id);
    revalidatePath("/bookings/waitlist");
    redirect(`/bookings/waitlist?notice=${changed ? "withdrawn" : "stale"}`);
  }

  const result = await acceptWaitlistOffer(id, member.id);
  if (result === "booked") {
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/bookings/check-in");
  }
  revalidatePath("/bookings/waitlist");
  redirect(`/bookings/waitlist?notice=${result === "unavailable" ? "stale" : result}`);
}
