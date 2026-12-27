# Cozy Bistro 3D — project notes for Claude

The real game is `v2/` (Three.js + SpacetimeDB). The repo root's own
index.html is the legacy 2D game, served at /classic/. Design docs: `docs/`.

## Where things run
- LIVE: https://cozy-bistro.com (GitHub Pages, repo stamelakis/cozy-bistro,
  DNS at Papaki). Backend: SpacetimeDB `dunnin` on OUR Hetzner box since
  2026-11-22 (Jercy's ownsun.de box is gone), wss://db.cozy-bistro.com (host baked in
  at build time: `CB_HOST`, vite.config.ts). Runbook, design, tests: `ops/backend/README.md`.
- STAGING: /staging/cozy-bistro-3d/ + `?env=staging` → DB `dunnin-staging`,
  built from the `staging` BRANCH. Keep it synced: push both branches in ONE
  command, `git push origin main main:staging` (step 5 below says why), and
  publish the module to dunnin-staging too — do both on every server change.

## Deploy pipeline (what actually works)
1. Server: open the SSH tunnel (`ops/backend/README.md`), then
   `spacetime publish --server cozybox -p . dunnin --yes` from `v2/spacetime`
   (repeat for dunnin-staging). Schema adds → clients reconnect.
2. After any schema change: `spacetime generate --lang typescript
   --out-dir ../src/cloud/generated --module-path .` then rebuild the client.
3. Client: `$env:CB_BASE='/'; npm run build` in v2 (tsc must pass), commit,
   `git push origin main main:staging`; GitHub Actions deploys. Verify with
   `gh run watch` + compare the live `index-*.js` name to `v2/dist/assets/`.
   The names match only for a build made in PowerShell (in Git Bash `CB_BASE='/'`
   arrives as `C:/Program Files/Git/`). Also check by content: the served
   file's `Last-Modified` and a string new in the change.
4. Pages builds BOTH branches on any push; concurrent pushes cancel the first run — watch the LATEST run.
5. Pages deploys a commit only ONCE. Pushing `main` and later `main:staging`
   at the same commit makes a second run that reports success and changes
   nothing (seen 2026-11-23). So push both in one command, and check the staging
   page's `index-*.js` name changed; if not, a new commit pushed to both fixes it.

## Gotchas (each one cost real time)
- 🚨 `spacetime sql` (CLI v2.3) **UPDATE ignores the WHERE clause** — it
  updated every row in the table. SELECT respects WHERE; DELETE worked in
  nuke-prod.sh. NEVER use SQL UPDATE on live data; write a reducer.
- PowerShell `git commit -m` breaks on $-signs/quotes/colons (read as pathspecs): message in a scratch file, `git commit -F`.
- New table columns: append LAST with `#[default(...)]` or publish aborts
  (mid-struct = manual migration). Option<String> uses `#[default(None::<String>)]`.
- `init` runs once per DB lifetime: new scheduled tables need an idempotent
  bootstrap reducer called by hand after publish (see bootstrap_world_events).
- `initMobileUI()` runs AFTER the Engine constructor (main.ts) — boot-time
  mobile checks must use `isMobileDevice()` from MobileUI, not body.cb-mobile.
- UI widgets refreshed by the ~5Hz HUD tick must NOT rebuild DOM every tick:
  buttons die between mousedown/mouseup ("eaten clicks"). Pattern: signature-
  gated rebuild + in-place text updates (see GoalsWidget).
- Lockstep formulas (server ⟷ client must match EXACTLY):
  rating_demand ⟷ demandForRating; daily_goals_for ⟷
  SpacetimeClient.getDailyGoals (splitmix64 via BigInt).
- The browser pane can verify geometry/DOM on the live site via
  javascript_tool, but it registers as MOBILE (zero viewport) — simulate
  desktop by removing body.cb-mobile before measuring; it can't log in.
- The server module cannot run `cargo test` (it only links inside
  SpacetimeDB). Its tests: `v2/spacetime/rules-tests/` (rule files by
  path), `npm run test:server` in `v2/`. Page rules: `npm run test:page`.
- A page built before a schema change cannot read the upgraded server
  (empty restaurant, "Tried to read 65536 byte(s)"). Publish the server
  and push the regenerated page back to back; never commit regenerated
  bindings to `main` before the server is published.
- `spacetime` CLI: its default server is NOT the local one; for a local test pass `--server http://127.0.0.1:3000`.
- A stale Rust build cache gives false test results (3 false failures before the 12 Dec publish). Before a
  publish: `cargo clean --manifest-path spacetime/rules-tests/Cargo.toml` in `v2/`, and touch `spacetime/src/lib.rs`.

