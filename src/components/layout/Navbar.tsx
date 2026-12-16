"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Linkedin, Menu, X } from "lucide-react";
import { PROGRAM_CONFIG } from "@/config/program";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/modules", label: "AI Training Module" },
  { href: "/register", label: "Register" },
  { href: "/contact", label: "Contact Us" },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 px-4 pt-3 sm:px-6 sm:pt-4">
      <nav
        aria-label="Primary Navigation"
        className="mx-auto flex max-w-6xl items-center justify-between rounded-full border border-white/10 bg-[#0b0d13]/85 px-4 py-2 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:px-5"
      >
        <Link
          href="/"
          className="flex items-center gap-2.5 text-slate-100 transition-opacity hover:opacity-90"
          onClick={() => setMobileOpen(false)}
        >
          <Image
            src="/images/perfionix-logo.svg"
            alt="Perfionix AI logo"
            width={34}
            height={34}
            className="h-8 w-8 object-contain"
            priority
          />
          <span className="text-base font-bold tracking-tight text-white sm:text-lg">
            Perfionix <span className="text-cyan-400">AI</span>
          </span>
        </Link>

        {/* Centered Pill Nav matching layout reference */}
        <ul className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 lg:flex">
          {NAV_LINKS.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname?.startsWith(link.href);

            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors lg:text-sm ${
                    active
                      ? "bg-white/15 text-white shadow-sm"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="hidden items-center gap-2.5 lg:flex">
          <a
            href={PROGRAM_CONFIG.contact.linkedinHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Perfionix AI on LinkedIn"
            title="Perfionix AI on LinkedIn"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-slate-300 transition hover:border-sky-400/50 hover:bg-sky-400/10 hover:text-sky-300"
          >
            <Linkedin className="h-4 w-4" />
          </a>
          <Link
            href="/student/login"
            className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
              pathname?.startsWith("/student")
                ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                : "border-white/15 bg-white/[0.04] text-slate-200 hover:border-cyan-400/40 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            Student Sign In
          </Link>
          <Link
            href="/register"
            data-cursor-label="Register"
            className="rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 shadow-[0_0_24px_rgba(250,204,21,0.3)] transition hover:brightness-105"
          >
            Register Now
          </Link>
        </div>

        {/* Mobile Toggle */}
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/5 p-2 text-slate-200 lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>

      {/* Mobile Menu Drawer */}
      {mobileOpen ? (
        <div className="mx-auto mt-2 max-w-6xl rounded-2xl border border-white/10 bg-[#0d1018]/95 p-4 backdrop-blur-xl lg:hidden">
          <ul className="flex flex-col gap-1.5">
            {NAV_LINKS.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(link.href);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`block rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/35"
                        : "text-slate-200 hover:bg-white/10"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
            <li className="mt-1 border-t border-white/10 pt-2">
              <Link
                href="/student/login"
                onClick={() => setMobileOpen(false)}
                className={`block rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
                  pathname?.startsWith("/student")
                    ? "bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-400/35"
                    : "text-cyan-200 hover:bg-white/10"
                }`}
              >
                Student Sign In
              </Link>
            </li>
            <li>
              <a
                href={PROGRAM_CONFIG.contact.linkedinHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium text-sky-300 transition-colors hover:bg-white/10"
              >
                <Linkedin className="h-4 w-4" />
                <span>LinkedIn</span>
              </a>
            </li>
          </ul>
        </div>
      ) : null}
    </header>
  );
}
