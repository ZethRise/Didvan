# Didvan — Master Architecture & 30-Phase Development Plan

> **Didvan** is a clean-slate, high-performance, self-hosted server-side proxy management panel built natively for **[Zurvan Core](../Zurvan)** — engineered in **Rust** (backend & node agent) and **TypeScript 7 + Vite** (frontend), compiled into a single lightweight binary with zero Node.js runtime tax.

---

## 1. Frontend Stack Decision: Vite vs. Next.js (with Rust + TypeScript 7)

While Next.js is a great meta-framework for public-facing SaaS and SEO-driven web apps, **Vite + React + TanStack Router + TypeScript 7** is decisively the superior choice for Didvan.

| Dimension | **Vite (SPA embedded in Rust)** — *Selected* | **Next.js (Standalone SSR / Static Export)** |
| :--- | :--- | :--- |
| **Deployment & Footprint** | Compiles to static assets embedded directly into the Rust binary via `rust-embed` (Brotli/Gzip). **1 binary, 0 Node.js runtime**, `< 25 MiB` total RSS — matching Zurvan Core's ~17 MiB footprint. | Requires running a separate **Node.js server** alongside Rust (~80–150 MiB extra RAM + ~200 MB disk/Docker bloat). Using `output: "export"` strips SSR/middleware/Server Actions, leaving a heavier Vite clone. |
| **SEO & Rendering Model** | Admin panels live behind authentication; SEO is irrelevant. Pure CSR avoids React Server Component hydration mismatches on live 1s WebSocket dashboards. | SSR & Server Components add complexity with zero benefit for private control panels. |
| **TypeScript 7 (`tsc` native Go)** | Vite transpiles via Rolldown/esbuild/SWC for instant HMR and pairs cleanly with TypeScript 7's native Go `tsc --noEmit` (8–12× faster type-checking). | Next.js 16.3+ supports TS 7, but couples builds to Turbopack + RSC type boundaries that add friction with an external Rust API. |
| **Rust ↔ TS Type Safety** | Clean API boundary: Rust `axum` DTOs export exact TypeScript 7 types automatically via `ts-rs` / `utoipa` OpenAPI codegen. | Server Actions & API Routes blur backend ownership and duplicate logic that belongs in Rust. |
| **Routing & Data Fetching** | **TanStack Router** (100% type-safe routes, search params, code splitting) + **TanStack Query** gives App-Router ergonomics without the Node.js runtime. | Built-in App Router, but tightly coupled to the Next.js server lifecycle. |

**Verdict:** Choose **Vite + React 19 + TypeScript 7 + Tailwind CSS v4 + TanStack Router**. Every server-side concern (auth, DB, ACME, subscription rendering, Zurvan Core control plane, WebSockets) lives in **Rust (`axum`)**, and the compiled Vite bundle is served directly from memory inside the single `didvan` binary.

---

## 2. Specialized UI Component Sources (15 Production-Grade Sources)

To guarantee a sharp, cohesive, non-generic control-plane UI without inventing fragile custom primitives, Didvan uses a **layered component architecture** where each source owns **one dedicated UI space**:

