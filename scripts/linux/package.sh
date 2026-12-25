#!/usr/bin/env bash
# Run from the repository root after the Tauri release build.
set -euo pipefail
out=${1:?Supply a fresh output directory}
id=io.github.joshuasayo.whitey
version=$(node -p "require('./package.json').version")
[[ $(uname -m) == x86_64 && $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[0-9]+)?$ ]]
mkdir -p "$out"
work=$(mktemp -d)
src="$work/app"
files="$src/files"
repo=https://dl.flathub.org/repo/flathub.flatpakrepo

flatpak remote-add --user --if-not-exists flathub "$repo"
flatpak install --user --noninteractive -y flathub org.gnome.Platform//51
flatpak install --user --noninteractive --no-related -y flathub org.gnome.Sdk//51
flatpak build-init "$src" "$id" org.gnome.Sdk org.gnome.Platform 51

desktop-file-validate "packaging/linux/$id.desktop"
appstreamcli validate --no-net "packaging/linux/$id.metainfo.xml"
install -Dm755 src-tauri/target/release/whitey "$files/bin/whitey"
install -Dm644 "packaging/linux/$id.desktop" "$files/share/applications/$id.desktop"
install -Dm644 "packaging/linux/$id.metainfo.xml" "$files/share/metainfo/$id.metainfo.xml"
install -Dm644 src-tauri/icons/128x128@2x.png "$files/share/icons/hicolor/256x256/apps/$id.png"
install -Dm644 LICENSE "$files/share/licenses/$id/LICENSE"
install -Dm644 src-tauri/models/README.md "$files/share/licenses/$id/handwriting-reader.md"
install -Dm644 src-tauri/models/LICENSE "$files/share/licenses/$id/handwriting-reader-LICENSE"

# Software apps read the name, picture and description from this catalog entry.
appstreamcli compose --prefix=/ --origin="$id" --result-root="$files" --data-dir="$files/share/app-info/xmls" \
  --icons-dir="$files/share/app-info/icons/flatpak" --components="$id" "$files"

# Picture and link previews use HTTPS. Documents go through the file chooser.
flatpak build-finish --command=whitey --socket=wayland --socket=fallback-x11 \
  --share=ipc --share=network --device=dri --env=GTK_USE_PORTAL=1 "$src"
flatpak build-export --subject="Whitey $version" "$work/repo" "$src" stable
bundle="$out/Whitey_${version}_x86_64.flatpak"
flatpak build-bundle --runtime-repo="$repo" "$work/repo" "$bundle" "$id" stable
sha256sum "$bundle"
