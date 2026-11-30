# Treelog (`tl`)

## What and why

`Treelog` (CLI: `tl`) indexes any folder into a single hidden, deterministic `.treelog.json` file so git tracks its history cleanly and the Tauri v2 + React desktop app renders an interactive folder tree and commit/date diffs (`Added`, `Deleted`, `Modified`, `Moved`/`Renamed`).

## Structure

- `src/lib.rs` — public `treelog` library API re-exporting core types, scanner, and tree-diff engine (shared by `tl` and the desktop backend).
- `src/model.rs` — `DeclutterIndex` / `Node` (`Dir` / `File`) and deterministic sorting (`compare_nodes`).
- `src/scanner.rs` — metadata-only, single-threaded directory walker with `.treelogignore` support and unit tests.
- `src/diff.rs` — deterministic tree diff engine (`Added`, `Deleted`, `Modified`, move/rename detection, per-folder counts).
- `src/cli.rs` — `clap` CLI definition for `tl`.
- `src/main.rs` — thin `tl` binary entrypoint.
- `app/` — Tauri v2 + React (`19.3`) + TypeScript + Vite (`8`) + Bun + shadcn Base UI desktop viewer (`Treelog`); `app/src-tauri/` depends on the root `treelog` library crate.
- `mise.toml` — pinned latest stable toolchains (`rust` with `clippy`, `rustfmt`, `rust-src`; `bun`; `just`).
- `justfile` — command runner for all CLI and desktop app tasks (`just check` checks both).

## Architecture Contracts

- **Single hidden file (`.treelog.json`):** Each tracked folder holds one deterministic, pretty-printed `.treelog.json` with no volatile `generated_at` timestamp, so unchanged folders produce zero git diff.
- **Ignore rules (`.treelogignore`):** Standard `.gitignore`-style patterns in `.treelogignore` control what is hidden (`secret/`) or kept opaque (`node_modules/*`, `*.app/*`). `.gitignore` is intentionally not applied so a folder can gitignore its contents while tracking only `.treelog.json` and `.treelogignore`.
- **Cloud-drive safe:** Single-threaded traversal (`ignore::WalkBuilder`), `follow_links(false)`, metadata-only (`std::fs::Metadata`)—never reads file contents.
- **Defaults:** `--max-depth 3` (`0` = unlimited), writes `<PATH>/.treelog.json` (`--stdout` prints to terminal), always excludes `.git`, `.treelog.json`, and `.treelogignore`, and skips dotfiles unless `--include-hidden` is set.

## Rust Rules (Edition 2024)

- Keep `main.rs` thin; put domain types, traversal, and diffing logic in `lib.rs` modules so both `tl` and `Treelog` share one implementation.
- Keep modules small and single-purpose (`model`, `scanner`, `diff`, `cli`); prefer flat module files (`src/foo.rs`) over `mod.rs`.
- Use Rust 2024 idioms naturally (`let`-chains in `if`/`while`, `Option::is_some_and`, `std::fs::Metadata`).
- Never use `.unwrap()` or `.expect()` in production code; return `Result` with contextual errors (`anyhow::Context` at boundaries).
- Keep dependencies minimal and on latest stable versions.
- Every behavior change gets deterministic unit tests using `tempfile::TempDir` and fixed `TimeZone::UTC`.
- Run `just check` (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, frontend build) with 0 warnings before finishing any change.

## Git & Tooling Rules

- **Real merges only:** Whenever merging a branch, always use `git merge --no-ff` (never fast-forward, never squash) so branch trees remain visible in git history.
- **Branch naming:** Use descriptive prefixes (`chore/...`, `feat/...`, `fix/...`).
- **No global installs:** Pin all tools in `mise.toml` at latest stable versions and run project commands through `just` from the repo root.
- **Verify fast-moving docs:** Do not rely on memory for Tauri v2, Vite, or React APIs/versions; check current official docs and latest stable releases before scaffolding or changing them.