| # | Source | Website / Registry | Dedicated UI Space in Didvan |
| :-: | :--- | :--- | :--- |
| 1 | **shadcn/ui** | `ui.shadcn.com` | **Core App Shell & Base Primitives** — Sidebar navigation, dialogs, tabs, dropdowns, badges, tooltips, cards, switches, and semantic Tailwind v4 theme tokens. |
| 2 | **Origin UI** | `originui.com` | **Precision Forms & Protocol Config Inputs** — Copyable credential fields (UUID, X25519, REALITY shortId, SS-2022 PSK), CIDR/tag chips, port-range inputs, password strength meters, and segmented selectors. |
| 3 | **TanStack Table** | `tanstack.com/table` | **High-Density Virtualized Data Grids** — Users/Clients table, Inbounds/Outbounds matrix, Active Sessions table, and Audit Logs (sorting, faceted filtering, column pinning, bulk actions). |
| 4 | **Kibo UI** | `kibo-ui.com` | **Enterprise Workflow & Table Chrome** — Polished data-table toolbars, status pills, pill-filter bars, and structured multi-step operational blocks built on shadcn primitives. |
| 5 | **Tremor** | `tremor.so` | **Executive KPI & Quota Summary Cards** — Overview bandwidth cards, active-user counters, quota progress bars, node uptime status trackers, and inline sparklines. |
| 6 | **Apache ECharts / uPlot** | `echarts.apache.org` / `leeoniya.github.io/uPlot` | **High-Frequency Real-Time Telemetry** — 1-second WebSocket Tx/Rx throughput streams, CPU/RAM/FD/slab-pool graphs, protocol latency histograms, and multi-node comparisons. |
| 7 | **React Flow (`@xyflow/react`)** | `reactflow.dev` | **Visual Routing Pipeline & Mesh Topology** — Interactive node-graph editor for `Inbound → Sniffer → .zrs Rule-Set → Outbound Group / Detour Chain` and multi-server relay topologies. |
| 8 | **COBE** | `cobe.vercel.app` | **3D Global Fleet & GeoIP Globe** — Ultra-light (<5 KB WebGL) interactive 3D earth globe on the Fleet page showing edge node locations, live latency arcs, and GeoIP origins. |
| 9 | **Monaco Editor** | `microsoft.github.io/monaco-editor` | **Raw Config & Rule-Set IDE** — Full TOML/JSON/YAML editor for Zurvan `config.toml`, live `zurvan check` diagnostics, side-by-side diff before hot reload, and Xray/sing-box import preview. |
| 10 | **xterm.js** | `xtermjs.org` | **Live Log Console & Diagnostic Terminal** — ANSI-colored real-time Zurvan log tailing, `zurvan doctor` / `reality-check` output viewer, and optional sandboxed node diagnostic shell. |
| 11 | **cmdk** | `cmdk.paco.me` | **Global Command Palette (`⌘K` / `Ctrl+K`)** — Keyboard-first instant jump to any user, inbound, node, rule-set, or action (hot reload, keygen, kill session, switch theme). |
| 12 | **Vaul** | `vaul.emilkowal.ski` | **Slide-Over Resource Inspection Drawers** — Non-destructive slide-over drawers for inspecting/editing a user, viewing QR codes, or killing sessions without losing table scroll state. |
| 13 | **Sonner** | `sonner.emilkowal.ski` | **Async Event & System Toasts** — Stacking notifications for wait-free `arc-swap` hot reloads, node disconnects, ACME cert renewals, quota alerts, and clipboard actions. |
| 14 | **react-resizable-panels** | `react-resizable-panels.vercel.app` | **Multi-Pane Split Workspaces** — Persistent resizable split panes for Config Editor + Live Diff, Routing Canvas + Rule Inspector, and Live Connections + Log Stream. |
| 15 | **Magic UI** | `magicui.design` | **Login Screen, Live Tickers & User Subscription Portal** — Subtle grid/dot backgrounds, animated number tickers for live counters, border-beam highlights on primary nodes, and clean client-facing Subscription Portal cards. |
| 16 | **Lucide + Simple Icons** | `lucide.dev` / `simpleicons.org` | **Unified Iconography & Client Badges** — Consistent 1.5px stroke UI icons, client app/OS badges (Android, iOS, Windows, macOS, Linux, Clash, Sing-box), and ISO country flags for nodes/GeoIP. |

---

