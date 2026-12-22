#!/bin/bash
# Install the operator-only launcher on this Mac. No key or pairing data is bundled.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/opt/node@24/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
command -v op >/dev/null
node -e 'if (+process.versions.node.split(".")[0] < 24) process.exit(1)'
dest="$HOME/Applications/Live Workshop.app"
mkdir -p "$HOME/Applications"
if [[ -e "$dest" ]]; then echo "Move the previous Live Workshop app aside before installing." >&2; exit 1; fi
stage=$(mktemp -d "$HOME/Applications/.workshop.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
app="$stage/Live Workshop.app"
tools="$app/Contents/Resources/tools"
mkdir -p "$app/Contents/MacOS" "$tools/first-spark" "$tools/workshop/src"
swiftc -O -target "$(uname -m)-apple-macosx13.0" -parse-as-library tools/console/Sources/Console/*.swift -o "$app/Contents/MacOS/LiveWorkshop"
plist="$app/Contents/Info.plist"
cp tools/console/Info.plist "$plist"
plutil -replace CFBundleIdentifier -string io.stoudt.LiveWorkshop "$plist"
plutil -replace CFBundleExecutable -string LiveWorkshop "$plist"
plutil -replace CFBundleName -string 'Live Workshop' "$plist"
plutil -insert WorkshopLive -bool YES "$plist"
plutil -remove NSMicrophoneUsageDescription "$plist"
plutil -remove NSSpeechRecognitionUsageDescription "$plist"
cp tools/first-spark/{live,bridge,session,studio}.mjs "$tools/first-spark/"
cp tools/workshop/src/*.ts "$tools/workshop/src/"
rm "$tools/workshop/src/"{cli,session}.ts
cp tools/workshop/package{,-lock}.json "$tools/workshop/"
(cd "$tools/workshop" && npm ci --omit=dev --ignore-scripts --no-fund --no-audit)
node --input-type=module - "$tools/first-spark/live.mjs" <<'JS'
import {prepare} from './tools/first-spark/session.mjs';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const {sessions}=await import(pathToFileURL(process.argv[2]));
const [{gameDir}]=Object.values(sessions).map(name=>prepare(name));
// Every change is opened in this browser before the MacBook gets it.
execFileSync('npx',['playwright','install','chromium'],{cwd:gameDir,stdio:'inherit'});
JS
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
mv "$app" "$dest"
echo "$dest"
