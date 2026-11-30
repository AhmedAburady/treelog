# Treelog: `tl` CLI + Tauri v2 desktop viewer for deterministic .treelog.json folder trees.

# List the recipes
default:
    @just --list --unsorted

# Install the tools pinned in mise.toml
tools:
    mise install

# Everything a change must pass (CLI + desktop app)
check: cli-check app-check

# Check the Rust CLI crate
[group('cli')]
cli-check: fmt-check lint test

# Build debug CLI binary
[group('cli')]
build:
    cargo build

# Build optimized release CLI binary
[group('cli')]
release:
    cargo build --release

# Install release CLI binary to ~/.local/bin/tl
[group('cli')]
install-bin: release
    mkdir -p ~/.local/bin
    cp target/release/tl ~/.local/bin/tl

# Run the CLI in debug mode (e.g. `just run . --stdout`)
[group('cli')]
run *args:
    cargo run -- {{args}}

# Format Rust CLI code
[group('cli')]
fmt:
    cargo fmt

# Check CLI formatting without modifying files
[group('cli')]
fmt-check:
    cargo fmt --check

# Lint CLI with clippy (0 warnings)
[group('cli')]
lint:
    cargo clippy --all-targets -- -D warnings

# Run CLI tests
[group('cli')]
test:
    cargo test

# Install desktop frontend dependencies
[group('app')]
app-install:
    cd app && bun install

# Run the Tauri desktop app in dev mode
[group('app')]
app-dev:
    cd app && bun run tauri dev

# Build the Tauri desktop app bundle
[group('app')]
app-build *args:
    cd app && bun run tauri build {{args}}

# Rebuild the legacy app icons (icns/ico/png, used before macOS 26) from the Icon Composer file
[group('app')]
app-icon:
    "$(xcode-select -p)/../Applications/Icon Composer.app/Contents/Executables/ictool" app/src-tauri/icons/Treelog.icon --export-image --output-file app/src-tauri/icons/app-icon.png --platform macOS --rendition Default --width 1024 --height 1024 --scale 1 </dev/null >/dev/null
    cd app && bun run tauri icon src-tauri/icons/app-icon.png
    rm -rf app/src-tauri/icons/android app/src-tauri/icons/ios app/src-tauri/icons/64x64.png
    tiffutil -cathidpicheck app/src-tauri/icons/dmg-background.png app/src-tauri/icons/dmg-background@2x.png -out app/src-tauri/icons/dmg-background.tiff

# Open the app icon in Xcode's Icon Composer (save, then run `just app-icon`)
[group('app')]
app-icon-edit:
    open -a "Icon Composer" app/src-tauri/icons/Treelog.icon

# Check the Tauri frontend and Rust backend (types, build, fmt, clippy, tests)
[group('app')]
app-check:
    cd app && bun run build
    cd app/src-tauri && cargo fmt --check
    cd app/src-tauri && cargo clippy --all-targets -- -D warnings
    cd app/src-tauri && cargo test
