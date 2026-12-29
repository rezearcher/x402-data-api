#!/usr/bin/env bash
# Append a price tick to the committed provenance archive and, if the baked TS
# snapshot changed, commit + push so CI (deploy.yml, fires on src/**) redeploys
# the Worker with the fresh history. The TIME moat compounds one tick per run.
# Runs ~every 6h via cron (bounded: <=4 deploys/day of archive churn).
set -euo pipefail
cd "$(dirname "$0")/.."

# Refuse to publish from a damaged tree (2026-12-29: the worker's entry file was found missing here).
if [ ! -s src/index.ts ] || git status --porcelain -- src/index.ts | grep -q '^.D\|^D'; then
  echo "provenance_publish: REFUSED: src/index.ts is missing from the working tree; restore it and find what removed it" >&2
  exit 1
fi

python3 -I scripts/provenance_snapshot.py || { echo "provenance_publish: generator failed"; exit 0; }

if git diff --quiet -- src/provenance_snapshot.ts; then
  echo "provenance_publish: snapshot unchanged, nothing to deploy"
  exit 0
fi

export GH_TOKEN="${GH_TOKEN_CLASSIC:-$(git credential fill <<< $'protocol=https\nhost=github.com\n' 2>/dev/null | sed -n 's/^password=//p')}"
git add src/provenance_snapshot.ts data/provenance_archive.json
# Public commits are signed Grey Ridge, set explicitly (never inherited from whatever the machine default is).
GR_NAME="$(git config --local user.name || true)"; GR_EMAIL="$(git config --local user.email || true)"
if [ -z "$GR_NAME" ] || [ -z "$GR_EMAIL" ] || printf '%s %s' "$GR_NAME" "$GR_EMAIL" | grep -qiE 'claude|anthropic|codex|openai'; then
  GR_NAME="Grey Ridge"; GR_EMAIL="ops@greyridgesignals.ai"
fi
# An empty staged diff is "nothing to commit"; anything else that stops the commit is a real failure.
if git diff --cached --quiet -- src/provenance_snapshot.ts data/provenance_archive.json; then
  echo "provenance_publish: nothing to commit"
  exit 0
fi
if ! git -c user.name="$GR_NAME" -c user.email="$GR_EMAIL" commit -q -m "chore(x402): append provenance tick + refresh baked archive (auto)"; then
  echo "provenance_publish: FAILED: git commit returned an error (staged changes were not committed)" >&2
  exit 1
fi
git push origin main 2>&1 | tail -2
echo "provenance_publish: pushed fresh archive, CI will redeploy"
