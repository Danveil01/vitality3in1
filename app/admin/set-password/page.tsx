"use client";

import { useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { browserClient } from "@/lib/supabase/browser";

/**
 * Opened from an invite email or a "Forgot password?" email.
 * The link carries a one-time login; the person chooses a password and goes to the dashboard.
 */
export default function SetPasswordPage() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [ready, setReady] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // the link can only be read once
    started.current = true;
    (async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const query = new URLSearchParams(window.location.search);
      // Remove the one-time tokens from the address bar straight away.
      window.history.replaceState(null, "", window.location.pathname);

      const failed = hash.get("error_description") || query.get("error_description");
      if (failed) {
        setLinkError(
          /expired|invalid/i.test(failed)
            ? "This link has expired or was already used. Ask the admin to resend your invite, or use “Forgot password?” on the sign-in page."
            : failed.replace(/\+/g, " ")
        );
        setReady(true);
        return;
      }

      try {
        let c: SupabaseClient;
        const access_token = hash.get("access_token");
        const refresh_token = hash.get("refresh_token");
        if (access_token && refresh_token) {
          c = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
            { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
          );
          const { error } = await c.auth.setSession({ access_token, refresh_token });
          if (error) throw error;
          setInvite(hash.get("type") === "invite");
        } else if (query.get("code")) {
          c = browserClient() as unknown as SupabaseClient;
          const { error } = await c.auth.exchangeCodeForSession(query.get("code")!);
          if (error) throw error;
        } else {
          throw new Error("missing");
        }
        const { data } = await c.auth.getUser();
        if (!data.user?.email) throw new Error("missing");
        setEmail(data.user.email);
        setClient(c);
      } catch {
        setLinkError(
          "This link is not valid any more. Ask the admin to resend your invite, or use “Forgot password?” on the sign-in page."
        );
      }
      setReady(true);
    })();
  }, []);

  return (
    <div className="a-login">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!client) return;
          if (pw.length < 8) return setError("Use at least 8 characters.");
          if (pw !== pw2) return setError("The two passwords don't match.");
          setBusy(true);
          setError("");
          const { error: upErr } = await client.auth.updateUser({ password: pw, data: { password_set: true } });
          if (upErr) {
            setBusy(false);
            return setError(/different from the old/i.test(upErr.message) ? "Choose a different password from your old one." : upErr.message);
          }
          // Sign in normally so the dashboard remembers this device.
          const { error: inErr } = await browserClient().auth.signInWithPassword({ email, password: pw });
          if (inErr) {
            setBusy(false);
            return setError("Password saved. Please sign in with it now.");
          }
          window.location.href = "/admin";
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/dove.png" alt="" />
        <h1>{invite ? "Welcome to Vitality" : "Choose a new password"}</h1>
        {!ready && <p>Checking your link…</p>}
        {ready && linkError && (
          <>
            <span className="a-error">{linkError}</span>
            <a className="a-btn a-btn--primary" href="/admin/login">Go to sign in</a>
          </>
        )}
        {ready && client && (
          <>
            <p>
              {invite ? "Set a password for " : "New password for "}
              <strong>{email}</strong>
            </p>
            <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
            <input type="password" placeholder="New password (8+ characters)" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus />
            <input type="password" placeholder="Repeat password" autoComplete="new-password" minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} required />
            {error && <span className="a-error">{error}</span>}
            <button className="a-btn a-btn--primary" disabled={busy}>
              {busy ? "Saving…" : invite ? "Set password & open dashboard" : "Save password & sign in"}
            </button>
          </>
        )}
        <a href="/">← Back to website</a>
      </form>
    </div>
  );
}
