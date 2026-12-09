#!/usr/bin/env bash
set -euo pipefail

DIDVAN_REPO="ZethRise/Didvan"
ZURVAN_REPO="ZethRise/Zurvan"
INSTALL_DIR="/usr/local/bin"
DATA_DIR="/var/lib/didvan"
CONFIG_DIR="/etc/didvan"
ZURVAN_DIR="/etc/zurvan"
ENV_FILE="$CONFIG_DIR/didvan.env"

C_RESET=$'\033[0m'
C_BOLD=$'\033[1m'
C_BLUE=$'\033[38;2;0;123;181m'
C_ORANGE=$'\033[38;2;240;135;0m'
C_GREY=$'\033[38;2;110;110;110m'
C_WHITE=$'\033[38;2;253;253;253m'

info() {
  printf "  %s▸%s %s\n" "$C_BLUE$C_BOLD" "$C_RESET" "$1"
}

fail() {
  printf "  %s✗%s %s\n" "$C_ORANGE$C_BOLD" "$C_RESET" "$1" >&2
  exit 1
}

if [ "$(id -u)" -ne 0 ]; then
  fail "Please run this installer as root (sudo bash <(curl -fsSL ...))"
fi

if [ "$(uname -s)" != "Linux" ]; then
  fail "Didvan server installer supports Linux only."
fi

RAW_ARCH="$(uname -m)"
case "$RAW_ARCH" in
  x86_64|amd64) ARCH="amd64" ;;
  aarch64|arm64) ARCH="arm64" ;;
  *) fail "Unsupported CPU architecture: $RAW_ARCH (supported: amd64, arm64)" ;;
esac

for dep in curl tar; do
  command -v "$dep" >/dev/null 2>&1 || fail "Missing required tool: $dep"
done

