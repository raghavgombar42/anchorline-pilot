import { timingSafeEqual } from "node:crypto";
import { ensureSchema, getDb, type Db } from "./db";
import { seed } from "./pilot";

let ready: Promise<Db> | null = null;
export function db(): Promise<Db> {
  if (!ready)
    ready = (async () => {
      const d = await getDb();
      await ensureSchema(d);
      await seed(d);
      return d;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

/** The clock endpoint is not public: pg_cron and the GitHub Action send the secret. */
export function authorisedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const url = new URL(req.url);
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") || url.searchParams.get("key") || "";
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const scrub = (s: unknown) =>
  String((s as Error)?.message ?? s).replace(/postgres(ql)?:\/\/\S+/gi, "<url>").replace(/[\w.-]+\.(supabase|pooler)\.[\w.]+/gi, "<host>").replace(/[A-Za-z0-9_\-]{24,}/g, "…").slice(0, 200);
