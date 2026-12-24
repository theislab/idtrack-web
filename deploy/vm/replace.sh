# shellcheck shell=bash
# What replaces the running site does alike: the weekly refresh (refresh_images.sh) and an update (update.sh) source
# this file, with the word their messages begin with. Both start the new containers with `serve`,
# which passes only where the site answers, and where it does not they keep the new containers' log (`keep_the_log`),
# put back what ran before and `serve` that.
#
# Settings, for a machine laid out otherwise: IDTRACK_WEB_WATCH_LOCK (the lock's file, one for all that replaces or
# watches the api) and IDTRACK_WEB_STATE (the folder that remembers what was done).
who="$1"
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
state="${IDTRACK_WEB_STATE:-/var/lib/idtrack-web}"
# The longest the containers may take to be healthy, in seconds.
wait=400
cd "$repo/deploy" || exit 1
# The question put to every version, the one before included, whose checkout may hold no such file.
question="$(< ask.py)"

fail() {
    echo "$who: $*" >&2
    exit 1
}

# The value of a setting of deploy/.env.
setting() { sed -n "s/^$1=//p" .env | tail -n 1; }

# One at a time; the watch over the api's health (watch.sh) leaves it alone meanwhile.
take_the_lock() {
    exec 9> "${IDTRACK_WEB_WATCH_LOCK:-/run/lock/idtrack-web}"
    flock -w 300 9 || fail "a refresh or an update is at work"
}

# Behind an outbound proxy (SETUP.md, 10.1): its address for the build's steps.
read_the_proxy() {
    [[ -f /etc/idtrack-web/proxy.env ]] || return 0
    set -a
    # shellcheck source=/dev/null
    . /etc/idtrack-web/proxy.env
    set +a
}

# Caddy's two files as the checkout has them now. Each is mounted by itself, so a running Caddy keeps the ones it was
# started with when a checkout puts others in their place. It is handed its configuration, for which it closes no
# visitor's connection (and does nothing where it is the same); only where the page of maintenance changed too, or
# where Caddy does not take the configuration, is its container made anew: a few seconds without a site.
take_caddys_files() {
    local id page=/etc/caddy/maintenance.html said
    id="$(docker compose ps -q caddy)"
    mounted() { docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$1\"}}{{.Source}}{{end}}{{end}}" "$id"; }
    if docker compose exec -T caddy cat "$page" < /dev/null | cmp -s - "$(mounted "$page")"; then
        ! said="$(docker compose exec -T caddy caddy reload --config - --adapter caddyfile 2>&1 < "$(mounted /etc/caddy/Caddyfile)")" || return 0
        echo "$who: Caddy does not take its file as it runs: $said" >&2
    fi
    docker compose up -d --wait --wait-timeout "$wait" --no-deps --force-recreate caddy
}

# Start the containers whose image or settings changed, and pass where they are healthy, a conversion is answered, and
# Caddy hands the api's answer on (its certificate is not judged here: check.sh reads it). Behind the institute's
# proxy Caddy answers that proxy alone, so it is not asked.
serve() {
    local domain try
    docker compose up -d --wait --wait-timeout "$wait" || return 1
    take_caddys_files || return 1
    for try in 1 2 3; do
        ! docker compose exec -T api python - <<< "$question" || break
        (( try < 3 )) || return 1
        sleep 5
    done
    [[ "$(setting COMPOSE_FILE)" != *compose.behind-proxy.yaml* ]] || return 0
    domain="$(setting IDTRACK_WEB_DOMAIN)"
    curl -fsSk --max-time 10 --retry 5 --retry-delay 2 --retry-all-errors --resolve "$domain:443:127.0.0.1" \
        "https://$domain/api/v1/health" && echo
}

# The containers go when the ones before are started again, and their log with them: its end is kept.
keep_the_log() {
    install -d -m 755 "$state"
    docker compose logs --no-color --timestamps --tail 200 > "$state/failed.log" 2>&1 || true
    echo "$who: the end of the log of what did not start is in $state/failed.log" >&2
}