rand_hex() {
  local bytes="$1"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$bytes"
  else
    head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

rand_alnum() {
  local len="$1"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 "$((len * 2))" | tr -dc 'A-Za-z0-9' | head -c "$len"
  else
    head -c "$((len * 2))" /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$len"
  fi
}

pick_random_port() {
  local port
  for _ in $(seq 1 60); do
    if command -v shuf >/dev/null 2>&1; then
      port="$(shuf -i 10000-60000 -n 1)"
    else
      port="$(( (RANDOM % 50000) + 10000 ))"
    fi
    if ! ss -tuln 2>/dev/null | grep -qE "[:.]${port}[[:space:]]"; then
      echo "$port"
      return 0
    fi
  done
  echo "18443"
}

printf "\n"
printf "%s%s  ╔══════════════════════════════════════════════════════╗%s\n" "$C_BLUE" "$C_BOLD" "$C_RESET"
printf "%s%s  ║%s  %s◈ DIDVAN INSTALLER%s  %sLinux %s%s                     %s%s║%s\n" \
  "$C_BLUE" "$C_BOLD" "$C_RESET" "$C_WHITE$C_BOLD" "$C_RESET" "$C_GREY" "$ARCH" "$C_RESET" "$C_BLUE" "$C_BOLD" "$C_RESET"
printf "%s%s  ╚══════════════════════════════════════════════════════╝%s\n\n" "$C_BLUE" "$C_BOLD" "$C_RESET"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

mkdir -p "$DATA_DIR" "$CONFIG_DIR" "$ZURVAN_DIR"

DIDVAN_ASSET="didvan-linux-${ARCH}.tar.gz"
ZURVAN_ASSET="zurvan-linux-${ARCH}.tar.gz"
DIDVAN_URL="https://github.com/${DIDVAN_REPO}/releases/latest/download/${DIDVAN_ASSET}"
ZURVAN_URL="https://github.com/${ZURVAN_REPO}/releases/latest/download/${ZURVAN_ASSET}"

info "Downloading Didvan latest release (${DIDVAN_ASSET})..."
curl -fL --progress-bar "$DIDVAN_URL" -o "${TMP_DIR}/${DIDVAN_ASSET}" \
  || fail "Failed to download ${DIDVAN_URL}. Ensure a published release exists."

info "Downloading Zurvan Core latest release (${ZURVAN_ASSET})..."
curl -fL --progress-bar "$ZURVAN_URL" -o "${TMP_DIR}/${ZURVAN_ASSET}" \
  || fail "Failed to download ${ZURVAN_URL}. Ensure a published release exists."

mkdir -p "${TMP_DIR}/didvan" "${TMP_DIR}/zurvan"
tar -xzf "${TMP_DIR}/${DIDVAN_ASSET}" -C "${TMP_DIR}/didvan"
tar -xzf "${TMP_DIR}/${ZURVAN_ASSET}" -C "${TMP_DIR}/zurvan"

if systemctl is-active --quiet didvan.service 2>/dev/null; then
  info "Stopping running didvan.service for binary upgrade..."
  systemctl stop didvan.service
fi

info "Installing binaries to ${INSTALL_DIR}..."
install -m 755 "${TMP_DIR}/didvan/didvan-server" "${INSTALL_DIR}/didvan-server"
if [ -f "${TMP_DIR}/didvan/didvan-agent" ]; then
  install -m 755 "${TMP_DIR}/didvan/didvan-agent" "${INSTALL_DIR}/didvan-agent"
fi
if [ -f "${TMP_DIR}/didvan/didvan" ]; then
  install -m 755 "${TMP_DIR}/didvan/didvan" "${INSTALL_DIR}/didvan"
fi
install -m 755 "${TMP_DIR}/zurvan/zurvan" "${INSTALL_DIR}/zurvan"

FRESH_INSTALL="false"
if [ ! -f "$ENV_FILE" ]; then
  FRESH_INSTALL="true"
  PANEL_PORT="${DIDVAN_PORT:-$(pick_random_port)}"
  MASTER_KEY="${DIDVAN_MASTER_KEY:-$(rand_hex 32)}"
  PANEL_PATH="${DIDVAN_PANEL_PATH:-/$(rand_alnum 10 | tr '[:upper:]' '[:lower:]')}"
  umask 077
  cat > "$ENV_FILE" <<EOF
DIDVAN_LISTEN=0.0.0.0:${PANEL_PORT}
DIDVAN_PANEL_PATH=${PANEL_PATH}
DIDVAN_DATABASE_URL=sqlite://${DATA_DIR}/didvan.db
DIDVAN_MASTER_KEY=${MASTER_KEY}
DIDVAN_ZURVAN_BIN=${INSTALL_DIR}/zurvan
DIDVAN_ZURVAN_CONFIG=${ZURVAN_DIR}/config.toml
EOF
  chmod 600 "$ENV_FILE"
else
  PANEL_PORT="$(grep -E '^DIDVAN_LISTEN=' "$ENV_FILE" | head -n 1 | awk -F: '{print $NF}')"
  PANEL_PORT="${PANEL_PORT:-8443}"
  PANEL_PATH="$(grep -E '^DIDVAN_PANEL_PATH=' "$ENV_FILE" | head -n 1 | cut -d'=' -f2- || true)"
  PANEL_PATH="${PANEL_PATH:-/}"
fi

ADMIN_USER=""
ADMIN_PASS=""
if [ ! -f "${DATA_DIR}/didvan.db" ] || [ "$FRESH_INSTALL" = "true" ]; then
  ADMIN_USER="admin_$(rand_hex 3)"
  ADMIN_PASS="$(rand_alnum 20)"
  info "Generating local SuperAdmin credentials and initializing database..."
  "${INSTALL_DIR}/didvan-server" \
    --database-url "sqlite://${DATA_DIR}/didvan.db" \
    --init-only \
    --init-username "$ADMIN_USER" \
    --init-password "$ADMIN_PASS"
fi

if [ -d "/etc/systemd/system" ]; then
  if [ -f "${TMP_DIR}/didvan/didvan.service" ]; then
    install -m 644 "${TMP_DIR}/didvan/didvan.service" /etc/systemd/system/didvan.service
  else
    cat > /etc/systemd/system/didvan.service <<EOF
[Unit]
Description=Didvan Proxy Control Plane for Zurvan Core
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=${INSTALL_DIR}/didvan-server
EnvironmentFile=-${ENV_FILE}
StateDirectory=didvan
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=${DATA_DIR} ${ZURVAN_DIR} ${CONFIG_DIR}

[Install]
WantedBy=multi-user.target
EOF
  fi
  systemctl daemon-reload
  systemctl enable --now didvan.service
fi

SERVER_IP="$(curl -fsS --max-time 3 https://api.ipify.org 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || echo '127.0.0.1')"

printf "\n"
printf "%s%s  ╔══════════════════════════════════════════════════════╗%s\n" "$C_BLUE" "$C_BOLD" "$C_RESET"
printf "%s%s  ║%s  %s✓ DIDVAN INSTALLED & RUNNING%s                       %s%s║%s\n" \
  "$C_BLUE" "$C_BOLD" "$C_RESET" "$C_WHITE$C_BOLD" "$C_RESET" "$C_BLUE" "$C_BOLD" "$C_RESET"
printf "%s%s  ╚══════════════════════════════════════════════════════╝%s\n\n" "$C_BLUE" "$C_BOLD" "$C_RESET"
printf "  %sPanel URL%s    %shttp://%s:%s%s%s\n" "$C_GREY" "$C_RESET" "$C_WHITE$C_BOLD" "$SERVER_IP" "$PANEL_PORT" "$PANEL_PATH" "$C_RESET"
if [ -n "$ADMIN_USER" ]; then
  printf "  %sUsername%s     %s%s%s\n" "$C_GREY" "$C_RESET" "$C_WHITE$C_BOLD" "$ADMIN_USER" "$C_RESET"
  printf "  %sPassword%s     %s%s%s\n" "$C_GREY" "$C_RESET" "$C_ORANGE$C_BOLD" "$ADMIN_PASS" "$C_RESET"
  printf "  %sNote%s         %sSave these credentials now — they are only shown once.%s\n" "$C_GREY" "$C_RESET" "$C_GREY" "$C_RESET"
fi
printf "\n  %sCLI Commands%s %sdidvan%s · %sdidvan status%s · %sdidvan restart%s · %sdidvan logs%s\n\n" \
  "$C_GREY" "$C_RESET" "$C_BLUE$C_BOLD" "$C_RESET" "$C_BLUE$C_BOLD" "$C_RESET" "$C_BLUE$C_BOLD" "$C_RESET" "$C_BLUE$C_BOLD" "$C_RESET"
