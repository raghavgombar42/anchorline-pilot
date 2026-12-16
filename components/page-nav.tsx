"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  ["/", "Overview"],
  ["/trades", "Trades"],
  ["/#rules", "Rules"],
  ["/#mail", "Mailbox"],
  ["/weeks", "Weekly"],
  ["/brief", "Pre-market brief"],
  ["/sources", "Sources"],
  ["/costs", "Costs"],
  ["/health", "Health"],
  ["/selftest", "Self-test"],
  ["/how-it-works", "How it works"],
  ["/why", "Why"],
] as const;

export function PageNav() {
  const p = usePathname() ?? "/";
  return (
    <nav aria-label="Pages" className="mx-auto flex max-w-[1200px] gap-1 overflow-x-auto px-4 pb-2 text-[12.5px] sm:px-6">
      {PAGES.map(([href, label]) => {
        const on = href === "/" ? p === "/" : !href.startsWith("/#") && p.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`whitespace-nowrap rounded-md px-2.5 py-1 transition-colors ${on ? "bg-navy/10 font-medium text-navy" : "text-ink-3 hover:bg-paper hover:text-navy"}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
