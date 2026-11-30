# dmgbuild settings for the Treelog DMG (https://dmgbuild.readthedocs.io/).
#
# The release workflow builds the DMG with dmgbuild instead of Tauri's bundle_dmg.sh: that
# script styles the window by driving the Finder with AppleScript, which hangs or fails on
# hosted macOS runners. dmgbuild writes the same layout (.DS_Store) directly, no Finder.
#
# Usage (from the repo root):
#   dmgbuild -s scripts/dmg-settings.py -D app=<path to Treelog.app> "Treelog" <output.dmg>
#
# Layout matches docs/brand and the former bundle.macOS.dmg config: 660 x 400 window,
# Treelog at (180, 200), Applications at (480, 200), on dmg-background (1x + 2x TIFF).
import os.path

app = defines["app"]  # noqa: F821 (dmgbuild provides `defines`)
# Run from the repo root (dmgbuild executes this file without __file__).
icons = defines.get("icons", "app/src-tauri/icons")  # noqa: F821

format = "UDZO"
filesystem = "HFS+"

files = [app]
symlinks = {"Applications": "/Applications"}
hide_extensions = [os.path.basename(app)]
icon = os.path.join(icons, "icon.icns")

background = os.path.join(icons, "dmg-background.tiff")
# The Finder on macOS 26 keeps a toolbar row above the content even with show_toolbar off,
# so the window is that much taller for the full 660 x 400 background to show.
window_rect = ((200, 200), (660, 467))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False

icon_size = 128
text_size = 13
icon_locations = {
    os.path.basename(app): (180, 200),
    "Applications": (480, 200),
}
