#!/usr/bin/env bash
set -euo pipefail

INSTALL_DIR="/usr/local/bin"
DATA_DIR="/var/lib/didvan"
CONFIG_DIR="/etc/didvan"
ZURVAN_DIR="/etc/zurvan"
ENV_FILE="$CONFIG_DIR/didvan.env"

mkdir -p "$DATA_DIR" "$CONFIG_DIR" "$ZURVAN_DIR"

pick_random_port() {
  local port
  for _ in $(seq 1 50); do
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

generate_master_key() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

if [ ! -f "$ENV_FILE" ]; then
  PANEL_PORT="${DIDVAN_PORT:-$(pick_random_port)}"
  MASTER_KEY="${DIDVAN_MASTER_KEY:-$(generate_master_key)}"
  umask 077
  cat > "$ENV_FILE" <<EOF
DIDVAN_LISTEN=0.0.0.0:${PANEL_PORT}
DIDVAN_DATABASE_URL=sqlite:///var/lib/didvan/didvan.db
DIDVAN_MASTER_KEY=${MASTER_KEY}
DIDVAN_ZURVAN_BIN=/usr/local/bin/zurvan
DIDVAN_ZURVAN_CONFIG=/etc/zurvan/config.toml
EOF
  chmod 600 "$ENV_FILE"
else
  PANEL_PORT="$(grep -E '^DIDVAN_LISTEN=' "$ENV_FILE" | head -n 1 | awk -F: '{print $NF}')"
  PANEL_PORT="${PANEL_PORT:-8443}"
fi

if [ -f "./target/release/didvan-server" ]; then
  install -m 755 ./target/release/didvan-server "$INSTALL_DIR/didvan-server"
fi

if [ -f "./target/release/didvan-agent" ]; then
  install -m 755 ./target/release/didvan-agent "$INSTALL_DIR/didvan-agent"
fi

if [ -d "/etc/systemd/system" ] && [ -f "./packaging/didvan.service" ]; then
  install -m 644 ./packaging/didvan.service /etc/systemd/system/didvan.service
  install -m 644 ./packaging/didvan-agent.service /etc/systemd/system/didvan-agent.service
  systemctl daemon-reload
  systemctl enable --now didvan.service
  echo "Didvan installed and started via systemd on random port ${PANEL_PORT} (config: ${ENV_FILE})."
else
  echo "Binaries installed to ${INSTALL_DIR}. Configured random port: ${PANEL_PORT} (${ENV_FILE})."
fi
