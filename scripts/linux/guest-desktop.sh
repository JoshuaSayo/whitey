#!/usr/bin/env bash
# Used only inside the disposable machine started in guest.sh.
set -euo pipefail
test "$(< /proc/sys/kernel/hostname)" = whitey-qa
distro=$1
if [[ $EUID -eq 0 ]]; then
  cat /etc/os-release
  echo "$2  $(echo Whitey_*_x86_64.flatpak)" | sha256sum -c -
  case "$distro" in
    fedora)
      dnf -qy install --setopt=install_weak_deps=False flatpak gnome-shell dbus-daemon \
        webkitgtk6.0 xdg-desktop-portal-gnome mesa-dri-drivers procps-ng
      gnome-shell --version
      ;;
    debian)
      export DEBIAN_FRONTEND=noninteractive
      apt-get update -qq
      apt-get install -qy --no-install-recommends flatpak dbus-x11 kwin-wayland qt6-wayland \
        webkit2gtk-driver libgl1-mesa-dri xdg-desktop-portal-kde python3 procps
      dpkg-query -W kwin-wayland
      ;;
    arch)
      pacman -Syu --noconfirm --needed flatpak xorg-server-xvfb xorg-xauth python \
        webkitgtk-6.0 xdg-desktop-portal-gtk mesa procps-ng
      pacman -Q xorg-server-xvfb
      ;;
    *) exit 2 ;;
  esac
  useradd -m whiteytest
  runtime=/run/user/$(id -u whiteytest)
  install -d -o whiteytest -g whiteytest -m 700 "$runtime"
  # Portal backends start on the session bus. Give them the same display
  # environment as the application before starting the bus.
  case "$distro" in
    fedora) export XDG_CURRENT_DESKTOP=GNOME XDG_SESSION_TYPE=wayland WAYLAND_DISPLAY=wayland-0 ;;
    debian) export XDG_CURRENT_DESKTOP=KDE XDG_SESSION_TYPE=wayland WAYLAND_DISPLAY=wayland-0 ;;
    arch) export XDG_SESSION_TYPE=x11 GDK_BACKEND=x11 ;;
  esac
  transport=()
  if [[ $distro == arch ]]; then
    transport=(xvfb-run -a -s "-screen 0 1440x960x24")
  fi
  exec runuser -u whiteytest -- env XDG_RUNTIME_DIR="$runtime" WHITEY_DISPOSABLE=1 \
    "${transport[@]}" dbus-run-session -- bash "$0" "$distro"
fi
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user --noninteractive -y ./Whitey_*_x86_64.flatpak
export LIBGL_ALWAYS_SOFTWARE=1 LANG=C.UTF-8
case "$distro" in
  fedora)
    gnome-shell --headless --wayland --no-x11 --virtual-monitor 1440x960 --wayland-display "$WAYLAND_DISPLAY" &
    ;;
  debian)
    kwin_wayland --virtual --width 1440 --height 960 --no-lockscreen --socket "$WAYLAND_DISPLAY" &
    ;;
  arch)
    exec python3 -u scripts/linux/installed.py --guest
    ;;
esac
wm=$!
export GDK_BACKEND=wayland
for _ in {1..90}; do
  kill -0 "$wm"
  [[ -S $XDG_RUNTIME_DIR/$WAYLAND_DISPLAY ]] && break
  sleep 1
done
test -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"
unset DISPLAY
ps -p "$wm" -o pid,comm,args
python3 -u scripts/linux/installed.py --guest
kill -0 "$wm"
