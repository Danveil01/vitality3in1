"use client";

import { useState } from "react";
import { browserClient } from "@/lib/supabase/browser";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inactive = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("inactive");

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
        <small className="a-login-note">Forgot your password? Ask the admin to reset it.</small>
        <a href="/">← Back to website</a>
      </form>
    </div>
  );
}
