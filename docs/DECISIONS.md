# Decision log

Where the brief is ambiguous, the safer reading is chosen and written down here.

| # | Decision | Why |
|---|---|---|
| 1 | "Sold within three trading days" = held across at most 3 trading sessions **counting the entry day** (Mon buy → sold by Wed close), counted on Alpaca's trading calendar | The stricter of the two readings. Weekends and holidays don't count. Sells start 20 min before the close on the last day, so a failed order still has ~20 one-minute retries. |
| 2 | Everything is flat by the 18 Dec close | Positions opened 17–18 Dec must also close to count as completed trades. |
| 3 | 10% cap is checked before the buy (with a 0.5-point margin), re-checked every minute, and a winner above the cap is trimmed back to 9% | The brief says "no single stock may be more than 10%"; prices drift after the buy. |
| 4 | "Never run out of cash" = only `cash` is spent, never buying power; at least 20% of equity is kept in cash (hard floor 5%); no shorting | Paper accounts come with margin. Not using it keeps cash ≥ 0 by construction. |
| 5 | Long only | Shorting needs margin, which conflicts with #4. Negative news is still read: it can close a position early ("thesis broken"). |
| 6 | Quality gate before pacing: confidence ≥ 0.65 and confidence × source trust ≥ 0.60; at most 6 entries/day and 2 per minute | "A trade without a good reason is worse than no trade." Pacing spreads entries out; it never lowers the bar. |
| 7 | Only stories naming 1–3 tickers go to the AI; the AI's ticker must be one the story names | Stops "stocks to watch" lists and stops the model inventing a ticker. |
| 8 | Signals expire 60 min after market-hours news; overnight news is valid until 75 min after the open | News gets priced in quickly; the analyst's job is "before the open". |
| 9 | Source trust: Beta(2,2) prior on win/loss × (1 + 10 × EMA of return, clamped ±0.4), bounded 0.3–1.5 | Simple, explainable, moves meaningfully within ~3 trades, and a bad source can't drop to zero from one fluke. |
| 10 | Rule changes are accepted only from the exact address `squad_1@pg27.mesaschool.co`, and not if Gmail recorded an SPF/DKIM/DMARC failure for it | "Other emails may arrive." Spoofed or third-party mail is logged and never acted on. |
| 11 | Emailed changes go through `mergeRules`: hard limits clamp (stricter wins) and the reply explains each clamp. Instructions that can't be mapped to a parameter become "notes" given to the news reader, shown on the dashboard and in the reply | Follows Karthik from then on, without letting an email loosen paper-only, no margin, 10% or 3 days. |
| 12 | Gmail **App Password** (SMTP + IMAP) instead of OAuth | Mid-term lesson: a Testing-mode OAuth refresh token died after 7 days. App Passwords don't expire. |
| 13 | Daily report from 8:50 am ET (7:20 pm IST) on each pilot trading day, plus a final report after the 18 Dec close; one per day (idempotency key) | "Each evening before the US market opens." |
| 14 | Pages read only the database (the tick writes broker state each minute) | A slow broker can never make a page fail. "A link that does not open scores zero." |
| 15 | Postgres via the Supabase transaction pooler with a concurrency limiter; JSON inserts cast `$n::text::jsonb`; trading dates stored as `YYYY-MM-DD` text | Mid-term live lessons (pipelined queries hang on the pooler; JSON came back as text). Found in testing: `date` columns came back as JS Dates and broke the deadline maths. |
| 16 | Cost = tokens × Gemini list price, logged per call; free tier bills $0 | Karthik asked for the cost of running each day; we report what it would cost on a paid key. |
| 17 | Family split illustrative (11/10/10/9/8/7/7/6/6/6/5/5/5/5) | The brief gives none; pro-rata pooled ownership is the simplest fair reading. |
| 18 | **Pacing for the shorter window (15–18 Dec, 4 trading days).** 5% per position, ≤8 new a day, ≤2 a minute, ≤15 open, 20% cash floor (15 × 5% = 75% ≤ 80% investable). Mon 15: up to 8 → sold by Wed 17. Tue 16: up to 7 (open cap) → sold by Thu/Fri. Wed 17: only slots freed by stop/take-profit. Fri 18: up to 8, sold the same afternoon (the 3-day deadline is capped at the pilot end). Ceiling ≈ 23–30 completed. | The quality gate never relaxes to hit 20. If news is thin, the count can fall short; that is the brief's own priority. |
| 19 | Tables prefixed `al_` (and indexes `al_…`) so the build can live in the mid-term Supabase project without touching its tables; a test with decoy mid-term tables proves it | Raghav can paste one existing connection string instead of creating a project. |
| 20 | Inbox AND `[Gmail]/Spam` read every minute; Karthik's mail found in Spam is processed and moved to the inbox; each email's folder is logged | Mid-term lesson: Gmail put 7 of 13 graders' replies in Spam although SPF/DKIM/DMARC passed. |
| 21 | Every email is From and Reply-To the desk address (the one in the form), and the envelope sender is the same | Mid-term lesson: send from the expected address. |
| 22 | One fixed subject: `Anchorline daily report — Tue 15 Dec 2026`, to squad_1 only, once per pilot trading day from 7:20 pm IST, quiet days included | Mid-term lesson: exact formats. |
| 23 | Each news feed retries with backoff on failure (skipped 3 → 6 → 12 → 30 min), logged; other feeds continue | Component-map feedback: define the loops for feeds. |
| 24 | Live self-test never emails squad_1 and never places a test order (it emails the desk's `+selftest` alias, checks it's ignored, and reconciles broker orders against stored reasons) | Every position must come from a news event; the evaluator's inbox gets only real reports and replies. |
| 25 | Trade timestamps: the lease, outbox retry and tick all use the tick's own clock | Found in testing: mixing wall-clock and tick time made ticks skip. |
| 26 | /how-it-works is a component map: Input / AI / Code / Output, with only the two true model steps (news reader, email → rules parser) in the AI column, a feedback-loop diagram plus the last real trust updates, and a feed-loop table (cadence, dedupe, retry/backoff, failure) | Mid-term component-map feedback. |
| 27 | Design review uses a local DEMO database (`scripts/seed-demo.ts`, banner "DEMO DATA" shown); production never sets DEMO and reads only the live tables | Lets the UI be reviewed before keys exist, without fake data ever reaching the live dashboard. |

