import os from "node:os";
import path from "node:path";
import postgres from "postgres";

// One tiny interface over two engines: Supabase Postgres in production (DATABASE_URL set),
// an in-process PGlite for local runs and tests. Same SQL for both. (Pattern from the mid-term build.)

export type Row = Record<string, any>;
export interface Db {
  q<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const SCHEMA = `
create table if not exists al_stories (
  id text primary key,
  source text not null,
  headline text not null,
  summary text not null default '',
  url text not null,
  symbols jsonb not null default '[]',
  published_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  status text not null default 'new',
  note text
);
create index if not exists al_stories_status on al_stories(status, published_at);

create table if not exists al_signals (
  id uuid primary key default gen_random_uuid(),
  story_id text not null references al_stories(id),
  ticker text not null,
  event_type text not null,
  direction text not null,
  confidence numeric not null,
  thesis text not null,
  sector text,
  model text,
  source text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'candidate',
  effective_score numeric,
  checks jsonb not null default '[]',
  decision text,
  unique (story_id, ticker)
);
create index if not exists al_signals_status on al_signals(status, created_at);

create table if not exists al_trades (
  id uuid primary key default gen_random_uuid(),
  signal_id uuid references al_signals(id),
  story_id text references al_stories(id),
  ticker text not null,
  source text not null,
  headline text not null,
  url text not null,
  news_at timestamptz,
  event_type text,
  thesis text not null,
  reason text not null,
  confidence numeric,
  trust_at_entry numeric,
  effective_score numeric,
  rules_version integer,
  checks jsonb not null default '[]',
  status text not null default 'pending',
  entry_client_id text unique not null,
  entry_order_id text,
  notional numeric,
  qty numeric,
  entry_price numeric,
  opened_at timestamptz,
  trade_date text,
  deadline_date text,
  exit_reason text,
  exit_client_id text unique,
  exit_order_id text,
  exit_price numeric,
  closed_at timestamptz,
  pnl numeric,
  pnl_pct numeric,
  learned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists al_trades_status on al_trades(status);
create unique index if not exists al_trades_one_live_per_ticker on al_trades(ticker) where status in ('pending','open','closing');

-- Karthik's changes that start later ("from Thursday") or end ("for today only"): applied by the tick when due.
-- A second, clearly labelled link to the same announcement, added when the original link stops opening for readers.
alter table al_trades add column if not exists alt_url text;
alter table al_trades add column if not exists alt_note text;

create table if not exists al_rule_schedule (
  id serial primary key,
  due_at timestamptz not null,
  changes jsonb not null,
  close_positions jsonb not null default '"none"',
  summary text not null,
  email_id text,
  kind text not null,
  done_at timestamptz,
  applied_version int
);

create table if not exists al_rules (
  version serial primary key,
  params jsonb not null,
  created_at timestamptz not null default now(),
  origin text not null,
  email_id text,
  summary text not null,
  refused jsonb not null default '[]'
);

create table if not exists al_inbound (
  message_id text primary key,
  uid bigint,
  received_at timestamptz,
  from_addr text,
  subject text,
  body text,
  kind text,
  parsed jsonb,
  rules_version integer,
  note text,
  folder text,
  processed_at timestamptz not null default now()
);
alter table al_inbound add column if not exists folder text;

create table if not exists al_outbox (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null,
  to_addr text not null,
  subject text not null,
  body text not null,
  html text,
  in_reply_to text,
  idem_key text unique not null,
  status text not null default 'queued',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  last_error text,
  message_id text
);
create index if not exists al_outbox_queue on al_outbox(status, next_attempt_at);

create table if not exists al_source_trust (
  source text primary key,
  label text not null,
  alpha numeric not null default 2,
  beta numeric not null default 2,
  ema_ret numeric not null default 0,
  trades integer not null default 0,
  wins integer not null default 0,
  weight numeric not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists al_trust_history (
  id bigserial primary key,
  at timestamptz not null default now(),
  source text not null,
  trade_id uuid,
  ticker text,
  pnl_pct numeric,
  win boolean,
  weight_before numeric,
  weight_after numeric
);

create table if not exists al_llm_calls (
  id bigserial primary key,
  at timestamptz not null default now(),
  purpose text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric not null default 0,
  ok boolean not null,
  ms integer,
  error text
);
create index if not exists al_llm_calls_at on al_llm_calls(at);

create table if not exists al_snapshots (
  at timestamptz primary key,
  equity numeric not null,
  cash numeric not null,
  long_value numeric not null,
  open_positions integer not null
);

create table if not exists al_families (
  id integer primary key,
  name text not null,
  contact text not null,
  share_pct numeric not null,
  city text not null default 'Coimbatore'
);

create table if not exists al_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  type text not null,
  ticker text,
  trade_id uuid,
  message text not null,
  detail jsonb not null default '{}'
);
create index if not exists al_events_at on al_events(at);

create table if not exists al_leases (
  name text primary key,
  holder text,
  until timestamptz not null default now()
);

alter table al_snapshots add column if not exists spy numeric;

create table if not exists al_ticks (
  id bigserial primary key,
  at timestamptz not null default now(),
  source text,
  ms integer,
  ok boolean,
  steps jsonb
);
create index if not exists al_ticks_at on al_ticks(at);

create table if not exists al_kv (
  k text primary key,
  v jsonb not null,
  at timestamptz not null default now()
);
`;

export const localDevOnly = () => process.env.NODE_ENV === "development" && process.env.USE_REAL_SERVICES !== "1";

// One instance per process, even when Next bundles this module into several routes.
const G = globalThis as unknown as { __anchorlineDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!G.__anchorlineDb) {
    G.__anchorlineDb = (process.env.DATABASE_URL && !localDevOnly() ? pgDb(process.env.DATABASE_URL) : liteDb(process.env.PGLITE_DIR ?? path.join(os.tmpdir(), "anchorline-pglite"))).catch((e) => {
      G.__anchorlineDb = undefined;
      throw e;
    });
  }
  return G.__anchorlineDb;
}

