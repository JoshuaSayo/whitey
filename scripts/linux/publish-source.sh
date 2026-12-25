#!/usr/bin/env bash
# Turn one released Flatpak into the signed update source for `flatpak update`.
# Usage: publish-source.sh Whitey_X.Y.Z_x86_64.flatpak <new output folder>
# The secret half of KEY must be in the current GnuPG keyring.
set -euo pipefail
bundle=${1:?Supply the released bundle}
out=${2:?Supply a new output folder}
url=${URL:-https://joshuasayo.github.io/whitey}
key=${KEY:-packaging/linux/update-key.asc}
id=io.github.joshuasayo.whitey

# Installed copies trust only this key. Signing by its fingerprint fails if the secret is another key.
fingerprint=$(gpg --batch --show-keys --with-colons "$key" | awk -F: '$1 == "fpr" { print $10; exit }')
[[ -n $fingerprint ]]
public=$(gpg --batch --dearmor < "$key" | base64 -w0)

mkdir "$out"
# One version is enough: Flatpak moves any installed version straight to the newest.
ostree init --mode=archive-z2 --repo="$out/repo"
flatpak build-import-bundle --no-update-summary --gpg-sign="$fingerprint" "$out/repo" "$bundle"
flatpak build-update-repo --title=Whitey --default-branch=stable --generate-static-deltas \
  --gpg-sign="$fingerprint" "$out/repo"

# New installs open the .flatpakref. Copies installed from a file add the .flatpakrepo.
cat > "$out/whitey.flatpakref" <<EOF
[Flatpak Ref]
Name=$id
Branch=stable
Title=Whitey
Homepage=https://whitey-app.vercel.app/
Url=$url/repo/
SuggestRemoteName=whitey
RuntimeRepo=https://dl.flathub.org/repo/flathub.flatpakrepo
IsRuntime=false
GPGKey=$public
EOF
cat > "$out/whitey.flatpakrepo" <<EOF
[Flatpak Repo]
Title=Whitey
Homepage=https://whitey-app.vercel.app/
Url=$url/repo/
DefaultBranch=stable
GPGKey=$public
EOF
cat > "$out/index.html" <<EOF
<!doctype html><html lang="en"><meta charset="utf-8"><title>Whitey for Linux</title>
<p>Whitey’s Linux updates come from here. <a href="https://github.com/JoshuaSayo/whitey/blob/main/docs/LINUX.md">Install or update Whitey</a>.</p></html>
EOF
