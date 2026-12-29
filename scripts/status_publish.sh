#!/usr/bin/env bash
# Keep GET /status fresh: regenerate the measured snapshot and, if it changed,
# commit + push so CI (deploy.yml) redeploys the worker with current numbers.
# Runs once daily (bounded to <=1 deploy/day of status churn). Measured-only.
set -euo pipefail
cd "$(dirname "$0")/.."

# Refuse to publish from a damaged tree. On 2026-12-29 the worker's entry file was found missing from
# this working tree (cause unknown); a push from that state triggers a deploy that cannot build.
if [ ! -s src/index.ts ] || git status --porcelain -- src/index.ts | grep -q '^.D\|^D'; then
  echo "status_publish: REFUSED: src/index.ts is missing from the working tree; restore it (git restore --source=HEAD --worktree -- src/index.ts) and find what removed it" >&2
  exit 1
fi

python3 -I scripts/status_report.py >/dev/null 2>&1

# Only act if the bundled snapshot actually changed.
if git diff --quiet -- src/status_snapshot.ts; then
  echo "status_publish: snapshot unchanged, nothing to deploy"
  exit 0
fi

export GH_TOKEN="${GH_TOKEN_CLASSIC:-$(git credential fill <<< $'protocol=https\nhost=github.com\n' 2>/dev/null | sed -n 's/^password=//p')}"
git add src/status_snapshot.ts docs/STATUS.md
# Public commits are signed Grey Ridge, set explicitly (never inherited from whatever the machine default is).
GR_NAME="$(git config --local user.name || true)"; GR_EMAIL="$(git config --local user.email || true)"
if [ -z "$GR_NAME" ] || [ -z "$GR_EMAIL" ] || printf '%s %s' "$GR_NAME" "$GR_EMAIL" | grep -qiE 'claude|anthropic|codex|openai'; then
  GR_NAME="Grey Ridge"; GR_EMAIL="ops@greyridgesignals.ai"
fi
# An empty staged diff is "nothing to commit"; anything else that stops the commit is a real failure.
if git diff --cached --quiet -- src/status_snapshot.ts docs/STATUS.md; then
  echo "status_publish: nothing to commit"
  exit 0
fi
if ! git -c user.name="$GR_NAME" -c user.email="$GR_EMAIL" commit -q -m "chore(x402): refresh measured /status snapshot (auto)"; then
  echo "status_publish: FAILED: git commit returned an error (staged changes were not committed)" >&2
  exit 1
fi
git push origin main 2>&1 | tail -2
echo "status_publish: pushed fresh snapshot, CI will redeploy"
