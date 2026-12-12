#!/usr/bin/env bash
# Read-only G0 preflight. Does not run eval:run or select a provider.
# Run both checks so a missing agreement cannot hide missing or stale scores.
set -uo pipefail
rc=0
if ! VARDE_REQUIRE_COMPLETE=1 pnpm --filter @varde/tools-docs exec vitest run test/anthropic-checklist.test.ts; then
  echo "0.13: provider checklist incomplete"
  rc=1
fi
if ! pnpm --filter @varde/tools-eval exec vitest run test/run.test.ts test/report-triple.test.ts test/call.test.ts ||
   ! pnpm --filter @varde/tools-eval eval:score -- --check; then
  echo "0.14: missing or outdated evaluation, ratings or model selection"
  rc=1
fi
if [ "$rc" -eq 0 ]; then
  echo "G0 evidence verified. This does not approve sending documents or conversations."
else
  echo "G0 closed. No provider calls made."
fi
exit "$rc"
