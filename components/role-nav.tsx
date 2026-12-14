"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ROLES = [
  { href: "/", label: "Karthik", sub: "Full picture", match: (p: string) => p === "/" || p.startsWith("/trade") },
  { href: "/family", label: "Family", sub: "One family's share", match: (p: string) => p.startsWith("/family") },
  { href: "/anand", label: "Mr Anand", sub: "Summary", match: (p: string) => p.startsWith("/anand") },
];

export function RoleNav() {
  const p = usePathname() ?? "/";
  return (
    <nav aria-label="Choose a view" className="flex rounded-xl border border-line bg-paper p-1 shadow-[var(--shadow-card)]">
      {ROLES.map((r) => {
        const on = r.match(p);
        return (
          <Link
            key={r.href}
            href={r.href}
            aria-current={on ? "page" : undefined}
            className={`rounded-lg px-3 py-1.5 text-left transition-colors ${on ? "bg-navy text-paper" : "text-ink-2 hover:bg-ivory"}`}
          >
            <span className="block text-[13px] font-medium leading-tight">{r.label}</span>
            <span className={`hidden text-[10.5px] leading-tight sm:block ${on ? "text-brass-100/80" : "text-ink-3"}`}>{r.sub}</span>
          </Link>
        );
      })}
    </nav>
  );
}
