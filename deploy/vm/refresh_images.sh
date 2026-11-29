#!/usr/bin/env bash
# The weekly refresh of the two images (SETUP.md, section 10.8): Caddy's newest release of its 2.11 line, and the
# api's image built again from the checked-out release on the newest base (Python 3.14 on Debian 13, rebuilt
# upstream for each of their security fixes). A container is recreated only if its image changed (the api then
# starts again: about 2.5 minutes of the maintenance page), so the timer runs it in the Thursday night window, before
# the reboot window. Run as root by idtrack-web-refresh.timer, or by hand: `sudo deploy/vm/refresh_images.sh`.
#
# The images the containers run are tagged first as the previous ones (idtrack-web:<version>-previous,
# caddy:2.11-previous). If the new images do not start healthy within 400 s, the previous ones are tagged back and
# started, and the refresh fails, which raises the alert (idtrack-web-alert@.service): the site then runs as before the
# refresh, after one more start of the api. Images no container uses are removed only after a healthy start.
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$repo/deploy"
image="$(sed -n 's/^IDTRACK_WEB_IMAGE=//p' .env | tail -n 1)"
version="${image#idtrack-web:}"
caddy=docker.io/library/caddy:2.11
wait=400
# Behind an outbound proxy (SETUP.md, 10.1): its address for the build's steps.
if [[ -f /etc/idtrack-web/proxy.env ]]; then
    set -a
    # shellcheck source=/dev/null
    . /etc/idtrack-web/proxy.env
    set +a
fi
fail() {
    echo "refresh: $*" >&2
    exit 1
}
# The build builds what is checked out: it must be the release the running image was built from.
checked_out="$(git -C "$repo" describe --tags --exact-match HEAD 2>/dev/null || echo "not a release tag")"
if [[ "$image" != idtrack-web:* || "$checked_out" != "v$version" ]]; then
    fail "deploy/.env runs '$image', but /opt/idtrack-web has '$checked_out' checked out; update as SETUP.md, section 10.11, says"
fi
echo "== the images the containers run, kept as the previous ones"
for pair in "api $image" "caddy $caddy"; do
    read -r service name <<< "$pair"
    container="$(docker compose ps -q "$service")"
    if [[ -n "$container" ]]; then
        docker tag "$(docker inspect -f '{{.Image}}' "$container")" "$name-previous"
        echo "$service: $name-previous"
    fi
done
echo "== Caddy"
docker compose pull --quiet caddy || fail "Caddy's image could not be pulled; the containers run as before"
echo "== the api's image, $image from v$version"
BUILD_OPTIONS="--pull" "$repo/deploy/build_image.sh" "$version" docker \
    || fail "the api's image could not be built; the containers run as before"
echo "== the containers whose image changed"
if ! docker compose up -d --wait --wait-timeout "$wait"; then
    echo "refresh: the new images did not become healthy (within $wait s); starting the previous ones again" >&2
    for name in "$image" "$caddy"; do
        if docker image inspect "$name-previous" > /dev/null 2>&1; then
            docker tag "$name-previous" "$name"
        fi
    done
    docker compose up -d --wait --wait-timeout "$wait" \
        || fail "the previous images did not start healthy either: sudo docker compose ps; sudo docker compose logs api (SETUP.md, 10.12)"
    docker compose ps --format 'table {{.Service}}\t{{.Status}}'
    fail "the new images did not start, and the site runs on the previous ones again; the new image's log: sudo journalctl -u idtrack-web-refresh (SETUP.md, 10.12)"
fi
docker image prune -f
# The build cache used in the last ten days stays: a refresh whose bases did not change then builds the same image
# from it, and recreates nothing.
docker builder prune -f --filter until=240h
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
# When the images were last refreshed, for deploy/vm/check.sh (which reports a refresh older than 30 days).
install -d -m 755 /var/lib/idtrack-web && date -u '+%Y-%m-%dT%H:%M:%SZ' > /var/lib/idtrack-web/refreshed
