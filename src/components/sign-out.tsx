"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setBusy(true);
    setError(false);

    try {
      const result = await authClient.signOut();
      if (!result.error) {
        router.replace("/");
        router.refresh();
        return;
      }
    } catch {
      // The member can retry if the request was interrupted.
    }

    setError(true);
    setBusy(false);
  }

  return (
    <div className="sign-out">
      <button className="button sign-out-button" onClick={signOut} disabled={busy}>
        <LogOut size={15} aria-hidden="true" /> {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && <span role="alert">Couldn’t sign out. Try again.</span>}
    </div>
  );
}
