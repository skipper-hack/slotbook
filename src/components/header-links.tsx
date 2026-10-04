"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function HeaderLinks({ admin }: { admin: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/", label: "Find a room" },
    { href: "/bookings", label: "My bookings" },
    ...(admin ? [{ href: "/admin", label: "Review requests" }] : []),
  ];

  return (
    <nav className="nav-links" aria-label="Main navigation">
      {items.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
