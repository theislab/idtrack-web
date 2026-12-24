# When something is wrong with the site

Five commands, on the machine, each from `/opt/idtrack-web/deploy` (`cd /opt/idtrack-web/deploy`). Begin with the first: it names what is wrong and what to do about it.

| Command | What it does |
| --- | --- |
| `sudo vm/check.sh` | Reads everything once, asks a conversion, and ends with `check: ok` or each problem. Changes nothing |
| `sudo docker compose ps` | Whether the api is `healthy`, still loads its graphs (`health: starting`), or ends again and again (`Restarting`) |
| `sudo docker compose logs --tail 100 api` | What the api said last: the reason it does not start, or the traceback of a request that failed |
| `sudo docker compose restart api` | Starts the api again: under a minute, in which visitors read the site's pages and conversions wait |
| `sudo vm/update.sh --back` | Goes back to the version before the last update, settings included; the same again undoes it |

| What you see | What it is, and what to do |
| --- | --- |
| **The site is down**: nothing answers, or GitHub mailed that `site` failed | If SSH does not answer either, start the machine at its provider's console: everything on it starts by itself. If `vm/check.sh` ends with `check: ok`, the fault lies before the machine: the domain's DNS record, the firewall, a proxy or cache in front |
| **It is slow** | "Server load" at the foot of every page says of what: searches that wait are load, and one client can hold only its own share of them. Nothing to start again: it passes, or the machine needs more workers (SETUP.md, 10.7) |
| **`503` for everybody**, "the server is not answering" | The api is starting: wait a minute. Still so: `sudo docker compose logs --tail 100 api` ends with the reason. After an update, go back |
| **`429` for everybody** | All visitors are counted as one: a proxy in front is not trusted to name them (SETUP.md, 10.12). Until that is put right, `IDTRACK_WEB_RATE_PER_MINUTE=0` in `idtrack-web.env`, then `sudo docker compose up -d` |
| **`500`**, "Answers fail" in "Server load" | `sudo docker compose logs api \| grep -iA 40 'internal.error'` holds each traceback (an identifier that failed within a list leaves none, only its request's line). After an update, go back; else start the api again once, keep the traceback and report it |
| **The disk is full** (`df -h /`) | `sudo docker builder prune -f`, then `sudo docker image prune -f`. The images, the store and the volumes stay (SETUP.md, 10.9) |
| **The browser refuses the certificate** | `sudo docker compose logs caddy \| grep -i certificate`. Caddy renews its own where 80 and 443 are open and the domain points here; one that was given is replaced by hand (SETUP.md, 10.5) |
| **An update went wrong** | One that does not answer goes back by itself, and `/var/lib/idtrack-web/failed.log` holds the end of what it said. A fault seen later: `sudo vm/update.sh --back` |

Never `docker compose down -v`: it deletes the certificates and the fetched graphs. Where nothing here helps, `sudo docker compose stop api` leaves the site's pages and its documentation readable until the morning, and the watch leaves an api alone that was stopped so. The rest is in `SETUP.md`: 10.10 (what watches the site), 10.11 (updating), 10.12 (every message and its reason).
