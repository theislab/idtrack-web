#!/usr/bin/env bash
# Install the files of deploy/vm/ that the virtual machine runs outside the containers (SETUP.md, section 10), or
# compare the installed copies with this checkout. One list for both, so that an update installs every one of them
# (10.11) and the daily check reports a copy that differs (deploy/vm/check.sh).
#
#   sudo deploy/vm/install_host.sh [part ...]           install the parts named, or all four
#   sudo deploy/vm/install_host.sh --check [part ...]   compare them with this checkout; exit status 1 if any differs
#
# The parts, in the order section 10 installs them:
#   docker   Docker's settings, merged into /etc/docker/daemon.json (the keys of deploy/vm/docker-daemon.json set,
#            every other key the machine has kept), and the bounds of the system journal (10.3, 10.9)
#   site     the maintenance page, with its links to IDTrack's documentation at IDTRACK_WEB_DOCS_URL of
#            deploy/idtrack-web.env (deploy/maintenance_page.sh), where deploy/vm/compose.vm.yaml mounts it (10.4)
#   updates  the security updates in the night, the reboot window and the weekly refresh of the images (10.8); with
#            IDTRACK_WEB_UPDATES=institute in deploy/.env (the institute runs the machine's updates and reboots), the
#            refresh alone
#   check    the daily check and its alert, and the watch that starts an api again that does not answer (10.10)
# Docker and the journal are restarted when their settings changed (the containers keep running: live-restore), and
# systemd reloads its units; the timers of the parts installed are enabled.
set -euo pipefail
deploy="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
vm="$deploy/vm"
units=/etc/systemd/system
page_dir=/var/lib/idtrack-web/maintenance
compare=false
if [[ "${1:-}" == --check ]]; then
    compare=true
    shift
fi
parts=("$@")
(( ${#parts[@]} )) || parts=(docker site updates check)
for part in "${parts[@]}"; do
    [[ " docker site updates check " == *" $part "* ]] || { echo "install_host: no part '$part' (docker, site, updates, check)" >&2; exit 2; }
done
updates_by=""
[[ ! -f "$deploy/.env" ]] || updates_by="$(sed -n 's/^IDTRACK_WEB_UPDATES=//p' "$deploy/.env" | tail -n 1)"
differs=()
changed=()

# The files of each part: "<file of deploy/vm/> <installed copy>".
files_of() {
    case "$1" in
        docker)
            echo "journald.conf /etc/systemd/journald.conf.d/idtrack-web.conf"
            ;;
        updates)
            if [[ "$updates_by" != institute ]]; then
                echo "52idtrack-web-unattended-upgrades /etc/apt/apt.conf.d/52idtrack-web-unattended-upgrades"
                echo "apt-daily-upgrade.conf $units/apt-daily-upgrade.timer.d/idtrack-web.conf"
                echo "reboot-if-required.service $units/reboot-if-required.service"
                echo "reboot-if-required.timer $units/reboot-if-required.timer"
            fi
            echo "idtrack-web-refresh.service $units/idtrack-web-refresh.service"
            echo "idtrack-web-refresh.timer $units/idtrack-web-refresh.timer"
            ;;
        check)
            echo "idtrack-web-check.service $units/idtrack-web-check.service"
            echo "idtrack-web-check.timer $units/idtrack-web-check.timer"
            echo "idtrack-web-alert@.service $units/idtrack-web-alert@.service"
            echo "idtrack-web-watch.service $units/idtrack-web-watch.service"
            echo "idtrack-web-watch.timer $units/idtrack-web-watch.timer"
            ;;
    esac
}

timers_of() {
    case "$1" in
        updates)
            [[ "$updates_by" == institute ]] || echo reboot-if-required.timer
            echo idtrack-web-refresh.timer
            ;;
        check)
            echo idtrack-web-check.timer
            echo idtrack-web-watch.timer
            ;;
    esac
}

# Docker's settings: the keys of deploy/vm/docker-daemon.json, set in the machine's daemon.json without removing any
# other key the machine has (an institute's address pools, a mirror, a proxy).
daemon_json() {
    python3 - "$vm/docker-daemon.json" /etc/docker/daemon.json "$1" <<'EOF'
import json, os, sys
ours_path, theirs_path, mode = sys.argv[1:]
ours = json.load(open(ours_path))
theirs = json.load(open(theirs_path)) if os.path.exists(theirs_path) else {}
differing = sorted(key for key, value in ours.items() if theirs.get(key) != value)
if mode == "check":
    for key in differing:
        print(f"{theirs_path}: {key} is {json.dumps(theirs.get(key))}, deploy/vm/docker-daemon.json sets {json.dumps(ours[key])}")
    sys.exit(1 if differing else 0)
if differing:
    os.makedirs(os.path.dirname(theirs_path), exist_ok=True)
    with open(theirs_path + ".idtrack-web.new", "w") as out:
        json.dump(theirs | ours, out, indent=2)
        out.write("\n")
    os.chmod(theirs_path + ".idtrack-web.new", 0o644)
    os.replace(theirs_path + ".idtrack-web.new", theirs_path)
    print(f"{theirs_path}: set {', '.join(differing)}")
    sys.exit(3)
EOF
}

for part in "${parts[@]}"; do
    while read -r name target; do
        [[ -n "$name" ]] || continue
        if $compare; then
            cmp -s "$vm/$name" "$target" || differs+=("$target is not deploy/vm/$name of this checkout")
        elif ! cmp -s "$vm/$name" "$target"; then
            install -D -m 644 "$vm/$name" "$target"
            changed+=("$target")
        fi
    done < <(files_of "$part")
    if [[ "$part" == docker ]]; then
        if $compare; then
            while read -r line; do differs+=("$line"); done < <(daemon_json check || true)
        else
            status=0
            daemon_json install || status=$?
            (( status == 0 || status == 3 )) || exit "$status"
            (( status == 0 )) || changed+=(/etc/docker/daemon.json)
        fi
    fi
    if [[ "$part" == site ]]; then
        if $compare; then
            expected="$(mktemp)"
            if ! "$deploy/maintenance_page.sh" "$deploy/idtrack-web.env" "$expected" > /dev/null \
                || ! cmp -s "$expected" "$page_dir/maintenance.html"; then
                differs+=("$page_dir/maintenance.html is not the page deploy/maintenance_page.sh writes now from deploy/idtrack-web.env")
            fi
            rm -f "$expected"
        else
            "$deploy/maintenance_page.sh" "$deploy/idtrack-web.env" "$page_dir/maintenance.html"
        fi
    fi
done

if $compare; then
    if (( ${#differs[@]} )); then
        printf 'differs: %s\n' "${differs[@]}"
        exit 1
    fi
    echo "the host's files are those of this checkout (${parts[*]})"
    exit 0
fi
(( ${#changed[@]} )) && printf 'installed %s\n' "${changed[@]}"
systemctl daemon-reload
for path in "${changed[@]}"; do
    case "$path" in
        /etc/docker/daemon.json) systemctl restart docker ;;
        /etc/systemd/journald.conf.d/*) systemctl restart systemd-journald ;;
    esac
done
for part in "${parts[@]}"; do
    while read -r timer; do
        [[ -n "$timer" ]] && systemctl enable --now --quiet "$timer"
    done < <(timers_of "$part")
done
echo "install_host: ${parts[*]} installed"
