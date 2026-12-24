#!/usr/bin/env bash
# Start the api again when its health check fails, and raise the alert when it answers no conversion (SETUP.md, section
# 10.10). Docker starts a container again when it ends, never when it only stops answering: it marks it "unhealthy"
# (three failed checks in a row, 30 s apart) and leaves it. Run as root every minute by idtrack-web-watch.timer; it says nothing while all is well.
#
# A container that ends soon after each of its starts is started again and again by Docker, and is never "unhealthy": three
# such starts of the api or of Caddy within ten minutes raise the alert, once an hour.
#
# At most three starts in an hour: what three starts do not mend is not mended by a fourth. The run that finds this
# fails, once an hour, which raises the alert (idtrack-web-alert@.service). An api that was stopped on purpose, or that
# still loads its graphs ("starting"), is left alone, and so is one that is being replaced: whoever does that holds the
# lock (deploy/vm/refresh_images.sh).
#
# A healthy api is asked one conversion (deploy/ask.py). One that fails three times in a row is not started again (a
# fault of a graph or of the code stays, and a start takes the site away): the run fails, once an hour.
#
# Settings, for a machine laid out otherwise: IDTRACK_WEB_WATCH_LOCK (the lock's file) and IDTRACK_WEB_WATCH_STATE (the
# folder that remembers the starts and the conversions that failed).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
lock="${IDTRACK_WEB_WATCH_LOCK:-/run/lock/idtrack-web}"
state="${IDTRACK_WEB_WATCH_STATE:-/var/lib/idtrack-web/watch}"
most=3
exec 9> "$lock"
flock -n 9 || exit 0
container="$(docker compose ps -q api)"
[[ -n "$container" ]] || exit 0
install -d -m 755 "$state"
touch "$state/starts" "$state/told" "$state/unanswered"
now="$(date +%s)"
# Fail with what is wrong, for the alert: once an hour, however long it stays so.
tell() {
    local told
    told="$(cat "$state/told")"
    (( now - ${told:-0} < 3600 )) && exit 0
    echo "$now" > "$state/told"
    echo "watch: $1" >&2
    exit 1
}
# Docker's count of the starts it made itself, each time this looks: "<container> <time> <count>", ten minutes of them.
for service in api caddy; do
    looked="$(docker compose ps -q "$service")"
    [[ -n "$looked" ]] || continue
    touch "$state/$service-restarts"
    count="$(docker inspect -f '{{.RestartCount}}' "$looked")"
    seen="$(awk -v c="$looked" -v since="$((now - 600))" '$1 == c && $2 > since' "$state/$service-restarts")"
    printf '%s\n' "$seen" "$looked $now $count" | grep . > "$state/$service-restarts"
    first="$(awk '{print $3; exit}' "$state/$service-restarts")"
    (( count - first < 3 )) \
        || tell "$service ended and was started again $((count - first)) times within ten minutes: sudo docker compose logs $service (SETUP.md, 10.12)"
done
health="$(docker inspect -f '{{.State.Health.Status}}' "$container")"
if [[ "$health" == healthy ]]; then
    exec 9>&-  # the answer may take a while: nobody who replaces the api waits for it
    if asked="$(docker compose exec -T api python - < ask.py 2>&1)"; then
        : > "$state/unanswered"
        exit 0
    fi
    echo "$now" >> "$state/unanswered"
    failed="$(grep -c . "$state/unanswered")"
    (( failed < 3 )) || tell "the api is healthy and answers no conversion, $failed times in a row; $asked: sudo docker compose logs api (SETUP.md, 10.12)"
    exit 0
fi
[[ "$health" == unhealthy ]] || exit 0
recent="$(awk -v since="$((now - 3600))" '$1 > since' "$state/starts")"
count="$(grep -c . <<< "$recent" || true)"
(( count < most )) \
    || tell "the api does not answer its health check after $count starts in an hour; it is left as it is: sudo docker compose logs api (SETUP.md, 10.12)"
printf '%s\n' "$recent" "$now" | grep . > "$state/starts"
echo "watch: the api does not answer its health check; it is started again (start $((count + 1)) of at most $most in an hour)"
# A worker that is stuck answers no signal: it is given ten seconds, not the time of an orderly stop.
docker compose restart -t 10 api
