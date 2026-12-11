# Didvan — Final Completion & DNS Tunnel Expansion Plan

> **Scope:** Eliminate every remaining enforcement gap, unwired subsystem, multi-node agent limitation, protocol edge case, and UI polish gap across Didvan, and promote all six Zurvan Core multi-user **DNS Tunnel** protocols (`dnstt`, `vaydns`, `noizdns`, `slipstream`, `masterdns`, `iodine`) to first-class inbounds with user-configurable DNS resolvers and Zurvan-compatible `dnst://` client share URIs.

---

## Phase 1: Enforcement, Accounting & Live Alert Dispatch (Backend)

### 1.1 Concurrent IP Limit (`ip_limit`) Enforcement
- **Files:** `crates/didvan-server/src/accounting.rs`, `crates/didvan-zurvan/src/api.rs`
- **Work:**
  - On each accounting tick, fetch active connections from Zurvan Core (`GET /api/v1/connections`).
  - Group active connections by `user` (username) and count distinct normalized client source IPs (`source_ip`, stripping port).
  - For any user with `ip_limit > 0` whose distinct active IP count exceeds `ip_limit`:
    - Terminate excess sessions via `DELETE /api/v1/sessions/{id}` (newest or excess IPs first).
    - Publish an `AlertSeverity::Warning` event (`IP Limit Exceeded`) with username, active IP count, and configured limit.

### 1.2 Reseller Quota Enforcement & Tenant Scoping
- **Files:** `crates/didvan-db/src/ops.rs`, `crates/didvan-server/src/routes/ops.rs`
- **Work:**
  - Add `Database::get_reseller_quota(admin_id)` and `Database::get_reseller_usage(admin_id)` (returns `(user_count, total_traffic_limit_gb)` owned by `admin_id`).
  - In `list_users`: when `auth.admin.role == AdminRole::Reseller`, filter users strictly to `owner_admin_id == Some(auth.admin.id)`.
  - In `create_user` and `update_user`: when caller is `AdminRole::Reseller`:
    - Verify ownership (`user.owner_admin_id == Some(auth.admin.id)`) on update/bulk actions.
    - Enforce `max_users` (reject with `403 Forbidden` if creating another user exceeds quota) and `max_traffic_gb` (reject if sum of allocated traffic limits exceeds `max_traffic_gb`).

### 1.3 Automatic Notification Channel Dispatch & Full Channel Support
- **Files:** `crates/didvan-server/src/accounting.rs`, `crates/didvan-server/src/routes/ops.rs`, `crates/didvan-server/src/main.rs`, `web/src/pages/OperationsPage.tsx`
- **Work:**
  - Spawn a background notification dispatcher subscribed to `EventBus` alerts (or invoked directly on alert publish) that loads enabled channels from `notification_channels`, decrypts `config_json` via `state.vault`, filters by `events_json` severity/topic, and calls `dispatch_notification()` asynchronously for:
    - Quota exceeded, subscription expired, IP limit exceeded, inbound traffic cap/expiry, backup failure, and node offline/online transitions.
  - Update `create_notification_channel()` in `routes/ops.rs` to accept all implemented channel types: `"discord" | "telegram" | "slack" | "smtp" | "email" | "webhook"` (removing the artificial `"discord" | "webhook"` restriction) and validate required config fields per type (`bot_token` + `chat_id` for Telegram, `webhook_url` for Discord/Slack, `relay_url` + `to` for SMTP/Email, `url` for Webhook).
  - Update `OperationsPage.tsx` to expose all 5 channel types (`Discord Webhook`, `Telegram Bot`, `Slack Webhook`, `Email Relay`, `Generic Webhook`) with dynamic input fields per selected channel type.

---

## Phase 2: Auth, WebAuthn Passkeys & Firewall Expiry Automation