## 3. System Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          Didvan Single Binary                           │
│  ┌──────────────────────────────┐  ┌─────────────────────────────────┐  │
│  │  Embedded Vite + TS 7 SPA    │  │  Rust Axum Control Server       │  │
│  │  (rust-embed, Brotli/Gzip)   │◄─┤  • REST + OpenAPI (/api/v1)     │  │
│  │  shadcn · Origin · Tremor ·  │  │  • WebSocket Telemetry (/ws)    │  │
│  │  ECharts · React Flow · COBE │  │  • Public Sub Engine (/sub/:id) │  │
│  └──────────────────────────────┘  └───────────────┬─────────────────┘  │
│                                                    │                    │
│  ┌──────────────────┐  ┌──────────────────┐  ┌─────▼─────────────────┐  │
│  │ SQLite (WAL) /   │  │ ACME / Certs /   │  │ Local Zurvan Engine   │  │
│  │ PostgreSQL       │  │ Telegram Bot /   │  │ Bridge (zurvan-api)   │  │
│  │ (sqlx + AES-GCM) │  │ Scheduler        │  │ • arc-swap hot reload │  │
│  └──────────────────┘  └──────────────────┘  │ • dynamic users/stats │  │
└──────────────────────────────────────────────┴─────┬─────────────────┘──┘
                                                     │ mTLS gRPC / HTTP2
                             ┌───────────────────────┴───────────────────────┐
                             ▼                                               ▼
               ┌───────────────────────────┐                   ┌───────────────────────────┐
               │   didvan-agent (Node 1)   │                   │   didvan-agent (Node N)   │
               │   + Zurvan Core (Edge)    │                   │   + Zurvan Core (Exit)    │
               └───────────────────────────┘                   └───────────────────────────┘
