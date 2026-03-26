#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
WORK_ROOT="${OPENCLAW_SKILLS_BUILD_ROOT:-/tmp/openclaw-skills-build}"
UPSTREAM_DIR="${WORK_ROOT}/openclaw-upstream"
LOG_PATH="${WORK_ROOT}/last-build.log"
UPSTREAM_REPO_URL="${OPENCLAW_UPSTREAM_REPO_URL:-https://github.com/openclaw/openclaw.git}"
UPSTREAM_REPO_REF="${OPENCLAW_UPSTREAM_REPO_REF:-main}"
UPSTREAM_GATEWAY_IMAGE="${OPENCLAW_UPSTREAM_GATEWAY_IMAGE:-ghcr.io/openclaw/openclaw:latest}"
LOCAL_GATEWAY_IMAGE="${OPENCLAW_IMAGE:-openclaw-gateway-skills:latest}"
LOCAL_SANDBOX_COMMON_IMAGE="${OPENCLAW_SANDBOX_COMMON_IMAGE:-openclaw-sandbox-common-skills:latest}"
LOCAL_SANDBOX_BROWSER_IMAGE="${OPENCLAW_SANDBOX_BROWSER_IMAGE:-openclaw-sandbox-browser-skills:latest}"
METADATA_PATH="${OPENCLAW_SKILLS_BUILD_METADATA_PATH:-${PROJECT_ROOT}/data/openclaw-skills-build.json}"

if [[ -z "${OPENCLAW_SKILLS_BUILD_METADATA_PATH:-}" && -d "/srv/hetzclaw/data/control-plane" ]]; then
  METADATA_PATH="/srv/hetzclaw/data/control-plane/openclaw-skills-build.json"
fi

rm -rf "${UPSTREAM_DIR}"
mkdir -p "${WORK_ROOT}"
: > "${LOG_PATH}"

log() {
  printf '==> %s\n' "$*"
}

run_logged() {
  "$@" >>"${LOG_PATH}" 2>&1
}

print_failure_tail() {
  local status=$?
  if [[ ${status} -eq 0 ]]; then
    return 0
  fi

  {
    echo "Skill image rebuild failed."
    echo "Detailed log: ${LOG_PATH}"
    echo "Recent log tail:"
    tail -n 120 "${LOG_PATH}" || true
  } >&2

  exit "${status}"
}

trap print_failure_tail EXIT

log "Cloning OpenClaw upstream (${UPSTREAM_REPO_REF})"
run_logged git clone --depth 1 --branch "${UPSTREAM_REPO_REF}" "${UPSTREAM_REPO_URL}" "${UPSTREAM_DIR}"

log "Pulling upstream gateway image"
run_logged docker pull "${UPSTREAM_GATEWAY_IMAGE}"

log "Building upstream sandbox base images"
(
  cd "${UPSTREAM_DIR}"
  docker build -t openclaw-sandbox:bookworm-slim -f Dockerfile.sandbox . >>"${LOG_PATH}" 2>&1
  docker build -t openclaw-sandbox-common:bookworm-slim -f Dockerfile.sandbox-common . >>"${LOG_PATH}" 2>&1
  docker build -t openclaw-sandbox-browser:bookworm-slim -f Dockerfile.sandbox-browser . >>"${LOG_PATH}" 2>&1
)

log "Building local gateway image (${LOCAL_GATEWAY_IMAGE})"
run_logged docker build \
  -t "${LOCAL_GATEWAY_IMAGE}" \
  --build-arg BASE_IMAGE="${UPSTREAM_GATEWAY_IMAGE}" \
  -f "${PROJECT_ROOT}/skills-images/Dockerfile.gateway" \
  "${PROJECT_ROOT}"

log "Building local common sandbox image (${LOCAL_SANDBOX_COMMON_IMAGE})"
run_logged docker build \
  -t "${LOCAL_SANDBOX_COMMON_IMAGE}" \
  --build-arg BASE_IMAGE="openclaw-sandbox-common:bookworm-slim" \
  -f "${PROJECT_ROOT}/skills-images/Dockerfile.sandbox-common" \
  "${PROJECT_ROOT}"

log "Building local browser sandbox image (${LOCAL_SANDBOX_BROWSER_IMAGE})"
run_logged docker build \
  -t "${LOCAL_SANDBOX_BROWSER_IMAGE}" \
  --build-arg BASE_IMAGE="openclaw-sandbox-browser:bookworm-slim" \
  -f "${PROJECT_ROOT}/skills-images/Dockerfile.sandbox-browser" \
  "${PROJECT_ROOT}"

log "Verifying local skills images"
run_logged "${PROJECT_ROOT}/scripts/verify-skill-images.sh"

upstream_version="$(docker run --rm --entrypoint openclaw "${UPSTREAM_GATEWAY_IMAGE}" --version | head -n 1 | tr -d '\r')"
local_version="$(docker run --rm --entrypoint openclaw "${LOCAL_GATEWAY_IMAGE}" --version | head -n 1 | tr -d '\r')"
upstream_commit="$(git -C "${UPSTREAM_DIR}" rev-parse HEAD)"
mkdir -p "$(dirname "${METADATA_PATH}")"
cat > "${METADATA_PATH}" <<JSON
{
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "upstreamRepoUrl": "${UPSTREAM_REPO_URL}",
  "upstreamRepoRef": "${UPSTREAM_REPO_REF}",
  "upstreamCommit": "${upstream_commit}",
  "upstreamGatewayImage": "${UPSTREAM_GATEWAY_IMAGE}",
  "upstreamGatewayVersion": "${upstream_version}",
  "localGatewayImage": "${LOCAL_GATEWAY_IMAGE}",
  "localGatewayVersion": "${local_version}",
  "localSandboxCommonImage": "${LOCAL_SANDBOX_COMMON_IMAGE}",
  "localSandboxBrowserImage": "${LOCAL_SANDBOX_BROWSER_IMAGE}"
}
JSON

echo "Built ${LOCAL_GATEWAY_IMAGE} (${local_version})"
echo "Built ${LOCAL_SANDBOX_COMMON_IMAGE}"
echo "Built ${LOCAL_SANDBOX_BROWSER_IMAGE}"
echo "Metadata written to ${METADATA_PATH}"
echo "Detailed log written to ${LOG_PATH}"

trap - EXIT
