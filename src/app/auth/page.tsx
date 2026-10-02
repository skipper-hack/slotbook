import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentMember, safeReturnTo } from "@/lib/member";
import { AuthForm } from "./auth-form";

export const metadata: Metadata = { title: "Member account" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; returnTo?: string }>;
}) {
  const query = await searchParams;
  const returnTo = safeReturnTo(query.returnTo);
  if (await currentMember()) redirect(returnTo);

  const register = query.mode === "register";
  return (
    <main id="main" className="container narrow">
      <section className="paper account-panel">
        <h1>{register ? "Create your account" : "Sign in to Slotbook"}</h1>
        <p>Request meeting rooms and see the status of your bookings.</p>
        <AuthForm register={register} returnTo={returnTo} />
        <p className="account-alternate">
          {register ? "Already a member?" : "New to Slotbook?"}{" "}
          <Link href={`/auth?${register ? "" : "mode=register&"}returnTo=${encodeURIComponent(returnTo)}`}>
            {register ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>
    </main>
  );
}