```

---

## 4. The 30-Phase Roadmap

### Group I — Foundation, Architecture & Core Integration (Phases 1–6)

#### Phase 1: Monorepo Workspace, Toolchain & Single-Binary Bootstrap
- Initialize Cargo workspace (`crates/didvan-server`, `crates/didvan-agent`, `crates/didvan-shared`, `crates/didvan-db`) using Rust Edition 2024 with strict Clippy lints (`deny(unsafe_code)`, `deny(unwrap_used)`, `deny(expect_used)`).
- Bootstrap `web/` with **Vite + React 19 + TypeScript 7 (`tsc`) + Tailwind CSS v4 + TanStack Router + TanStack Query**.
- Wire `rust-embed` in `didvan-server` to serve pre-compressed `web/dist` assets with SPA fallback, plus dev proxy mode for instant Vite HMR.
- Configure `ts-rs` to auto-generate TypeScript 7 interfaces from `didvan-shared` Rust DTOs.

#### Phase 2: Database Layer, Migrations & Encrypted Secret Vault
- Implement `didvan-db` on `sqlx` supporting **SQLite (WAL mode, zero-config default)** and **PostgreSQL (optional scale-out)** with versioned migrations.
- Design core tables: `admins`, `sessions`, `nodes`, `inbounds`, `outbounds`, `routing_rules`, `rule_sets`, `users`, `user_inbounds`, `traffic_rollups`, `certificates`, `config_revisions`, `audit_logs`, and `settings`.
- Build an encrypted-at-rest secret vault (Argon2id KDF + AES-256-GCM) for REALITY private keys, WireGuard private keys, ACME credentials, node mTLS keys, and API tokens.

#### Phase 3: Authentication, RBAC, 2FA & Stealth Access Security
- Implement Argon2id password hashing, HttpOnly `SameSite=Strict` session cookies + short-lived access tokens, and CSRF protection.
- Add **TOTP 2FA** (with recovery codes) and **WebAuthn / Passkeys** login.
- Implement **RBAC** roles (`SuperAdmin`, `Admin`, `Reseller`, `ReadOnly`) with fine-grained permissions.
- Add configurable stealth panel path (e.g., `/<random-prefix>`), IP allowlist, per-IP brute-force rate limiting, and decoy response for unauthorized root probes.

#### Phase 4: Zurvan Core Supervisor & Native `zurvan-api` Bridge
- Build the Rust process supervisor to start, monitor, restart-on-crash, and gracefully stop local `zurvan` instances.
- Integrate directly with `zurvan-api`'s `ControlPlane`:
  - `health()` (version, uptime, active connections, dynamic users, config generation)
  - `trigger_reload(config)` (wait-free `arc-swap` hot reload with **0 dropped active sessions**)
  - `add_user` / `remove_user` / `list_users` (zero-restart dynamic user mutations)
  - `query_user_stats` / `query_inbound_stats` (atomic counter polling)
  - `kill_session(session_id)` and `list_selectors` / `switch_selector`
- Expose native wrappers for `zurvan keygen`, `zurvan check`, `zurvan doctor`, `zurvan reality-check`, `zurvan compile-rules`, and `zurvan convert`.

#### Phase 5: Frontend Shell, Design System & Core Component Setup
- Install and configure **shadcn/ui** base shell (collapsible sidebar, responsive header, breadcrumbs, dark/light/high-contrast themes).
- Wire **cmdk** (`⌘K` global command palette), **Sonner** (toast notifications), **Vaul** (slide-over inspection drawers), **react-resizable-panels** (split workspace layouts), and **Lucide + Simple Icons**.
- Add full **i18n** infrastructure with RTL/LTR layout support (English, Persian, Russian, Chinese).
- Build the Login screen and onboarding setup wizard using **Origin UI** inputs and **Magic UI** ambient grid accents.

#### Phase 6: Real-Time Event Bus & WebSocket Telemetry Engine
- Implement a broadcast event bus in `didvan-server` over authenticated WebSockets (`/api/v1/ws`) with topic subscriptions (`metrics`, `traffic`, `sessions`, `logs`, `nodes`, `alerts`).
- Stream 1-second host telemetry (CPU, memory RSS, load avg, network NIC throughput, open FDs) alongside Zurvan Core metrics (active sessions, slab pool utilization, generation ID).
- Build resilient auto-reconnecting WebSocket hooks in TypeScript 7 with backpressure throttling for smooth 60fps UI updates.

---

### Group II — Proxy Core Management: Protocols, TLS, Routing & Subscriptions (Phases 7–14)

#### Phase 7: Inbound Manager — TCP, CDN & Anti-DPI Protocols
- Build protocol-aware CRUD workflows with **Origin UI** precision inputs for all Zurvan TCP/CDN inbounds:
  - **VLESS** (`xtls-rprx-vision`, `mlkem768x25519plus` 0-RTT, XUDP)
  - **REALITY** (one-click X25519 keypair + shortId generation, SNI/dest camouflage presets, spiderX, integrated target compatibility check)
  - **XHTTP** (anti-leak modes, padding, CDN fronting)
  - **AnyTLS**, **Trojan**, **Shadowsocks 2022** (SIP022/023 PSK generator), **VMess AEAD**, **ShadowTLS v3**, **SSH**, and **SOCKS5 / HTTP / Mixed / Tunnel**.
- Support port conflict detection, listen interface selection (IPv4/IPv6 dual-stack), and sniffer toggles per inbound.

#### Phase 8: Inbound Manager — UDP, QUIC & VPN Protocols
- Add full configuration UI and backend validation for Zurvan's UDP/QUIC/VPN inbounds:
  - **Hysteria 2** (Salamander obfuscation password, bandwidth up/down Brutal CC limits, port-hopping range generator + `nftables` DNAT helper)
  - **TUIC v5** (0-RTT TLS exporter, congestion control, UDP relay mode)
  - **WireGuard / AmneziaWG** (server/peer keypair generation, preshared keys, automatic IPv4/IPv6 subnet IPAM, MTU & junk-packet obfuscation parameters)
  - **FinalMask** (TCP ClientHello fragmentation and UDP wire masking profiles).

#### Phase 9: Transport, TLS, ACME & Post-Quantum Certificate Manager
- Build a unified transport builder for **WebSocket** (0-RTT Early Data), **HTTPUpgrade**, **gRPC** (with gzip compression), **XHTTP**, and **`sing-mux` v1** (`smux`/`yamux`/`h2mux`).
- Implement automated **ACME** certificate issuance and renewal (Let's Encrypt / ZeroSSL) via HTTP-01 and DNS-01 (Cloudflare, Route53, Hetzner, DigitalOcean, Porkbun) in pure Rust.
- Add **Post-Quantum TLS (`X25519MLKEM768`)**, **ECH** keypair management, browser JA3/JA4/Akamai H2 fingerprint selectors, custom PEM upload, `rcgen` self-signed generator, and expiry warning alerts.

#### Phase 10: Outbounds, Detour Chaining, Load Balancing & WARP
- Full CRUD for outbounds: `direct`, `block`, `dns`, and all proxy client protocols (for chaining/bridging).
- Build **Outbound Groups** UI: `Selector` (with live switching via `zurvan-api`), `URLTest` (automated latency probing), `Fallback`, and `Load-Balancer` with circuit-breaker thresholds.
- Add **Cloudflare WARP / WireGuard** one-click outbound registration and multi-hop `detour` chain configuration.

#### Phase 11: Zero-Copy `.zrs` Rule-Set Studio & GeoIP/GeoSite Manager
- Manage local and remote rule-sets with scheduled auto-refresh and ETag/hash verification.
- Provide a one-click compiler UI backed by `zurvan compile-rules` to turn plain domain/CIDR lists, Xray `.dat` (GeoSite/GeoIP), sing-box `.srs`, and Clash/Mihomo YAML into zero-copy memory-mapped **`.zrs`** archives.
- Display compiled rule counts, memory-mapped size, and last-updated timestamps.

#### Phase 12: Visual Routing Pipeline & Split-DNS / FakeIP Builder
- Build an interactive **React Flow** canvas visualizing `Inbounds → Protocol Sniffer → .zrs & Domain/IP/Process Rules → Outbound Groups / Detours`.
- Support drag-and-drop rule priority reordering, quick templates (Block Ads/Malware, Direct LAN/Domestic, Route AI/Streaming via WARP/Exit Node, Block BitTorrent/QUIC).
- Build a **Split-DNS** configuration editor supporting DoH, DoT, DoQ, DoH3, UDP, TCP, per-server `detour` proxy routing, EDNS0 ECS, `moka` SWR cache settings, and persistent **FakeIP** pool management.

#### Phase 13: Raw Config IDE, Transactional Diffing & Legacy Importer
- Embed **Monaco Editor** in a **react-resizable-panels** split workspace for direct editing of canonical Zurvan `config.toml` (plus JSON/YAML views) with schema validation and secret-redaction toggle.
- Before applying any config change, run `zurvan check`, render a **side-by-side diff**, save a versioned snapshot in `config_revisions`, and trigger a wait-free `arc-swap` hot reload (with 1-click rollback to any previous revision).
- Add an **Import Wizard** powered by `zurvan convert` to import existing Xray-core, sing-box, or Clash configs into canonical Didvan records.

#### Phase 14: Share URI Codecs, Subscription Engine & Public User Portal
- Generate spec-compliant share URIs (`vless://`, `hy2://`, `tuic://`, `ss://`, `trojan://`, `anytls://`, WireGuard `.conf`) and instant QR codes.
- Build a high-speed Rust subscription server (`/sub/:token`) with automatic client detection (`User-Agent`) returning tailored Base64, Clash/Mihomo YAML, sing-box JSON, or native Zurvan TOML bundles, complete with `Subscription-Userinfo` (`upload`, `download`, `total`, `expire`) and `Profile-Update-Interval` headers.
- Design a customizable, mobile-first **Public User Subscription Portal** (using **Magic UI** cards + **Tremor** quota bars) where end-users view remaining traffic/days, scan QR codes, and tap 1-click deep links for their OS/client.

