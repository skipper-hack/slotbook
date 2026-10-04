import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarCheck, MapPin } from "lucide-react";
import { currentMember } from "@/lib/member";
import { HeaderLinks } from "@/components/header-links";
import { SignOut } from "@/components/sign-out";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Slotbook — Coworking room bookings", template: "%s | Slotbook" },
  description: "Find a coworking meeting room, request a time and track your bookings.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const member = await currentMember();

  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="site-header">
          <div className="container header-inner">
            <Link href="/" className="brand">
              <span className="brand-mark"><CalendarCheck size={20} aria-hidden="true" /></span>
              Slotbook<span className="brand-dot" aria-hidden="true">.</span>
            </Link>
            <HeaderLinks admin={member?.admin ?? false} />
            <div className="header-account">
              {member ? (
                <>
                  <span className="member-name" title={member.name}>{member.name}</span>
                  <SignOut />
                </>
              ) : (
                <Link className="button secondary small" href="/auth">
                  Sign in <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="container footer-inner">
            <span>Slotbook <span className="footer-divider" aria-hidden="true">/</span> Demo workspace</span>
            <span><MapPin size={15} aria-hidden="true" /> Bucharest, Romania</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
