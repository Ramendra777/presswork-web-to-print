"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, Layers, LogOut, User, Shield, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function Navbar() {
  const pathname = usePathname();
  const { user, openAuthModal, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "/", label: "Storefront" },
    { href: "/studio", label: "Studio & Calculator" },
    ...(user ? [{ href: "/dashboard", label: "Customer Portal" }] : []),
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Production Console" }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink text-surface transition group-hover:bg-accent">
              <Layers className="h-4 w-4" />
            </span>
            <div className="leading-none">
              <span className="block font-display text-base font-bold tracking-tight text-ink">
                PRESSWORK
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-widest text-muted">
                6-DIV PRINT HOUSE
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLinks.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-ink text-surface"
                      : "text-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-3 py-1.5">
                {user.role === "admin" ? (
                  <Shield className="h-3.5 w-3.5 text-accent" />
                ) : (
                  <User className="h-3.5 w-3.5 text-industrial-sage" />
                )}
                <span className="text-xs font-semibold text-ink">{user.fullName}</span>
                <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted">
                  {user.role}
                </span>
              </div>
              <button
                onClick={logout}
                className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted hover:border-ink hover:text-ink"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => openAuthModal("login")}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-ink"
              >
                Sign In
              </button>
              <button
                onClick={() => openAuthModal("register")}
                className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-surface transition hover:bg-accent-hover"
              >
                Create Account
              </button>
            </>
          )}
          <Link
            href="/studio"
            className="flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-semibold text-surface transition hover:bg-accent"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Launch Studio
          </Link>
        </div>

        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-lg border border-border p-2 text-ink md:hidden"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-border bg-surface px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm font-semibold text-ink"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-2 flex items-center gap-2 border-t border-border pt-3">
              {user ? (
                <button
                  onClick={() => {
                    logout();
                    setMobileOpen(false);
                  }}
                  className="flex-1 rounded-lg border border-border py-2 text-xs font-semibold text-ink"
                >
                  Sign Out ({user.fullName})
                </button>
              ) : (
                <>
                  <button
                    onClick={() => {
                      openAuthModal("login");
                      setMobileOpen(false);
                    }}
                    className="flex-1 rounded-lg border border-border py-2 text-xs font-semibold text-ink"
                  >
                    Sign In
                  </button>
                  <button
                    onClick={() => {
                      openAuthModal("register");
                      setMobileOpen(false);
                    }}
                    className="flex-1 rounded-lg bg-accent py-2 text-xs font-semibold text-surface"
                  >
                    Sign Up
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
