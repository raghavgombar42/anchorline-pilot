#!/usr/bin/env bash
# One command from "keys pasted into .env.local" to "live". Stops at the first failing step.
#   bash scripts/go-live.sh
# Order: keys check → tests → database + clock → env vars to Vercel → GitHub push → deploy → live self-test.
set -euo pipefail
cd "$(dirname "$0")/.."
step() { echo; echo "━━ $* ━━"; }

step "1/7 Required values in .env.local"
missing=0
for k in ALPACA_KEY_ID ALPACA_SECRET_KEY DESK_EMAIL DESK_APP_PASSWORD DATABASE_URL GEMINI_API_KEY CRON_SECRET APP_URL; do
  v=$(grep -E "^$k=" .env.local | head -1 | cut -d= -f2- || true)
  if [ -z "$v" ]; then echo "  missing: $k"; missing=1; else echo "  ok: $k"; fi
done
[ "$missing" = 0 ] || { echo "Fill the missing values (see ../SETUP-NOW.md), then run again."; exit 1; }

step "2/7 Every key works (no secrets printed)"
npx tsx --env-file=.env.local scripts/check-keys.ts | tee /tmp/al-keys.txt
if grep -q "❌" /tmp/al-keys.txt; then echo "Fix the ❌ above, then run again."; exit 1; fi

step "3/7 Tests"
npx vitest run

step "4/7 Database tables (al_*) + pg_cron clock every minute"
npx tsx --env-file=.env.local scripts/setup-db.ts

step "5/7 Env vars → Vercel production"
bash scripts/push-env.sh

step "6/7 GitHub push + Vercel deploy (deployment stamped with the commit)"
git add -A && (git diff --cached --quiet || git commit -qm "Go-live: configuration and docs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
SHA=$(git rev-parse HEAD)
if git remote get-url origin >/dev/null 2>&1; then git push -u origin main || echo "⚠ GitHub push failed: create the empty repo first (SETUP-NOW step 4)"; else echo "⚠ no GitHub remote"; fi
vercel deploy --prod --yes -b GIT_SHA="$SHA" -e GIT_SHA="$SHA" >/tmp/al-deploy.txt 2>&1 || { tail -20 /tmp/al-deploy.txt; exit 1; }
grep -E "Production|Aliased" /tmp/al-deploy.txt || true
vercel domains add anchorline-capital-pilot.vercel.app anchorline-pilot >/dev/null 2>&1 || true

step "7/7 Live self-test against production"
sleep 20
npx tsx --env-file=.env.local scripts/live-selftest.ts
