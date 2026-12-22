#!/bin/bash
# Launch only private synthetic training. A separate Studio process controls capture.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
unset WORKSHOP_ANTHROPIC_API_KEY ANTHROPIC_API_KEY OPENAI_API_KEY OBS_WEBSOCKET_PASSWORD WORKSHOP_APPROVED
if [[ ! -x tools/console/.build/Workshop.app/Contents/MacOS/Console || ! -d tools/workshop/node_modules ]]; then
  echo 'Build the host first. See tools/first-spark/README.md.'
  exit 1
fi
exec node tools/first-spark/host.mjs "practice-$(date +%Y%m%d-%H%M%S)" --synthetic training
