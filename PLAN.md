# Didvan — Complete Production Completion Plan (Zurvan Core Build 83 Parity)

> **Status:** Phases 1–7 of the initial Build 82 backend overhaul and 6-tab Motion Inbound Modal are complete. **Zurvan Core Build 83 (`b697bcd`)** now ships server-side VLESS `mlkem768x25519plus` decryption, VLESS inbound transports, and inbound `sockopt` / `finalmask` / `fallbacks`. This plan eliminates **every remaining stub, placeholder, and half-wired subsystem** across Didvan's backend, node agent, and frontend.

---

## Complete Gap & Completion Matrix (8 Tracks)

### Track 1: Zurvan Build 83 Inbound `sockopt` / `finalmask` / `fallbacks` Compiler
- **Files:** `crates/didvan-server/src/config_gen.rs`
- **Work:**
  - Emit `[inbounds.sockopt]` (`tcp_fast_open`, `tcp_keep_alive_idle`, `mark`, `tproxy`, `accept_proxy_protocol`, `reuse_port`, `dial_mode`, `tcp_mptcp`, `tcp_congestion`) matching Zurvan Build 83 `InboundSockoptConfig`.
  - Emit `[inbounds.finalmask]` + `[[inbounds.finalmask.tcp]]` (`fragment`, `merge`, `borrow`, `header-custom`, `sudoku`) matching Zurvan Build 83 `OutboundFinalmaskConfig`.
  - Emit `[[inbounds.fallbacks]]` (`name`, `alpn`, `path`, `dest`, `xver`) matching Zurvan Build 83 `InboundFallbackConfig`.
  - Emit `accept_proxy_protocol` inside `[inbounds.sockopt]` cleanly so `zurvan check` validates 100%.

### Track 2: WireGuard Per-User Keypairs, IPAM & Live Peer Sync
- **Files:** `crates/didvan-server/Cargo.toml`, `crates/didvan-server/src/wg.rs` (new), `crates/didvan-server/src/config_gen.rs`, `crates/didvan-server/src/share_uri.rs`, `crates/didvan-server/src/sync.rs`
- **Work:**
  - Eliminate `<client-private-key>` and hardcoded `10.66.0.2/32` placeholders completely.
  - Deterministically or vault-persistently provision a valid X25519 client keypair (`private_key`, `public_key`) and unique IPv4/IPv6 IPAM address (`10.66.0.<N>/32`, `fd66::N/128`) per `(user, wire-guard inbound)` in `user_inbounds`.
  - Emit all client public keys in `[[inbounds]] peers = [...]`, push peer public keys via `POST /api/v1/users` on live add, and render complete ready-to-import WireGuard `.conf` files.

### Track 3: Full User Lifecycle, `on_hold` Activation, Scheduled Resets & `traffic_rollups`
- **Files:** `crates/didvan-shared/src/lib.rs`, `crates/didvan-db/src/ops.rs`, `crates/didvan-server/src/routes/ops.rs`, `crates/didvan-server/src/routes/mod.rs`, `crates/didvan-server/src/accounting.rs`
- **Work:**
  - Add `PUT /api/v1/users/{id}` (edit email, status, traffic limit, expiry, `ip_limit`, `reset_strategy`, `inbound_ids`, optional `rotate_token`) and `GET /api/v1/users/{id}/bindings`.
  - Populate `traffic_rollups` (`1m`, `1h`, `1d`) on every non-zero user & inbound traffic delta and expose `GET /api/v1/traffic/rollups`.
  - Auto-activate `on_hold` users on first traffic delta (`status = "active"`, `expire_at = now + on_hold_duration_secs`).
  - Run scheduled `daily` / `weekly` / `monthly` traffic resets for both users and inbounds.
  - Enforce inbound `expire_at` and trigger `auto_sync_zurvan` whenever an inbound is auto-disabled due to quota or expiry.

### Track 4: Live Connections, Outbound Selector Switcher & All Notification Channels
- **Files:** `crates/didvan-server/src/routes/zurvan.rs`, `crates/didvan-server/src/routes/mod.rs`, `crates/didvan-server/src/accounting.rs`
- **Work:**
  - Expose `GET /api/v1/zurvan/connections`, `GET /api/v1/zurvan/selectors`, and `PUT /api/v1/zurvan/selectors/{group}`.
  - Implement real `telegram` (Telegram Bot API `sendMessage`), `slack` (Incoming Webhook), and `smtp` / webhook relay in `dispatch_notification` alongside `discord` and `webhook` (zero unsupported-channel stubs).

### Track 5: Multi-Node Agent Sync, S3/Telegram Backups, Passkeys & Firewall Apply
- **Files:** `crates/didvan-agent/src/main.rs`, `crates/didvan-server/src/routes/ops.rs`, `crates/didvan-server/src/routes/system.rs`, `crates/didvan-server/src/routes/auth.rs`, `crates/didvan-db/src/system.rs`
- **Work:**
  - Add `GET /api/v1/agent/sync` returning the synthesized `zurvan.toml` + hash for remote nodes, and wire `didvan-agent` to pull, atomically persist, and hot-reload its local Zurvan Core on config hash changes.
  - Wire S3 SigV4 `PUT` upload and Telegram Bot `sendDocument` delivery into `run_scheduled_backup` when configured.
  - Add Passkey / WebAuthn credential management routes (`GET /api/v1/auth/passkeys`, `POST /api/v1/auth/passkeys`, `DELETE /api/v1/auth/passkeys/{id}`) backed by `webauthn_credentials`.
  - Add `POST /api/v1/firewall/apply` applying `nftables` rules cleanly (with safe non-root reporting).

### Track 6: Frontend Inbound Modal — Bidirectional Monaco Editor & Certificate Vault Picker
- **Files:** `web/src/components/inbounds/InboundEditorModal.tsx`
- **Work:**
  - Make `All`, `Settings`, `Stream`, and `Sniffing` tabs in the `Advanced` Monaco Editor **editable** with an **Apply JSON** action that parses and syncs changes back into form state (with inline JSON syntax validation).
  - Add a **Certificate Vault Picker** (`<AppSelect />` loaded from `/api/v1/certificates`) + 1-click **Generate Self-Signed Cert** button inside `Security -> TLS`.

### Track 7: Frontend User Edit Drawer, Live Connections, Selectors & Historical Rollups
- **Files:** `web/src/lib/api.ts`, `web/src/pages/UsersPage.tsx`, `web/src/pages/ZurvanPage.tsx`, `web/src/pages/OverviewPage.tsx`
- **Work:**
  - Add a **Vaul** slide-over User Inspection & Edit Drawer on `UsersPage.tsx` (edit traffic cap, expiry, status, reset strategy, bound inbounds, rotate sub token, view/copy per-inbound Share URIs & QR codes).
  - Add **Live Active Connections** table (with 1-click **Kill Session**) and **Outbound Selector Switcher** to `ZurvanPage.tsx`.
  - Render historical `traffic_rollups` summary on `OverviewPage.tsx`.

### Track 8: Full Verification Matrix
- Unit & integration tests covering Build 83 `sockopt`/`finalmask`/`fallbacks` TOML, WireGuard per-user IPAM `.conf`, `PUT /api/v1/users/{id}`, `on_hold` activation, `traffic_rollups`, and `connections`/`selectors`.
- `cargo clippy --workspace --all-targets -- -D warnings` (0 warnings).
- `cargo test --workspace` (100% pass).
- `pnpm --dir web build` (`tsc --noEmit && vite build`, 0 errors).