---

### Group III — Users, Quotas, Billing & Reseller Ecosystem (Phases 15–18)

#### Phase 15: User & Client Lifecycle Management
- Build the primary Users management view using **TanStack Table + Kibo UI** (virtualized for 10,000+ users, instant search, status/node/inbound/expiry faceted filters, bulk enable/disable/reset/delete).
- Use **Vaul** slide-over drawers for quick user inspection, credential rotation, multi-inbound binding, and QR code sharing.
- Support flexible lifecycle states: `Active`, `Disabled`, `Limited` (quota exceeded), `Expired`, and `On-Hold` (countdown starts on first connection), plus concurrent IP/device limit enforcement and scheduled traffic reset periods (daily/weekly/monthly).

#### Phase 16: Real-Time Traffic Accounting, Quota Enforcement & Rollups
- Implement a background accounting daemon polling `zurvan-api` atomic user/inbound counters with crash-safe persistence so traffic is never lost on restart.
- Enforce hard quota and expiration limits in real time: automatically revoke the user via `remove_user`, kill active sessions via `kill_session`, and emit a quota-breach event.
- Maintain multi-resolution time-series rollups (1-minute, hourly, daily, monthly) for instant historical bandwidth charts without bloating the database.

#### Phase 17: Reseller / Multi-Tenant Admin System & Plan Presets
- Enable SuperAdmins to create **Reseller** accounts with scoped access to specific nodes, inbounds, max user counts, and aggregate traffic/credit budgets.
- Build reusable **Plan Presets** (e.g., *50 GB / 30 Days / 2 Devices*) for one-click user provisioning.
- Track per-reseller usage ledgers, active user counts, and isolated audit logs.

