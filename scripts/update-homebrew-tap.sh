#!/usr/bin/env bash
# Writes the Homebrew cask (Treelog.app) and formula (`tl`) for one release into a checkout of
# treelog-app/homebrew-tap. Run by .github/workflows/homebrew.yml when a release is published.
#
# Usage: scripts/update-homebrew-tap.sh <version> <assets-dir> <tap-dir>
#   <assets-dir> holds the release's Treelog_<version>_aarch64.dmg, tl-macos-aarch64.tar.gz and
#   tl-linux-x86_64.tar.gz (the names release.yml uploads).
set -euo pipefail

version="${1:?version, e.g. 0.1.0}"
assets="${2:?directory with the release assets}"
tap="${3:?homebrew-tap checkout}"

repo="https://github.com/AhmedAburady/treelog"
dmg="Treelog_${version}_aarch64.dmg"

sha() {
  local file="$assets/$1"
  [[ -f "$file" ]] || { echo "missing release asset: $1" >&2; exit 1; }
  sha256sum "$file" | cut -d' ' -f1
}

dmg_sha=$(sha "$dmg")
tl_macos_sha=$(sha tl-macos-aarch64.tar.gz)
tl_linux_sha=$(sha tl-linux-x86_64.tar.gz)

mkdir -p "$tap/Casks" "$tap/Formula"

cat > "$tap/Casks/treelog.rb" <<EOF
cask "treelog" do
  version "${version}"
  sha256 "${dmg_sha}"

  url "${repo}/releases/download/v#{version}/Treelog_#{version}_aarch64.dmg"
  name "Treelog"
  desc "Folder history tracker that keeps snapshots in Git"
  homepage "${repo}"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on arch: :arm64
  depends_on :macos

  app "Treelog.app"

  zap trash: [
    "~/Library/Application Support/app.treelog.desktop",
    "~/Library/Caches/app.treelog.desktop",
    "~/Library/Preferences/app.treelog.desktop.plist",
    "~/Library/Saved Application State/app.treelog.desktop.savedState",
    "~/Library/WebKit/app.treelog.desktop",
  ]
end
EOF

cat > "$tap/Formula/tl.rb" <<EOF
class Tl < Formula
  desc "Index any folder into a deterministic .treelog.json for Git history"
  homepage "${repo}"
  version "${version}"
  license "MIT"

  on_macos do
    on_arm do
      url "${repo}/releases/download/v#{version}/tl-macos-aarch64.tar.gz"
      sha256 "${tl_macos_sha}"
    end
  end

  on_linux do
    on_intel do
      url "${repo}/releases/download/v#{version}/tl-linux-x86_64.tar.gz"
      sha256 "${tl_linux_sha}"
    end
  end

  def install
    bin.install "tl"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/tl --version")
  end
end
EOF

rm -f "$tap/Casks/.gitkeep" "$tap/Formula/.gitkeep"
echo "wrote Casks/treelog.rb and Formula/tl.rb for ${version}"
