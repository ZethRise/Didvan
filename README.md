# Didvan

Self-hosted, single-binary proxy management control plane engineered from scratch in **Rust** and **TypeScript 7 + Vite** natively for **Zurvan Core**.

## Architecture

- **Backend (`crates/didvan-server`, `didvan-db`, `didvan-zurvan`, `didvan-shared`, `didvan-agent`):** Rust Edition 2024, Axum HTTP/WebSocket server, SQLite WAL (`sqlx`), Argon2id + AES-256-GCM secret vault, TOTP 2FA, 4-tier RBAC, Prometheus `/metrics`, OpenAPI 3.1, and native `zurvan-api` wait-free `arc-swap` hot reload.
- **Frontend (`web/`):** Vite 8 + React 19 + TypeScript 7 + Tailwind CSS v4 + TanStack Router/Query + `motion.dev` v15 + NumberFlow + AutoAnimate + React Flow + Monaco Editor + Apache ECharts + COBE 3D Globe — embedded directly into the `didvan-server` binary via `rust-embed` with zero Node.js runtime on the server.

## Build & Run

```bash
pnpm --dir web install
pnpm --dir web build
cargo build --release -p didvan-server -p didvan-agent
./target/release/didvan-server --listen 0.0.0.0:8443
```

## Docker

```bash
docker compose up -d --build
```

## Verification

```bash
pnpm --dir web build
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```
