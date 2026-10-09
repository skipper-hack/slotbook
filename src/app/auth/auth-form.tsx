"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export function AuthForm({ register, returnTo }: { register: boolean; returnTo: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setBusy(true);

    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");

    try {
      const result = register
        ? await authClient.signUp.email({ name: String(data.get("name") ?? "").trim(), email, password })
        : await authClient.signIn.email({ email, password });

      if (!result.error) {
        router.replace(returnTo);
        router.refresh();
        return;
      }

      if (result.error.status === 429) {
        setNotice("Too many attempts. Wait a minute and try again.");
      } else {
        setNotice(register
          ? "We couldn’t create this account. Check your details or sign in if you already have an account."
          : "We couldn’t sign you in. Check your email and password.");
      }
    } catch {
      setNotice("Sign-in service unavailable. Try again in a moment.");
    }
    setBusy(false);
  }

  return (
    <form className="stack-form" onSubmit={submit}>
      {register && (
        <label>
          Full name
          <input name="name" autoComplete="name" required maxLength={100} />
        </label>
      )}
      <label>
        Email address
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 10 : undefined}
          maxLength={128}
          aria-describedby={register ? "password-hint" : undefined}
          required
        />
      </label>
      {register && <p className="field-note" id="password-hint">Use at least 10 characters.</p>}
      {notice && <p className="notice error" role="alert">{notice}</p>}
      <button className="button primary wide" disabled={busy}>
        {busy ? "One moment…" : register ? "Create account" : "Sign in"}
        <ArrowRight size={17} aria-hidden="true" />
      </button>
    </form>
  );
}
