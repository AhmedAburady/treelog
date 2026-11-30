# declutter

## What and why

`declutter` indexes any folder into a single deterministic `declutter.json` file so git tracks its history cleanly and a Tauri + React desktop viewer can render an interactive folder tree and date-to-date diffs (`Added`, `Deleted`, `Modified`).

## Design & Architecture

- **Contract (`declutter.json`):** Each tracked folder holds one deterministic, pretty-printed `declutter.json` (no volatile `generated_at` timestamp, so unchanged folders produce zero git diff).
- **Ignore rules (`.declutterignore`):** Standard `.gitignore`-style patterns in `.declutterignore` control what is skipped or left opaque (e.g. `node_modules/*`, `*.app/*`). `.gitignore` is intentionally not applied so a folder can gitignore its contents while tracking only `declutter.json`.
- **Metadata-only & single-threaded traversal:** Uses `ignore::WalkBuilder` with `threads(1)` and `std::fs::Metadata` only—never reads file contents, safe for cloud-mounted drives (Box Drive, iCloud, OneDrive).
- **Defaults:** `--max-depth 3` by default (`0` for unlimited), writes `<PATH>/declutter.json` by default (`--stdout` to print to terminal), skips `.git`, `declutter.json`, `.declutterignore`, and dotfiles unless `--include-hidden` is passed.
- **Desktop viewer (upcoming):** Tauri v2 + React UI that opens any folder with `declutter.json`, renders a collapsible tree with search/depth controls, and diffs `declutter.json` across git commits.

## Tooling & Rules

- **No global Rust install:** Always run commands through `just` from the repo root; `mise.toml` provides the pinned Rust and `just` toolchain automatically in this directory.
- **Pin all tools** in `mise.toml`; do not rely on system-level installs.
- **Quality gate:** `just check` (`fmt-check`, `lint`, `test` with 0 warnings) must pass before a change is done.
- Keep code, docs, and CLI flags minimal and focused.