### 2.1 Real WebAuthn / Passkey Registration & Login Flow
- **Files:** `crates/didvan-server/Cargo.toml`, `crates/didvan-server/src/routes/auth.rs`, `crates/didvan-server/src/routes/mod.rs`, `crates/didvan-server/src/state.rs`, `web/src/lib/api.ts`, `web/src/pages/SecurityPage.tsx`, `web/src/pages/AuthPage.tsx`
- **Work:**
  - Add challenge store (`DashMap<String, PasskeyChallenge>` with 5-minute TTL) in `AppState`.
  - Add real WebAuthn challenge endpoints:
    - `POST /api/v1/auth/passkeys/register/start` & `POST /api/v1/auth/passkeys/register/finish` (verifies clientDataJSON challenge, origin, and attestation object; stores credential ID + COSE public key + sign count in `webauthn_credentials`).
    - `POST /api/v1/auth/passkeys/login/start` & `POST /api/v1/auth/passkeys/login/finish` (verifies authenticator assertion signature and increments `sign_count`, issuing a normal authenticated session cookie + CSRF token).
  - Add a **Passkeys** management card in `SecurityPage.tsx` (list registered passkeys, register new hardware/platform passkey via `navigator.credentials.create`, revoke passkeys).
  - Add a **Sign In With Passkey** button on `AuthPage.tsx` using `navigator.credentials.get` when WebAuthn is available in the browser.

### 2.2 Automatic Expired Firewall Ban Cleanup & Re-Apply
- **Files:** `crates/didvan-db/src/ops.rs`, `crates/didvan-server/src/accounting.rs`, `crates/didvan-server/src/routes/ops.rs`
- **Work:**
  - Add `Database::purge_expired_firewall_bans() -> Result<u64, DbError>` deleting rows where `expires_at IS NOT NULL AND expires_at <= now`.
  - Call `purge_expired_firewall_bans()` in the accounting loop; when `purged > 0`, automatically re-generate and apply the `nftables` ruleset (if `nft` is present on host) and emit an informational event.

---

## Phase 3: Multi-Node Fleet (`didvan-agent`) Full Telemetry, Traffic & Subscription Integration

### 3.1 Persist & Display Remote Node Telemetry + Offline Watchdog
- **Files:** `crates/didvan-db/migrations/0006_node_telemetry.sql`, `crates/didvan-shared/src/lib.rs`, `crates/didvan-db/src/ops.rs`, `crates/didvan-server/src/routes/ops.rs`, `crates/didvan-server/src/accounting.rs`, `web/src/pages/NodesPage.tsx`
- **Work:**
  - Add `active_connections INTEGER NOT NULL DEFAULT 0`, `cpu_percent REAL NOT NULL DEFAULT 0`, `memory_used_bytes INTEGER NOT NULL DEFAULT 0` columns to `nodes` table and `NodeRecord`.
  - Persist heartbeat telemetry (`active_connections`, `cpu_percent`, `memory_used_bytes`) in `touch_node_heartbeat`.
  - Add `Database::mark_stale_nodes_offline(threshold_secs: i64) -> Result<Vec<String>, DbError>` called from `accounting.rs`: any non-local node with `status = 'online'` and `last_seen_at` older than 60s transitions to `'offline'` and publishes a warning alert.
  - Display live CPU %, RAM usage, and active connection count on each node card in `NodesPage.tsx` (alongside the SVG country flag, public IP, and location).

### 3.2 Remote Agent Traffic Delta Reporting
- **Files:** `crates/didvan-shared/src/lib.rs`, `crates/didvan-server/src/routes/ops.rs`, `crates/didvan-server/src/routes/mod.rs`, `crates/didvan-agent/src/main.rs`
- **Work:**
  - Add `POST /api/v1/agent/traffic` accepting `AgentTrafficReportRequest { node_name, users: Vec<TrafficDelta>, inbounds: Vec<TrafficDelta> }`.
  - Update `didvan-agent` to poll its local Zurvan Core `GET /api/v1/stats?reset=true` on each interval and push non-zero user/inbound traffic deltas to the controller.
  - Controller applies deltas via `record_user_traffic_delta` / `record_inbound_traffic_delta` and enforces user/inbound quotas identically to local traffic.

