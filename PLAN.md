# Didvan — Interactive `/sub/{token}` Browser Web Page Plan

> **Goal:** Turn `GET /sub/{token}` into a dual-mode endpoint that continues serving raw subscription payloads (`base64`, `raw`, `clash`, `singbox`, `zurvan`) to every proxy client and CLI tool while rendering a full interactive subscription web page when opened in a browser — matching Didvan's exact 5-color industrial cockpit design (`DESIGN.md`), approved component sources (`AGENTS.md`), and Motion physics.

---

## Phase 1: Backend Content Negotiation, Public Routing & Shared Types

### 1.1 Extend `PublicSubPortalData` in `didvan-shared`
- **Files:** `crates/didvan-shared/src/lib.rs`, `crates/didvan-shared/bindings/PublicSubPortalData.ts`, `web/src/lib/api.ts`
- **Work:**
  - Extend `PublicSubPortalData` with safe, non-sensitive end-user account metadata:
    - `ip_limit: u32`
    - `reset_strategy: String` (e.g. `"no_reset"`, `"day"`, `"week"`, `"month"`)
    - `online_nodes: u32`
  - Keep all admin/internal fields (UUIDs, owner admin, notes, email) excluded from the public response.
  - Regenerate / update TypeScript bindings so `web/src/lib/api.ts` matches `didvan-shared` 1:1.

