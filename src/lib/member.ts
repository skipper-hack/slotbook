import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./database";

export const currentMember = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) return null;

  const role = await db.query<{ admin: boolean }>(
    "SELECT EXISTS (SELECT 1 FROM workspace_admins WHERE user_id = $1) AS admin",
    [session.user.id],
  );
  return { id: session.user.id, name: session.user.name, admin: role.rows[0].admin };
});

async function requireMember(returnTo: string) {
  const member = await currentMember();
  if (!member) redirect(`/auth?returnTo=${encodeURIComponent(returnTo)}`);
  return member;
}

export async function requireBookingMember(returnTo: string) {
  const member = await requireMember(returnTo);
  if (member.admin) redirect("/admin");
  return member;
}

export async function requireAdmin() {
  const member = await requireMember("/admin");
  if (!member.admin) redirect("/bookings");
  return member;
}

export function safeReturnTo(value: string | string[] | undefined) {
  if (typeof value !== "string" || !value.startsWith("/") || /^\/[\\/]/.test(value)) {
    return "/";
  }

  const origin = "https://slotbook.invalid";
  const target = new URL(value, origin);
  return target.origin === origin && ["/", "/bookings", "/admin"].includes(target.pathname)
    ? target.pathname + target.search
    : "/";
}