## Decisions (do not undo casually)
- **The guest tick's write-back must not undo what a helper saved (2026-11-29):** `tick_guest_state`
  writes the row back from its older copy (`..g`); `auto_place_next_course` writes the same row in between.
  The order columns go through `guest_tick_rules::order_to_write_back` (tested). Rejected: re-reading the
  whole row (a wider change). The plate note does the same (`dish_note_to_write_back`).
- **The server owns the plates; the page only follows (2026-12-12):** the page takes the server's counts, never
  "restores" missing dishes itself, and sends a kind only when the server has none of it and no guest holds one
  (`game/dishStockRules.ts`, tested). Rejected: the leak watchdog adding plates, sending the page's counts over the
  server's. `docs/decisions/vanishing-plates.md`
- **The 3D picture is held back until the graphics card is ready (2026-12-02):**
  `scene/ProgramGate.ts` hands programs over 2 at a time, skips `render` until the visible
  ones are built, draws the first picture in slices (rules: `game/graphicsWarmupRules.ts`).
  Rejected, measured: `compileAsync` / all at once (3 s freeze). `docs/decisions/loading-speed.md`.
- **The opening waits for the server's answer, not for a clock (2026-12-02):**
  login form, a new account's plot and the staff reveal go by `SpacetimeClient.isReady()`;
  the old 8/6/6 s stay only as the way out (rules + tests: `v2/src/game/openingRules.ts`).
  New players start on Medium (`START_QUALITY`). Rejected: deleting the waits (a returning
  player taken for new loses the staff roster), a wall clock (a frozen page uses it up).
- **An empty staff list on the page proves nothing about the server's staff (2026-12-02):**
  the leftover-staff clean-up waits while the list is empty and the server has staff; a saved game put in
  after a login rebuilds the figures (`game/staffRosterRules.ts`, tested). Rejected: the fresh-start flag.
- **An empty game nobody played is not a saved game (2026-12-03):** a logged-out page saves nothing; a page
  that still holds only its empty start takes the account's saved game, whatever its size, and never sends its
  own over one. The account's name for the saved game is the server's link first, the browser's note second
  (`game/savedGameRules.ts`, tested). Rejected: "no save in the browser = new", a check only when sending.
- **A log out remembers the account's key; only the account's own login moves its restaurant (2026-12-03):**
  `logout` keeps the key in `auth_record.logged_out_identity`, `login` moves restaurant, plot and saved game from
  it. While an account is logged out, no other account may log in or sign up on that key (it still owns the
  restaurant). Rules + tests: `login_rules.rs`. Rejected: a page-only log out (old pages still lose the
  restaurant), blanking the key (the bug). `docs/decisions/two-accounts-one-browser.md`.
- **The browser's saved game carries its account's name (2026-12-03):** only the browser's copy. At every way
  in, a game named for another account is deleted and the page loads anew once; until then nothing is sent,
  written, mixed or removed. No name = whoever logs in first (`savedGameRules.ts`, `staffRosterRules.ts`,
  tested). Rejected: swapping the game in on a running page, emptying the browser at "Log out". Same page.
- **Private messages, password notes and feedback are server-only lists (2026-12-09):** `private_message`, `reset_note`,
  `feedback_note` never get `public`; a caller gets its part through `views.rs`, by the rules in `message_rules.rs` (tested).
  Chat needs a login. Rejected: public lists hidden by the page (anyone can ask the server). `docs/decisions/private-messages.md`
- **Scrambled passwords are in a server-only list (2026-12-27):** `auth_secret` never gets `public`; `auth_record.password_hash`
  stays and stays EMPTY (a column can't be dropped). `login` reads the private list first, the old field second, so it works
  before and after `bootstrap_auth_secrets`. Rules + tests: `login_rules.rs`. Rejected for now: slow scrambling (stalls the
  server), an outside sign-in service. `docs/decisions/public-passwords.md`
- **The gateway lets only v2/v3 connections to the game server (2026-12-27):** on v1 the server hands every listener the
  arguments of each call, plain login passwords included. Rule and why: `ops/backend/caddy-block.txt`. Never let v1 through.
- **Money rules are pure functions with tests (guest wishes, 2026-11-23):** `wish_rules.rs` decides and returns "what to
  write"; `restaurant_sim.rs` only reads rows and applies it. The $60-a-game-day ceiling comes from the pause (min 120 s)
  stamped on EVERY wish event in `restaurant.last_wish_micros`; change a number there and a test fails. Rejected: rules
  inline in the reducers (untestable on the PC), a per-day counter (a second thing to reset).
- **Page code for a new server field goes in as "may be missing" first (guest wishes, 2026-11-23):** an optional type for
  the new columns and a cast for the new reducers let the page build with bindings from before AND after the schema change,
  so it can sit on `main` while the regenerated bindings wait for the server publish. Rejected: committing the bindings
  early (a push would break the live page). Optional types come out once both are live (`520a41c`).
- **Holiday event = a date check + a username-keyed table (Christmas 2026):** on between fixed UTC dates or while the admin
  test switch's "on until" is in the future; progress in `holiday_progress` by username (identity changes per device; resets
  must not take the keepsake). Rejected: a scheduled start/stop job (bootstrap to forget), keepsake as an achievement (wiped
  by resets), a money prize. Code says "holiday", never "season" (= the reset cycle).
