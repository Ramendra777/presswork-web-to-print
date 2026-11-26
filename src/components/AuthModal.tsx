"use client";

import React, { useEffect, useState } from "react";
import { X, ShieldCheck, UserCheck, ArrowRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function AuthModal() {
  const { authModalOpen, authModalMode, closeAuthModal, setUser } = useAuth();
  const [mode, setMode] = useState<"login" | "register">(authModalMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(authModalMode);
    setError("");
  }, [authModalMode, authModalOpen]);

  if (!authModalOpen) return null;

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { email, password, fullName, companyName, vatNumber };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }
      setUser(data.user);
      closeAuthModal();
    } catch {
      setError("Network error. Please retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const quickFillAndLogin = async (demoEmail: string, demoPassword: string) => {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: demoPassword }),
      });
      const data = await res.json();
      if (res.ok) {
        setUser(data.user);
        closeAuthModal();
      } else {
        setError(data.error || "Demo login failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-ink bg-surface p-6 shadow-lifted">
        <div className="flex items-start justify-between border-b border-border pb-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-accent">
              PRESSWORK ACCESS
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">
              {mode === "login" ? "Sign in to your account" : "Create customer account"}
            </h2>
          </div>
          <button
            onClick={closeAuthModal}
            className="rounded-lg border border-border p-1.5 text-muted hover:border-ink hover:text-ink"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-canvas p-1">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`rounded-md py-2 text-xs font-semibold transition ${
              mode === "login" ? "bg-ink text-surface" : "text-muted hover:text-ink"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`rounded-md py-2 text-xs font-semibold transition ${
              mode === "register" ? "bg-ink text-surface" : "text-muted hover:text-ink"
            }`}
          >
            New Customer
          </button>
        </div>

        {/* One-Click Demo Credentials for Testing */}
        <div className="mt-4 rounded-lg border border-border bg-canvas/80 p-3">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
            Instant Test Credentials
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                quickFillAndLogin("maya.lin@trailcraft.co.uk", "CustomerPass2026!")
              }
              className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent"
            >
              <UserCheck className="h-3.5 w-3.5 text-industrial-sage" />
              Customer Demo
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => quickFillAndLogin("admin@presswork.io", "AdminPress2026!")}
              className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              Admin Demo
            </button>
          </div>
        </div>

        <form onSubmit={submitForm} className="mt-4 space-y-3">
          {mode === "register" && (
            <>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-muted">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Maya Lin"
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-ink"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-muted">
                    Company
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="TrailCraft Ltd"
                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-ink"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-muted">
                    VAT Number
                  </label>
                  <input
                    type="text"
                    value={vatNumber}
                    onChange={(e) => setVatNumber(e.target.value)}
                    placeholder="GB123456789"
                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-ink"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-muted">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.co.uk"
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-ink"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-muted">
              Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-ink"
            />
          </div>

          {error && (
            <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-surface transition hover:bg-accent-hover disabled:opacity-60"
          >
            {submitting
              ? "Authenticating..."
              : mode === "login"
              ? "Sign In"
              : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
