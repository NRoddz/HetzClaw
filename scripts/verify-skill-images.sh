#!/usr/bin/env bash
set -euo pipefail

LOCAL_GATEWAY_IMAGE="${OPENCLAW_IMAGE:-openclaw-gateway-skills:latest}"
LOCAL_SANDBOX_COMMON_IMAGE="${OPENCLAW_SANDBOX_COMMON_IMAGE:-openclaw-sandbox-common-skills:latest}"
LOCAL_SANDBOX_BROWSER_IMAGE="${OPENCLAW_SANDBOX_BROWSER_IMAGE:-openclaw-sandbox-browser-skills:latest}"

verify_image() {
  local image="$1"
  shift

  echo "Verifying ${image}"
  docker run --rm --entrypoint sh "${image}" -c '
    set -eu
    for binary in "$@"; do
      command -v "$binary"
    done
  ' sh "$@"
}

verify_image "${LOCAL_GATEWAY_IMAGE}" \
  openclaw git jq python3 uv ffmpeg convert pdftotext tesseract rg fd docker pnpm go clawhub gemini summarize blogwatcher gog songsee

verify_image "${LOCAL_SANDBOX_COMMON_IMAGE}" \
  git jq python3 uv ffmpeg convert pdftotext tesseract rg fd pnpm go

verify_image "${LOCAL_SANDBOX_BROWSER_IMAGE}" \
  git jq python3 uv ffmpeg convert pdftotext tesseract rg fd node npm pnpm go
