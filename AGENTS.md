# declutter

## What and why

`declutter` indexes any folder into a single deterministic `declutter.json` file so git tracks its history cleanly and a Tauri v2 + React desktop viewer can render an interactive folder tree and commit/date diffs (`Added`, `Deleted`, `Modified`).

## Structure

- `src/lib.rs` — public library API re-exporting core types and scanner functions (shared by the CLI and desktop backend).
- `src/model.rs` — `DeclutterIndex`, `Node` (`Dir` / `File`), and deterministic sorting (`compare_nodes`).
- `src/scanner.rs` — metadata-only, single-threaded directory walker with `.declutterignore` support and unit tests.
- `src/cli.rs` — `clap` CLI definition.
- `src/main.rs` — thin binary entrypoint.
- `app/` — Tauri v2 (`2.13`) + React (`19`) + TypeScript + Vite (`8`) + Bun desktop viewer; `app/src-tauri/` depends on the root `declutter` library crate and uses `tauri-plugin-dialog` + `tauri-plugin-opener` (configured in `app/src-tauri/capabilities/default.json`).
- `mise.toml` — pinned latest stable toolchains (`rust` with `clippy`, `rustfmt`, `rust-src`; `bun`; `just`).
- `justfile` — command runner for all CLI and desktop app tasks (`just check` checks both).

## Architecture Contracts

- **Single file (`declutter.json`):** Each tracked folder holds one deterministic, pretty-printed `declutter.json` with no volatile `generated_at` timestamp, so unchanged folders produce zero git diff.
- **Ignore rules (`.declutterignore`):** Standard `.gitignore`-style patterns in `.declutterignore` control what is hidden (`secret/`) or kept opaque (`node_modules/*`, `*.app/*`). `.gitignore` is intentionally not applied so a folder can gitignore its contents while tracking only `declutter.json`.
- **Cloud-drive safe:** Single-threaded traversal (`ignore::WalkBuilder`), `follow_links(false)`, metadata-only (`std::fs::Metadata`)—never reads file contents.
- **Defaults:** `--max-depth 3` (`0` = unlimited), writes `<PATH>/declutter.json` (`--stdout` prints to terminal), always excludes `.git`, `declutter.json`, and `.declutterignore`, and skips dotfiles unless `--include-hidden` is set.

## Rust Rules (Edition 2024)

- Keep `main.rs` thin; put domain types, traversal, and diffing logic in `lib.rs` modules so both the CLI and Tauri backend share one implementation.
- Keep modules small and single-purpose (`model`, `scanner`, `cli`, etc.); prefer flat module files (`src/foo.rs`) over `mod.rs`.
- Use Rust 2024 idioms naturally (`let`-chains in `if`/`while`, `Option::is_some_and`, `std::fs::Metadata`).
- Never use `.unwrap()` or `.expect()` in production code; return `Result` with contextual errors (`anyhow::Context` at boundaries).
- Keep dependencies minimal and on latest stable versions.
- Every behavior change gets deterministic unit tests using `tempfile::TempDir` and fixed `TimeZone::UTC`.
- Run `just check` (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`) with 0 warnings before finishing any change.

## Git & Tooling Rules

- **Real merges only:** Whenever merging a branch, always use `git merge --no-ff` (never fast-forward, never squash) so branch trees remain visible in git history.
- **Branch naming:** Use descriptive prefixes (`chore/...`, `feat/...`, `fix/...`).
- **No global installs:** Pin all tools in `mise.toml` at latest stable versions and run project commands through `just` from the repo root.
- **Verify fast-moving docs:** Do not rely on memory for Tauri v2, Vite, or React APIs/versions; check current official docs and latest stable releases before scaffolding or changing them.
