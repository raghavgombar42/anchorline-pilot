import { MISSED_DAY_NOTE } from "@/lib/time";
import Link from "next/link";
import { PageNav } from "./page-nav";
import { RoleNav } from "./role-nav";

export function Shell({ children, status }: { children: React.ReactNode; status: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="z-30 print:hidden sm:sticky sm:top-0 border-b border-line bg-ivory/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-navy font-display text-[18px] text-brass-100">A</span>
            <span className="leading-tight">
              <span className="block font-display text-[19px] text-navy">Anchorline Capital</span>
              <span className="block text-[11px] uppercase tracking-[0.14em] text-ink-3">News-driven pilot · paper account</span>
            </span>
          </Link>
          <RoleNav />
          <div className="ml-auto">{status}</div>
        </div>
        <PageNav />
      </header>
      {process.env.DEMO === "1" && <div className="bg-warn px-4 py-1.5 text-center text-[12px] font-medium text-paper">DEMO DATA — local design review only, not the live pilot</div>}
      {process.env.DEMO !== "1" && <div className="border-b border-line bg-brass-100/60 px-4 py-1.5 text-center text-[12px] text-ink-2">{MISSED_DAY_NOTE}</div>}
      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <footer className="mx-auto max-w-[1200px] px-4 pb-10 print:hidden text-[12px] text-ink-3 sm:px-6">
        Paper trading on Alpaca with pretend money ($100,000). Prices are real; nothing here is real money or investment advice. Times in IST unless marked ET.{" "}
        <Link className="underline underline-offset-4" href="/how-it-works">How it works</Link> ·{" "}
        <Link className="underline underline-offset-4" href="/health">System health</Link> ·{" "}
        <a className="underline underline-offset-4" href="/api/health">Health JSON</a> ·{" "}
        <a className="underline underline-offset-4" href="https://github.com/raghavgombar42/anchorline-pilot">Source code</a>
      </footer>
    </div>
  );
}
