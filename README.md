# Anchorline Capital — News-Driven Pilot

An AI system that reads public market news and trades Anchorline's $100,000 **Alpaca paper** portfolio on its own, every US trading day, under the committee's rules. Every trade carries the news link, the source, and a written reason someone can check later.

**Window:** the brief's test window is 14–18 Dec 2026. Mon 14 Dec was missed (setup finished late); the system is live from the US session of Tue 15 Dec, and every page and report says so. It then keeps running in **rolling Monday–Friday weeks** to 31 Dec, each week reported on its own (`/weeks`), so the brief's week can be judged alone.

- **Live dashboard:** https://anchorline-capital-pilot.vercel.app (no login)
- **Reports go to** `squad_1@pg27.mesaschool.co` before each US open (from 8:50 am ET = 7:20 pm IST). Rule changes from that address are read every minute and confirmed by reply.

## The three views (brief) and the rest

| Path | For | What |
|---|---|---|
| `/` | **Karthik** (full picture) | Value vs $100k and vs the S&P 500, "Ready for real money?" verdict, live compliance board, trade blotter (news link, source, reason, entry/exit, P&L), rules in force and the change log from emails, source trust, mailbox, cost per day, screening log |
| `/family` | **A family** | One family's share (7%): value in $ and ₹, gain/loss, trades in plain words, printable statement. `/family/1`…`/family/14` for each family |
| `/anand` | **Mr Anand** | One-screen summary: value, return, vs S&P 500, win rate, trades done vs 20, readiness, risk status, and **Anand mode** (what "everything into the day's hottest story" would have done, never traded) |
| `/trades` | Karthik | Every trade with filters; **CSV export** at `/api/export/trades` |
| `/trade/<id>` | anyone | Why this trade: news → AI reading → every rule check → order → outcome |
| `/weeks` | Karthik | Week-by-week: start→end value, S&P 500 same days, trades, win rate, worst fall, AI cost |
| `/brief` | Karthik | Pre-market brief: what the news flagged overnight, positions due to be sold |
| `/sources` | Karthik | Four sources followed and why, learned trust, context feeds (link check, Finnhub earnings, FRED VIX), sources considered and not used |
| `/costs` | Karthik | AI cost by day, purpose and model, in $ and ₹, with named assumptions |
| `/health` | anyone | Clock, broker, **margin and shorting read back from Alpaca**, feeds, mailbox, recent ticks |
| `/selftest` | anyone | 22 safety rules run live against the deployed code |
| `/how-it-works`, `/why` | anyone | Component map (which steps are AI, which are code), the nine checks, what it will not do |
| `/api/health` | anyone | Database, clock, broker (paper), mailbox and AI in one JSON |

## Principle: AI reads, code decides

| Step | Who | What |
|---|---|---|
| Clock | Supabase `pg_cron` + `pg_net` | POST `/api/tick` every minute with a secret (GitHub Action every 5 min and a daily Vercel cron as backups). A lease row stops overlapping ticks; each tick is recorded in `al_ticks`. |
| Inbox | code + AI | IMAP (Gmail App Password). The desk is a personal Gmail used through a plus-alias: only mail **to the alias** or **from Karthik's exact address**, dated 15 Dec or later, is ever opened (`acceptMail`). Handled mail is tracked by Message-ID, so an email someone already opened is still acted on. Only `squad_1@pg27.mesaschool.co`, without a sender-auth failure, can change rules. The AI maps the email to structured parameters; `mergeRules` clamps them to the hard limits; a new rules version is logged and a confirmation reply sent. Requests that touch margin, shorting or live money are refused in the reply. Other mail is logged and never acted on. |
| News | code | Every 3 min: Alpaca News (Benzinga), GlobeNewswire and PR Newswire RSS. Deduped across wires. Only stories naming 1–3 tickers can trade. |
| Reading | AI (Gemini, model fallback, time budget, rules-only fallback) | Strict JSON per story: ticker (must be one the story names), event type, direction, confidence, a one-line checkable thesis, sector. News text is data, never instructions. |
| Decision | code (`lib/rules.ts`) | About 20 checks: pilot window, entry hours, long only, confidence, confidence × source trust, ticker/sector/event/source filters, one trade per stock, tradable US-listed non-penny stock, no chasing, open and daily caps, daily loss brake, **10% cap after the buy**, **cash floor (no margin)**. Size = min(target %, room under the cap, spare cash). |
| Order | code | Notional market order on `https://paper-api.alpaca.markets` (a constant). It refuses live keys and non-paper accounts, and a `client_order_id` means it never double-buys. Margin and shorting are also switched off on the account itself. |
| Manage | code, every minute | Stop-loss, take-profit, thesis broken by later news, Karthik's "sell now", the **3-trading-day limit** from Alpaca's calendar (counting the entry day), **never held over a weekend** (every Friday ends with nothing held), trim if a winner drifts above the cap. |
| Learn | code | On close, the source's trust weight is updated (Beta win/loss posterior × EMA of returns, 0.3–1.5, start 1.0). |
| Report | code | Daily email: bought/sold and why with links, earlier trades' P&L, value vs $100k and vs the S&P 500, rules in force, emails received, trust, cost, and any incident. A quiet day says why. |

## Rules (defaults; Karthik can change them by email, never past the hard limits)

Hard limits: paper only; no margin; no shorting; no stock above 10%; sold within 3 trading days (counting the entry day); at least 5% cash.
Defaults: 5% per new position, 20% cash floor, ≤15 open, ≤8 new trades a day, stop −3%, take-profit +5%, confidence ≥0.65, confidence × trust ≥0.60, price ≥$5, skip if already moved >15% that day, entries 09:40–15:20 ET, pause entries after −3% in a day, every position sold by Friday's close.

## The 14 families
Each family owns a fixed % of the whole portfolio (like pooled-fund units), seeded in `lib/families.ts`: 11, 10, 10, 9, 8, 7, 7, 6, 6, 6, 5, 5, 5, 5 (= 100%). The brief gives no split, so this one is illustrative and the names are fictional. The representative family page is the Krishnan family (7%).

## Run it
```
npm install
cp .env.example .env.local   # fill in
npm run check-keys           # every key, no secrets printed
npm run setup-db             # tables + pg_cron clock calling APP_URL/api/tick
npm test                     # unit + PGlite tick integration tests
npm run selftest             # live end-to-end check against the deployed app
npm run karthik-emails       # 14 realistic Karthik emails through the AI reader and the rails (sends nothing)
bash scripts/push-env.sh     # .env.local → Vercel production
vercel deploy --prod
```

Docs: `docs/DECISIONS.md` (decision log), `docs/LIVE-TESTS.md` (live-test log).

This is a learning exercise. Nothing in it is investment advice.
