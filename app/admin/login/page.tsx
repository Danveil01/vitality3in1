"use client";

import { useState } from "react";
import { browserClient } from "@/lib/supabase/browser";

export default function LoginPage() {
  const [mode, setMode] = useState<"signin" | "forgot" | "sent">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inactive = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("inactive");

  if (mode !== "signin")
    return (
      <div className="a-login">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const res = await fetch("/api/auth/forgot", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email: email.trim() }),
            });
            const data = await res.json().catch(() => ({}));
            setBusy(false);
            if (!res.ok) setError(data.error || "Something went wrong. Try again.");
            else setMode("sent");
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/dove.png" alt="" />
          <h1>Forgot password</h1>
          {mode === "sent" ? (
            <p>
              If <strong>{email.trim()}</strong> is a staff account, a link to choose a new password is on its way.
              Check your inbox (and the spam folder). The link works once.
            </p>
          ) : (
            <>
              <p>Enter your staff email. We&apos;ll send you a link to choose a new password.</p>
              <input type="email" placeholder="Email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required />
              {error && <span className="a-error">{error}</span>}
              <button className="a-btn a-btn--primary" disabled={busy}>
                {busy ? "Sending…" : "Send reset link"}
              </button>
            </>
          )}
          <button type="button" className="a-linkish" onClick={() => setMode("signin")}>← Back to sign in</button>
        </form>
      </div>
    );

  return (
    <div className="a-login">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const { error } = await browserClient().auth.signInWithPassword({ email: email.trim(), password });
          setBusy(false);
          if (error) setError(error.message === "Invalid login credentials" ? "Wrong email or password." : error.message);
          else window.location.href = "/admin";
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/dove.png" alt="" />
        <h1>Vitality Dashboard</h1>
        <p>Staff sign-in</p>
        {inactive && <span className="a-error">This account has no dashboard access. Ask the admin.</span>}
        <input type="email" placeholder="Email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <span className="a-error">{error}</span>}
        <button className="a-btn a-btn--primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" className="a-linkish" onClick={() => { setError(""); setMode("forgot"); }}>
          Forgot password?
        </button>
        <a href="/">← Back to website</a>
      </form>
    </div>
  );
}
