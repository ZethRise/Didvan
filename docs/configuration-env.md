# Configuration & Environment

Didvan is configured through environment variables (loaded automatically from `/etc/didvan/didvan.env` by `didvan.service`) or matching CLI flags.

---

## `didvan-server` Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DIDVAN_LISTEN` | `0.0.0.0:8443` | TCP bind address and port for the panel server |
| `DIDVAN_DATABASE_URL` | `sqlite://didvan.db` | SQLite database URL (installer sets `sqlite:///var/lib/didvan/didvan.db`) |
| `DIDVAN_MASTER_KEY` | *(required in prod)* | Master secret for Argon2id + AES-256-GCM `SecretVault` encryption |
| `DIDVAN_PANEL_PATH` | `/` | Stealth URL prefix (e.g., `/dc06exnc33`) |
| `DIDVAN_TLS_CERT` | *(unset)* | Path to PEM fullchain certificate (e.g., `/etc/didvan/certs/panel.crt`) |
| `DIDVAN_TLS_KEY` | *(unset)* | Path to PEM private key (e.g., `/etc/didvan/certs/panel.key`) |
| `DIDVAN_TLS_HOST` | *(unset)* | Public server IPv4 or domain used for HTTPS URLs and Share URI fallback |
| `DIDVAN_SECURE_COOKIES` | `false` | Set `Secure` flag on session cookies (`true` when HTTPS is enabled) |
| `DIDVAN_IP_ALLOWLIST` | *(unset)* | Comma-separated list of IP addresses allowed to access the panel |
| `DIDVAN_ZURVAN_BIN` | `zurvan` | Path to the `zurvan` Core binary (`/usr/local/bin/zurvan`) |
| `DIDVAN_ZURVAN_CONFIG` | `./zurvan.toml` | Path to managed Zurvan config (`/etc/zurvan/config.toml`) |
| `DIDVAN_ZURVAN_API` | `http://127.0.0.1:9090` | Local Zurvan Core REST Control Plane URL |
| `DIDVAN_ZURVAN_TOKEN` | *(unset)* | Optional Bearer secret for Zurvan Core REST API |

---

## `didvan-agent` Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DIDVAN_CONTROLLER_URL` | `http://127.0.0.1:8443` | Primary Didvan panel URL (including stealth path if configured) |
| `DIDVAN_NODE_NAME` | `edge-node` | Unique node name matching the Fleet registry |
| `DIDVAN_API_KEY` | *(unset)* | Scoped `dv_live_...` admin API key for heartbeat & config sync |
| `DIDVAN_ZURVAN_API_URL` | `http://127.0.0.1:9090` | Local Zurvan Core API URL on the edge node |
| `DIDVAN_ZURVAN_CONFIG` | `./zurvan.toml` | Path where synced `zurvan.toml` is written atomically |
| `DIDVAN_HEARTBEAT_SECS` | `15` | Heartbeat & config-sync polling interval in seconds (minimum `5`) |

---

## Standard Server File Layout

| Path | Purpose |
| :--- | :--- |
| `/usr/local/bin/didvan-server` | Main single-binary Didvan control plane + embedded UI |
| `/usr/local/bin/didvan-agent` | Edge node sync & heartbeat daemon |
| `/usr/local/bin/didvan` | Management CLI (`status`, `start`, `stop`, `restart`, `logs`, `reset-password`) |
| `/usr/local/bin/zurvan` | Zurvan Core proxy engine |
| `/etc/didvan/didvan.env` | Environment configuration loaded by systemd |
| `/etc/didvan/certs/panel.crt` | Panel & default TLS inbound Let's Encrypt fullchain certificate |
| `/etc/didvan/certs/panel.key` | Panel & default TLS inbound private key (`chmod 600`) |
| `/etc/zurvan/config.toml` | Canonical Zurvan Core configuration synthesized by Didvan |
| `/var/lib/didvan/didvan.db` | SQLite WAL database |
| `/etc/systemd/system/didvan.service` | Systemd unit file |
