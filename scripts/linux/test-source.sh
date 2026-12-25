#!/usr/bin/env bash
# Check updates through the signed source with a throwaway key and home folder.
# Usage: test-source.sh <older bundle> <newer bundle>
set -euo pipefail
old=$(realpath "${1:?Supply the older bundle}")
new=$(realpath "${2:?Supply the newer bundle}")
here=$(cd "$(dirname "$0")" && pwd)
id=io.github.joshuasayo.whitey
work=$(mktemp -d)
export HOME=$work/home GNUPGHOME=$work/gnupg
unset XDG_DATA_HOME XDG_CONFIG_HOME XDG_CACHE_HOME
mkdir -p "$HOME" "$work/site"
mkdir -m 700 "$GNUPGHOME"
python3 -u -m http.server 0 --bind 127.0.0.1 --directory "$work/site" > "$work/http.log" 2>&1 &
server=$!
trap 'kill "$server"; gpgconf --kill all; rm -rf "$work"' EXIT
until port=$(grep -om1 'port [0-9]*' "$work/http.log"); do sleep 0.1; done
export URL=http://127.0.0.1:${port#port }

for name in whitey stranger; do
  gpg --batch --quiet --passphrase '' --quick-gen-key "$name" rsa2048 sign never
  gpg --batch --armor --export "$name" > "$work/$name.asc"
done
publish() { # bundle, key
  rm -rf "$work/next"
  KEY="$work/$2.asc" bash "$here/publish-source.sh" "$1" "$work/next" > "$work/publish.log" 2>&1 || { cat "$work/publish.log"; exit 1; }
  rm -rf "$work/site"/*
  mv "$work/next"/* "$work/site"
}
# The runtime is not needed to check where updates come from.
get() { flatpak install --user --noninteractive -y --no-deps "$@"; }
update() { flatpak update --user --noninteractive -y --no-deps; }
installed() { flatpak info --user --show-commit "$id"; }
expect() { [[ $2 == "$3" ]] || { echo "FAIL $1: $2, expected $3"; exit 1; }; echo "ok   $1"; }

get "$old"; before=$(installed)
mkdir -p "$HOME/.var/app/$id/data"
echo board > "$HOME/.var/app/$id/data/board"

publish "$new" whitey
flatpak remote-add --user --if-not-exists whitey "$URL/whitey.flatpakrepo"
get --reinstall whitey "$id"; after=$(installed)
[[ $before != "$after" ]] || { echo "FAIL: supply two different versions"; exit 1; }
expect "a copy installed from a file moves to the source" "$(flatpak info --user --show-origin "$id")" whitey
expect "its boards stay" "$(cat "$HOME/.var/app/$id/data/board")" board

flatpak uninstall --user --noninteractive -y "$id"
flatpak remote-delete --user whitey
publish "$old" whitey
get "$URL/whitey.flatpakref"
expect "a new install starts on the published version" "$(installed)" "$before"

publish "$new" stranger
update || true
expect "an update signed by another key is refused" "$(installed)" "$before"

publish "$new" whitey
update
expect "flatpak update installs the new version" "$(installed)" "$after"
