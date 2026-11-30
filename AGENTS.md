# Treelog (`tl`)

> `CLAUDE.md` is symlinked to this file. Keep it accurate whenever architecture, tooling, or conventions change.

## What and why

`Treelog` (CLI: `tl`) indexes any folder into a single hidden, deterministic `.treelog.json` file so git tracks its history cleanly and the Tauri v2 + React desktop app renders an interactive folder tree and commit/date diffs (`Added`, `Deleted`, `Modified`, `Moved`/`Renamed`).

## Structure

- `src/lib.rs` — public `treelog` library API re-exporting core types, scanner, and tree-diff engine (shared by `tl` and the desktop backend).
- `src/model.rs` — `TreeIndex` / `Node` (`Dir` / `File`) and deterministic sorting (`compare_nodes`).
- `src/scanner.rs` — metadata-only, single-threaded directory walker with `.treelogignore` support and unit tests.
- `src/diff.rs` — deterministic tree diff engine (`Added`, `Deleted`, `Modified`, metadata-based move/rename detection, empty-dir counting, per-folder counts).
- `src/cli.rs` — `clap` CLI definition for `tl` (including `--commit` and `-m`).
- `src/main.rs` — thin `tl` binary entrypoint.
- `app/` — Tauri v2 (`2.12.x`) + React (`19.3`) + TypeScript + Vite (`8`) + Bun + shadcn Base UI desktop viewer (`Treelog`):
  - `app/src-tauri/` — Rust backend depending on the root `treelog` crate (`git.rs` for git history/init/commit, `lib.rs` for async Tauri commands).
  - `app/src/hooks/` — `use-treelog-folder.ts` (folder/diff IPC, focus cooldown, stale-response guard, per-folder expanded folders in `localStorage`) and `use-window-zoom.ts` (`rem`-based crisp zoom).
  - `app/src/components/` — `sidebar.tsx` (shadcn inset `Sidebar`), `top-toolbar.tsx`, `tree-view.tsx` (virtualized with `@tanstack/react-virtual`: the tree is flattened into fixed-height rows and only visible rows are in the DOM; keep it that way for large folders), `init-folder-card.tsx`, `settings-dialog.tsx`, `theme-provider.tsx`.
- `app/src-tauri/icons/Treelog.icon` — Icon Composer source of the app icon (light, dark, clear, tinted; Liquid Glass). It is listed in `bundle.icon`, so tauri-bundler (>= 2.10.6) compiles it into `Assets.car` and sets `CFBundleIconName` for macOS 26+. `just app-icon` regenerates the legacy `icon.icns`/`.ico`/PNGs (pre-26 fallback) from its light rendition. Edit it in Xcode's Icon Composer (`just app-icon-edit`), not by hand.
- `app/src-tauri/icons/dmg-background{,@2x}.png` — DMG window art (660 x 400, app at 180,200, Applications at 480,200), exported from the Paper "Brand" page; `just app-icon` merges them into `dmg-background.tiff`. Release DMGs are built by `dmgbuild` from `scripts/dmg-settings.py` (no Finder/AppleScript, which hangs on CI runners); `bundle.macOS.dmg` only applies to local `just app-build`.
- `docs/brand/` — brand assets (social card, light/dark icon renders). Brand: Deep Charcoal `#18181C`, Electric Violet `#7238FA`, Acid Lime `#B8F500`; Bricolage Grotesque (wordmark/display), Geist (UI), Geist Mono (labels). Tagline: "Track the untrackable."
- `app/src-tauri/src/updates.rs` + `app/src/hooks/use-app-update.ts` — in-app updates (release builds only): `tauri-plugin-updater` checks `latest.json` on the latest GitHub release at launch; the page shows a shadcn Sonner toast ("New version available vX [Update]"). Update bundles are signed with the updater key (`TAURI_SIGNING_PRIVATE_KEY`); `tauri.release.conf.json` turns on `createUpdaterArtifacts` for CI builds. See `docs/releasing.md`.
- `mise.toml` — pinned latest stable toolchains (`rust` with `clippy`, `rustfmt`, `rust-src`; `bun`; `just`).
- `justfile` — command runner for all CLI and desktop app tasks (`just check` checks both).

## Architecture Contracts

