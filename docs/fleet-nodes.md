# Fleet & Nodes

Didvan supports multi-server deployments using the lightweight Rust daemon **`didvan-agent`** alongside a primary `didvan-server` controller.

---

## Node Registry & 3D Fleet Globe

- Register remote edge/exit nodes on the **Nodes** page (`POST /api/v1/nodes`) with name, address, API port, country code, latitude/longitude, and tags (e.g., `EU-Edge`, `US-Exit`).
- The Fleet view plots all registered nodes on an interactive **COBE 3D Globe** with live online/offline status, CPU usage, RAM usage, and active connection counts.

---

## `didvan-agent` Remote Node Daemon

Deploy `didvan-agent` on each remote Linux server running `zurvan` Core:

```bash
DIDVAN_CONTROLLER_URL="https://<panel-host>:<port>/<stealth-path>" \
DIDVAN_NODE_NAME="eu-edge-01" \
DIDVAN_API_KEY="dv_live_<scoped-admin-key>" \
DIDVAN_ZURVAN_API_URL="http://127.0.0.1:9090" \
DIDVAN_ZURVAN_CONFIG="/etc/zurvan/config.toml" \
DIDVAN_HEARTBEAT_SECS=15 \
/usr/local/bin/didvan-agent
```

### What `didvan-agent` Does Every Interval
1. **Local Telemetry:** Queries local Zurvan Core (`GET /health`) for `active_connections` and collects host CPU & RAM usage via `sysinfo`.
2. **Heartbeat (`POST /api/v1/agent/heartbeat`):** Reports live metrics and updates the node's `status = "online"` and `last_seen_at` timestamp on the controller.
3. **Automatic Config Sync (`GET /api/v1/agent/sync`):** Pulls the controller's synthesized `zurvan.toml` and SHA-256 `config_hash`. Whenever the hash changes, `didvan-agent` atomically writes the config to `DIDVAN_ZURVAN_CONFIG` and triggers wait-free reload (`POST /api/v1/reload`) on its local Zurvan Core.
