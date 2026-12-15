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