## 28. Rolling weeks after the 14–18 Dec window (16 Dec)
The brief's test window was 14–18 Dec; the submission deadline moved to 16 Dec with no change to the window, and Mon 14 Dec was missed. Raghav chose to keep the system running in rolling Monday–Friday weeks to 31 Dec (`PILOT_END`, env-overridable). Every page and email says the 14 Dec day was missed. `/weeks` reports each week on its own (start→end value, S&P 500 same days, trades, win rate, worst fall, AI cost), so the brief's week can still be judged alone.

## 29. Margin and shorting switched off on the account itself (16 Dec)
Code already refused shorts and kept a cash floor. As a second line of defence the Alpaca paper account is set to margin multiplier 1 and `no_shorting: true` through the account configurations API (`scripts/lock-account.ts`). `/health` reads both back from the broker on every visit.

## 30. Benchmark, readiness verdict and compliance board (16 Dec)
Ideas taken from a classmate's dashboard, built independently here: S&P 500 (SPY, Alpaca IEX feed) measured from the close before the first live session; a rules-based "Ready for real money?" verdict (≥20 trades, zero breaches, links on every trade, beat the S&P 500, worst fall <5%, no clock gap >10 min in market hours), which is evidence and not advice; a live compliance board; tick history; self-test page; pre-market brief; sources ledger with "considered, not used"; costs with named assumptions; INR at the ECB reference rate (Frankfurter).

## 31. Desk mailbox on a personal Gmail, alias-only (16 Dec)
Google blocked App Passwords on the new desk account, and the mid-term's mailbox must stay untouched because that build may still be reviewed. So the desk runs on Raghav's personal Gmail through a plus-alias (`DESK_ALIAS`, e.g. name+anchorline@gmail.com). In alias mode the IMAP search itself asks only for unread mail **to the alias or from Karthik's exact address**, dated 15 Dec or later, and each message is checked again in code (`acceptMail`, 5 tests). Nothing else in the inbox is opened, stored, shown on the dashboard or marked read. Reports and replies are sent From/Reply-To the alias, so Karthik's replies come back to it.

## 32. Every week ends with nothing held (16 Dec)
Moving the pilot end to 31 Dec had quietly removed the "sold by 18 Dec" cap, so trades bought on 17–18 Dec would have closed the following week and the brief's window would have ended short of completed trades. Now every position is sold within 3 trading days **and** by the Friday close of its week (`deadlineFor`). Each rolling week stands on its own, no position is carried over a weekend gap, and every trade bought in 14–18 Dec is completed inside that window. Selling earlier than 3 days is always allowed by the brief.

