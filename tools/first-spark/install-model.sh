#!/bin/bash
set -euo pipefail
umask 077
dir="$HOME/Library/Application Support/Co-op Mode/models"
mkdir -p "$dir"
name=ggml-large-v3-turbo.bin
revision=5359861c739e955e79d9a303bcbc70fb988958b1
sha=1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69
cd "$dir"
if [[ -f "$name" ]]; then
  printf '%s  %s\n' "$sha" "$name" | shasum -a 256 -c -
  exit
fi
temp="$(mktemp model.XXXXXXXX)"
trap 'rm -f "$temp"' EXIT
curl --fail --silent --show-error --location --retry 2 --max-time 900 \
  "https://huggingface.co/ggerganov/whisper.cpp/resolve/$revision/$name" -o "$temp"
printf '%s  %s\n' "$sha" "$temp" | shasum -a 256 -c -
mv -n "$temp" "$name"
