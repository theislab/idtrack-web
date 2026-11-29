#!/usr/bin/env bash
# Build the image from the repository: deploy/build_image.sh <tag> [podman|docker]
#
# PODMAN_OPTIONS: options of the container tool before `build` (e.g. a --root on a local disk); BUILD_OPTIONS: options
# of `build` (e.g. --build-arg SINGLE_ID_BUILDER=true, see deploy/Containerfile). IDTrack is fetched from GitHub at the
# commit of api/pyproject.toml (SETUP.md, "The IDTrack commit"). Behind an outbound proxy, HTTPS_PROXY, HTTP_PROXY and
# NO_PROXY in the environment are given to the build's steps (SETUP.md, section 10.1).
set -euo pipefail
tag="${1:?usage: deploy/build_image.sh <tag> [podman|docker]}"
tool="${2:-podman}"
read -r -a options <<< "${PODMAN_OPTIONS:-}"
read -r -a build_options <<< "${BUILD_OPTIONS:-}"
for name in HTTPS_PROXY HTTP_PROXY NO_PROXY; do
    [[ -z "${!name:-}" ]] || build_options+=(--build-arg "$name")
done
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec "$tool" "${options[@]}" build "${build_options[@]}" -f "$root/deploy/Containerfile" -t "idtrack-web:$tag" "$root"