## 33. Karthik can restrict sources; hard-limit requests are refused, not noted (16 Dec)
Tested 14 realistic Karthik emails against the live Gemini reader (all parsed as intended). Two gaps fixed: (a) "only trade on press releases / stop using Benzinga" had no rule to map to; `blocked_sources` now exists and is enforced by code (check "Source allowed"). (b) A free-text request such as "allow margin" used to become a note for the news reader; any request touching margin, shorting, leverage or live money is now listed as refused in the reply and never stored as an instruction. The reply also no longer says "applied" when nothing changed.

## 34. Anand mode, ₹ figures, printable family statement (16 Dec)
Mr Anand's view shows what his "everything into the hottest story" idea would have done: each session's most confident long idea, all-in from open to close (Alpaca daily bars), next to the S&P 500 and the real portfolio. Never traded. The family view shows ₹ at the ECB reference rate and can be printed or saved as PDF. The 16 Dec daily report states the 15 Dec outage plainly.

## 35. Every buy first opens its news link (16 Dec)
A link audit of the first eight trades found two news pages that refuse readers (UNH on finanzen.ch, STM on abcbourse.com: HTTP 403 "Access Denied", also in a real browser) and one in Japanese (AMZN). The brief scores a link that doesn't open as zero. Now, before any order, the link is opened like a reader's browser would: it must answer 2xx and be in English (check "News link opens"). A publisher that refuses readers is remembered (kv `bad_link_domains`) and skipped. The three trades already bought keep their original link and get a second, labelled link to the same announcement from a page that opens (CNBC, RTTNews), checked by the same code.

## 36. Scheduled rule changes and a backup email reader (16 Dec)
"From Thursday…" or "for today only…" used to be applied at once. The reader now returns a start and end date, which code checks (a past, malformed or >30-day date means "now"). A later start is stored in `al_rule_schedule` and applied by the tick at 4:00 am ET that day, on top of whatever rules are then in force; "today only" is undone at 4:00 am ET the next day. The reply says "scheduled, nothing changes yet". If Gemini is down for 15 tries (~15 min), a regex reader handles the common, unambiguous phrasings (per-stock cap, cash, trades a day, pause/resume, sell all, stop-loss, take-profit, hold days, tickers, sectors); its result still passes the hard limits, and the reply says the backup reader was used.

## 37. Fourth source and two optional context feeds (16 Dec)
Business Wire's RSS (the third big US press-release wire, tickers in "(NYSE: XYZ)" tags) joins Benzinga, GlobeNewswire and PR Newswire. SEC 8-K filings were considered and left out: the live feed lists item numbers, not what happened. Two free APIs can only block or shrink a trade, never start one: Finnhub's earnings calendar (no buy if earnings fall before the sell-by date) and FRED's VIX (half size when VIX ≥ 30). Both switch on when FINNHUB_API_KEY / FRED_API_KEY are set; without them the checks say "not checked".

## 38. Steadier source trust (16 Dec)
One −4.5% loss cut GlobeNewswire's trust from 1.00 to 0.69, which would have blocked most of its stories on a single result. The prior is now 5 wins / 5 losses and returns move trust more gently, so one loss takes a source to about 0.87, three losses to about 0.73 and six to about 0.58. Weights were recomputed from every closed trade. Ideas for this round came from studying two classmates' builds; no code or text was copied.

## 39. A timed-out tick no longer blocks the next two (16 Dec)
Roughly once an hour a tick hit Vercel's 60-second limit and died holding a 3-minute lock, so two more minutes were skipped (gaps 12:29, 13:20, 14:10, 15:10 UTC). The lock now lasts 58 s, the AI reading step stops at 32 s into the tick, and at most 3 link checks run per tick.

## 40. What the first session's losses taught (16 Dec)
First live session: 8 buys, 3 closed, all at the stop-loss (WULF −3.1%, ABM −4.6%, HRMY −3.5%), on a day the S&P 500 fell 1.1% (the portfolio fell 0.75%, so it still beat the index). The records show why:
- All 8 buys were placed 9:40–9:43 am ET, the first minutes of trading, on news released hours before the open. Opening prices swing most, and the news was partly priced in. New trades now start at 10:00 ET (rules v2, owner's change) and at most 2 buys go in per 30 minutes, so one bad minute can't hit every position.
- HRMY was read as a takeover target, but Harmony was the BUYER ("To Acquire Neurelis"). Code now overrides the model: a story where the company is buying is "acquirer", never a buy signal by itself.
- RSVR was bought at $11.80 against a $11.75-per-share cash offer: no upside left. A cash takeover target is now bought only if the price is at least the stop-loss % below the offer ("Room to the deal price").
