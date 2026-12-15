#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
game=../../games/iron-foundry/dist-console
case "${1:-}" in
  --host-only) name=Workshop ;;
  "") name=WorkshopConsole
      test -s "$game/index.html" || { echo "Run npm run build:console in games/iron-foundry first" >&2; exit 1; }
      if find "$game" -type l | grep -q .; then echo "Refusing linked assets" >&2; exit 1; fi ;;
  *) echo "Usage: build.sh [--host-only]" >&2; exit 1 ;;
esac
args=(-c release)
if [[ "$name" == WorkshopConsole ]]; then args+=(--arch arm64 --arch x86_64); fi
swift build "${args[@]}"
bin="$(swift build "${args[@]}" --show-bin-path)"
stage=$(mktemp -d .build/stage.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
app="$stage/$name.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
cp "$bin/Console" "$app/Contents/MacOS/"
cp Info.plist "$app/Contents/"
if [[ "$name" == Workshop ]]; then
  plutil -replace CFBundleIdentifier -string io.stoudt.WorkshopHost "$app/Contents/Info.plist"
  plutil -replace CFBundleName -string "Workshop Host" "$app/Contents/Info.plist"
else
  ditto "$game" "$app/Contents/Resources/Game"
fi
codesign --force --sign "${WORKSHOP_SIGN_IDENTITY:--}" "$app"
codesign --verify --strict "$app"
if [[ -d ".build/$name.app" ]]; then mv ".build/$name.app" "$stage/previous.app"; fi
mv "$app" .build/
echo "$PWD/.build/$name.app"
