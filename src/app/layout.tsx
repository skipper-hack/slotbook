import type { Metadata } from "next";
import Link from "next/link";
import { currentMember } from "@/lib/member";
import { workspace } from "@/lib/workspace";
import { HeaderLinks } from "@/components/header-links";
import { SignOut } from "@/components/sign-out";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: workspace.name, template: `%s | ${workspace.name}` },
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
            <Link href={member?.admin ? "/admin" : "/"} className="brand">{workspace.name}</Link>
            <HeaderLinks admin={member?.admin ?? false} />
            <div className="header-account">
              {member ? (
                <>
                  <span className="member-name" title={member.name}>{member.name}</span>
                  <SignOut />
                </>
              ) : (
                <Link className="button secondary small" href="/auth">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
