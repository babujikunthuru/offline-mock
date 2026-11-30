#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
MODELS_DIR="$ROOT_DIR/models"
MANIFEST="$MODELS_DIR/manifest.json"
TIER="base"
ONLY=""
PIN=false
VERIFY_ONLY=false
FAILED=false
PYTHON="${PYTHON:-python3}"

usage() {
  cat <<'EOF'
Usage: fetch_models.sh [--tier base|standard|high] [--only <name>] [--pin] [--verify-only]
With --verify-only, every manifest entry is checked (or only the selected --only entry).
Otherwise --tier downloads that tier and all lower tiers.
EOF
}

while (($#)); do
  case "$1" in
    --tier)
      (($# >= 2)) || { usage >&2; exit 2; }
      TIER="$2"
      shift 2
      ;;
    --only)
      (($# >= 2)) || { usage >&2; exit 2; }
      ONLY="$2"
      shift 2
      ;;
    --pin)
      PIN=true
      shift
      ;;
    --verify-only)
      VERIFY_ONLY=true
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

case "$TIER" in
  base|standard|high) ;;
  *) echo "Invalid tier '$TIER'; expected base, standard, or high." >&2; exit 2 ;;
esac

command -v "$PYTHON" >/dev/null 2>&1 || { echo "$PYTHON is required to read models/manifest.json." >&2; exit 2; }
command -v curl >/dev/null 2>&1 || { echo "curl is required for resumable model downloads." >&2; exit 2; }
if command -v sha256sum >/dev/null 2>&1; then
  HASH_COMMAND="sha256sum"
elif command -v shasum >/dev/null 2>&1; then
  HASH_COMMAND="shasum"
else
  echo "sha256sum or shasum is required to verify model downloads." >&2
  exit 2
fi

if [[ ! -f "$MANIFEST" ]]; then
  echo "Model manifest not found: $MANIFEST" >&2
  exit 2
fi

manifest_rows() {
  "$PYTHON" -c '
import json, pathlib, sys
manifest_path, tier, only, verify_only = sys.argv[1:]
rank = {"base": 1, "standard": 2, "high": 3}
with open(manifest_path, encoding="utf-8") as source:
    manifest = json.load(source)
for entry in manifest["models"]:
    if only and only not in (entry["name"], entry["model"]):
        continue
    if not verify_only and rank[entry["tier"]] > rank[tier]:
        continue
    destination = pathlib.PurePosixPath(entry["destination"])
    filename = pathlib.PurePosixPath(entry["filename"])
    if destination.is_absolute() or ".." in destination.parts or len(filename.parts) != 1:
        raise SystemExit("Unsafe destination or filename in manifest: " + entry["name"])
    values = (entry["name"], entry["model"], entry["destination"], entry["filename"],
              entry["download_url"], entry["sha256"], str(entry["size"]))
    print("\t".join(values))
' "$MANIFEST" "$TIER" "$ONLY" "$VERIFY_ONLY"
}

pin_manifest() {
  local asset_name="$1" digest="$2"
  "$PYTHON" -c '
import json, sys
path, name, digest = sys.argv[1:]
with open(path, encoding="utf-8") as source:
    manifest = json.load(source)
matches = [entry for entry in manifest["models"] if entry["name"] == name]
if len(matches) != 1:
    raise SystemExit("Expected one manifest entry named " + name)
matches[0]["sha256"] = digest
matches[0]["hash_source"] = "Locally computed SHA-256; manually verified before --pin"
with open(path, "w", encoding="utf-8", newline="\n") as target:
    json.dump(manifest, target, indent=2, ensure_ascii=False)
    target.write("\n")
' "$MANIFEST" "$asset_name" "$digest"
}

hash_file() {
  if [[ "$HASH_COMMAND" == "sha256sum" ]]; then
    sha256sum "$1" | awk '{print tolower($1)}'
  else
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  fi
}

extract_archive() {
  local archive="$1" destination="$2"
  case "$archive" in
    *.tar.bz2|*.tbz2) tar -xjf "$archive" -C "$destination" ;;
    *.tar.gz|*.tgz) tar -xzf "$archive" -C "$destination" ;;
    *.tar.xz|*.txz) tar -xJf "$archive" -C "$destination" ;;
    *.zip)
      if command -v unzip >/dev/null 2>&1; then
        unzip -oq "$archive" -d "$destination"
      else
        echo "unzip is required to extract $archive" >&2
        return 1
      fi
      ;;
  esac
}

printf '%-34s %14s  %s\n' "MODEL" "SIZE (bytes)" "STATUS"
printf '%-34s %14s  %s\n' "----------------------------------" "--------------" "----------"

ROWS="$(manifest_rows)"
if [[ -z "$ROWS" ]]; then
  echo "No manifest entries match the requested tier/name." >&2
  exit 2
fi

while IFS=$'\t' read -r asset_name model destination filename url expected size; do
  target_dir="$MODELS_DIR/$destination"
  target="$target_dir/$filename"
  status="MISSING"
  mkdir -p "$target_dir"

  if [[ -f "$target" ]]; then
    if [[ "$expected" == "PIN_ME" ]]; then
      if [[ "$PIN" == true ]]; then
        digest="$(hash_file "$target")"
        echo "WARNING: pinning $asset_name; confirm you manually verified this exact upstream file."
        pin_manifest "$asset_name" "$digest"
        expected="$digest"
        status="OK"
      else
        status="UNPINNED"
        echo "WARNING: $asset_name has no verified SHA-256 (PIN_ME); file is not trusted."
      fi
    else
      actual="$(hash_file "$target")"
      if [[ "$actual" != "$expected" ]]; then
        echo "BAD HASH: $asset_name; deleting the tampered file." >&2
        rm -f -- "$target"
        status="BAD HASH"
        FAILED=true
      else
        status="OK"
      fi
    fi
  elif [[ "$VERIFY_ONLY" != true ]]; then
    echo "Downloading $asset_name..."
    if curl --fail --location --retry 3 --continue-at - --output "$target" "$url"; then
      if [[ "$expected" == "PIN_ME" ]]; then
        digest="$(hash_file "$target")"
        if [[ "$PIN" == true ]]; then
          echo "WARNING: pinning $asset_name; confirm you manually verified this exact upstream file."
          pin_manifest "$asset_name" "$digest"
          status="OK"
        else
          status="UNPINNED"
          echo "WARNING: $asset_name has no verified SHA-256 (PIN_ME); downloaded file is not trusted."
        fi
      else
        actual="$(hash_file "$target")"
        if [[ "$actual" != "$expected" ]]; then
          echo "BAD HASH: $asset_name; deleting the downloaded file." >&2
          rm -f -- "$target"
          status="BAD HASH"
          FAILED=true
        else
          status="OK"
        fi
      fi
    else
      echo "Download failed for $asset_name; any partial file is retained for resume." >&2
      status="MISSING"
      FAILED=true
    fi
  else
    echo "MISSING: $asset_name"
  fi

  if [[ -f "$target" && "$status" == "OK" ]]; then
    if ! extract_archive "$target" "$target_dir"; then
      status="MISSING"
      FAILED=true
    fi
  fi

  printf '%-34s %14s  %s\n' "$asset_name" "$size" "$status"
  if [[ "$status" == "BAD HASH" ]]; then FAILED=true; fi
done <<< "$ROWS"

if [[ "$FAILED" == true ]]; then
  exit 1
fi
