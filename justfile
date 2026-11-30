# declutter: minimal, cross-platform Rust CLI for deterministic Markdown directory indexes.

# List the recipes
default:
    @just --list --unsorted

# Install the tools pinned in mise.toml
tools:
    mise install

# Everything a change must pass
check: fmt-check lint test

# Build debug binary
[group('build')]
build:
    cargo build

# Build optimized release binary
[group('build')]
release:
    cargo build --release

# Install release binary to ~/.local/bin/declutter
[group('build')]
install-bin: release
    mkdir -p ~/.local/bin
    cp target/release/declutter ~/.local/bin/declutter

# Run the CLI in debug mode (e.g. `just run . --depth 2`)
[group('dev')]
run *args:
    cargo run -- {{args}}

# Format Rust code
[group('check')]
fmt:
    cargo fmt

# Check formatting without modifying files
[group('check')]
fmt-check:
    cargo fmt --check

# Lint with clippy (0 warnings)
[group('check')]
lint:
    cargo clippy --all-targets -- -D warnings

# Run tests
[group('check')]
test:
    cargo test