#### Phase 18: Telegram Bot & Multi-Channel Notification Center
- Embed an optional native Rust Telegram Bot (`teloxide`) supporting:
  - Admin commands (system status, create/search/disable user, reset traffic, hot reload, backup DB)
  - User self-service (check quota/expiry, fetch subscription link & QR code)
- Build a Notification Center supporting Telegram, Discord, Slack, generic HMAC Webhooks, and SMTP Email for critical events (node offline, cert expiring, user quota 80%/100%, failed logins, backup status).

---

### Group IV — Multi-Node Fleet, Observability & Diagnostics (Phases 19–24)

#### Phase 19: `didvan-agent` Node Daemon & mTLS Fleet Control
- Build `didvan-agent`, a tiny pure-Rust daemon deployed on remote edge/exit servers alongside `zurvan`.
- Establish a mutually authenticated (**mTLS**) HTTP/2 / gRPC control channel with auto-generated pinned certificates from the primary Didvan panel.
- Support remote `arc-swap` config push, dynamic user sync, real-time traffic/telemetry streaming, remote session kill, and resilient local caching if the control panel is temporarily unreachable.

#### Phase 20: Multi-Node Fleet Dashboard & 3D Geo Globe
- Build the Fleet overview featuring an interactive **COBE 3D Globe** plotting all edge/exit nodes, live health indicators, and inter-node relay arcs.
- Support node tagging/grouping (e.g., `EU-Edge`, `US-Streaming`, `Relay-Entry`), cross-node latency matrix, and a **Relay / Bridge Tunnel Wizard** that configures an entry node to forward encrypted traffic to an exit node in one workflow.

#### Phase 21: Executive Dashboard & High-Frequency Telemetry Charts
- Assemble the main Dashboard with **Tremor** KPI cards (total Tx/Rx, live throughput, online users, fleet health, top consumers) and **Apache ECharts / uPlot** 1-second streaming charts (bandwidth, CPU, RSS memory, active connections, protocol breakdown).
- Expose a secured Prometheus `/metrics` endpoint aggregating panel + fleet metrics and provide a ready-to-import Grafana dashboard JSON.

#### Phase 22: Live Connection Inspector & Streaming Log Console
- Build a real-time **Active Connections** table (**TanStack Table**) displaying session ID, user, source IP/GeoIP, sniffed protocol/domain, matched rule, outbound tag, upload/download bytes, live speed, and duration — with 1-click **Kill Session** and **Ban Source IP**.
- Embed **xterm.js** in a resizable split pane for live ANSI-colored Zurvan Core and Didvan structured log streaming with level filters (`trace`..`error`), node selector, regex search, and log export.