- **Lives at `C:\Users\andre\Restaurant Game`, outside OneDrive (since 2026-11-22):**
  OneDrive couldn't sync code projects (3,607 sync problems). Backup is git + GitHub. Don't move it back.
- **Backend is self-hosted with a nightly prune and a hard disk cap (2026-11-22).** SpacetimeDB's log
  never shrinks by itself; that filled the previous host and the database was deleted without a backup.
  Rejected: Maincloud (ticks cost ~$25/month), running without pruning, pruning a database that isn't
  healthy (lost the lab database). Rules that must stay: `ops/backend/README.md` "Why it is built this way".
- **New restaurants: Auto-shop ON, doors CLOSED (2026-12-02):** the tutorial's `first-guest` step opens
  them, Skip before it too; a save without the door flag counts as open. Rejected: Auto-shop off until
  the tutorial teaches it (nothing cooked). `docs/decisions/new-restaurant-autoshop.md`
- **Staffing gates (0149af8):** no orders without an active waiter (barman for bar seats), no
  ticket/ingredients/restock without an active chef/barman, no auto-shopping without auto_shop_enabled
  AND an active errand helper. The H.14 ordering fallback is gated on roster presence: it is for BUSY
  staff, not ABSENT staff. Rejected: a 24/7 economy running unstaffed (drained wallets, zero sales).
- **Litter is manual (0149af8):** pieces persist (cap 12) until the player taps ♻ (+$2, client drips
  claims every 2.6s; server claim_recycle cooldown 2.5s). Rejected: passive auto-recycle income.
- **Season reset is ACCOUNT-scoped (773f317):** auth_record.season_gen_done + process_season_reset
  (stamp+wipe in one transaction). localStorage marker is only a per-browser hint. Rejected: per-browser
  marker alone — it wiped the live restaurant from every new device/domain (ate two restaurants).
- **Dishware reservations are server-side (61b0728):** reserve_course_dish at ticket creation (both
  paths), idempotent by CSV length; client reserve/settle/mirror fully gated off under
  isServerSim("dishware"). Tier-0 CSV entries are positional sentinels — skip in place, never filter.
- **PC GUI = one top bar (…57b7e6c):** TopStrip zones (nav left / labeled tile rows center /
  timers+bell right / floor tab below); Build, Recipe Menu, Chat, Players start HIDDEN and toggle as
  bar-anchored dropdowns (Engine.toggleDock). Desktop hides sidebar .cb-hud-buttons; mobile hides the
  dock and keeps ALL its old layouts via `position:fixed !important` overrides on
  .cb-floorsel/.cb-cameracontrols — never break those overrides.
- **Demand model is absolute, not %-of-seats** (Andreas's explicit call): 1★=6 … 5★=140 geometric, LINE_ALLOWANCE 10.
- Claim-style reducers: owner gate → `last_*_micros` cooldown with silent `Ok(())` → effect + stamp
  in one update → record_money_event (copy claim_tip_bonus).

## Data on this PC
- Docker image `cozybistro-stdb:<version>` (~300 MB): the server image we
  ship to the box. Keep only the version that runs on the box; delete the
  older one after an update. Local test containers, volumes and the 3.5 GB
  official `clockworklabs/spacetime` image are removed when a test ends.
- `v2/dist` (build output, gitignored): overwritten by every build.
- `ops/loadtime/out/`, `edge-profile-*` (gitignored): results of the
  load-time scripts (real Edge; the browser pane mistimes while hidden).
  Safe to delete; a script stopped midway leaves its Edge profile behind.
- `v2/spacetime/target` (~1.2 GB) and `v2/spacetime/rules-tests/target` (~25 MB):
  Rust build caches, gitignored, safe to delete (the next build takes minutes longer).
