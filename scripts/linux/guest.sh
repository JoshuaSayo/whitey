#!/usr/bin/env bash
# Boot an ephemeral cloud image. Only public build files enter the guest.
set -euo pipefail
distro=${1:?fedora, debian or arch}
bundle=$(realpath "${2:?path to the release bundle}")
work=$(mktemp -d)
sudo apt-get update
sudo apt-get install -y --no-install-recommends qemu-system-x86 qemu-utils seabios genisoimage acl
get() { curl -fsSL --retry 4 --retry-all-errors --max-time 420 "$@"; }
case "$distro" in
  fedora)
    url=https://download.fedoraproject.org/pub/fedora/linux/releases/45/Cloud/x86_64/images/Fedora-Cloud-Base-Generic-45-1.4.x86_64.qcow2
    hash=50bdc5e70f6a24f540932d15411c1c6ae9fcfa40fb990d876d83c5cc823b2ad0
    ;;
  debian)
    base=https://cloud.debian.org/images/cloud/trixie/latest
    url="$base/debian-13-genericcloud-amd64.qcow2"
    hash=$(get "$base/SHA512SUMS" | awk '$2=="debian-13-genericcloud-amd64.qcow2" {print $1}')
    ;;
  arch)
    url=https://geo.mirror.pkgbuild.com/images/latest/Arch-Linux-x86_64-cloudimg.qcow2
    hash=$(get "$url.SHA256" | awk '$2=="Arch-Linux-x86_64-cloudimg.qcow2" {print $1}')
    ;;
  *) exit 2 ;;
esac
get "$url" -o "$work/base.qcow2"
if [[ $hash =~ ^[a-f0-9]{128}$ ]]; then
  echo "$hash  $work/base.qcow2" | sha512sum -c -
else
  [[ $hash =~ ^[a-f0-9]{64}$ ]]
  echo "$hash  $work/base.qcow2" | sha256sum -c -
fi
echo "$url $hash"
# No keys, runner environment or host filesystem mounts.
mkdir -p "$work/seed/site/scripts/linux" "$work/seed/site/website/boards"
cp scripts/linux/{desktop.py,installed.py,trial.js,installed.js,guest-desktop.sh} "$work/seed/site/scripts/linux/"
cp website/boards/Whitey-Night-Class.whitey "$work/seed/site/website/boards/"
cp package.json "$bundle" "$work/seed/site/"
sum=$(sha256sum "$bundle" | cut -d' ' -f1)
echo "Whitey SHA-256 $sum"
cd "$work"
printf 'instance-id: whitey-%s\nlocal-hostname: whitey-qa\n' "$distro" > seed/meta-data
cat > seed/user-data <<EOF
#cloud-config
runcmd:
  - |
    # Console login can restart ttyS0 while installing the desktop. Keep
    # the test output on disk until the test ends, then reopen the console.
    report() {
      result=\$?
      set +e
      {
        echo
        echo WHITEY-TRANSCRIPT-START
        tr '\\r' '\\n' < /var/tmp/whitey.log | sed '/^[[:space:]]*\$/d' | tail -n 120
        echo
        echo WHITEY-TRANSCRIPT-END
      } > /dev/ttyS0
      systemctl poweroff
      exit "\$result"
    }
    trap report EXIT
    exec >/var/tmp/whitey.log 2>&1
    set -eu
    mount -o ro /dev/vdb /mnt
    cd /mnt/site
    bash scripts/linux/guest-desktop.sh $distro $sum
    echo 'WHITEY-GUEST-PASS $distro $sum'
EOF
genisoimage -quiet -output seed.iso -volid cidata -joliet -rock seed
qemu-img create -q -f qcow2 -F qcow2 -b "$work/base.qcow2" trial.qcow2 20G
if [[ -c /dev/kvm ]]; then
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
  cpu=(-accel kvm -cpu host)
else
  cpu=(-accel 'tcg,thread=multi' -cpu max)
fi
# A serial transcript is the only guest output. Require a clean poweroff
# and a receipt for exactly the package given to this guest.
log="${RUNNER_TEMP:?}/guest.log"
result=0
timeout 36m qemu-system-x86_64 "${cpu[@]}" -smp 3 -m 6144 -nographic -no-reboot \
  -drive file=trial.qcow2,format=qcow2,if=virtio \
  -drive file=seed.iso,format=raw,if=virtio,readonly=on \
  -nic user,model=virtio-net-pci -device virtio-rng-pci > "$work/serial.log" 2>&1 || result=$?
# The boot transcript stays on the runner. Upload only Whitey's test output.
tr -d '\r' < "$work/serial.log" | sed -n '/^WHITEY-TRANSCRIPT-START$/,/^WHITEY-TRANSCRIPT-END$/p' > "$log"
tail -n 65 "$log" | sed 's/^/guest | /'
if [[ ! -s $log ]]; then
  tail -n 35 "$work/serial.log" | sed 's/^/boot | /'
  exit 1
fi
test "$result" -eq 0
tr -d '\r' < "$log" | grep -Fx "WHITEY-GUEST-PASS $distro $sum"
