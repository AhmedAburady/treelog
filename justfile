# declutter: CLI + Tauri v2 desktop viewer for deterministic declutter.json folder trees.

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

# Install release CLI binary to ~/.local/bin/declutter
[group('cli')]
install-bin: release
    mkdir -p ~/.local/bin
    cp target/release/declutter ~/.local/bin/declutter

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
app-build:
    cd app && bun run tauri build

# Check the Tauri frontend and Rust backend (types, build, fmt, clippy, tests)
[group('app')]
app-check:
    cd app && bun run build
    cd app/src-tauri && cargo fmt --check
    cd app/src-tauri && cargo clippy --all-targets -- -D warnings
    cd app/src-tauri && cargo test