#### Phase 23: Built-In Diagnostics, REALITY Prober & Route Simulator
- Create a Diagnostics toolkit UI integrating:
  - **Host Capabilities (`zurvan doctor`)**: inspect Linux `splice`, kTLS, `io_uring`, BBR, IPv6, and hardware AES/SHA acceleration per node.
  - **REALITY Camouflage Scanner (`zurvan reality-check`)**: probe target domains for TLS 1.3, H2, X25519/ML-KEM parity, and latency.
  - **Route & DNS Simulator**: enter any domain/IP/protocol/user to trace exactly which `.zrs` rule, DNS resolver, and outbound Zurvan will select.

#### Phase 24: Security Hardening, Firewall Sync & Anti-Abuse Controls
- Add optional `nftables` / UFW port synchronization to automatically open/close ports for active inbounds and Hysteria 2 port-hopping ranges.
- Implement active-probe & brute-force IP auto-banning with configurable TTL and allowlists.
- Provide one-click anti-abuse rule presets (block BitTorrent, SMTP spam ports, private IP SSRF ranges) and panel reverse-proxy disguise (serve a static decoy site on unauthenticated paths).

---

### Group V — Extensibility, Automation, Packaging & v1.0 Release (Phases 25–30)

#### Phase 25: Public REST API, OpenAPI Docs & Outbound Webhooks
- Document and expose the full `/api/v1` REST API using `utoipa` with built-in interactive Swagger/Scalar documentation.
- Add scoped API keys (read-only, user-provisioning, full-admin) for external billing systems, Telegram shops, and custom portals.
- Implement reliable HMAC-SHA256 signed outbound webhooks with retry backoff and delivery logs.

#### Phase 26: Automated Backups, Disaster Recovery & Panel Migration
- Build scheduled encrypted backups (database + certs + Zurvan configs + `.zrs` metadata) targeting local disk, S3-compatible storage (R2/Backblaze/MinIO), or Telegram private channel.
- Add a guided 1-click Restore & Disaster Recovery flow.
- Build database/config migration importers for teams moving from **3x-ui**, **s-ui**, and **Marzban** to Didvan + Zurvan Core.

#### Phase 27: Self-Updater, Zurvan Core Version Manager & Lifecycle Hooks
- Add a version manager that checks GitHub Releases (or custom mirror), verifies SHA-256 checksums/signatures, and performs atomic upgrades of both `didvan` and `zurvan` binaries across local and remote `didvan-agent` nodes.
- Support staged canary rollouts (upgrade 1 node, verify health, roll out to fleet) and pre/post-reload shell/webhook hooks.

#### Phase 28: Accessibility, Keyboard-First UX, Mobile PWA & Performance Audit
- Audit WCAG AA contrast, focus management, and keyboard shortcuts across all views (`⌘K`, `g d` dashboard, `g u` users, `g n` nodes, `g c` config).
- Optimize responsive mobile layouts (touch-friendly **Vaul** drawers, installable PWA manifest) and profile frontend bundle size (`< 350 KB` gzipped initial load) and 60fps chart/table rendering under 10k+ rows.

#### Phase 29: End-to-End Test Suite, Chaos Testing & Security Audit
- Enforce CI gates: `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, TypeScript 7 `tsc --noEmit`, and Vite production build verification.
- Build a Playwright E2E test suite running against a live `didvan-server` + `zurvan` Core instance (testing login, 2FA, inbound CRUD, hot reload with active traffic, user quota cutoff, and subscription endpoints).
- Run a 72-hour soak test verifying zero memory leaks, zero dropped sessions across 100+ hot reloads, and complete an OWASP authentication/CSRF/XSS/mTLS security checklist.

#### Phase 30: Packaging, One-Line Installer, Docker & v1.0.0 Release
- Configure cross-compilation pipelines for static Linux `x86_64` and `aarch64` (`musl`) single binaries for `didvan` and `didvan-agent`.
- Ship official `systemd` unit files, minimal `scratch`/`distroless` Docker images + `docker-compose.yml`, and an interactive `curl -fsSL ... | bash` installer (handles binary install, initial admin setup, ACME TLS, and firewall config).
- Publish architecture docs, API reference, and release **Didvan v1.0.0**.