- **Single hidden file (`.treelog.json`):** Each tracked folder holds one deterministic, pretty-printed `.treelog.json` with no volatile `generated_at` timestamp, so unchanged folders produce zero git diff.
- **Ignore rules (`.treelogignore`):** Standard `.gitignore`-style patterns in `.treelogignore` control what is hidden (`secret/`) or kept opaque (`node_modules/*`, `*.app/*`). `.gitignore` is intentionally not applied so a folder can gitignore its contents while tracking only `.treelog.json` and `.treelogignore`.
- **Git integration (`app/src-tauri/src/git.rs`):** A new repo gets a `.gitignore` tracking only Treelog's files; an existing repo keeps its own, and when its rules hide `.treelog.json` or `.treelogignore`, Treelog appends `!` exceptions (at init, in the initial commit, or via the app's Fix banner). Snapshots force-add Treelog's files and commit only those paths (`git commit --only`), never other staged changes.
- **Cloud-drive safe:** Single-threaded traversal (`ignore::WalkBuilder`), `follow_links(false)`, metadata-only (`std::fs::Metadata`)—never reads file contents.
- **Defaults:** `--max-depth 3` (`0` = unlimited), writes `<PATH>/.treelog.json` (`--stdout` prints to terminal), always excludes `.git`, `.treelog.json`, and `.treelogignore`, and skips dotfiles unless `--include-hidden` is set.

## Rust & Tauri Rules (Edition 2024)

- Keep `main.rs` thin; put domain types, traversal, and diffing logic in `lib.rs` modules so both `tl` and `Treelog` share one implementation.
- Keep modules small and single-purpose (`model`, `scanner`, `diff`, `cli`); prefer flat module files (`src/foo.rs`) over `mod.rs`.
- Use Rust 2024 idioms naturally (`let`-chains in `if`/`while`, `Option::is_some_and`, `std::fs::Metadata`).
- Never use `.unwrap()` or `.expect()` in production code; return `Result` with contextual errors (`anyhow::Context` at boundaries).
- All I/O-heavy Tauri commands (`scan`, `git`, file reads/writes) must be `async fn` offloaded via `tauri::async_runtime::spawn_blocking` so they never block the main UI thread.
- Keep Tauri Rust crate and `@tauri-apps/api` / `@tauri-apps/cli` on matching major/minor versions.
- Every behavior change gets deterministic unit tests using `tempfile::TempDir` and fixed `TimeZone::UTC`.

## Frontend & UI Rules

- **Use shadcn primitives:** Never hand-roll UI primitives (sidebar, dialog, context-menu, select, kbd, textarea, toggle-group, etc.). Add them via `bunx shadcn@latest add ...` (Base UI preset `b3QvqkAHA`).
- **Native desktop polish:** Overlay titlebar (`titleBarStyle: "Overlay"`, `hiddenTitle: true`) with traffic-light clearance when sidebar is collapsed or narrow (`state === "collapsed" || isMobile`), no web focus rings, non-selectable chrome, disabled default WebKit context menu outside text inputs.
- **Crisp scaling:** Scale via root `html { font-size }` (`useWindowZoom`), keeping native `WKWebView` zoom locked at `1.0` to avoid macOS Core Animation blur.
- **Theming:** Follow shadcn `:root` (light) and `.dark` (almost-black neutral grays) via `ThemeProvider` (`System` / `Light` / `Dark`), synced to native window chrome with `getCurrentWindow().setTheme(...)`.
- **Pure React 19 state:** Keep state updaters pure (no side effects inside `setState(prev => ...)`), memoize context values, and guard async IPC calls against out-of-order responses.

## Git & Tooling Rules

- **Real merges only:** Whenever merging a branch, always use `git merge --no-ff` (never fast-forward, never squash) so branch trees remain visible in git history.
- **Branch naming:** Use descriptive prefixes (`chore/...`, `feat/...`, `fix/...`, `docs/...`).
- **Quality gate:** Run `just check` (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, TypeScript + Vite build) with 0 warnings before finishing any change.
- **No global installs:** Pin all tools in `mise.toml` at latest stable versions and run project commands through `just` from the repo root.
- **Verify fast-moving docs:** Do not rely on memory for Tauri v2, Vite, React, or crate APIs/versions; check installed sources and current official docs.
- **No personal details:** Keep docs, comments, and tests free of real local paths, usernames, or private folders—use placeholders like `/path/to/folder`.
