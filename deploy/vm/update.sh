#!/usr/bin/env bash
# Bring the site to another commit of this repository, or back to the one before (SETUP.md, section 10.11):
#
#   sudo deploy/vm/update.sh <commit or tag>
#   sudo deploy/vm/update.sh --back
#
# The new version is built and tries the published graphs while the old one serves; then the containers are replaced
# (until the api is ready, Caddy answers with the site's own pages). If the new version does not start healthy, answers
# no conversion or is not reached through Caddy, or if this script is stopped, everything is put back and the version
# before serves again. A lost connection does not stop it, and what it printed is in /var/lib/idtrack-web/update.log.
#
# What ran before is kept in /var/lib/idtrack-web/previous (its commit, deploy/.env, deploy/idtrack-web.env) with its
# image until the next update, for --back; --back is itself undone by another --back.
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=replace.sh
. "$(dirname "${BASH_SOURCE[0]}")/replace.sh" update

# Remember what runs: the commit checked out, and the machine's two files of settings.
keep() {
    install -d -m 700 "$1"
    git rev-parse HEAD > "$1/commit"
    install -m 600 .env idtrack-web.env "$1/"
}

# Put what a folder remembers in place, and the host's files with it.
put() {
    git -c advice.detachedHead=false checkout -q "$(cat "$1/commit")"
    install -m 600 "$1/.env" "$1/idtrack-web.env" .
}

# However this script ends before the new version serves, what ran before does.
# shellcheck disable=SC2329 # a trap runs it
undo() {
    trap - EXIT
    trap '' INT TERM  # going back is not stopped half-way
    set +e
    ! $replacing || keep_the_log
    put "$state/now"
    if ! $replacing; then
        echo "update: nothing was replaced; $before serves as before" >&2
    elif vm/install_host.sh && serve; then
        echo "update: $before serves again" >&2
    else
        echo "update: $before did not start again either: sudo docker compose ps; sudo docker compose logs api (SETUP.md, 10.12)" >&2
    fi
    exit 1
}

main() {
    local target ref version commit free status tag
    [[ $# == 1 && -n "$1" ]] || fail "usage: update.sh <commit or tag>, or update.sh --back"
    take_the_lock
    [[ -z "$(git status --porcelain)" ]] || fail "$repo holds changes of its own: git status"
    before="$(setting IDTRACK_WEB_IMAGE)"
    replacing=false
    if [[ "$1" == --back ]]; then
        [[ -f "$state/previous/commit" ]] || fail "no version before is kept"
        target="$(sed -n 's/^IDTRACK_WEB_IMAGE=//p' "$state/previous/.env" | tail -n 1)"
        docker image inspect "$target" > /dev/null || fail "the image $target is no longer there; update to its commit: $(cat "$state/previous/commit")"
        keep "$state/now"
        trap undo EXIT
        put "$state/previous"
    else
        git fetch --quiet --tags origin
        # A tag, a branch as it is on GitHub now, or a commit.
        for ref in "refs/tags/$1" "refs/remotes/origin/$1" "$1"; do
            ! commit="$(git rev-parse --verify --quiet "$ref^{commit}")" || break
        done
        [[ -n "$commit" ]] || fail "$repo knows no commit or tag '$1'"
        version="$(git show "$commit:api/pyproject.toml" | sed -n 's/^version = "\(.*\)"$/\1/p' | head -n 1)"
        target="idtrack-web:$version"
        [[ "$(git rev-parse --verify --quiet "refs/tags/v$version^{commit}")" == "$commit" ]] || target+="-${commit:0:10}"
        [[ "$target" != "$before" ]] || fail "$target is what runs"
        keep "$state/now"
        trap undo EXIT
        git -c advice.detachedHead=false checkout -q "$commit"
        read_the_proxy
        echo "== the image $target, while $before serves"
        ./build_image.sh "${target#idtrack-web:}" docker
        sed -i "s|^IDTRACK_WEB_IMAGE=.*|IDTRACK_WEB_IMAGE=$target|" .env
        echo "== the graphs, as the new version reads them"
        # In the memory that is free now, less a reserve: were it to want more, it is stopped, and never the site.
        free=$(( $(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo) - 512 ))
        status=0
        IDTRACK_WEB_API_MEMORY="$(( free > 64 ? free : 64 ))m" docker compose run --rm --no-deps -T api check-data < /dev/null > /dev/null || status=$?
        case "$status" in
            0) echo "they are read" ;;
            137) echo "there is no memory to try them beside the running site: the start tries them" ;;
            *) fail "the new version refuses the graphs as they are published, or a setting, for the reason above (SETUP.md, 10.11)" ;;
        esac
    fi
    echo "== $target in place of $before"
    replacing=true
    vm/install_host.sh
    serve
    trap - EXIT
    install -d -m 700 "$state/previous"
    mv -f "$state/now/commit" "$state/now/.env" "$state/now/idtrack-web.env" "$state/previous/"
    # Only what runs and what ran before stay, each with the image its last refresh replaced.
    for tag in $(docker images --format '{{.Tag}}' idtrack-web); do
        [[ " $target $before " == *" idtrack-web:${tag%-previous} "* ]] || docker image rm "idtrack-web:$tag" > /dev/null || true
    done
    docker builder prune -f --filter until=240h > /dev/null
    echo "update: $target serves; back to $before: sudo $repo/deploy/vm/update.sh --back"
}

# Its lines go to the terminal and to a file, whose writer neither a terminal that goes away nor Ctrl-C ends. The
# script is read whole before it runs (main): the checkout it changes holds this very file.
trap '' HUP
install -d -m 755 "$state"
exec > >(tee -ip "$state/update.log") 2>&1
main "$@"
exit
