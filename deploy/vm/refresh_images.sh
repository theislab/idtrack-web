#!/usr/bin/env bash
# The weekly refresh of the two images (SETUP.md, section 10.8): Caddy's newest release of its 2.11 line, and the
# api's image built again from the commit checked out, the one it was built from before, on the newest base (Python 3.14
# on Debian 13, rebuilt upstream for each of their security fixes). A container is recreated only if its image changed
# (the api then starts again: until it is ready, Caddy answers with the site's own pages, which ask it again), so the
# timer runs it in the Thursday night window, before the reboot window. Run as root by idtrack-web-refresh.timer, or by hand: `sudo deploy/vm/refresh_images.sh`.
#
# The images the containers run are tagged first as the previous ones (idtrack-web:<tag>-previous,
# caddy:2.11-previous). If the site does not answer on the new images (deploy/vm/replace.sh, `serve`), the previous ones
# are tagged back and started, and the refresh fails, which raises the alert (idtrack-web-alert@.service): the site then
# runs as before the refresh, after one more start of the api. Images no container uses are removed only after a start
# that answers.
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=replace.sh
. "$(dirname "${BASH_SOURCE[0]}")/replace.sh" refresh
take_the_lock
read_the_proxy
image="$(setting IDTRACK_WEB_IMAGE)"
tag="${image#idtrack-web:}"
caddy=docker.io/library/caddy:2.11
# The build builds what is checked out: it must be the very commit the running image was built from.
built_from="$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image" 2>/dev/null || true)"
checked_out="$("$repo/deploy/commit.sh")"
if [[ "$image" != idtrack-web:* || ! "$checked_out" =~ ^[0-9a-f]{40}$ || "$checked_out" != "$built_from" ]]; then
    fail "deploy/.env runs '$image', built from commit '${built_from:-not stated}', but $repo has '${checked_out:-none}' checked out; update as SETUP.md, section 10.11, says"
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
echo "== the api's image, $image from $checked_out"
BUILD_OPTIONS="--pull" "$repo/deploy/build_image.sh" "$tag" docker \
    || fail "the api's image could not be built; the containers run as before"
echo "== the containers whose image changed"
if ! serve; then
    echo "refresh: the site does not answer on the new images; starting the previous ones again" >&2
    keep_the_log
    for name in "$image" "$caddy"; do
        if docker image inspect "$name-previous" > /dev/null 2>&1; then
            docker tag "$name-previous" "$name"
        fi
    done
    serve || fail "the previous images did not start healthy either: sudo docker compose ps; sudo docker compose logs api (SETUP.md, 10.12)"
    docker compose ps --format 'table {{.Service}}\t{{.Status}}'
    fail "the new images did not start, and the site runs on the previous ones again (SETUP.md, 10.12)"
fi
docker image prune -f
# The build cache used in the last ten days stays: a refresh whose bases did not change then builds the same image
# from it, and recreates nothing.
docker builder prune -f --filter until=240h
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
# When the images were last refreshed, for deploy/vm/check.sh (which reports a refresh older than 30 days).
install -d -m 755 "$state" && date -u '+%Y-%m-%dT%H:%M:%SZ' > "$state/refreshed"
