# Live-test log

Times in IST. Each entry: what was run against the real services, and the result.

| When | Test | Result |
|---|---|---|
| 14 Dec 4:50 pm | Press-release RSS (GlobeNewswire, PR Newswire) + Gemini reader on 8 real stories | 15 of 40 items ticker-tagged; AI returned 1 possible buy (GNL, 0.70) and 7 "none" with reasons. Reader is strict, as intended. |
| 14 Dec 4:55 pm | Unit + PGlite tick integration tests | 50/50 pass |
| 14 Dec 5:00 pm | Deploy, pages signed out | /, /anand, /family, /how-it-works all 200; /api/health 503 (keys not yet set) |
| 15 Dec night | UI review at 1440 px and 375 px on demo data (screenshots in `docs/screenshots/`) | Fixed: trade drawer trapped in an animated parent (now a portal), cost-chart labels clipped, screening table too long (now scrolls with counts), header too tall on mobile (no longer sticky there). |
| 15 Dec night | tsc, 51 unit + integration tests, `next build` | All pass |
