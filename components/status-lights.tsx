import { db } from "@/lib/server";
import { aiConfigured } from "@/lib/ai";
import { mailConfigured } from "@/lib/mail";
import { alpacaConfigured } from "@/lib/alpaca";

type Light = { label: string; ok: boolean | null; detail: string };

/** Clock, broker, email, AI: green = working on the last tick, amber = not set up yet, red = failing. */
export async function StatusLights() {
  const lights: Light[] = [];
  try {
    const d = await db();
    const [t] = await d.q(`select v, at from al_kv where k='last_tick'`);
    const v = t ? (typeof t.v === "string" ? JSON.parse(t.v) : t.v) : null;
    const age = t ? Math.round((Date.now() - new Date(t.at).getTime()) / 1000) : null;
    lights.push({ label: "Clock", ok: age === null ? null : age < 240, detail: age === null ? "No tick yet" : `Last tick ${age < 90 ? `${age}s` : `${Math.round(age / 60)} min`} ago` });
    const err = (k: string) => (v?.[k] && typeof v[k] === "object" && "error" in v[k] ? String(v[k].error) : null);
    const brokerErr = err("market") ?? err("portfolio") ?? err("sync");
    lights.push({ label: "Alpaca (paper)", ok: !alpacaConfigured() ? null : v ? !brokerErr : null, detail: !alpacaConfigured() ? "Keys not set" : brokerErr ?? (v?.market?.open ? "Connected · market open" : "Connected · market closed") });
    const mailErr = err("inbox") ?? err("outbox");
    lights.push({ label: "Email", ok: !mailConfigured() ? null : v ? !mailErr : null, detail: !mailConfigured() ? "Mailbox not set" : mailErr ?? "Inbox read and outbox sent on the last tick" });
    const [ai] = await d.q(`select ok, model, at from al_llm_calls order by at desc limit 1`);
    lights.push({ label: "AI reader", ok: !aiConfigured() ? null : ai ? !!ai.ok : true, detail: !aiConfigured() ? "Rules-only" : ai ? `${ai.ok ? "Last call OK" : "Last call failed (fallback in use)"} · ${ai.model}` : "Ready" });
  } catch {
    lights.push({ label: "Database", ok: false, detail: "Not reachable" });
  }
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="System status">
      {lights.map((l) => (
        <li key={l.label} title={l.detail} className="flex items-center gap-1.5 text-[12px] text-ink-2">
          <span className={`size-2 rounded-full ${l.ok === null ? "bg-warn" : l.ok ? "bg-up live-dot" : "bg-down"}`} aria-hidden />
          <span>{l.label}</span>
          <span className="sr-only">: {l.detail}</span>
        </li>
      ))}
    </ul>
  );
}
