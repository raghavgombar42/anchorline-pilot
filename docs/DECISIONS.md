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
