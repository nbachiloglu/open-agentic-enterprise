#!/bin/sh
# models-fetch: idempotent, sha256-verified download of the pinned model files
# into ./models (bind-mounted, git-ignored). Runs as the host user (UID:GID)
# so files are not root-owned. Exits non-zero on checksum mismatch.
#
# Pinned files (see DECISIONS.md D-20261222-model-pins):
#   chat:       Qwen3-4B-Instruct-2507 Q4_K_M GGUF (Apache-2.0), ~2.5 GB
#   embeddings: bge-base-en-v1.5 f16 GGUF (MIT), ~219 MB
#
# The pin list lives in a temp file so the main shell can `exit 1` directly
# (a piped `while` loop runs in a subshell whose exit code is lost).
set -eu

MODEL_DIR="${MODEL_DIR:-/models}"
PINS_FILE="$(mktemp)"
trap 'rm -f "$PINS_FILE"' EXIT

cat > "$PINS_FILE" <<'PINS'
Qwen3-4B-Instruct-2507-Q4_K_M.gguf|3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597|https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf
bge-base-en-v1.5-f16.gguf|88360fdf8521af0ac08d43818bd272da679ab97c685d9b273c48efd01a4187c2|https://huggingface.co/CompendiumLabs/bge-base-en-v1.5-gguf/resolve/main/bge-base-en-v1.5-f16.gguf
PINS

mkdir -p "$MODEL_DIR"

while IFS='|' read -r file sha url; do
  [ -n "$file" ] || continue
  dest="$MODEL_DIR/$file"
  if [ -f "$dest" ]; then
    actual=$(sha256sum "$dest" | awk '{print $1}')
    if [ "$actual" = "$sha" ]; then
      echo "OK       $file (already present, checksum matches)"
      continue
    fi
    echo "MISMATCH $file (checksum differs; re-downloading)"
  else
    echo "MISSING  $file (downloading)"
  fi
  curl -fL --retry 3 --connect-timeout 30 -o "$dest.part" "$url"
  actual=$(sha256sum "$dest.part" | awk '{print $1}')
  if [ "$actual" != "$sha" ]; then
    echo "ERROR    $file: checksum mismatch after download" >&2
    echo "  expected: $sha" >&2
    echo "  actual:   $actual" >&2
    rm -f "$dest.part"
    exit 1
  fi
  mv "$dest.part" "$dest"
  echo "DONE     $file (downloaded, checksum verified)"
done < "$PINS_FILE"

# Final verification pass: every pinned file must exist with the pinned
# checksum, otherwise exit non-zero.
while IFS='|' read -r file sha _url; do
  [ -n "$file" ] || continue
  dest="$MODEL_DIR/$file"
  if [ ! -f "$dest" ]; then
    echo "ERROR    $file: missing after fetch" >&2
    exit 1
  fi
  actual=$(sha256sum "$dest" | awk '{print $1}')
  if [ "$actual" != "$sha" ]; then
    echo "ERROR    $file: checksum mismatch after download" >&2
    exit 1
  fi
done < "$PINS_FILE"

echo "All pinned models present and verified in $MODEL_DIR"