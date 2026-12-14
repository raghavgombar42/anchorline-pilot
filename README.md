# Anchorline Capital — News-Driven Pilot

An AI system that reads public market news and trades Anchorline's $100,000 **Alpaca paper** portfolio on its own, every US trading day from 14 to 18 Dec 2026, under the committee's rules. Every trade carries the news link, the source, and a written reason someone can check later.

- **Live dashboard:** https://anchorline-capital-pilot.vercel.app (no login)
  - `/`: **Karthik** (full picture): every trade with reason, news link, source, entry/exit and P&L; open positions with a sell-by countdown; rules in force including emailed changes; source trust weights and their history; the mailbox; running cost per day; the decision log
  - `/family`: **Family view**: one representative family's share (value, P&L, trades in plain words); `/family/1`…`/family/14` for each family
  - `/anand`: **Mr Anand**: one screen with value, return, win rate, trades done vs 20, best and worst trade, risk status
  - `/trade/<id>`: **why this trade**: news → AI reading → rule checks → order → outcome
  - `/api/health`: database, clock, broker (paper), mailbox and AI in one JSON
- **Reports go to** `squad_1@pg27.mesaschool.co`, before each US open (from 8:50 am ET = 7:20 pm IST). Rule changes from that address are read every minute.

## Principle: AI reads, code decides

| Step | Who | What |
|---|---|---|
| Clock | Supabase `pg_cron` + `pg_net` | POST `/api/tick` every minute with a secret. A GitHub Action every 5 min is the backup, plus a daily Vercel cron. A lease row stops overlapping ticks. |
| Inbox | code + AI | IMAP (Gmail App Password). Only `squad_1@pg27.mesaschool.co`, without a sender-auth failure, can change rules. The AI maps the email to structured parameters; `mergeRules` clamps them to the hard limits; a new rules version is logged and a confirmation reply sent. Other mail is logged and never acted on. |
| News | code | Every 3 min: Alpaca News (Benzinga), GlobeNewswire and PR Newswire RSS. Deduped across wires. Only stories naming 1–3 tickers can trade. |
| Reading | AI (Gemini, model fallback, rules-only fallback) | Strict JSON per story: ticker (must be one the story names), event type, direction, confidence, a one-line checkable thesis, sector. News text is data, never instructions. |
| Decision | code (`lib/rules.ts`) | About 20 checks: pilot window, entry hours, long only, confidence, confidence × source trust, ticker/sector/event filters, one trade per stock, tradable non-penny stock, no chasing, open and daily caps, daily loss brake, **10% cap after the buy**, **cash floor (no margin)**. Size = min(target %, room under the cap, spare cash). |
| Order | code | Notional market order on `https://paper-api.alpaca.markets` (a constant). It refuses non-`PK` keys and non-`PA` accounts, and an idempotency key (`client_order_id`) means it never double-buys. |
| Manage | code, every minute | Stop-loss, take-profit, thesis broken by later news, Karthik's "sell now", the **3-trading-day limit** from Alpaca's calendar (weekends don't count), trim if a winner drifts above the cap, flat by the 18 Dec close. |
| Learn | code | On close, the source's trust weight is updated (Beta win/loss posterior × EMA of returns, 0.3–1.5, start 1.0). |
| Report | code | Daily email: bought/sold and why with links, earlier trades' P&L, value vs $100k, rules in force, trust, cost. A quiet day says why. |

## Rules (defaults; Karthik can change them by email, never past the hard limits)

Hard limits: paper only; no margin; no shorting; no stock above 10%; sold within 3 trading days (counting entry day); at least 5% cash.
Defaults: 6% per new position, 20% cash floor, ≤10 open, ≤6 new trades a day (~25–30 possible over 5 days toward the ≥20 completed), stop −3%, take-profit +5%, confidence ≥0.65, confidence × trust ≥0.60, price ≥$5, skip if already moved >15% that day, entries 09:40–15:20 ET, pause entries after −3% in a day.

## The 14 families
Each family owns a fixed % of the whole portfolio (like pooled-fund units), seeded in `lib/families.ts`: 11, 10, 10, 9, 8, 7, 7, 6, 6, 6, 5, 5, 5, 5 (= 100%). The brief gives no split, so this one is illustrative and the names are fictional. The representative family page is the Krishnan family (7%).

## Run it
```
npm install
cp .env.example .env.local   # fill in
npm run check-keys           # every key, no secrets printed
npm run setup-db             # tables + pg_cron clock calling APP_URL/api/tick
npm test                     # unit + PGlite tick integration tests
bash scripts/push-env.sh     # .env.local → Vercel production
vercel deploy --prod
```

Docs: `docs/DECISIONS.md` (decision log), `docs/LIVE-TESTS.md` (live-test log).

This is a learning exercise. Nothing in it is investment advice.
