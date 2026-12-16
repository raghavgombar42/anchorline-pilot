# Live-test log

Times in IST. Each entry: what was run against the real services, and the result.

| When | Test | Result |
|---|---|---|
| 14 Dec 4:50 pm | Press-release RSS (GlobeNewswire, PR Newswire) + Gemini reader on 8 real stories | 15 of 40 items ticker-tagged; AI returned 1 possible buy (GNL, 0.70) and 7 "none" with reasons. Reader is strict, as intended. |
| 14 Dec 4:55 pm | Unit + PGlite tick integration tests | 50/50 pass |
| 14 Dec 5:00 pm | Deploy, pages signed out | /, /anand, /family, /how-it-works all 200; /api/health 503 (keys not yet set) |
| 15 Dec night | UI review at 1440 px and 375 px on demo data (screenshots in `docs/screenshots/`) | Fixed: trade drawer trapped in an animated parent (now a portal), cost-chart labels clipped, screening table too long (now scrolls with counts), header too tall on mobile (no longer sticky there). |
| 15 Dec night | tsc, 51 unit + integration tests, `next build` | All pass |
| 15 Dec 7:20 pm | Go-live: new Supabase project (Mumbai), tables + pg_cron every minute, Vercel env, GitHub repo, deploy | Clock healthy; broker PAPER PA36…; 90 stories pulled; first AI ticks hit Gemini 503 "high demand" and a cut-off JSON reply, so ticks ran past Vercel's 60 s limit. Fixed: AI reader now works inside a 38 s budget, 10 stories per call, retries next tick on overload. After fix: ticks complete, signals created, 15 Dec report queued (held until the desk mailbox works). |
| 15 Dec 7:25 pm | Desk Gmail App Password | Blocked by Google ("We couldn't verify that it's you") on the new account. Email steps paused; reports and replies queue and send once the mailbox is set. |
| 16 Dec 2:15 pm | Overnight review (US session 15 Dec) | **No trades.** The news step failed on every tick from 7:20 pm (1,136 errors): a stored timestamp came back from Supabase as a plain string and was parsed as JSON again. PGlite tests didn't show it. Fixed with a safe reader + regression test (56 tests). First tick after the fix: 10 stories read, 7 signals. |
| 16 Dec 2:20 pm | Alpaca account guard | Paper account set to margin multiplier 1 and shorting off via the API (was multiplier 1 already, shorting on). Buying power now $100,000 = cash. |
| 16 Dec 2:35 pm | New pages live (29214d3, 766a6f1) | All 12 routes return 200 signed out. /health reads margin ×1 and no-shorting back from Alpaca (both ok); pg_cron tick 5.1 s. /selftest 22/22 pass on the deployed code. /brief shows 117 stories in 18 h, 12 flagged; several flagged tickers are non-US listings (OVS, HLE, GULD) that the "Tradable asset" check rejects. |
| 16 Dec 4:00 pm | Desk email connected (personal Gmail, alias-only) | check-keys: IMAP + SMTP login ok with the App Password. Health `ok: true`, email connected. Held 15 Dec daily report sent to squad_1 at 4:01 pm IST (1 sent, 0 failed). Live self-test: alias → alias email read from INBOX and ignored as own mail; rules unchanged (v1, cap 10%); broker 0 orders, 0 positions, cash ≥ 0. Self-test's commit check compared full vs short SHA (false alarm), fixed in fdb435f. |