### 1.2 Browser vs. Client Content Negotiation on `GET /sub/{token}`
- **Files:** `crates/didvan-server/src/routes/subscriptions.rs`, `crates/didvan-server/src/assets.rs`
- **Work:**
  - Add a deterministic helper `is_browser_request(headers: &HeaderMap, query: &SubFormatQuery) -> bool`:
    - Return `false` immediately if `query.format.is_some()` (explicit `?format=base64|raw|clash|singbox|zurvan` always returns the subscription payload, even from a browser tab or download button).
    - Inspect `Accept` header (must contain `text/html`) and `User-Agent` (must NOT match proxy clients or CLI tools: `v2ray`, `clash`, `mihomo`, `sing-box`, `sfa`, `sfi`, `sft`, `hiddify`, `nekobox`, `nekoray`, `shadowrocket`, `quantumult`, `stash`, `loon`, `surge`, `karing`, `streisand`, `v2box`, `foxray`, `happ`, `zurvan`, `curl`, `wget`, `httpie`, `go-http-client`, `python-requests`, `okhttp`).
    - Return `true` only when `Accept` requests `text/html` and `User-Agent` is a browser (`mozilla/`, `safari/`, `chrome/`, `firefox/`, `edg/`, `opr/`).
  - In `public_sub_endpoint`:
    - When `is_browser_request(&headers, &query)` is `true`, serve the embedded SPA `index.html` via a new helper `assets::serve_public_sub_html(&state.panel_path)` so the browser loads the Didvan frontend directly at `/sub/{token}` (even if the token is invalid or revoked, the SPA renders Didvan's styled `#F08700` error state instead of raw JSON).
    - When `is_browser_request` is `false`, keep the exact existing subscription rendering behavior (`subscription-userinfo`, `profile-update-interval`, auto-format detection).
  - Ensure `public_portal_data` populates `ip_limit`, `reset_strategy`, `online_nodes`, and `sub_url` accurately using `panel_scheme` + `resolve_panel_host`.

### 1.3 Public Route & Asset Access Independent of `panel_path` and `ip_allowlist`
- **Files:** `crates/didvan-server/src/lib.rs`, `crates/didvan-server/src/assets.rs`
- **Work:**
  - Right now `/api/v1/public/sub/{token}` and static assets (`assets/*`, `logo.png`, `manifest.webmanifest`) live inside `panel_router`, which is gated by `ip_allowlist_middleware` and `state.panel_path`.
  - Mount these public routes on the root router alongside `/sub/{token}` (outside `ip_allowlist_middleware`):
    - `GET /api/v1/public/sub/{token}` → `routes::subscriptions::public_portal_data`
    - `GET /sub/{token}` → `routes::subscriptions::public_sub_endpoint`
    - Public static asset handler for `/assets/{*path}` and `/logo.png` when `panel_path` is customized, so `/sub/{token}` always loads its JS/CSS/flags cleanly without exposing the admin panel path or bypassing admin IP allowlisting.
  - Inject `window.__DIDVAN_PUBLIC_SUB__ = true;` (or leave `base href="/"` on `/sub/{token}` responses) in `assets::serve_public_sub_html` so frontend asset URLs and `/api/v1/public/sub/{token}` calls resolve from root regardless of `DIDVAN_PANEL_PATH`.

---

## Phase 2: Frontend Routing & Unauthenticated Entry

### 2.1 First-Class `/sub/$token` Route in `App.tsx`
- **Files:** `web/src/App.tsx`, `web/src/lib/api.ts`
- **Work:**
  - Add `subRoute` (`path: "/sub/$token"`) alongside `portalRoute` (`path: "/portal/$token"`) in `routeTree`.
  - In `RootLayout`:
    - Check both `pathname.startsWith("/sub/")` and `pathname.startsWith("/portal/")` BEFORE mounting any admin queries (`auth-status`, `useTelemetry`).
    - Extract the token cleanly and render `<PublicPortalPage token={token} />` inside `<Suspense fallback={<SubPageSkeleton />}>`.
    - Move the authenticated `useQuery(["auth-status"])` and `useTelemetry` into an `AuthenticatedApp` child component so React hook ordering rules are never violated and zero `/api/v1/auth/status` or WebSocket requests fire on `/sub/{token}`.
  - Update `proxyApi.publicPortal(token)` to fetch `/api/v1/public/sub/${encodeURIComponent(token)}` from root when running on `/sub/*` so custom `panel_path` never breaks public portal fetches.

---

## Phase 3: Panel-Matched `/sub/{token}` UI/UX & Motion Implementation

> **Design Constraints (`DESIGN.md` & `AGENTS.md`):**
> - Exact 5-color palette only: `#1D1D1D` canvas, `#242424` cards, `#161616` recessed wells/inputs, `#007BB5` Zurvan Blue, `#6E6E6E` Industrial Grey, `#F08700` Signal Orange, `#FDFDFD` off-white.
> - `Geist` UI + `Geist Mono` (`tabular-nums`) for all numbers, bytes, URLs, and dates.
> - Title Case labels, zero raw underscores, zero translucent badges, zero left accent bars, zero code comments.
> - Motion: `STAGGER_CONTAINER`, `STAGGER_ITEM`, `EASE_OUT`, `SPRING_RAIL`, `SPRING_TACTILE`, `AnimatePresence`, `layoutId` active rail, `NumberFlow`, `whileTap={{ scale: 0.97 }}`.

### 3.1 Top Cockpit Header & Status Banner
- **Files:** `web/src/pages/PublicPortalPage.tsx`
- **Work:**
  - Asymmetric top bar inside a `max-w-5xl` centered shell on `min-h-[100dvh] bg-[#1D1D1D] didvan-grid-bg`:
    - Left: Didvan `/logo.png` emblem in a `#242424` borderless/hairline frame, username in crisp `#FDFDFD`, subtitle `Zurvan Subscription Cockpit`.
    - Right: Solid status `<Badge>` (`Active` in `#007BB5`, `Expired` / `Limited` / `Disabled` / `On Hold` in `#F08700`, formatted via `formatLabel`), plus a tactile `<Button variant="primary" size="sm">` to copy the subscription URL in one click (with Sonner toast confirmation).
  - Conditional `<InlineAlert>` banner in `#F08700` whenever `status !== "active"` explaining clearly whether the subscription is expired, out of traffic, disabled, or on hold.

### 3.2 Asymmetric 12-Column Overview Bento (Quota + Live QR & Format Switcher)
- **Files:** `web/src/pages/PublicPortalPage.tsx`
- **Work:**
  - **Left 7 Columns — Account & Quota Telemetry Card (`Card`):**
    - Animated `<NumberFlow>` metrics for **Used Traffic**, **Remaining Traffic** (or `Unlimited`), and **Time Remaining** (days/hours until `expire_at`, or `Never Expires`).
    - Smooth `scaleX` progress bar (`#007BB5`, switching to `#F08700` at >85% usage or non-active status) inside a recessed `#161616` track.
    - Compact 3-cell metadata strip in `#161616` (`Geist Mono`): **IP Limit** (`Unlimited` or `N Devices`), **Reset Cycle** (`formatLabel(reset_strategy)`), and **Available Endpoints** (`uris.length`).
  - **Right 5 Columns — Subscription QR & Format Selector Card (`Card`):**
    - Spring-driven `layoutId="sub-format-rail"` tab strip for subscription formats:
      - `Auto` (`/sub/{token}`)
      - `Base64` (`?format=base64`)
      - `Clash` (`?format=clash`)
      - `Sing-Box` (`?format=singbox`)
      - `Zurvan` (`?format=zurvan`)
    - High-contrast scannable `<QRCodeSVG>` (`#FDFDFD` quiet zone, `#1D1D1D` modules) wrapped in `AnimatePresence` crossfade when switching format.
    - Origin UI `<CopyableField>` displaying the active format URL + a `<Button variant="secondary" size="sm">` **Download Profile** button that triggers a direct download of the selected format (`?format=...`).

### 3.3 One-Click Client App Import Strip
- **Files:** `web/src/pages/PublicPortalPage.tsx`
- **Work:**
  - Platform filter tabs (`All`, `iOS`, `Android`, `Windows`, `macOS`, `Linux`) with spring `layoutId="sub-platform-rail"`.
  - Curated one-click deep-link buttons using `motion.a` (`whileTap={{ scale: 0.97 }}`) for major compatible clients:
    - **Zurvan** (`zurvan://import?url=...`)
    - **Hiddify** (`hiddify://import/{sub_url}#{username}`)
    - **Sing-Box** (`sing-box://import-remote-profile?url=...`)
    - **Clash Verge / Mihomo** (`clash://install-config?url=...`)
    - **v2rayNG** (`v2rayng://install-config?url=...`)
    - **Streisand** (`streisand://import/{sub_url}`)
    - **Shadowrocket** (`shadowrocket://add/sub://{base64_sub_url}`)
    - **Happ** (`happ://add/{sub_url}`)
  - Each card shows client name, supported platforms badge, and one-click **Import** action.

### 3.4 Individual Endpoints List, DNS Resolver Override & Vaul QR Drawer
- **Files:** `web/src/pages/PublicPortalPage.tsx`
- **Work:**
  - Search input (`Input`) + protocol filter pills (`All`, `VLESS`, `VMess`, `Trojan`, `Hysteria2`, `TUIC`, `WireGuard`, `DNS Tunnel`, etc.) to filter multi-node endpoints quickly.
  - Auto-revealed **Custom DNS Resolver Override** input whenever any `dnst://` endpoint is present, live-updating both copied URIs and per-node QR codes.
  - Each endpoint row displays:
    - `<CountryFlag>` parsed from fleet node prefixes (`FI · ...`) when present.
    - Endpoint tag and solid `<Badge tone="grey">` protocol badge (`formatLabel(item.protocol)`).
    - Borderless icon buttons for **Copy URI** (with checkmark feedback + Sonner toast) and **Show QR** (opens a **Vaul** slide-up/side drawer with a large scannable `<QRCodeSVG>` and `<CopyableField>` for that individual node).
  - Smooth list filtering via `@formkit/auto-animate` or `AnimatePresence`.

### 3.5 Loading, Empty & Error States
- **Files:** `web/src/pages/PublicPortalPage.tsx`
- **Work:**
  - Layout-matched `#242424` pulsing skeletons mirroring the 7/5 bento grid (zero spinners).
  - Clean 404 / revoked token screen with Didvan branding, `#F08700` `<InlineAlert>`, and a **Retry** button.
  - Clean empty-endpoints state when an account has no bound inbounds yet.

---

## Phase 4: Verification & Quality Gates

- **Backend Tests (`cargo test --workspace`):**
  - Unit tests for `is_browser_request`:
    - Chrome / Firefox / Safari (`Accept: text/html`) → returns HTML SPA (`200 OK`, `content-type: text/html`).
    - Explicit `?format=base64` / `?format=clash` / `?format=singbox` / `?format=zurvan` / `?format=raw` from a browser → returns raw subscription payload.
    - Proxy clients (`v2rayN`, `ClashMeta`, `mihomo`, `sing-box`, `SFA`, `HiddifyNext`, `Shadowrocket`, `Streisand`, `Zurvan`, `curl`) → returns raw subscription payload + `subscription-userinfo` header.
  - Route test verifying `/sub/{token}` and `/api/v1/public/sub/{token}` remain reachable when `DIDVAN_IP_ALLOWLIST` and custom `DIDVAN_PANEL_PATH` are set.
- **Rust Quality Gates:**
  - `cargo clippy --workspace --all-targets -- -D warnings` (0 warnings).
  - `cargo test --workspace` (all green).
- **Frontend Quality Gates:**
  - `pnpm --dir web build` (`tsc --noEmit && vite build` with 0 errors).
  - `AGENTS.md` compliance check: zero code comments, exact 5-color palette, no translucent badges, no left accent bars, Title Case labels, smooth Motion transitions, mobile responsiveness with zero horizontal scroll.
