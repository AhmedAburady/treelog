# Treelog

![Treelog: track the untrackable](docs/brand/github-social-preview.png)

A minimal, cross-platform folder tree tracker. **Treelog** indexes any folder into a single hidden `.treelog.json` file so Git tracks its history cleanly, while the desktop app renders an interactive tree with commit-by-commit diffs.

Built with Rust, Tauri v2, and React, designed to stay fast and metadata-only, even on cloud-mounted drives (Box Drive, iCloud, OneDrive).

## Why Treelog

You know that one folder. Downloads, a shared drive, a client archive, a photo library. Thousands of files, dozens of folders, and every week something shows up, moves, or quietly disappears. When you finally go looking, you can't tell what changed, when it changed, or where it went.

Git would answer all of that, but you'd never put 200 GB of PDFs, videos and installers into a repository.

Treelog gives that folder a memory without touching your files:

1. **See what changed since last time:** every new, edited, moved and deleted file, side by side with the folder tree.
2. **Go back in time:** pick any snapshot to see what changed in it, or everything that has changed since.
3. **Catch moves and renames:** a file that moved to another folder shows up as moved, not as one deleted and one new.
4. **Stay light:** it only records names, sizes and dates in one small `.treelog.json`, never your file contents, so it's fast even on iCloud, OneDrive and Box.
5. **Use the Git you already have:** every snapshot is a normal commit, so the history is yours, portable and easy to back up.
6. **Run it your way:** browse in the desktop app, or let `tl --commit` take snapshots on a schedule.

## Install

### 1. Git (required)

Treelog keeps its history with Git, so you need Git installed once. Never used Git before? You don't need to learn it: Treelog runs it for you.

Check if you already have it:

```sh
git --version
```

If that prints a version, skip ahead. Otherwise:

- **macOS:** run `xcode-select --install` and click **Install** (Apple's free Command Line Tools, which include Git).
- **Linux:** install it with your package manager, for example `sudo apt install git` (Ubuntu, Debian), `sudo dnf install git` (Fedora) or `sudo pacman -S git` (Arch).

Then tell Git who you are, once. Snapshots are saved as commits, and Git needs a name on them (it stays on your computer):

```sh
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

Without Git, Treelog still shows your folder tree, but it can only keep the latest snapshot, with no history.

### 2. Treelog

**macOS (Apple Silicon)**

- Download `Treelog.dmg` from the [latest release](https://github.com/AhmedAburady/treelog/releases/latest), open it and drag Treelog into Applications.
- Or with [Homebrew](https://brew.sh):

  ```sh
  brew install --cask treelog-app/tap/treelog   # desktop app
  brew install treelog-app/tap/tl               # CLI
  ```

**Linux (x86_64)**

- Download `Treelog.AppImage` from the [latest release](https://github.com/AhmedAburady/treelog/releases/latest), make it executable (`chmod +x Treelog.AppImage`) and run it.
- For the CLI, download `tl-linux-x86_64.tar.gz`, or `brew install treelog-app/tap/tl`.

Treelog updates itself: when a new version is out, it tells you at the bottom of the window.

---

## How It Works

1. **One hidden file (`.treelog.json`):** Deterministic, pretty-printed JSON with no volatile timestamps: if nothing changed on disk, Git sees zero diff.
2. **Your rules (`.treelogignore`):** Standard `.gitignore`-style patterns control what gets hidden or kept opaque. `.gitignore` itself is intentionally ignored by `tl` so a folder can gitignore all its files while tracking only `.treelog.json` and `.treelogignore`.
3. **Git is the history engine:** Every snapshot is a normal Git commit: no database, no duplicate copies of your files.

---

## Desktop App (`Treelog`)

- **One-click folder setup:** Open any folder without `.treelog.json` to initialize it (with optional `git init` and `.gitignore` setup). In an existing repo, Treelog keeps your `.gitignore` and only adds exceptions if it hides Treelog's files.
- **Live uncommitted diff:** Automatically checks for changes on open and window focus, with an inline snapshot commit box (`⌘↵` / `Ctrl+↵`).
- **Commit & range diffs:** Click any commit in History to inspect **This commit** (`parent → commit`) or **Since → now** (`commit → live`), with **Added**, **Modified**, **Moved/Renamed**, and **Deleted** indicators.
- **Fast navigation:** Smooth even in huge folders (only visible rows are rendered), remembers which folders you expanded, instant search (`⌘/`), depth filter, collapsible inset sidebar (`⌘B`), right-click menu (**Open**, **Reveal in Finder**, **Copy Path**), System/Light/Dark theme (`⌘,`), and crisp scaling (`⌘=` / `⌘-` / `⌘0`).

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
