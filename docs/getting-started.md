# Getting Started

**Didvan** is a self-hosted, single-binary proxy control plane built natively for **Zurvan Core (Build 83+)** in **Rust** and **TypeScript 7 + React 19 + Vite**.

---

## Requirements

- **OS:** Linux (`x86_64` / `amd64` or `aarch64` / `arm64`)
- **Systemd:** Recommended for `didvan.service` process management
- **Ports:**
  - Panel port (randomly generated on install or configured via `DIDVAN_LISTEN`)
  - TCP `80` temporarily open during Let's Encrypt standalone SSL issuance
  - Ports used by your configured proxy inbounds

---

## One-Line Installation

### Public Repository
```bash
curl -fsSL https://raw.githubusercontent.com/ZethRise/Didvan/master/install.sh | sudo bash
```

### Private Repository (GitHub Token)
```bash
TOKEN=$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill | awk -F= '/^password=/{print $2}') \
  && curl -fsSL -H "Authorization: Bearer $TOKEN" https://raw.githubusercontent.com/ZethRise/Didvan/master/install.sh \
  | sudo GITHUB_TOKEN="$TOKEN" bash
```

During installation, `install.sh` automatically:
1. Detects Linux architecture (`amd64` or `arm64`) and downloads the latest `didvan-server`, `didvan-agent`, `didvan` CLI, and `zurvan` Core binaries to `/usr/local/bin`.
2. Creates `/etc/didvan/didvan.env`, `/var/lib/didvan/didvan.db`, and `/etc/zurvan/config.toml` (preserving existing settings on upgrades).
3. Prompts for **Panel SSL / HTTPS Configuration**:
   - **1) HTTP:** Continue without SSL.
   - **2) Server IP HTTPS:** Issues a Let's Encrypt short-lived IP certificate via `acme.sh` (`--certificate-profile shortlived`) to `/etc/didvan/certs/panel.crt` and `/etc/didvan/certs/panel.key`.
   - **3) Domain HTTPS:** Issues a standard Let's Encrypt certificate for your domain/subdomain.
4. Installs and starts `didvan.service`.

---

## Upgrading Didvan

Re-run the same installer command to upgrade both `didvan-server` and `zurvan` Core. On upgrades, `install.sh` automatically:
- Stops `didvan.service` cleanly before replacing binaries.
- Preserves your existing database, port, stealth path (`DIDVAN_PANEL_PATH`), and HTTPS certificates (`DIDVAN_TLS_CERT` / `DIDVAN_TLS_KEY`) without re-prompting.
- Restarts `didvan.service` and runs any new SQLite migrations automatically.

---

## Panel CLI Commands

| Command | Description |
| :--- | :--- |
| `didvan status` | Show Panel & Zurvan service state, HTTPS/HTTP URL, versions, memory, and load |
| `didvan start` | Start `didvan.service` |
| `didvan stop` | Stop `didvan.service` |
| `didvan restart` | Restart `didvan.service` |
| `didvan logs` | Stream live `journalctl -u didvan.service` logs |
| `didvan reset-password` | Reset the SuperAdmin password |

---

## First Login

1. Open the **Panel URL** printed at the end of installation (e.g., `https://<server-ip>:<port>/<stealth-path>`).
2. Create the initial `SuperAdmin` account on the onboarding screen.
3. Navigate to **Inbounds** to create your first Zurvan Build 83 listener, then **Users** to provision client accounts and copy their subscription links.