### 3.3 Multi-Node Subscription Share URIs
- **Files:** `crates/didvan-server/src/share_uri.rs`, `crates/didvan-server/src/routes/subscriptions.rs`, `crates/didvan-server/src/routes/proxy.rs`
- **Work:**
  - When rendering client subscriptions (`GET /sub/{token}` and `GET /api/v1/subscriptions/{token}/uris`), include all `online` fleet nodes (or the inbound's bound `node_id` if scoped to a specific node, and all online nodes when unbound/global) so clients receive working endpoints for every active edge server, labeled with node name + country code (e.g., `🇫🇮 FI · vless-ws-tls`).

---

## Phase 4: Protocol & Core Edge Cases (gRPC & REALITY Reliability)

### 4.1 Diagnose & Fix VLESS + gRPC + TLS Framing
- **Files:** `crates/didvan-server/src/config_gen.rs`, `crates/didvan-server/src/share_uri.rs`, `/home/zeth/Projects/Zurvan` (if core framing issue)
- **Work:**
  - Inspect generated `zurvan.toml` for `vless + grpc + tls` (`service_name`, `alpn = ["h2"]`, TLS cert/SNI) and reproduce the `stream error received: stream no longer needed` error locally with `zurvan ping --mode real`.
  - Fix config synthesis / URI generation (and Zurvan Core gRPC server handler if needed) so `vless-grpc-tls` passes live real-delay HTTP 204 ping reliably.

### 4.2 Diagnose & Fix VLESS + REALITY + Vision Reload Stability
- **Files:** `crates/didvan-server/src/config_gen.rs`, `crates/didvan-server/src/share_uri.rs`, `crates/didvan-server/src/sync.rs`, `/home/zeth/Projects/Zurvan` (if core reload issue)
- **Work:**
  - Reproduce the `REALITY server certificate HMAC verification failed` failure after hot-reload.
  - Verify `private_key` / `public_key` derivation, `short_ids` hex normalization, `dest` / `server_names` emission, and Zurvan Core hot-reload listener rebind behavior.
  - Ensure `vless-reality-vision` passes live real-delay HTTP 204 ping both on fresh start and after hot-reloads.

---

## Phase 5: Frontend Polish, Reseller UI & In-Panel TLS Auto-Renewal

### 5.1 Reseller Quotas Management UI
- **Files:** `web/src/pages/OperationsPage.tsx`, `web/src/pages/SecurityPage.tsx`, `web/src/lib/api.ts`
- **Work:**
  - Add a **Reseller Quotas** management card (visible to `Admin` / `SuperAdmin`) listing all `Reseller` accounts with inline controls to set `Max Users`, `Max Traffic (GB)`, and `Credit Balance` via `PUT /api/v1/resellers/quotas`, plus current usage progress bars.

### 5.2 Consolidate Subscriptions & Users Navigation
- **Files:** `web/src/App.tsx`, `web/src/components/layout/AppShell.tsx`, `web/src/pages/SubscriptionsPage.tsx`, `web/src/pages/UsersPage.tsx`
- **Work:**
  - Unify duplicate subscription creation/listing flows by keeping `UsersPage.tsx` as the single source of truth for clients & subscriptions, and repurpose or redirect `/subscriptions` cleanly (or turn it into a dedicated Subscription Templates & Public Portal Settings view) so operators aren't split between two overlapping tables.

### 5.3 In-Panel TLS Certificate Auto-Renewal Loop
- **Files:** `crates/didvan-server/src/routes/system.rs`, `crates/didvan-server/src/main.rs`
- **Work:**
  - Add a background renewal task (`spawn_tls_renewal_task`, running every 12 hours) that inspects the configured panel TLS certificate (`DIDVAN_TLS_CERT`) expiry date.
  - When remaining validity drops below 48 hours (for short-lived IP certs) or 15 days (for domain certs), automatically re-run ACME renewal (or `acme.sh --renew`) and trigger graceful reload/restart with an alert notification.

---

## Phase 6: First-Class Multi-User DNS Tunnel Inbounds (DNSTT, VayDNS, NoizDNS, SlipStream, MasterDNS, Iodine)

> **Goal:** Expose all 6 Zurvan Core DNS Tunnel protocols directly in Didvan's Inbound list and Inbound Editor Modal, with **user-configurable DNS resolvers**, full **multi-user client bindings** (`users = [{ id, token }]` + live hot-add/remove), and exact **Zurvan Core-compatible `dnst://` share URIs**.

### 6.1 Promote All 6 DNS Tunnel Protocols in Inbound Protocol Registry
- **Files:** `web/src/components/inbounds/InboundEditorModal.tsx`, `web/src/pages/InboundsPage.tsx`, `crates/didvan-server/src/config_gen.rs`, `crates/didvan-server/src/share_uri.rs`, `crates/didvan-server/src/routes/ops.rs`
- **Work:**
  - Add all 6 DNS tunnel protocols directly to `ALL_PROTOCOLS` in `InboundEditorModal.tsx` (instead of hiding them under a single generic `dns-tunnel` entry):
    1. `dnstt` — **DNSTT (DNS Tunnel)**
    2. `vaydns` — **VayDNS (DNS Tunnel)**
    3. `noizdns` — **NoizDNS (DNS Tunnel)**
    4. `slipstream` — **SlipStream (QUIC over DNS)**
    5. `masterdns` — **MasterDNS (DNS Tunnel)**
    6. `iodine` — **Iodine (DNS Tunnel)**
  - Keep backwards compatibility for existing `protocol = "dns-tunnel"` records by reading `settings.dns_protocol`.
  - Ensure `nftables_preview` in `routes/ops.rs` opens **UDP** (`udp dport <port> accept`) for all 6 DNS tunnel protocols (default port `53` or custom UDP port).

### 6.2 User-Configurable DNS Resolvers & Per-Protocol Settings UI
- **Files:** `web/src/components/inbounds/InboundEditorModal.tsx`
- **Work:**
  - When any of the 6 DNS tunnel protocols is selected, render a dedicated **Protocol** tab with:
    - **Tunnel Domain** (`domain`, e.g., `t.example.com` — required, NS record domain delegated to this server).
    - **Client DNS Resolvers** (`resolvers`, required user-supplied field — supports one or more comma-separated UDP/DoH/DoT resolvers such as `8.8.8.8:53, 1.1.1.1:53`, `https://dns.google/dns-query`, `tls://1.1.1.1:853`, with quick-fill chips for common public resolvers and clear helper text explaining that the operator/user sets the resolver(s) used by clients).
    - **Resolver Schedule** (`schedule`: `round-robin`, `random`, `latency` / `failover`).
    - **Record Type** (`record_type`: `TXT`, `NULL`, `A`, `AAAA`, `CNAME`, `MX`, `SRV` depending on protocol).
    - **Noise Keypair** (`private_key` + `public_key`) with 1-click **Generate DNSTT Keys** button (`api.zurvanKeygenStructured("dnstt")`) for `dnstt`, `vaydns`, `noizdns`.
    - **VayDNS / NoizDNS tuning:** `clientid_size`, `max_qname_len`, `dnstt_compat` (`<Switch />`).
    - **SlipStream TLS/QUIC settings:** `alpn`, `sni`, certificate picker / auto self-signed PEM cert.
    - **MasterDNS / Iodine settings:** `mkey` (pre-shared master key with 1-click random generator) and `encryption` cipher selector (`aes-128-gcm`, `aes-256-gcm`, `chacha20-poly1305`, `xor`, `none`).
  - Default port suggestion to `53` (or high UDP port like `5300` if 53 is occupied) and display UDP transport badge clearly in `InboundsPage.tsx`.

### 6.3 Zurvan Core `zurvan.toml` Synthesis & Multi-User Live Sync
- **Files:** `crates/didvan-server/src/config_gen.rs`, `crates/didvan-server/src/sync.rs`, `crates/didvan-server/src/routes/ops.rs`
- **Work:**
  - Emit exact Zurvan Core Build 83 `[[inbounds]]` TOML for all 6 protocols:
    ```toml
    [[inbounds]]
    tag = "..."
    type = "dns-tunnel"
    listen = "0.0.0.0"
    port = 53
    protocol = "dnstt" # or vaydns | noizdns | slipstream | masterdns | iodine
    domain = "t.example.com"
    private_key = "..."
    record_type = "TXT"
    clientid_size = 8
    max_qname_len = 250
    dnstt_compat = false
    mkey = "..."
    encryption = "..."
    alpn = "..."
    users = [
      { id = "alice", token = "<user-sub-token>" },
    ]
    ```
  - Wire `sync_user_live_add` and `sync_user_live_remove` in `sync.rs` to push/revoke DNS tunnel client auth tokens (`token`) on Zurvan Core via `POST /api/v1/users` and `DELETE /api/v1/users/{id}` so creating, editing, or suspending a client immediately updates all bound DNS tunnel inbounds without dropping active tunnels.

### 6.4 Exact Zurvan-Compatible `dnst://` Client Share URIs & Resolver Override
- **Files:** `crates/didvan-server/src/share_uri.rs`, `web/src/pages/PublicPortalPage.tsx`, `web/src/pages/UsersPage.tsx`
- **Work:**
  - Fix `build_dns_tunnel_uri()` in `crates/didvan-server/src/share_uri.rs` to match Zurvan Core's exact `dnst://` parser format (`zurvan-config/src/share_uri.rs`):
    ```text
    dnst://{domain}/{protocol}/custom?token={user_token}&pubkey={pubkey}&resolvers={user_resolvers}&record-type={rt}&clientid-size={cid}&qname-len={ql}&dnstt-compat=1&alpn={alpn}&sni={sni}&mkey={mkey}&encryption={enc}&schedule={schedule}#{label}
    ```
  - Always include the operator-configured `resolvers` (never silently force the server's own IP as the resolver unless the user explicitly left it blank).
  - On `UsersPage.tsx` (client share links drawer) and `PublicPortalPage.tsx` (end-user portal), allow the user to optionally enter a custom DNS resolver override (e.g., a local ISP/network DNS resolver) that live-updates the `resolvers=` query parameter in the copied `dnst://` URI and QR code.
  - Add unit tests in `share_uri.rs` verifying `dnst://` URIs for all 6 protocols (`dnstt`, `vaydns`, `noizdns`, `slipstream`, `masterdns`, `iodine`) round-trip cleanly with Zurvan Core's parser.

---

## Phase 7: Full Verification & Release Readiness

- **Rust Quality Gates:**
  - `cargo clippy --workspace --all-targets -- -D warnings` (zero warnings, Edition 2024, `deny(unsafe_code)`, `deny(unwrap_used)`, `deny(expect_used)`, `deny(panic)`).
  - `cargo test --workspace` (unit + integration tests covering IP limit enforcement, reseller quotas, notification dispatch, passkeys, multi-node traffic, and all 6 DNS tunnel protocols).
- **Frontend Quality Gates:**
  - `pnpm --dir web build` (`tsc --noEmit && vite build` with 0 errors).
  - Strict `AGENTS.md` audit: zero code comments, exact 5-color palette, no translucent badges, no left accent bars, Title Case labels, smooth Motion transitions.
- **Live Server Verification:**
  - Commit & push to `master`, trigger `release.yml` with `tag=v0.1.0`, deploy to test server, and verify live real-delay pings (including `vless-grpc-tls`, `vless-reality-vision`, and DNS tunnel inbound synthesis).