/** For tests: a fresh in-memory database. */
export async function memoryDb(): Promise<Db> {
  const db = await liteDb(undefined);
  await db.q(SCHEMA);
  return db;
}

export async function ensureSchema(db: Db) {
  await db.q(SCHEMA);
}

/** On Vercel every function instance opens its own connections, and Supabase's session
 *  pooler (port 5432) allows only 15 clients in total. The transaction pooler (same host,
 *  port 6543) is built for serverless, so use it there. Nothing here needs session state:
 *  the clock lease is a row, not an advisory lock, and prepared statements are off. */
export function serverlessUrl(url: string, onVercel = !!process.env.VERCEL): string {
  const u = url.trim();
  return onVercel ? u.replace(/(pooler\.supabase\.com):5432\//, "$1:6543/") : u;
}

/** At most `n` tasks at once; the rest wait their turn. */
function limiter(n: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T,>(task: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>((r) => waiting.push(r));
    active++;
    try {
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

const PG_MAX = 3;

async function pgDb(url: string): Promise<Db> {
  const sql = postgres(serverlessUrl(url), { max: PG_MAX, idle_timeout: 5, max_lifetime: 60 * 5, connect_timeout: 10, prepare: false, onnotice: () => {} });
  // postgres.js pipelines extra queries onto a busy connection when more run at once than it has
  // connections. Supabase's transaction pooler never answers a pipelined query, so the page hangs
  // (found 1 Dec: four parallel dashboard queries hung; each alone took ~50 ms). Never run more
  // statements at once than there are connections. A transaction holds one slot until it ends;
  // statements inside it use its own connection.
  const slot = limiter(PG_MAX);
  const wrap = (s: postgres.Sql | postgres.TransactionSql, inTx: boolean): Db => ({
    q: async (text, params = []) =>
      inTx ? ((await s.unsafe(text, params as any[])) as any) : slot(async () => (await s.unsafe(text, params as any[])) as any),
    tx: async (fn) => {
      if (inTx) return fn(wrap(s, true));
      return slot(() => (sql.begin(async (t) => fn(wrap(t, true))) as unknown) as Promise<any>);
    },
    close: async () => { await sql.end({ timeout: 2 }); },
  });
  return wrap(sql, false);
}

async function liteDb(dir: string | undefined): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = dir ? new PGlite(dir) : new PGlite();
  let inTx = false;
  const self: Db = {
    q: async (text, params = []) => {
      if (params.length === 0 && /;\s*\S/.test(text)) {
        await lite.exec(text);
        return [];
      }
      const r = await lite.query(text, params as any[]);
      return r.rows as any;
    },
    tx: async (fn) => {
      if (inTx) return fn(self);
      inTx = true;
      try {
        return await lite.transaction(async (t) => {
          const inner: Db = {
            q: async (text, params = []) => (await t.query(text, params as any[])).rows as any,
            tx: async (f) => f(inner),
            close: async () => {},
          };
          return fn(inner);
        });
      } finally {
        inTx = false;
      }
    },
    close: async () => { await lite.close(); },
  };
  if (dir) await self.q(SCHEMA);
  return self;
}

/** Parse a jsonb value that may come back as text (PGlite) or already parsed (postgres.js).
 *  A jsonb string such as an ISO timestamp comes back as a plain JS string: keep it as is. */
export function J(x: any): any {
  if (typeof x !== "string") return x;
  try {
    return JSON.parse(x);
  } catch {
    return x;
  }
}
