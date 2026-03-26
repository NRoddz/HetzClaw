#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

packages=(
  bash
  zsh
  curl
  wget
  git
  git-lfs
  gh
  jq
  yq
  ripgrep
  fd-find
  zip
  unzip
  tar
  rsync
  tree
  file
  less
  procps
  dnsutils
  iputils-ping
  netcat-openbsd
  openssh-client
  ca-certificates
  gnupg
  python3
  python3-pip
  python3-venv
  pipx
  build-essential
  make
  gcc
  g++
  pkg-config
  ffmpeg
  imagemagick
  poppler-utils
  tesseract-ocr
  sqlite3
  postgresql-client
  default-mysql-client
  redis-tools
)

if [[ "${OPENCLAW_INSTALL_NODEJS:-false}" == "true" ]]; then
  packages+=(nodejs npm)
fi

apt-get update
apt-get install -y --no-install-recommends "${packages[@]}"
rm -rf /var/lib/apt/lists/*

ln -sf /usr/bin/fdfind /usr/local/bin/fd
ln -sf /usr/bin/python3 /usr/local/bin/python

git lfs install --system || true
