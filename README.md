# Treelog

![Treelog: track the untrackable](docs/brand/readme-cover.png)

A minimal, cross-platform folder tree tracker. **Treelog** indexes any folder into a single hidden `.treelog.json` file so Git tracks its history cleanly, while the desktop app renders an interactive tree with commit-by-commit diffs.

Built with Rust, Tauri v2, and React, designed to stay fast and metadata-only, even on cloud-mounted drives (Box Drive, iCloud, OneDrive).

---

## How It Works

1. **One hidden file (`.treelog.json`):** Deterministic, pretty-printed JSON with no volatile timestamps: if nothing changed on disk, Git sees zero diff.
2. **Your rules (`.treelogignore`):** Standard `.gitignore`-style patterns control what gets hidden or kept opaque. `.gitignore` itself is intentionally ignored by `tl` so a folder can gitignore all its files while tracking only `.treelog.json` and `.treelogignore`.
3. **Git is the history engine:** Every snapshot is a normal Git commit: no database, no duplicate copies of your files.

---

## Desktop App (`Treelog`)

- **One-click folder setup:** Open any folder without `.treelog.json` to initialize it (with optional `git init` and `.gitignore` setup).
- **Live uncommitted diff:** Automatically checks for changes on open and window focus, with an inline snapshot commit box (`⌘↵` / `Ctrl+↵`).
- **Commit & range diffs:** Click any commit in History to inspect **This commit** (`parent → commit`) or **Since → now** (`commit → live`), with **Added**, **Modified**, **Moved/Renamed**, and **Deleted** indicators.
- **Fast navigation:** Instant search (`⌘/`), depth filter, collapsible inset sidebar (`⌘B`), right-click menu (**Open**, **Reveal in Finder**, **Copy Path**), System/Light/Dark theme (`⌘,`), and crisp scaling (`⌘=` / `⌘-` / `⌘0`).

---

## CLI (`tl`)

`tl` is a single static Rust binary for scripting, automation hooks, and terminal use.

### Usage

```bash
# Write .treelog.json in the target folder (default max depth: 3)
tl /path/to/folder

# Scan with unlimited depth
tl /path/to/folder -d 0

# Preview JSON in the terminal without writing a file
tl /path/to/folder --stdout

# Write to a custom path
tl /path/to/folder -o /path/to/custom.json

# Rescan and commit to Git only if .treelog.json changed (great for automation)
tl /path/to/folder --commit
tl /path/to/folder --commit -m "Weekly archive sync"
```

### Flags

| Flag | Description | Default |
| :--- | :--- | :--- |
| `[PATH]` | Directory to index | `.` |
| `-o, --output <FILE>` | Custom output file path | `<PATH>/.treelog.json` |
| `--stdout` | Print JSON to stdout instead of writing a file | `false` |
| `-d, --max-depth <N>` | Max directory depth (`0` = unlimited) | `3` |
| `--include-hidden` | Include dotfiles (except `.git`, `.treelog.json`, `.treelogignore`) | `false` |
| `--commit` | Stage and commit `.treelog.json` if it changed | `false` |
| `-m, --message <MSG>` | Commit message when using `--commit` | `"treelog: update snapshot"` |

### `.treelogignore` Example

Place a `.treelogignore` file in any tracked folder:

```gitignore
# Completely hide matching files and folders
secret/
*.tmp
~$*

# Keep heavy folders/bundles visible as opaque leaves (skip their internals)
node_modules/*
target/*
.venv/*
*.app/*
*.xcodeproj/*
```

---

## Development

Toolchains (`rust`, `bun`, `just`) are pinned in [mise.toml](mise.toml). No global Rust install is required.

```bash
# Install pinned toolchains and frontend dependencies
just tools
just app-install

# Run all checks (fmt, clippy, Rust tests, TypeScript + Vite build)
just check

# Run the desktop app in dev mode
just app-dev

# Build & install the `tl` CLI to ~/.local/bin/tl
just install-bin

# Build the desktop app bundle (.app/.dmg on macOS, .AppImage on Linux)
just app-build
```

### Project Layout

```text
src/            # `treelog` Rust library (model, scanner, diff) + `tl` CLI
app/            # Tauri v2 + React + shadcn Base UI desktop app (`Treelog`)
mise.toml       # Pinned Rust, Bun, and Just versions
justfile        # Build, check, dev, and install recipes
```
