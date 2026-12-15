#!/usr/bin/env bash
# Copy every non-empty variable from .env.local to Vercel (production). Values never printed.
set -u
cd "$(dirname "$0")/.."
while IFS='=' read -r k v; do
  v="${v%$'\r'}"
  [[ -z "$k" || "$k" =~ ^# ]] && continue
  [[ -z "$v" ]] && continue
  printf '%s' "$v" | vercel env add "$k" production --force >/dev/null 2>&1 && echo "set $k" || echo "FAILED $k"
done < .env.local
