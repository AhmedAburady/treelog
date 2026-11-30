# Releasing Treelog

Signed and notarized macOS builds (Apple Silicon `.dmg` + signed `tl` CLI) and Linux x86_64 builds (`.AppImage` + `tl` CLI) are produced by `.github/workflows/release.yml` on GitHub Actions. No signing keys ever touch a developer workstation.

## One-Time GitHub Setup

1. Make the repository **public** (required for free macOS runners and protected Environments on GitHub Free).
2. Create a GitHub Environment named **`release`**:
   - **Settings → Environments → New environment → `release`**
   - Under **Deployment branches and tags**, restrict to **`main`** only.
3. From the machine holding your Apple Developer ID `.p12` and App Store Connect `.p8` key, upload the 5 secrets to the `release` environment:

```bash
R="<owner>/treelog"

base64 -w0 <devid>.p12 | gh secret set APPLE_CERTIFICATE -R "$R" --env release
gh secret set APPLE_CERTIFICATE_PASSWORD -R "$R" --env release
gh secret set APPLE_API_KEY -R "$R" --env release
gh secret set APPLE_API_ISSUER -R "$R" --env release
gh secret set APPLE_API_KEY_P8 -R "$R" --env release < AuthKey_<key-id>.p8
```

The signing identity (`Developer ID Application: ...`) is read automatically from the certificate at build time.

4. For in-app updates, create the updater signing key once (keep the private key and its password safe; losing it means installed copies can't verify future updates):

```bash
bunx tauri signer generate -w ~/.tauri/treelog.key
gh secret set TAURI_SIGNING_PRIVATE_KEY -R "$R" < ~/.tauri/treelog.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD -R "$R"
```

   Put the contents of `~/.tauri/treelog.key.pub` in `plugins.updater.pubkey` in `app/src-tauri/tauri.conf.json`. These are repository secrets (not the `release` environment) because the Linux job signs its AppImage too.

5. For Homebrew, create a **fine-grained personal access token** with **Repository access: only `treelog-app/homebrew-tap`** and **Permissions → Contents: Read and write**, then store it as a repository secret:

```bash
gh secret set HOMEBREW_TAP_TOKEN -R "$R"
```

## Cutting a Release

1. Update the version to the same `X.Y.Z` in all three files and commit to `main`:
   - `Cargo.toml`
   - `app/src-tauri/Cargo.toml`
   - `app/src-tauri/tauri.conf.json`
2. Go to **Actions → Release → Run workflow** on `main`.
3. The workflow runs four jobs (`updater-manifest` writes `latest.json` last):
   - **`prepare`** — verifies all three versions match and creates a **draft** release `vX.Y.Z`.
   - **`macos`** — builds from scratch (`cache: false`), signs & notarizes `Treelog.app`, builds the styled `.dmg` with `dmgbuild` (`scripts/dmg-settings.py`, no Finder automation), signs, notarizes & staples it, signs `tl`, runs Gatekeeper verification (`codesign`, `stapler validate`, `spctl`), and uploads `Treelog_<ver>_aarch64.dmg`, `Treelog.dmg`, and `tl-macos-aarch64.tar.gz`.
   - **`linux`** — builds from scratch, packages `Treelog_<ver>_amd64.AppImage`, `Treelog.AppImage`, and `tl-linux-x86_64.tar.gz`, and uploads them to the same draft release.
4. Download the `.dmg` / `.AppImage` from the draft release on GitHub, verify it opens cleanly without Gatekeeper warnings, then click **Publish release**.
5. The release also attaches `Treelog.app.tar.gz` and the AppImage with their `.sig` files, and a final job writes `latest.json`. Once you publish, installed copies find it at `releases/latest/download/latest.json` on their next launch and show a "New version available" toast; **Update** downloads, verifies the signature and restarts Treelog.
6. Publishing triggers `.github/workflows/homebrew.yml`, which downloads the release assets, writes the `treelog` cask and `tl` formula with fresh checksums (`scripts/update-homebrew-tap.sh`), and pushes them to [`treelog-app/homebrew-tap`](https://github.com/treelog-app/homebrew-tap). Users then get it with:

```bash
brew install --cask treelog-app/tap/treelog   # desktop app (macOS Apple Silicon)
brew install treelog-app/tap/tl               # CLI (macOS Apple Silicon, Linux x86_64)
```

To re-publish an existing release to the tap, run **Actions → Homebrew → Run workflow** with its tag.
