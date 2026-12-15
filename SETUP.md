# Setting up the IDTrack web app

This document takes a reader from nothing to a running, tested and deployed `idtrack-web`. Every command was run as written; the outputs shown are what it printed (paths shortened to `...`). Sections 1 to 13 set up the api, its data and its deployment; section 14 the frontend (`web/`), which the image carries.

Contents: 1 What a working setup is · 2 Prerequisites · 3 The IDTrack commit · 4 Install the api · 5 Test · 6 Configuration · 7 Data: graphs, the manifest, R2 and the node · 8 Run locally · 9 Sizing · 10 Deploy on a Helmholtz virtual machine (Ubuntu 26.04, 8 vCPU, 16 GB) · 11 Deploy on the Hetzner node · 12 Deploy without containers · 13 Troubleshooting · 14 The frontend

## 1. What a working setup is

From the repository, with the api's environment of section 4 and the frontend's of section 14:

```console
$ scripts/check.sh
...
Every check passed.
```

`scripts/check.sh` runs every check of the api (ruff format, ruff, mypy, pytest), of the repository's shell scripts (shellcheck) and of the frontend (`npm run check`, the name IDTrack in the pages and the documents among them), each whatever the ones before found, then prints one table of them all with what each counted (tests passed and skipped, files formatted, errors) and how long it took; its exit status is 1 when any failed. The counts are those of the tree checked, so this document quotes none (the tests of the real graphs are skipped unless `IDTRACK_WEB_TEST_GRAPHS` names them: section 5). A running server answers `GET /api/v1/health` with `{"status":"ok","organisms":[...]}` and serves the page at `/`.

## 2. Prerequisites

- Linux or macOS, `git`, `curl`.
- [uv](https://docs.astral.sh/uv/) 0.11.28 (it uses a Python 3.14 it finds, or installs one). Its installer puts `uv` in `~/.local/bin` and adds that folder to the shell's profile files (replacing a `uv` already there); `UV_INSTALL_DIR=<folder>` installs it elsewhere and `UV_NO_MODIFY_PATH=1` leaves the profiles alone (then put `<folder>` on the `PATH` yourself):

  ```console
  $ curl -LsSf https://astral.sh/uv/0.11.28/install.sh | sh
  $ curl -LsSf https://astral.sh/uv/0.11.28/install.sh | env UV_INSTALL_DIR=<folder> UV_NO_MODIFY_PATH=1 sh   # or: touch nothing else
  $ uv --version
  uv 0.11.28 (x86_64-unknown-linux-gnu)
  ```
- For the frontend: Node.js 24.22.3 with npm 11.19.1 (section 14.1).
- For images: podman 5 or Docker 27 with compose. On a server (the Helmholtz virtual machine, section 10; the Hetzner node, section 11): Docker Engine with the compose plugin.
- Network: HTTPS to `github.com` (IDTrack's source) and `raw.githubusercontent.com` (IDTrack's documented limitations, section 14.3), `pypi.org` and `files.pythonhosted.org` (packages), `registry.npmjs.org` (the frontend's packages), Playwright's download host (the browsers of the end-to-end tests), the R2 endpoint (graphs). A running server needs only its graph store.

## 3. The IDTrack commit

The api depends on IDTrack at one commit of its GitHub repository, set in **one place**: the sources table of uv in `api/pyproject.toml`, which `api/uv.lock` records with its commit. A release of the api pins IDTrack's tag of the same version (`tag = "v<version>"`); until IDTrack's tag of the next version exists, the source names that version's commit (`rev`): the api now pins commit `f37b9dd5efa0bca2d45f0187286fa88c33e4d8b9`, the code of IDTrack 0.2.0, before its tag:

```toml
[tool.uv.sources]
idtrack = { git = "https://github.com/theislab/idtrack.git", rev = "f37b9dd5efa0bca2d45f0187286fa88c33e4d8b9" }
```

The api carries IDTrack's version: IDTrack, this repository and IDTrack's benchmark repository ([`idtrack-reproducibility`](https://github.com/theislab/idtrack-reproducibility)) carry one version number, and each release of IDTrack tags all three `v<version>`. A release of the api and the frontend (`version` of `api/pyproject.toml` and `web/package.json`) pins IDTrack's tag of that version, `tag = "v<version>"`, and `/api/v1/version` reports the IDTrack that answers (`idtrack_version` `0.2.0`, `idtrack_commit`). The lock holds the commit the source named when it was locked (for a tag, the commit the tag named then), and `uv sync --locked` installs that commit, whatever the tag names later. To move the api to another IDTrack release:

```console
$ cd api
$ # edit the idtrack line of [tool.uv.sources]: `tag = "v<version>"` (and then `version` here and in web/package.json)
$ uv lock
Resolved 101 packages in 126ms
Updated idtrack v0.2.0 (7ea44181) -> v0.2.0 (f37b9dd5)
Updated idtrack-web-api v0.1.3 -> v0.2.0
$ uv sync --locked                                             # then section 5: every test must pass
$ uv run --no-sync idtrack-web openapi --output openapi.json   # if idtrack's results changed
$ cd ../web && npm run types                                    # the frontend's types from the new document (section 14.3)
$ npm run limitations                                           # IDTrack's documented limitations at the documentation commit (14.3)
$ npm run idtrack-docs                                          # what the pages quote from its documentation at the new commit (14.3)
```

If IDTrack's graph file format changed (the tests then fail with IDTrack's `GraphMismatchError`), rebuild the tests' small graph first (`scripts/make_test_graph.py`, section 5) and its crosswalk files (`api/tests/data/crosswalks/`, section 5). Then commit `api/pyproject.toml`, `api/uv.lock`, `api/openapi.json`, `web/src/api/schema.ts`, `web/src/api/shapes.ts`, `web/src/api/timing.ts`, `web/src/generated/limitations.json`, `web/src/generated/idtrack_docs.json` and `api/idtrack_web_api/limitations.py` (its `DOCUMENT`, the address of the limitations page at the commit, which a test holds to the generated file) together (and the test graph and its crosswalk files if they were rebuilt), and record the frontend's fixtures again if IDTrack's answers or texts changed (section 14.7), and the OpenAPI document's examples (`scripts/record_examples.py`, whose docstring gives the command; then the document again). `/api/v1/version` reports the commit that answers (`idtrack_commit`). A graph's showcase (the home's cases, Convert's examples, Explore's journeys and stories) is served only for the graph it was searched on (`checked_on`, the graph's content digest, in `api/idtrack_web_api/showcase_data/<organism>.json`): where IDTrack's answers changed, or a graph of another content is served, search it again with `scripts/make_showcase.py` (its docstring gives the command) and commit the file, else that graph serves an empty showcase. All calls into IDTrack are in `api/idtrack_web_api/adapter.py`; if IDTrack renames an argument or a class, that module (and `api/tests/test_adapter.py`) is what changes. The response schemas are made from IDTrack's result classes, so a change of IDTrack's results changes `api/openapi.json` (a test fails until it is regenerated as above), and a change of IDTrack's tables of codes fails `api/tests/test_vocabulary.py` and `api/tests/test_cautions.py` where the api keeps words of its own: which statuses answer in the database asked (`api/idtrack_web_api/vocabulary.py`) and the sections of IDTrack's limitations each note code falls under (`api/idtrack_web_api/cautions.py`, a table over every code of IDTrack's `NOTE_CODES`).

**A release IDTrack's table does not date.** The pages date a release only from IDTrack's table of Ensembl's release months (`GET /api/v1/releases`), and write a release the table does not date as its number alone. A date the table gains (a release added, a month corrected: IDTrack's `tools/README.md`, "When to run them") comes with IDTrack: move the pin to the release that holds it, as above, and deploy (10.11); the pages need no change and the graphs no rebuild.

## 4. Install the api

The environment can live anywhere; `UV_PROJECT_ENVIRONMENT` names its folder (without it, `api/.venv`):

```console
$ git clone <this repository> idtrack-web && cd idtrack-web/api
$ export UV_PROJECT_ENVIRONMENT=<environment folder>       # optional; without it: api/.venv
$ uv sync --locked
Using CPython 3.14.6                          (a Python 3.14 uv finds, or one it installs)
Creating virtual environment at: <environment folder>
...
 + idtrack==0.2.0 (from git+https://github.com/theislab/idtrack.git@f37b9dd5efa0bca2d45f0187286fa88c33e4d8b9)
 + idtrack-web-api==0.2.0 (from file://<repository>/api)
...
$ uv run --no-sync idtrack-web --help
usage: idtrack-web [-h] {serve,check-data,publish,openapi,docs} ...
$ uv run --no-sync python -c "import idtrack, idtrack_web_api; print('idtrack', idtrack.__version__, '| idtrack-web-api', idtrack_web_api.__version__)"
idtrack 0.2.0 | idtrack-web-api 0.2.0
```

From an empty environment folder it installs 97 packages, in under a minute from an empty uv cache. `--locked` installs exactly `uv.lock` and fails if `pyproject.toml` and the lock disagree. Never install a package by hand: add it to `pyproject.toml` (`dependencies` for the server, `[dependency-groups] dev` for tests and tools) and run `uv lock`.

## 5. Test

From `api/` (all with `uv run --no-sync`, or the environment's `bin/` on the `PATH`):

```console
$ uv run --no-sync pytest -q                        # the tests of the real graphs skipped without them; a few minutes
$ uv run --no-sync ruff format --check . ../scripts ../web/scripts/fixtures
$ uv run --no-sync ruff check . ../scripts ../web/scripts/fixtures
All checks passed!
$ uv run --no-sync mypy
Success: no issues found in ...
$ uv run --no-sync shellcheck --external-sources ../deploy/*.sh ../deploy/vm/*.sh ../scripts/*.sh
$ ../scripts/check.sh api                           # these in one run, then one table of them (without `api`: the frontend's too)
```

The rules (`api/pyproject.toml`): ruff with every rule set (`select = ["ALL"]`), each rule left out named there with why (one docstring style, Google's; trailing commas left to the formatter; the HTTP statuses as numbers; messages written where an error is raised; `Any` for the JSON values that pass through, whose shapes the tests check against the OpenAPI document; a function's size guarded by pylint's counts rather than mccabe's); the package, its tests and the repository's Python scripts (`scripts/`, `web/scripts/fixtures/`). mypy `strict`, with unreachable code, a `type: ignore` without its error code, an expression always true or false, a test of a value that is always truthy and a name that may be unbound as errors, and `Any` written out refused in every module that does without it (the modules that carry JSON values are listed); it checks the package, its tests and the same scripts. shellcheck (from the api's environment, `shellcheck-py`) reads every shell script of `deploy/` and `scripts/`, its findings of every level failing the run. CI runs each as a step of its own (`.github/workflows/api.yml`).

What the tests cover:

- **The contract**: every endpoint against its schema in `api/openapi.json` (the document equal to what the app generates and serves, its enumerations equal to `/vocabulary`'s tables, every endpoint's error codes and headers listed, every refusal any test meets listed for its endpoint, every recorded example valid against its schema, no Python spelling of a JSON value); README.md's generated tables current, `/llms.txt` following the convention and `/llms-full.txt` holding every endpoint, parameter and code.
- **IDTrack's answers, unchanged**: every answer equal to IDTrack's `to_dict()` for the same call, every float compared bit for bit; a batch equal to one `API.convert_many` call over the whole batch (copies among them, and `from_release` `infer` dating the whole batch); the dating of a list, the conversion into every database and the release-by-database matrix equal to IDTrack's own calls; `/vocabulary` equal to IDTrack's tables with their titles, and the api's own words of it tied to IDTrack's sets of codes; the batch's table equal to IDTrack's `ConversionTable.to_tsv` of the whole batch, with IDTrack's provenance and its documented columns.
- **The notes**: IDTrack's own in every answer, alone or in a batch, with or without the path; the vocabulary's table of note codes equal to IDTrack's `NOTE_CODES`; every section of IDTrack's limitations a code falls under a section of the page at the pinned commit.
- **The http layer**: thousands of repeated parameters refused in milliseconds; an over-long address `414`; malformed, mis-encoded, compressed, deeply nested or duplicate-key bodies and many unknown keys a small `4xx` in the api's own words (no validator's wording), never a `500`, the work of many unknown keys counted, not timed; a query that is not UTF-8 refused as a body is; one release rule in query and body (`from_release` also a range or `infer`, read by IDTrack); `405` with `Allow`; a JSON `404` under `/api` that names the index; a `308` for a trailing `/` that keeps the path's encoding (a line break or an encoded `?` included) and logs nothing; `HEAD`, CORS, the security headers, `ETag`, `304` and answers sent again from memory, gzip that decodes to the same bytes; IPv6 clients by their `/64`; one log line per request; a client's request id kept; a slow body `408`; a search whose client went away not run.
- **The allowances**: searches, reads, search time and searches in progress, with `RateLimit` headers and refusals that say their terms; a place among a client's searches in progress followed to the worker that takes the search, and given back when its worker ends; a refusal for the server's capacity giving the client's token back.
- **The process model**, against `idtrack-web serve` with two forked workers (one search made to take seconds where needed): every other request answered by the free worker without waiting behind it, from clients that open a connection per request and from one that keeps its connection; health checks within half a second while both workers search and more wait; a search answered when the first worker frees, never behind a longer one; bodies sent a byte a second delaying no one else's search; a search refused at once when its estimated wait passes `queue_seconds`, and one that waited that long refused unsearched, both `server_busy`; a graceful stop answering the queued searches `503` at once while the running ones finish; a worker killed in a search locking no client out; answers never read dropped at the send's deadline; a request the HTTP parser refuses answered in JSON; the listen queue's count read from the kernel; connections that send nothing or half a head holding no worker.
- **The load** (`/status`): against the server (both workers and the master with their counts, CPU and memory, the sums equal to the processes' values, the three counts of waiting work disjoint, a worker killed with `SIGKILL` replaced and its counts kept) and in one process (its counts, its cache, its draw on the reads' allowance, nothing of the machine in it); the readers of `/proc` and of the cgroups on fixture folders, and the answer without `/proc`; `Server-Timing` on every answer, with the search's parts on a search.
- **The deployment** (`api/tests/test_deploy.py`): every Caddy file sends each message that names a client (a request's error, a handler's, the HTTP server's, the TLS handshake's) to its errors file of seven days and none to its own output, which is shown with Caddy itself where one is given (`IDTRACK_WEB_TEST_CADDY=<caddy binary>`, else `caddy` on the `PATH`, else skipped: downloads broken off from 127.0.0.2, no line of Caddy's output naming that address); the maintenance answer readable from any page with its wait, and its page linking the documentation where `IDTRACK_WEB_DOCS_URL` says; every `COMPOSE_FILE` of `deploy/compose.env.example` resolved as compose reads it (the files and mounts there, every variable it asks for named, the network's ranges settings, IPv6 left out by an override), both containers hardened alike (neither as root, no capability) and bounded on the virtual machine; every unit's command a file of the repository, read by `systemd-analyze verify` where the machine has it, and every host file installed by one script that the daily check runs to compare them; the refresh going back to the images that ran; the store pruned by releases (a store of three manifests, two of one release); the configuration's examples naming every setting; the image's stages copying only what they need and the build context free of secrets; and the release sections 10 to 12 deploy, the same in every command, holding every file of `deploy/` they use (at its tag, where the tag is in the clone).
- **Data and the page**: the manifest, a checksum refused, the `check-data` and `serve` commands refusing a damaged file; R2 through a local S3-compatible server (moto, on a free port, no credentials); the built frontend sent compressed only where `Accept-Encoding` allows, with its caching headers, `ETag` and `304`, a file changed after the start sent from disk, its policy made from the `index.html` sent, the answers written into the page equal to the api's, the page of an organism not held a `404`, no hidden file and nothing outside the build sent; the texts for programs compressed and revalidated.

The tests use the small pig graph `api/tests/data/graph_sus_scrofa_cut.npz` (0.74 MB, releases 56 to 116, graph format 7, built from IDTrack's own cut Ensembl tables by `scripts/make_test_graph.py`; rebuild it when IDTrack's graph format changes, from a checkout of the IDTrack commit of section 3: `git clone https://github.com/theislab/idtrack.git <folder> && git -C <folder> checkout <commit>`, then `uv run --no-sync python -I ../scripts/make_test_graph.py <folder> tests/data/graph_sus_scrofa_cut.npz`, about 2.5 minutes). Beside it, `api/tests/data/crosswalks/` holds crosswalk files of that graph as a release attaches them (section 7, "The crosswalk files"; 120,402 bytes): IDTrack's own `tools/make_crosswalks.py` run on it for three pairs of releases and every gene id of one, TSV only. Make them again whenever the graph is made again (they name its content digest), from the same checkout: `uv run --no-sync python -I <folder>/tools/make_crosswalks.py tests/data/graph_sus_scrofa_cut.npz --out tests/data/crosswalks --pairs 97:98,106:107,115:116 --all-ids-pairs 56:57` (seconds).

The tests marked `real` use the real graphs, from a folder that holds them as `<organism>/<graph file>.npz` (a file or a link to it; `sus_scrofa` and `homo_sapiens` for most, the showcase's tests also `mus_musculus`, `macaca_mulatta` and `macaca_fascicularis`, each skipped without its graph), each published as a server publishes it, with the release's crosswalk files of its organism where they lie beside it (`crosswalk_<organism>_manifest.json` and the files it lists; the test of the document's examples, recorded on graphs published with them, is skipped without the human graph's): every pig answer of a sample equal to IDTrack's own, every showcase journey answered with a best answer and its path and every case's answer showing its kind (by the rules of `web/src/lib/home/caseKinds.ts`) and equal to `/convert`'s, in each of the five organisms, the human notes that name a documented class of wrong answers (each code with its section of IDTrack's limitations), the OpenAPI document's examples still the human graph's answers, the history counts holding together and one of them recounted by hand. Without a graph its tests are skipped, each with the reason. The graph is built by IDTrack's command line, which the api's environment holds (IDTrack's SETUP.md, section 3, says more; about 30 minutes with the downloads, about 40 MB). The pinned IDTrack writes graph format 7, the format this api reads (`/api/v1/version`, `graph_format_version`):

```console
$ IDTRACK_ENSEMBL_ACCESS=https uv run --no-sync idtrack build pig 116 --repository <idtrack repository>
...
<idtrack repository>/graph_sus_scrofa_assembly111_min56_max116.npz
$ mkdir -p <graphs folder>/sus_scrofa && ln -s <idtrack repository>/graph_sus_scrofa_assembly111_min56_max116.npz <graphs folder>/sus_scrofa/
$ mkdir -p <graphs folder>/homo_sapiens && ln -s <idtrack repository>/graph_homo_sapiens_assembly38_min48_max116.npz <graphs folder>/homo_sapiens/   # built as the pig's, `idtrack build human 116`
$ ln -s <crosswalk files>/crosswalk_homo_sapiens_* <graphs folder>/homo_sapiens/   # the organism's crosswalk manifest and its tables, unpacked from its archive (IDTrack's release assets, section 7)
$ IDTRACK_WEB_TEST_GRAPHS=<graphs folder> uv run --no-sync pytest -q   # nothing skipped where every graph is there
```

The OpenAPI document after a change of the api: `uv run --no-sync idtrack-web openapi --output openapi.json`; README.md's generated tables of the endpoints and the error codes after a change of an endpoint's summary or an error code: `uv run --no-sync idtrack-web docs` (`--check` changes nothing and exits 1 where the README is not current; a test runs it).

## 6. Configuration

Environment variables only, all read and checked at start; a misspelt `IDTRACK_WEB_*` variable stops the server with the list of known ones. A secret can be given as a file instead: `<NAME>_FILE` holds the path of a file with the value (for container secrets).

| Variable | Default | Accepted | What |
| --- | --- | --- | --- |
| `IDTRACK_WEB_SOURCE` | (required) | `s3` or `directory` | `s3` (Cloudflare R2 or another S3-compatible store) or `directory` (a folder with the same layout) |
| `IDTRACK_WEB_DIRECTORY` |  | an existing absolute folder | For `directory`: the folder |
| `IDTRACK_WEB_S3_ENDPOINT` |  | `https://` or `http://` URL | For `s3`: `https://<account id>.r2.cloudflarestorage.com` |
| `IDTRACK_WEB_S3_BUCKET` |  |  | For `s3`: the bucket |
| `IDTRACK_WEB_S3_REGION` | `auto` |  | For `s3`: the signing region (`auto` for R2) |
| `IDTRACK_WEB_S3_ACCESS_KEY_ID` (or `_FILE`) |  |  | For `s3`: the access key id (secret; never logged) |
| `IDTRACK_WEB_S3_SECRET_ACCESS_KEY` (or `_FILE`) |  |  | For `s3`: the secret access key (secret; never logged) |
| `IDTRACK_WEB_CACHE_DIR` | (image: `/var/cache/idtrack-web`) | an absolute folder | For `s3`: where fetched files are kept between starts |
| `IDTRACK_WEB_MANIFEST_KEY` | `idtrack/<graph format>/manifest.json` | a relative key without `..` | The manifest to read |
| `IDTRACK_WEB_ORGANISMS` | every organism of the manifest | names IDTrack knows, each once | Comma-separated (`homo_sapiens,pig`) |
| `IDTRACK_WEB_WORKERS` | `2` | 1 to 64 | Worker processes |
| `IDTRACK_WEB_HOST`, `IDTRACK_WEB_PORT` | `0.0.0.0`, `8000` | port 1 to 65535 | Where the server listens |
| `IDTRACK_WEB_FORWARDED_ALLOW_IPS` | `127.0.0.1` | addresses, networks or `*` | Proxies whose `X-Forwarded-For` names the client (for the allowances) and whose `X-Forwarded-Proto` the scheme |
| `IDTRACK_WEB_PUBLIC_URL` | the address of each request (its `Host`, where it is a plain name or address; else links relative to the site) | an origin, `https://<domain>` | The site's address, for the absolute links of `/llms.txt` and `/llms-full.txt`, of `/robots.txt` and `/sitemap.xml`, and of each page's canonical address and link cards; set it wherever the server is reached by its name |
| `IDTRACK_WEB_DOCS_URL` | `https://idtrack.readthedocs.io/en/stable/` | an address, `https://<domain>[/<path>]/` | Where IDTrack's documentation is published: every link of the page to it (the footer's "Docs", the home's second action, the command palette, the pages' references) and of `/llms.txt` goes there, and `/version` reports it as `docs_url`; set it when the documentation moves to a name of its own (a page reloaded reads the new address; nothing is rebuilt) |
| `IDTRACK_WEB_GRAPHS_URL` | none | an address, `https://<domain>[/<path>]/` | The folder where the graph files are published for download, each under the name IDTrack gives it (`graph_<organism>_assembly<assembly>_min<first>_max<snapshot>.npz`, IDTrack's `API.graph_path`): `/version` gives each graph's address there as `download`, and the site's Build tab offers the file with its size and SHA-256; the crosswalk files a graph was published with (section 7) are offered from the same folder, each under its own name (IDTrack's release holds them singly for the five organisms this app serves; for another, publish it without `--crosswalks` or name a folder that holds its tables). Unset: no download is offered |
| `IDTRACK_WEB_ANALYTICS_ID` | none | a Google Analytics measurement id, `G-` and 4 to 20 capitals or digits | The id the site counts visits with (`deploy/idtrack-web.env.example` sets IDTrack's, `G-FYKLWNJBVK`, the property of its documentation): `/version` reports it as `analytics_id`, the page's policy then allows Google's tag its scripts and Google Analytics' collection path alone, and the page loads the tag only after a visitor accepts (a slim bar at the foot of the window at the first visit; "Cookies" in the footer changes the choice). Only the page views the site counts leave, each with the page's path and its name alone, never its query or the tab's title (an identifier converted, an answer), every address whose page is the page of no such thing as `/404`, and as the referrer only another site's origin: a gate in front of the browser's ways of sending drops every other hit of the tag, whatever the property's "Enhanced measurement" is set to (its automatic page views, forms, clicks, downloads, scrolling), and the page's policy allows Google's hosts no image; the tag's cookies stay on the site's host (`cookie_domain: "none"`); Google signals and ad personalisation are off; a consent declined or withdrawn, in any tab, closes the gate, stops the tag and deletes its cookies. The measurements of "Enhanced measurement" that the site drops may as well be off in the property's web stream, so that its reports do not wait for them. Unset (development, the tests, Lighthouse runs): nothing is counted |
| `IDTRACK_WEB_HTTPS_ROUTE` | none | `lets_encrypt`, `institute_certificate` or `behind_proxy` | How visitors reach the site over https, of the three ways of section 10.5: Caddy holds a certificate of Let's Encrypt, or one the institute gave, or the institute's reverse proxy holds the certificate and passes each request, with the visitor's address, on to Caddy; `/version` reports it as `https_route`, from which the privacy page says who holds the certificate and who sees a visitor's address. Unset (development, the tests): not stated |
| `IDTRACK_WEB_REQUEST_SECONDS` | `20` | more than 0, at most 600 | Time budget of a request's search, from when it begins to its last conversion (a batch out of it: `503 request_budget_exceeded`); a join is one call of IDTrack that cannot be stopped inside, so it is bounded by its lists instead (`IDTRACK_WEB_JOIN_MAX`, sized to fit this budget: raise the two together) |
| `IDTRACK_WEB_QUEUE_SECONDS` | `10` | more than 0, at most 600 | The longest a search waits for a worker free of searches: one that would wait longer, by the estimate of the searches queued and the recent searches' mean time, is answered `503 server_busy` at once, and one that waited longer is answered so without being searched |
| `IDTRACK_WEB_SEARCH_SECONDS` | `10`, or the request's where that is less | more than 0, at most 600 and at most the request's | Time budget of one identifier's search |
| `IDTRACK_WEB_SEARCH_STATES` | `200000` | 1,000 to 100,000,000 | State budget of one identifier's search (IDTrack's `budget_states`: a count of the search's work, the same on every machine). IDTrack's own default is 10,000,000, the round number above the largest search it measured on its released graphs (IDTrack's limitations, "a budget of states bounds every search"); at 200,000 the largest searches it measured of pig (230,348 states) and of mouse (4,153,903) are refused here with `search_budget_exceeded`, and those of human (6,371), rhesus (187,239) and cynomolgus (9,822) fit; the Method page's limits say so from the same measure. Raise it from the time the largest searches take on the deployed machine, together with `IDTRACK_WEB_SEARCH_SECONDS`, which bounds the same searches by time (mouse's largest takes about 70 to 90 s) |
| `IDTRACK_WEB_BATCH_MAX` | `1000` | 1 to 100,000 | Identifiers per batch (and of a list dated, `POST .../dating`); not a join's lists, which `IDTRACK_WEB_JOIN_MAX` bounds |
| `IDTRACK_WEB_JOIN_MAX` | `100`, or `IDTRACK_WEB_BATCH_MAX` where that is less | 1 to `IDTRACK_WEB_BATCH_MAX` | Identifiers of each list of a join (`POST .../join`, two lists): a list over it is refused `413 too_many_identifiers` before any search, `argument` `a` or `b`, its message giving IDTrack's own command for larger lists (`idtrack join <organism> a.txt b.txt --to-release <release>`). A join is one call of IDTrack that cannot be stopped inside, and it takes as long as converting its two lists. Measured on the human graph of release 116 on one thread, with list A the first n gene ids of release 75 (every one of them travels history to 116) and list B the first n of 116: 10.5 s for 50 + 50, 20.3 s for 100 + 100, 50.9 s for 250 + 250, 77.2 s for 500 + 500, about 0.08 to 0.1 s an identifier (1,000 + 1,000 through the api on one worker: 156 s). The rule: the largest size whose measured worst case fits `IDTRACK_WEB_REQUEST_SECONDS` (100 + 100 in 20 s); whoever raises one raises the other with it. At most `IDTRACK_WEB_BATCH_MAX`: a list of a join is never longer than a batch |
| `IDTRACK_WEB_IDENTIFIER_MAX_LENGTH` | `256` | 16 to 4,096 | Characters per identifier or name |
| `IDTRACK_WEB_BODY_MAX_BYTES` | `1048576` | 1,024 to 1,073,741,824 | Request body |
| `IDTRACK_WEB_RESPONSE_MAX_BYTES` | `33554432` | 65,536 to 1,073,741,824 | Answer (a larger one is refused with `response_too_large`, never cut) |
| `IDTRACK_WEB_RATE_PER_MINUTE` | `120` | 0 to 1,000,000 | Searching requests per minute per client (other requests of the api: ten times as many); `0`: no per-client allowance of any kind |
| `IDTRACK_WEB_RATE_BURST` | `30` | 1 to 1,000,000 | Searching requests a client may make at once (other requests: ten times as many) |
| `IDTRACK_WEB_RATE_SEARCH_SECONDS` | `30` | 0 to 3,600 | Seconds of search per minute per client, charged after each search (`0`: not limited) |
| `IDTRACK_WEB_RATE_SEARCH_BURST_SECONDS` | `60` | 0 to 3,600 | The most seconds of search a client's balance holds |
| `IDTRACK_WEB_RATE_CONCURRENT_SEARCHES` | `2` | 0 to 1,000,000 | Searching requests a client may have in progress at once, from admission until the answer is sent (`0`: not limited); a worker killed in a search gives its places back |
| `IDTRACK_WEB_QUEUE_MAX` | `64` | 1 to 100,000 | The requests one worker holds, running or waiting for its search thread, and the searches per worker that may wait for a worker free of searches (the queue the workers share holds `QUEUE_MAX` times the workers), before a search is answered `503 server_busy` (README.md, "How it runs") |
| `IDTRACK_WEB_HEAD_SECONDS` | `5` | more than 0, at most 600 | The longest a taken connection may take to send its request's head; it is closed after |
| `IDTRACK_WEB_BODY_SECONDS` | `30` | more than 0, at most 600 | The longest a request's body may take to arrive (`408 request_timeout` after) |
| `IDTRACK_WEB_SEND_SECONDS` | `30` | more than 0, at most 3,600 | The longest a client may take none of an answer before its connection is closed; after it, a client must take answers at 64 KiB a second at least |
| `IDTRACK_WEB_SENDING_MAX_BYTES` | `268435456` | 1,048,576 to 17,179,869,184 | The bytes of answers one worker holds for clients that have not taken them; an answer beyond is refused, `503 server_busy` |
| `IDTRACK_WEB_ANSWER_CACHE_BYTES` | `67108864` | 0 to 17,179,869,184 | The answers each worker keeps in memory to send again without a search (`0`: none); a join's reports are kept apart (below the table) |
| `IDTRACK_WEB_GRAPH_CACHE_ENTRIES` | `20000` | 1,000 to 10,000,000 | The entries each of IDTrack's per-node caches of each graph holds in each worker (its caches of trios and names a tenth of it): what IDTrack's caches add to a worker as it answers, 0.93 GB on the five graphs at the default (10.7) |
| `IDTRACK_WEB_WORKER_MAX_REQUESTS` | `150000` | 0 to 1,000,000,000 | The requests after which a worker stops, its requests answered, and the master forks a fresh one that shares the graphs' pages again (up to a tenth more, drawn for each worker, so that the workers are not renewed at once); `0`: never. A worker copies the graphs' pages it reads as it answers, so without it the server's memory grows short of a copy of the graphs in each worker; the default is set by the rule of 10.7 |
| `IDTRACK_WEB_STATIC_DIR` | (image: the built frontend) | an existing absolute folder | Serve the built frontend from this folder at `/` |
| `IDTRACK_WEB_CORS_ORIGINS` | `*` | `*`, origins, or `none` | The pages that may call the api from a browser: `*` any page (the api is keyless, read-only and sends no credential), a list of origins (`https://a.example`), or `none` |
| `IDTRACK_WEB_LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR` | The level of the log |

**A join's last reports.** A join's table and page (`format=tsv`, `format=html`) are asked after its JSON, each the same request; so that they search no second time, each worker keeps the last reports of joins it made, under the digest of the request (the organism, both lists, both counts and every argument) and of the graph's content digest, and writes every format from the one report kept (its provenance's `command` names the request that made it). The answer cache above cannot hold them: it keeps the bytes of one answer of a GET by its address, and a join is a POST whose three formats are three answers of one report. Its bounds are constants of `api/idtrack_web_api/kept.py`, not settings: 8 reports a worker, the least recently used dropped first; 16 MiB of their JSON in all, a report over an eighth of that never kept; 600 s each, as long as an answer of the api. A report holds about twice its JSON in memory (measured on the cut pig graph: 1.7 times at 100 + 100 identifiers, 0.3 MB of JSON), so a worker holds about 4 MiB of reports at the default `IDTRACK_WEB_JOIN_MAX` and at most about 32 MiB at any. A report sent again to the client whose join made it counts as a read, to another client as the search it would have been, as the answer cache counts them; a request it does not hold searches and is charged as any join.

**Many people behind one address.** The allowances are per client address (an IPv6 address by its `/64`): a course, a workshop or a campus behind one NAT shares them, and its users then meet `429 rate_limited` sooner. Over IPv6 the clients of one `/48` (a site's usual block) also share buckets of searches and reads 16 times one client's (`network_share` of `/api/v1/limits`), and a `429` then names the network. A search takes milliseconds to a few seconds, so the searches at once (2) rarely bind; the 30 searches at once and 120 a minute are what a room meets first. For such an event raise them for the whole server (`IDTRACK_WEB_RATE_BURST=200`, `IDTRACK_WEB_RATE_PER_MINUTE=600`, `IDTRACK_WEB_RATE_SEARCH_SECONDS=120`, then restart), and set them back after; the seconds of search per client still bound the work any one address makes the server do.

The server logs its settings at start with every secret shown as `<set>`. Each request is logged as `method path status seconds request-id`, without the client's address (Caddy keeps that in its own log, deleted after seven days: 10.9), every value from the client escaped (a control character as `\n`, `\x1b`, ...: one request, one line; the path as sent, percent-encoded); a gene's page, of the site or of the api, as `/organisms/<organism>/genes/{gene}`, without the gene id a visitor looked up); an internal error's traceback is logged with the request id that the client was given. A value outside its accepted range stops the server at start with a message naming the variable.

## 7. Data: graphs, the manifest, R2 and the node

**Layout of a store** (a bucket, or a folder on the node):

```
idtrack/<graph format>/manifest.json                     the current release: what servers load
idtrack/<graph format>/manifests/<sha256>.json           every manifest ever published, named by its content
idtrack/<graph format>/<organism>/<sha256>.npz           graph files, named by their content (never replaced)
idtrack/<graph format>/<organism>/<sha256>.lineages.json the lineages of each graph's gene ids, named by their content
idtrack/<graph format>/<organism>/<sha256>.crosswalks.json IDTrack's manifest of a graph's crosswalk files, as the release wrote it (where published with them)
```

The manifest (`data/manifest.schema.json`, layout 2; an example, the manifest of the five organisms' graphs in format 7 that IDTrack 0.2.0 reads, published with their crosswalk files, as `idtrack-web publish` wrote it: `data/manifest.example.json`) lists per organism the graph file's key, SHA-256 and size, its lineages file's key, SHA-256 and size, the key, SHA-256 and size of its crosswalk manifest where it was published with one (`crosswalks`, else `null`), the snapshot release, the graph's content digest and the IDTrack version and commit that built it. `<graph format>` is IDTrack's graph file format (6 for IDTrack 0.1.0 to 0.1.3, 7 for IDTrack 0.2.0; `/api/v1/version` reports it as `graph_format_version`): an IDTrack that reads another format reads another manifest, so a format change never breaks running servers.

**Where graphs come from.** IDTrack builds them (`idtrack.API.build`, from Ensembl's public data). IDTrack 0.2.0 publishes the graphs of the twelve organisms of its organism table in graph format 7 (Ensembl releases up to 116) as the assets of its release `v0.2.0`, under the names it gives them, at `https://github.com/theislab/idtrack/releases/download/v0.2.0/<file>`, with `SHA256SUMS` beside them and each organism's crosswalk manifest and the archive of its crosswalk tables, the tables of the five organisms served here also singly (below); its catalogue (`idtrack fetch`) gives each file that address, and `IDTRACK_WEB_GRAPHS_URL` of `deploy/idtrack-web.env.example` names the same folder, so that the Build tab offers each file from where IDTrack publishes it (this repository's release carries no copy). This web app serves five of them; `deploy/graphs.sha256` holds their sums in the tag. Each was built by IDTrack 0.2.0 at commit `7ea44181a65e1b706a25b6e181894c89a6656409`, whose code of building the commit the api's lock installs (`f37b9dd5efa0bca2d45f0187286fa88c33e4d8b9`) holds unchanged and whose catalogue names their sums, and carries the content digest of the graph the benchmarks measure:

| File | Bytes | Content digest |
| --- | ---: | --- |
| `graph_homo_sapiens_assembly38_min48_max116.npz` | 225,736,380 | `0c48a186f46a69d705f9d3c3d6da15ec91c950c6dbd38e68beefb0d9850e5828` |
| `graph_mus_musculus_assembly39_min48_max116.npz` | 150,903,968 | `7f1027680a911512eb35ce33a635fb49400e32671eee457c6c004d119acb6dca` |
| `graph_sus_scrofa_assembly111_min56_max116.npz` | 51,614,869 | `09d6124037ca8b84f68666980bf873302c7b0c44548c03d646c55e50c729d4fe` |
| `graph_macaca_mulatta_assembly10_min48_max116.npz` | 43,191,263 | `bd5c781757fcd5c20aebaaea4c67771b2b57f6534bfc91cf603881f1d7e99fd0` |
| `graph_macaca_fascicularis_assembly6_min91_max116.npz` | 28,395,019 | `e9d47bd87f73e88674e806079f59bb9943c29a31c7c49db1059af37892585318` |

499,841,499 bytes in all (0.50 GB). To check a downloaded file, compare its SHA-256 with the release's and let IDTrack read it, check its record and compute its content digest again (`verified`, exit status 0; run on the release's file with the pinned IDTrack):

```console
$ sha256sum -c deploy/graphs.sha256          # in a checkout of the tag, with the files in the current folder
graph_homo_sapiens_assembly38_min48_max116.npz: OK
...
$ idtrack verify graph_sus_scrofa_assembly111_min56_max116.npz
format and record: ok (sus_scrofa, releases 56 to 116)
content digest: ok (09d6124037ca8b84f68666980bf873302c7b0c44548c03d646c55e50c729d4fe)
verified
```

To build a file again, from Ensembl's public files (section 10.4 gives each build's time, memory and tables): `pip install idtrack==0.2.0`, then `idtrack build <organism> 116 --repository <folder>` (with `IDTRACK_ENSEMBL_ACCESS=https` where Ensembl's MySQL ports are closed). The file it writes records its own build date, so its bytes and SHA-256 are its own, but `idtrack info` and `idtrack verify` must give the content digest of the table above; another digest is another graph.

**A release of graphs**, in this order, each step with its check:

1. **The graph files.** Each organism's graph is built by the IDTrack the api pins (above), named as IDTrack names it and attached to IDTrack's release (IDTrack's `SETUP.md`, Release). Check: `idtrack verify <file>` ends with `verified` and gives the content digest the benchmarks measured.
2. **The crosswalk files.** For each organism served, IDTrack's `tools/make_crosswalks.py`, from a checkout of IDTrack at the pinned commit, writes the release's whole tables from that organism's graph file: `--pairs consecutive`, `--all-ids-pairs` with the pairs IDTrack's `tools/README.md` names ("A release's crosswalks"), `--formats tsv,parquet`, `--out <folder>`. IDTrack's release attaches, beside the graph files, per organism its `crosswalk_<organism>_manifest.json` and one archive of the tables it lists, `crosswalk_<organism>.tar.gz`, and for the five organisms this app serves every table singly as well, the same files (IDTrack's `SETUP.md`, Release), and the store is published from the manifests and the tables unpacked from the archives with `--crosswalks <folder>` (below, and 10.4). Check: publishing lists each organism's `<sha256>.crosswalks.json` as `written` or `kept` and refuses nothing, every table checked against its size and SHA-256 in the manifest; `GET /api/v1/version` gives each graph's `crosswalks` with a `download` address for every file; and the files fetched from those addresses pass `sha256sum -c` against the list the Build tab copies (`SHA256SUMS`).
3. **The sums in this repository.** The sums of the graph files this web app serves, as `SHA256SUMS` of IDTrack's release gives them, in `deploy/graphs.sha256` of this repository's tag; each file's address there is the one IDTrack's catalogue gives it (`api/tests/test_deploy.py` checks both against the pinned IDTrack's catalogue). Check: `sha256sum -c deploy/graphs.sha256` in a checkout of the tag, with the files fetched from IDTrack's release, gives `OK` for each.
4. **The store.** Published from the release's files and their crosswalk files (below; on the machine, 10.4). Check: `idtrack-web check-data` prints each graph with its lineages file and its crosswalk manifest, and exits 0.

**Publish a release** (one graph per organism; each file is loaded with IDTrack first, so a file that is not a graph of this IDTrack's format is refused):

```console
$ uv run --no-sync idtrack-web publish --graph <human.npz> --graph <pig.npz> ... --directory /srv/store   # a folder
$ set -a; . ./publisher.env; set +a     # IDTRACK_WEB_S3_ENDPOINT, _BUCKET, _ACCESS_KEY_ID, _SECRET_ACCESS_KEY
$ uv run --no-sync idtrack-web publish --graph <human.npz> --graph <pig.npz> ... --s3                    # R2
{
  "target": "bucket <bucket> at https://<account>.r2.cloudflarestorage.com",
  "done": {"idtrack/7/homo_sapiens/9caa0292....npz": "uploaded", ..., "idtrack/7/manifest.json": "written"},
  "manifest": {...}
}
```

**The lineages file.** Publishing also reads, from each loaded graph, the lineages of all its gene ids (the walk of the whole graph that `GET /organisms/{organism}/lineages` answers from: measured on the graphs of 116, human 19.0 s, mouse 15.2 s, pig 8.3 s, rhesus 6.4 s, cynomolgus 4.2 s; publishing the five took 83 s in all with their loading, the graph files linked into the folder) and stores them beside the graph as one JSON file named by its content: human 5.9 MB, mouse 5.8 MB, pig 3.4 MB, rhesus 2.8 MB, cynomolgus 2.2 MB (20 MB for the five). The same graph always gives the same bytes (keys sorted, no time recorded), so publishing a graph again keeps its lineages file. Its content (layout 2, `idtrack_web_api/lineages.py`; the layout rises whenever a field's meaning changes, so a server refuses a file whose values mean something else): `layout` (2), `organism`, `content_digest` (the graph's), `releases` and `genes` (the gene ids of the graph's history), then every family of ids joined by history edges, in the order of the SHA-256 digest of each family's smallest id, as the endpoint's body gives families: `ids`, `family_starts`, `active` (per id its runs of consecutive releases of the graph at which a version of it is active, `[first, last]`: a release of the graph at which none is ends a run, so an id active again after a gap has a run on each side of it), `versions` (per id the releases of a new version) and `edges` (`[from index, to index, old release, new release, score or null]`). The server reads it at start (measured: 0.46 s for the five, human 0.15 s) and puts first the families of the genes its showcase's answers name; it never walks a graph for its lineages itself, so a store without the file is refused at start with what to do: a manifest of layout 1 (written before lineages files) with `The manifest ... is of layout 1, which names no lineages file of each graph; this server reads layout 2. Publish the graphs again with idtrack-web publish ...`, a missing or damaged file with `The lineages file of <organism> that the manifest names cannot be used (...)`.

**The crosswalk files.** A release of IDTrack attaches, beside its graphs, crosswalks as files: per organism the table of what became of the gene ids of one release at another (`crosswalk_<organism>_<A>_<B>.<tsv|parquet>`, the ids of `A` no longer active at `B`; `..._all_ids.<format>`, every id of `A`), for every consecutive pair of the graph's releases and the pairs resources pin, in one archive per organism, `crosswalk_<organism>.tar.gz`, and beside it `crosswalk_<organism>_manifest.json`, which names the graph they were made from (organism, releases, format, content digest), the IDTrack version, and per file its pair, rows, bytes and SHA-256 (IDTrack's `tools/make_crosswalks.py` and its `docs/crosswalks.rst`, "Crosswalks as files"). `idtrack-web publish --crosswalks <folder>` takes the folder of those files, the archives unpacked: for each graph it publishes, it reads `crosswalk_<organism>_manifest.json` there, checks that the manifest is of that graph (organism, first and last release, format, content digest) and was made by the IDTrack that built it, and checks every file it lists against its size and SHA-256; a file listed but not in the folder stops the publication like a damaged one, since the store offers no file whose bytes nobody checked. Every check is made before anything is stored. The manifest is then stored as it is, named by its content, beside the graph (`<sha256>.crosswalks.json`), and the graph's entry names it. The files themselves are not stored: the server offers them where the release publishes them, the folder of `IDTRACK_WEB_GRAPHS_URL`, which therefore holds them singly beside the graph files (IDTrack's release does for the five organisms this app serves, beside their archives). A graph whose organism has no manifest in the folder, or published without the option, has none (`/version` gives `crosswalks: null`; the Build tab shows nothing of them). The manifest's layout stays 2: the field is optional and no other field changes its meaning, so a manifest written without it reads as before. Measured on the final pig graph of 116: `make_crosswalks.py --pairs consecutive --formats tsv` wrote 60 files (53 of them without a row: nothing of release `A` ended at `B`), 9,611,287 bytes, in 1 min 28 s at a peak of 0.9 GB; its manifest is 23,609 bytes.

`deploy/publish_graphs.sh <folder> s3` publishes every `graph_*.npz` under a folder, with `--crosswalks <folder>` where the folder holds a `crosswalk_*_manifest.json`. A file already published with the same bytes is `kept`; a content key that holds other bytes stops the publication. The manifest is written last, so a server starting meanwhile reads either the old release or the new one, whole. Older releases stay in the store (their manifests under `manifests/`); to serve one again, point `IDTRACK_WEB_MANIFEST_KEY` at its manifest.

**Cloudflare R2.** In the Cloudflare dashboard: R2, create a bucket (e.g. `idtrack-graphs`, no public access); R2, Manage API tokens: one token with "Object Read & Write" on that bucket for publishing (kept by the publisher), one with "Object Read" for the servers; each gives an access key id and a secret access key, and the endpoint is `https://<account id>.r2.cloudflarestorage.com`. The five graphs of 116 are 0.50 GB (499,841,499 bytes; with their lineages files 520 MB), inside R2's free 10 GB; a server start reads one manifest and, for files its cache lacks, one object each. The R2 path of the code (publishing with an MD5 checked on arrival, the cache, the verification, every refusal) is tested against a local S3-compatible server (section 5); it has not been run against R2 itself, which needs the owner's account.

**At start** the server reads the manifest; for `s3` it fetches each file its cache lacks (or holds with other bytes) to a temporary name, verifies size and SHA-256, and renames it; for `directory` it verifies the files in place (the graphs, their lineages files and crosswalk manifests); it then loads each graph and checks that it is the graph the manifest names (organism, snapshot release, content digest, format), that each lineages file records that graph's content digest, and that each crosswalk manifest is IDTrack's and of that graph and of the IDTrack that built it. Any mismatch stops it with exit status 2 and a message naming the file and what to do (a crosswalk manifest: `The crosswalk manifest of <organism> that the manifest names cannot be used (...)`, or `... is not of the graph published: ... Publish the graphs again with idtrack-web publish --crosswalks`). `/api/v1/version` then gives per graph its crosswalk files (`crosswalks`: per file its name, pair, `all_ids`, format, rows, bytes, SHA-256 and `download`, the folder of `IDTRACK_WEB_GRAPHS_URL` and its name, `null` without that setting), or `null`. `idtrack-web check-data` does all of this and exits, printing what it verified:

```console
$ IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=/tmp/idtrack-store uv run --no-sync idtrack-web check-data   # the store of section 8
{
  "manifest": {"key": "idtrack/7/manifest.json", "sha256": "d9394315...", "size": 997},
  "graphs": {
    "sus_scrofa": {
      "file": {"key": "idtrack/7/sus_scrofa/c04d953c....npz", "sha256": "c04d953c...", "size": 739479},
      "path": ".../idtrack-store/idtrack/7/sus_scrofa/c04d953c....npz",
      "lineages": {"key": "idtrack/7/sus_scrofa/35de473c....lineages.json", "sha256": "35de473c...", "size": 42745},
      "lineages_path": ".../idtrack-store/idtrack/7/sus_scrofa/35de473c....lineages.json",
      "crosswalks": null,
      "load_seconds": 0.053,
      "releases": [56, 116]
    }
  }
}
```

## 8. Run locally

With the tests' small graph (no real graph needed). The store's folder is yours to choose; `/tmp/idtrack-store` below is an example, and the same folder serves sections 7, 8 and 13:

```console
$ uv run --no-sync idtrack-web publish --graph tests/data/graph_sus_scrofa_cut.npz --directory /tmp/idtrack-store
$ IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=/tmp/idtrack-store IDTRACK_WEB_HOST=127.0.0.1 \
  IDTRACK_WEB_PORT=8000 uv run --no-sync idtrack-web serve
... [INFO] Listening at: http://127.0.0.1:8000
... [INFO] Booting worker with pid: ...
... [INFO] Booting worker with pid: ...
```

In another shell:

```console
$ curl -s http://127.0.0.1:8000/api/v1/health
{"status":"ok","organisms":["sus_scrofa"]}
$ curl -s "http://127.0.0.1:8000/api/v1/organisms/pig/convert?identifier=ENSSSCG00000040076.1&to_release=80"
{"query_id":"ENSSSCG00000040076.1","graph_id":"ENSSSCG00000040076.1","match":"exact",...,"read_at":{"first":116,"last":116},...,"to_release":80,"final_database":"ensembl_gene","candidates":[{"gene":"ENSSSCG00000026013.1",...,"best":true,...},...],"status":"tie","route":"gene_record","change":"split","notes":[{"code":"tie","tone":"warning",...},...],...}
$ curl -s "http://127.0.0.1:8000/api/v1/organisms/pig/convert?identifier=X&to_release=999"
{"error":{"code":"unknown_release","message":"`to_release`=999 is not a release of this graph, which covers the Ensembl releases 56 to 116.","argument":"to_release","allowed":[56,...,116],"details":null,"request_id":"...","retry_after":null,"allowance":null,"progress":null}}
$ curl -s -X POST -H 'Content-Type: application/json' -d '{"identifiers": ["ENSSSCG00000040076.1", "NOT_A_GENE"]}' \
  "http://127.0.0.1:8000/api/v1/organisms/pig/convert/batch?format=tsv" | cut -f1-6
query	read_as	match	read_at	status	gene
ENSSSCG00000040076.1	ENSSSCG00000040076.1	exact	116	converted	ENSSSCG00000040076.1
NOT_A_GENE				not_found	
```

The api's index is `http://127.0.0.1:8000/api/v1`, its rules as text `http://127.0.0.1:8000/llms-full.txt`. `scripts/check_endpoints.py` calls every endpoint of a running server, checks every answer against `api/openapi.json` and its `X-Request-ID` and `Server-Timing`, checks that each column of the release-by-database matrix is that release's final databases, and with `--graph` compares every conversion and the matrix with IDTrack itself. It sends about 2,000 requests, so the server is started for it without the rate limit (it stops at once, with exit status 2, on a server that limits the rate):

```console
$ IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=/tmp/idtrack-store IDTRACK_WEB_HOST=127.0.0.1 IDTRACK_WEB_PORT=8000 \
  IDTRACK_WEB_RATE_PER_MINUTE=0 uv run --no-sync idtrack-web serve
$ uv run --no-sync python ../scripts/check_endpoints.py http://127.0.0.1:8000 sus_scrofa --graph tests/data/graph_sus_scrofa_cut.npz --sample 300
{ ..., "requests": 2090, "compared_with_idtrack": 2581, "floats_compared_bit_for_bit": 6368, "tsv_rows": 305, "copies_answered": 20, ..., "server_timing_ms_median": {...}, "database_matrix": [26, 61], "status_before": {...}, "status_after": {...}, "failures": [] }
```

Besides the answers, it sends 43 wrong requests (wrong types, sizes over the server's limits, unknown organisms, releases, databases, genes and parameters, strings IDTrack refuses) and checks that each is refused with its code, a message and the argument, and it converts strings that IDTrack reads after changing them (Unicode, punctuation, GENCODE's Y copies) and reports how they matched. With `--graph` it also compares the batch's table with IDTrack's `ConversionTable.to_tsv` of the same batch (`tsv_rows`) and the dating of the sample with IDTrack's `date_list`. With the pinned IDTrack and the five real graphs of release 116 in format 7 (a store of links: `idtrack-web publish ... --directory <store> --link`) and `--sample 50`, against one server with two workers holding all five, it gave 489 to 566 requests per organism, 540 to 592 answers compared with IDTrack each (the conversion into every database and the dating among them), and no failure (an answer the server sends again from memory has no search in `Server-Timing`, which names none, and is counted apart). The OpenAPI document's examples are real answers of such a server, recorded by `scripts/record_examples.py <server> idtrack_web_api/examples.json --bounded <second server>` (the second server holds the same graphs with the small bounds the script names, so that a rate limit and a slow body can be met on purpose; the refusals no request makes on purpose are written by the api's own code and say so: `constructed` in the file); run it after a change of IDTrack's answers, then `idtrack-web openapi`. Long answers are trimmed to their first items, and say so (`x-recorded`).

What the server is doing meanwhile: `curl -s http://127.0.0.1:8000/api/v1/status` (README.md, "The server's load"). Under a load of 48 clients converting human identifiers at once for 25 seconds (22,967 conversions, five graphs, three workers, each request on its own connection), its readings agreed with readings taken by hand at the same moment: CPU shares of 0.999, 0.990 and 1.000 core for the three workers (all three busy; 46 connections waiting in the listen queue, `requests.connections_waiting`) against 0.999, 0.999 and 0.989 from `/proc/<pid>/stat` over the next second, and the PSS of a worker equal to `smaps_rollup` read by hand two seconds later and the master's within 3 MB of it (the other workers' readings, up to 5 seconds old, differed by what they had allocated since).

## 9. Sizing

The master loads every graph once and forks the workers, which share its memory page by page until they write to it; answering copies the pages of the graphs a worker reads, so each worker grows with what it answers, and the server renews it after its requests (`IDTRACK_WEB_WORKER_MAX_REQUESTS`), its successor sharing the graphs' pages again (10.7). Measured with three workers serving the five graphs of release 116: the five graphs take 4.49 GB resident in one process; right after the start the server's footprint (PSS summed over its processes) is 5.21 GB; under two hours of load it peaked at 10.18 GB with the defaults (IDTrack's per-node caches of 20,000 entries, `IDTRACK_WEB_GRAPH_CACHE_ENTRIES`; each worker renewed after 150,000 requests), against 10.91 GB and still rising without renewal (10.7). So: a machine of 8 vCPU and 16 GB (the Helmholtz virtual machine, a Hetzner CPX42) for all five organisms with three workers and the defaults; a smaller machine serves fewer organisms (`IDTRACK_WEB_ORGANISMS`) or fewer workers, with the container's bound at about three quarters of its memory (`IDTRACK_WEB_API_MEMORY=6g` in `deploy/.env` for 8 GB) and the renewal set by 10.7's rule on its own measurement (`/api/v1/status`: `memory.pss_bytes`, `memory.limit_bytes`). The twelve organisms IDTrack publishes need about 20 GiB (10.7). Start-up, measured on the five graphs with three workers: 6 s to verify the files, 16 s to load the graphs (human 7.7 s), 1.2 s for the showcases, 9 s to read the lineages and order their families and write their answers once (so that `/lineages` cuts any answer by copying bytes), and 54 s to count each graph's history (human 20.9 s): 85 s before the workers start and 95 s until all three answer, the first fetch from R2 on top; the container's health check allows 300 s.

## 10. Deploy on a Helmholtz virtual machine (Ubuntu 26.04, 8 vCPU, 16 GB)

The first place IDTrack's web app runs: a production virtual machine at Helmholtz (16 GB, 8 vCPU, a 50 GB disk, Ubuntu 26.04 LTS), its security updates automatic with reboots in a weekly window (Thursday night), about 10 GB of disk a month to grow into, no backup, reached from outside by https only. Docker Engine runs the image and Caddy (`deploy/compose.yaml` and the overrides of `deploy/vm/`); the graphs are a folder store on its disk (R2, section 7, works as well). Sections 11 (the Hetzner node) and 12 (without containers) are the alternatives.

Every command names the release it deploys, `v0.2.0`, the version of `api/pyproject.toml`, whose tag holds this section's files (`api/tests/test_deploy.py` checks both). The commands and the files of `deploy/` were rehearsed on Ubuntu 26.04.1 LTS (the cloud image of 2026-11-08, kernel 7.0.0-43) in a virtual machine of this size under KVM, by an administrator with `sudo`, from a clone of the release's tree in place of GitHub's, on the web app's version 0.1.3; an output shown is what that rehearsal printed where it does not depend on the release (the machine's own programs, the host's files of `deploy/vm/`, which this release keeps), and else a run of this release on a node of a shared compute cluster, which says so. What depends on the machine and the release together (the image's size and build time, the times of a start, a publication, a reboot or an update on the machine, the server's footprint the daily check reads) is measured at the deployment of each release and not stated here. What could not be run there is said where it applies and listed in 10.12.

### 10.1 What to ask the machine's administrators

- **A name in DNS** for the site (`<domain>`): an `A` record (and `AAAA` for IPv6) pointing at the machine, or at the institute's reverse proxy in way (c) of 10.5.
- **Inbound**: 443 from the internet, and 80 (Let's Encrypt's validation and the redirect to https); in way (c) of 10.5, only 80 from the proxy. SSH for the administrators.
- **Outbound https** to `download.docker.com` (Docker's packages); `registry-1.docker.io`, `auth.docker.io` and `production.cloudflare.docker.com` (the build's base images and Caddy's image, also each week for their security releases, 10.8); `ghcr.io` (uv's image); `registry.npmjs.org` (the frontend's packages); `github.com` and `codeload.github.com` (this repository and IDTrack), and `release-assets.githubusercontent.com` (the graph files of the release, 10.4); `pypi.org` and `files.pythonhosted.org` (the api's packages); `acme-v02.api.letsencrypt.org` (way (a) of 10.5); and Ubuntu's archive or the institute's mirror. Only to build a graph on the machine (10.4): `ftp.ensembl.org` and `rest.ensembl.org`. Where the build's hosts are closed, build the image on another machine and copy it (10.3); the weekly refresh of 10.8 then cannot run on the machine.
- **An outbound proxy**: whether the machine reaches those hosts only through an HTTP proxy, and its address (10.2).
- **Address ranges**: whether the institute uses `172.16.0.0/12`, `192.168.0.0/16` or `fd30:80::/64`, where Docker places its networks (a host there could no longer be reached, SSH included; then other ranges, 10.3), and whether the machine has IPv6.
- **The way to the certificate**: Let's Encrypt through Caddy, a certificate the institute gives, or the institute's reverse proxy in front (10.5).
- **Updates, reboots, SSH and the firewall**: whether the administrators run them; if they leave them to the service's owner, 10.8 and 10.6 set them up (otherwise `IDTRACK_WEB_UPDATES=institute` in `deploy/.env`).
- **Mail**, for the alert of 10.10: whether the machine may send mail through the institute's relay (then a mail transfer agent such as `msmtp-mta` set up for it, and `IDTRACK_WEB_ALERT_EMAIL` in `deploy/.env`).
- **Watching from outside**: whether the institute monitors its services from outside; if so, a check of `https://<domain>/api/v1/health` every 5 minutes. The daily check of 10.10 runs on the machine, so a machine, Docker or network that is down raises no alert: without the institute's check, one from outside (any uptime service polling that address and mailing the service's owner) is the owner's to set up.

### 10.2 Docker Engine

Docker's repository carries Ubuntu 26.04 ("resolute"; [Docker's instructions](https://docs.docker.com/engine/install/ubuntu/) list it), and its instructions work unchanged.

**Behind an outbound proxy** (10.1), every step of section 10 that leaves the machine is given the proxy, before the first (Ubuntu's `sudo` resets the environment, so a proxy set in the shell reaches no command run with it):

- apt, for these packages and the nightly security updates of 10.8: `Acquire::http::Proxy "<proxy>";` and `Acquire::https::Proxy "<proxy>";` in `/etc/apt/apt.conf.d/95proxy`;
- curl run with `sudo` (the key of Docker's repository below, the graph files of 10.4): `sudo env https_proxy=<proxy> curl ...`;
- git, for the clone of 10.3 and the fetch of 10.11, once git is installed: `sudo git config --system http.proxy <proxy>`;
- Docker's pulls: `"proxies": {"http-proxy": "<proxy>", "https-proxy": "<proxy>"}` in `/etc/docker/daemon.json` after 10.3's `install_host.sh docker`, which keeps it, then `sudo systemctl restart docker`;
- the image's build (10.3) and the weekly refresh (10.8): `HTTPS_PROXY=<proxy>`, `HTTP_PROXY=<proxy>` and `NO_PROXY=localhost` in `/etc/idtrack-web/proxy.env`, which the refresh reads, and the build by hand as `sudo env $(cat /etc/idtrack-web/proxy.env) deploy/build_image.sh 0.2.0 docker`;
- a graph's build (10.4): `-e HTTPS_PROXY=<proxy> -e https_proxy=<proxy>` on its `docker run` (Docker's proxies serve its pulls, not a container's requests);
- Caddy is given no proxy: behind one, Let's Encrypt (way (a) of 10.5) cannot be reached; take way (b) or (c).

```console
$ sudo apt-get update && sudo apt-get install -y ca-certificates curl git
$ sudo install -m 0755 -d /etc/apt/keyrings
$ sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
$ sudo chmod a+r /etc/apt/keyrings/docker.asc
$ sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
$ sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
$ docker --version && docker compose version
Docker version 29.10.1, build c48360f
Docker Compose version v5.8.1
$ systemctl is-enabled docker.service containerd.service
enabled
enabled
```

Docker starts at boot, and with it every container whose restart policy says so (10.8). Its commands need root, so every `docker` command here runs with `sudo` (the `docker` group would give root's power). Where Docker's repository is closed, Ubuntu's packages serve as well: `sudo apt-get install -y docker.io docker-compose-v2` (Docker 29.1.3, Compose 2.40.3; the compose files were checked with Compose 2.40.3 and 5.8.1).

### 10.3 The repository, Docker's settings and the image

```console
$ sudo git clone https://github.com/theislab/idtrack-web.git /opt/idtrack-web
$ cd /opt/idtrack-web && sudo git checkout v0.2.0
$ sudo deploy/vm/install_host.sh docker
/etc/docker/daemon.json: set live-restore, log-driver, log-opts
installed /etc/systemd/journald.conf.d/idtrack-web.conf
installed /etc/docker/daemon.json
install_host: docker installed
$ sudo docker info --format 'live-restore={{.LiveRestoreEnabled}} log-driver={{.LoggingDriver}}'
live-restore=true log-driver=json-file
$ sudo deploy/build_image.sh 0.2.0 docker
...
#25 naming to docker.io/library/idtrack-web:0.2.0 done
$ sudo docker images idtrack-web
IMAGE               ID             DISK USAGE   CONTENT SIZE   EXTRA
idtrack-web:0.2.0   <id>           <size>       <size>
```

`deploy/vm/install_host.sh` installs every file the machine runs outside the containers, in four parts: `docker` here, `site` (10.4), `updates` (10.8), `check` (10.10), all four at each update (10.11); `--check` compares them with the checkout, as the daily check does. `docker` bounds the system journal (10.9) and sets, keeping every other key the machine has, three keys of `/etc/docker/daemon.json`: `live-restore` (measured: `systemctl restart docker` took 1.2 s, no container restarted, 4 health checks in a row failed of one every 0.2 s through Caddy) and a bound on every container's log (five files of 20 MB). The build's time and the image's size are measured at the deployment (`sudo docker images idtrack-web`; the disk they take, 10.9); its context holds no secret (`.dockerignore`), and the api's stage copies the api alone. Where the build's hosts are closed (10.1), build elsewhere and copy: `docker save idtrack-web:0.2.0 | gzip | ssh <machine> 'gunzip | sudo docker load'`.

- **Other address ranges** (10.1): `"default-address-pools": [{"base": "<range>/16", "size": 24}]` in `/etc/docker/daemon.json`, then `sudo systemctl restart docker`; the compose network's in `deploy/.env` (`IDTRACK_WEB_SUBNET`, `IDTRACK_WEB_SUBNET6`). Rehearsed with a pool of `10.213.0.0/16` set before `install_host.sh`: it was kept, and Docker's bridge took `10.213.0.0/24`.
- **Behind an outbound proxy** (10.1): Docker's pulls, the build and the refresh are given it as 10.2 says.

### 10.4 The graphs and the configuration

The graphs are published into a folder store on the machine, from the graph files of IDTrack's release that the api pins (section 3): the assets of IDTrack's release `v0.2.0` on GitHub, the addresses IDTrack's catalogue gives them (`idtrack fetch`), each checked against `deploy/graphs.sha256`, the sums of the files this release serves in its own tag, so that a file is checked against the release checked out and not against a list fetched beside it (the daily check compares the files the server runs with it too, 10.10). The same release carries each organism's crosswalk manifest and one archive of the crosswalk tables it lists (section 7; the five organisms' tables also singly, the Build tab's downloads), fetched beside the graphs and unpacked there:

```console
$ sudo install -d -m 755 /srv/idtrack-web/store /srv/idtrack-web/incoming && cd /srv/idtrack-web/incoming
$ u=https://github.com/theislab/idtrack/releases/download/v0.2.0
$ for f in $(awk '{print $2}' /opt/idtrack-web/deploy/graphs.sha256); do sudo curl -fsSLO "$u/$f"; done
$ sha256sum -c /opt/idtrack-web/deploy/graphs.sha256
graph_homo_sapiens_assembly38_min48_max116.npz: OK
...
graph_sus_scrofa_assembly111_min56_max116.npz: OK
$ for o in $(awk '{print $2}' /opt/idtrack-web/deploy/graphs.sha256 | sed -E 's/^graph_(.+)_assembly.*/\1/'); do sudo curl -fsSLO "$u/crosswalk_${o}_manifest.json"; sudo curl -fsSLO "$u/crosswalk_${o}.tar.gz"; done
$ for a in crosswalk_*.tar.gz; do sudo tar -xzf "$a"; done
$ sudo docker run --rm --user 0:0 -v /srv/idtrack-web/incoming:/incoming:ro -v /srv/idtrack-web/store:/srv/store \
    idtrack-web:0.2.0 publish --directory /srv/store --crosswalks /incoming $(printf -- '--graph /incoming/%s ' graph_*.npz)
{
  "target": "folder /srv/store",
  "done": {
    "idtrack/7/homo_sapiens/9caa0292304ba0d0af0a7ab54f6632d9e6be545bcdc15aa78aef31d9ff8b4395.npz": "copied",
    "idtrack/7/homo_sapiens/22709b329201ba3901bdf1b6518613cd575ec41529d832e45d26ac9702a13587.lineages.json": "written",
    "idtrack/7/homo_sapiens/fa9f78f3f17a72a61b9161deba677bf7f8ef42ab32e9cbf06673f4647f0e06f8.crosswalks.json": "written",
    ...
$ sudo du -sh /srv/idtrack-web/store
497M	/srv/idtrack-web/store
```

Each graph is loaded and checked by IDTrack, and the lineages of its gene ids are written beside it; each graph's crosswalk manifest is checked against the graph and against every table it lists, unpacked from its archive (600 tables for the five: a table missing, or of other bytes, stops the publication before anything is stored), and stored beside the graph (section 7); the files themselves stay where the release publishes them, the folder `IDTRACK_WEB_GRAPHS_URL` names. The output above is of this release's api and IDTrack publishing the release's files on a node of a shared compute cluster (83 s for the five, their crosswalk files checked); the time on the machine is measured at the deployment. The store is written readable by every user, as the server (uid 10001) reads it; publishing as the image's own user cannot read files of mode 600 (`PermissionError`). `incoming/` may be emptied once published: the store holds each graph whole, and publishing again reads it there (10.11). Where GitHub's assets cannot be reached (10.1), fetch the files on another machine and copy them into `incoming/`; the same check holds. For R2: section 7, and `IDTRACK_WEB_SOURCE=s3`.

Two files hold the configuration, on the machine only (`.gitignore` keeps them out of git) and readable by root only:

```console
$ cd /opt/idtrack-web/deploy
$ sudo install -m 600 vm/idtrack-web.env.example idtrack-web.env   # the server's settings on this machine (section 6)
$ sudo install -m 600 compose.env.example .env                     # the compose files' settings
$ sudo nano .env              # IDTRACK_WEB_DOMAIN=<domain>; COMPOSE_FILE for the way to the certificate (10.5)
$ sudo grep -vE '^#|^$' idtrack-web.env .env
idtrack-web.env:IDTRACK_WEB_SOURCE=directory
idtrack-web.env:IDTRACK_WEB_DIRECTORY=/srv/store
idtrack-web.env:IDTRACK_WEB_WORKERS=3
idtrack-web.env:IDTRACK_WEB_GRAPH_CACHE_ENTRIES=20000
idtrack-web.env:IDTRACK_WEB_WORKER_MAX_REQUESTS=150000
idtrack-web.env:IDTRACK_WEB_GRAPHS_URL=https://github.com/theislab/idtrack/releases/download/v0.2.0/
idtrack-web.env:IDTRACK_WEB_ANALYTICS_ID=G-FYKLWNJBVK
.env:IDTRACK_WEB_IMAGE=idtrack-web:0.2.0
.env:IDTRACK_WEB_DOMAIN=<domain>
.env:IDTRACK_WEB_STORE=/srv/idtrack-web/store
.env:COMPOSE_FILE=compose.yaml:vm/compose.vm.yaml:vm/compose.institute-cert.yaml
.env:IDTRACK_WEB_TLS_DIR=/etc/idtrack-web/tls
```

`deploy/vm/idtrack-web.env.example` is this machine's: the store mounted at `/srv/store`, three workers and the bound of their caches (10.7), the address of the graph files and crosswalk files of IDTrack's release (the Build tab's downloads) and the analytics id; every other setting keeps its default (`deploy/idtrack-web.env.example` lists them, section 6 explains them). Compose reads `deploy/.env` by itself (the image, the domain, the store, and in `COMPOSE_FILE` the overrides of `deploy/vm/`), so every command is the same short one, run from `deploy/`. `compose.yaml` bounds the api at 12 GiB (`IDTRACK_WEB_API_MEMORY` of `.env`) and Caddy at 1 GiB (10.7), and `vm/compose.vm.yaml` gives Caddy the maintenance page; each way to the certificate (10.5) tells the api which it is (`https_route` of `/api/v1/version`, which the privacy page reads). Without IPv6, add `:vm/compose.ipv4-only.yaml` to `COMPOSE_FILE`.

Then the maintenance page, its links to IDTrack's documentation at `IDTRACK_WEB_DOCS_URL` of `idtrack-web.env` (run it again when that setting changes):

```console
$ cd /opt/idtrack-web && sudo deploy/vm/install_host.sh site
/var/lib/idtrack-web/maintenance/maintenance.html: 2 links to https://idtrack.readthedocs.io/en/stable/
install_host: site installed
```

**Building a graph instead of downloading it.** Where the release's files cannot be had at all, the image's IDTrack builds each graph from Ensembl's public files over https (`ftp.ensembl.org`, `rest.ensembl.org`); the checkout of 10.3 is needed either way. A built graph is the release's graph (its content digest) in a file of its own bytes (the file records the build's date), so the daily check names it as a file the release does not hold until the release's file replaces it (10.10). What one build of IDTrack 0.2.0 takes from Ensembl's tables already on disk, measured on a node of a shared compute cluster on two cores (IDTrack's documentation, "Performance"):

| Graph | Time | Peak memory | Ensembl's tables on disk |
| --- | --- | --- | --- |
| Human | 3 h 26 min | 17.1 GB | 9.8 GB |
| Mouse | 1 h 35 min | 11.5 GB | 3.3 GB |
| Pig | 31 min | 3.7 GB | 1.2 GB |
| Rhesus macaque | 29 min | 3.5 GB | 1.3 GB |
| Crab-eating macaque | 12 min | 1.9 GB | 0.42 GB |

The download of the tables comes on top, at the speed of the machine's network (measured at the deployment). The human graph's build needs more memory than this machine has: build it on a machine of at least 20 GB (`pip install idtrack==0.2.0`, then `idtrack build homo_sapiens 116 --repository <folder>`) and copy the file into `incoming/`. The others are built one at a time, the container bounded at 13 GB (the mouse build's peak and room to spare), and never beside the api: 16 GB hold the api's 12 GiB or a build, not both, so a running api is stopped first (`sudo docker compose stop api` in `deploy/`; the maintenance page meanwhile) and started again once the graphs are published (`sudo docker compose up -d`). The tables (at most 3.3 GB at once, the mouse's) are removed once the graph is moved; a later build fetches them again:

```console
$ sudo install -d -m 755 /srv/idtrack-web/build
$ sudo docker run --rm --user 0:0 --memory 13g --memory-swap 13g -e IDTRACK_ENSEMBL_ACCESS=https \
    -v /srv/idtrack-web/build:/build --entrypoint idtrack idtrack-web:0.2.0 build macaca_fascicularis 116 --repository /build
$ sudo mv /srv/idtrack-web/build/graph_*.npz /srv/idtrack-web/incoming/      # then publish as above
$ sudo rm -r /srv/idtrack-web/build
```

### 10.5 The certificate: three ways

The site is reached by https only: http is redirected (`308`), and every answer carries `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Choose the way with the institute (10.1); its compose file tells the api which it is, so that the privacy page says who holds the certificate and, in way (c), names the proxy as a recipient of visitors' addresses:

**(a) Let's Encrypt, through Caddy**: `COMPOSE_FILE=compose.yaml:vm/compose.vm.yaml`, the default. Caddy obtains the certificate at its first start and renews it; it needs the domain pointing at the machine, port 80 (or 443) open from the internet and outbound https to `acme-v02.api.letsencrypt.org`. Not rehearsed (no public name).

**(b) A certificate given by the institute**: `COMPOSE_FILE=compose.yaml:vm/compose.vm.yaml:vm/compose.institute-cert.yaml` and `IDTRACK_WEB_TLS_DIR=/etc/idtrack-web/tls` in `.env`. Caddy (`deploy/vm/Caddyfile.institute-cert`) reads the certificate and its chain from `cert.pem` and the key from `key.pem`; inbound 443, and 80 for the redirect:

```console
$ sudo install -d -m 700 -o 10002 -g 10002 /etc/idtrack-web/tls          # Caddy's user (10.6) alone reads them
$ sudo install -m 600 -o 10002 -g 10002 <certificate and chain>.pem /etc/idtrack-web/tls/cert.pem
$ sudo install -m 600 -o 10002 -g 10002 <key>.pem /etc/idtrack-web/tls/key.pem
```

Rehearsed this way (10.6 to 10.10 ran so), with a certificate for `idtrack.example.org` from a test authority: the chain verified, HSTS sent, `http://` redirected. Caddy reads the files at start: after a renewal, install both again and `sudo docker compose restart caddy` (the daily check warns 14 days before the end).

**(c) Behind the institute's reverse proxy**: `COMPOSE_FILE=compose.yaml:vm/compose.vm.yaml:vm/compose.behind-proxy.yaml` and `IDTRACK_WEB_TRUSTED_PROXIES=<address> [<address> ...]` in `.env`. The proxy holds the certificate and passes requests on plain http to port 80, the only port Caddy then publishes. Caddy (`deploy/vm/Caddyfile.behind-proxy`) answers the proxy's addresses alone (any other `403`), reads the client from `X-Forwarded-For` right to left (what a client wrote there itself is not believed) and passes the api that address alone, so each client has its own allowances. The proxy must send `X-Forwarded-For` and keep the HSTS header. Rehearsed with the machine's host as the proxy: port 80 from the machine itself `403`, 443 closed; 45 searches of 45 distinct identifiers from one client, 32 answered and 13 `429`, another client answered at once; a client writing another's address at the left of `X-Forwarded-For` limited as itself; Caddy's access log naming each by its own address.

All three Caddy files keep a visit alike: the access log and every message naming a client (a request's error, a download broken off, a failed handshake) go to files in Caddy's volume (`/data/logs`), none older than seven days, as the privacy page says; Caddy's own output names no client. While the api cannot answer, Caddy answers a page with the maintenance page and a program (`/api/...`, `/llms.txt`) with the api's own `503 server_busy` and `Retry-After: 60`, readable by any page; no answer names Caddy.

### 10.6 Start

```console
$ cd /opt/idtrack-web/deploy
$ sudo docker compose up -d
...
 Container idtrack-web-caddy-volumes-1 Exited
 Container idtrack-web-api-1 Healthy
 Container idtrack-web-caddy-1 Started
$ sudo docker compose ps --format 'table {{.Service}}\t{{.Status}}'
SERVICE   STATUS
api       Up 2 minutes (healthy)
caddy     Up Less than a second
$ curl -s https://<domain>/api/v1/health
{"status":"ok","organisms":["homo_sapiens","macaca_fascicularis","macaca_mulatta","mus_musculus","sus_scrofa"]}
$ curl -sI http://<domain>/ | head -n 1
HTTP/1.1 308 Permanent Redirect
```

`up -d` returns once the api is healthy (Caddy waits for it), after the api's start (section 9: 95 s for the five graphs with three workers on a node of a shared compute cluster; the time on the machine, with the first fetch of Caddy's image, is measured at the deployment); the container's check, every 5 s until the api is ready (`start_interval`), sees it within 5 s. Neither container runs as root (the api as `idtrack-web`, uid 10001; Caddy, what the internet talks to, as uid 10002, whose volumes the one-off `caddy-volumes` gives it before each start), and both run with a read-only root file system, no new privileges and no capability (`deploy/compose.yaml`).

Where the domain has an `AAAA` record, check that an IPv6 visitor reaches the api as itself (the compose network holds IPv6, so Caddy sees the visitor's own address, and its allowances are those of its `/64`). From a machine with IPv6:

```console
$ curl -6 -s https://<domain>/api/v1/health                                  # on the visitor's machine
$ sudo docker compose exec caddy tail -n 1 /data/logs/access.log             # on the server: the visitor's IPv6 address as remote_ip
```

If the line names `172.30.80.1` (the network's gateway), IPv6 reaches Caddy through Docker's proxy and every IPv6 visitor shares one client's allowances: remove the `AAAA` record until it does not (Docker Engine 27 or later, with its default `ip6tables`). Not rehearsed (no IPv6 route).

**The machine's firewall and SSH**, where they are the service owner's (10.1). `ufw` does not bound the containers' published ports: Docker forwards them by rules of its own, before `ufw`'s. In way (c), port 80 is closed to all but the proxy by the institute's firewall, or on the machine in Docker's chain for such rules, kept across Docker's restarts by a drop-in (for a proxy that comes over IPv4; `<proxy>` an address or a network):

```console
$ sudo install -d /etc/systemd/system/docker.service.d
$ sudo tee /etc/systemd/system/docker.service.d/idtrack-web-proxy-only.conf <<'EOF'
[Service]
ExecStartPost=/bin/sh -c "iptables -C DOCKER-USER -p tcp -m conntrack --ctorigdstport 80 --ctdir ORIGINAL ! -s <proxy> -j DROP 2>/dev/null || iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 80 --ctdir ORIGINAL ! -s <proxy> -j DROP"
ExecStartPost=/bin/sh -c "ip6tables -C DOCKER-USER -p tcp -m conntrack --ctorigdstport 80 --ctdir ORIGINAL -j DROP 2>/dev/null || ip6tables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 80 --ctdir ORIGINAL -j DROP"
EOF
$ sudo systemctl daemon-reload && sudo systemctl restart docker && sudo iptables -S DOCKER-USER
-N DOCKER-USER
-A DOCKER-USER ! -s <proxy>/32 -p tcp -m conntrack --ctorigdstport 80 --ctdir ORIGINAL -j DROP
```

Rehearsed: with another address in place of the proxy's, the proxy's requests went unanswered; with its own, answered; the rule stayed single over two restarts of Docker. SSH by keys only and without root (Ubuntu's cloud image already refuses passwords):

```console
$ printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' | sudo tee /etc/ssh/sshd_config.d/10-idtrack-web.conf
$ sudo sshd -t && sudo systemctl try-reload-or-restart ssh
$ sudo sshd -T | grep -E '^(passwordauthentication|kbdinteractiveauthentication|permitrootlogin) '
permitrootlogin no
passwordauthentication no
kbdinteractiveauthentication no
```

### 10.7 Sizing on this machine

**Why the server renews its workers.** The master loads every graph once and forks the workers, which share its pages until they write to one; answering writes to the pages of the graph objects a worker reads (Python keeps each object's count of references in the object), so each worker copies, page by page, the parts of the graphs its answers touch. IDTrack's per-node caches of each graph are bounded (`IDTRACK_WEB_GRAPH_CACHE_ENTRIES`): measured in one process without a fork, what the answers leave beside the five graphs (4.49 GB resident) levels off at 0.90 GB after 125,000 conversions and 0.93 GB after 400,000 with 20,000 entries, the default (1.14 and 1.19 GB with 50,000). The copies have no such bound short of a whole copy of the graphs in every worker. For three workers on the five graphs that bound is the master's 5.19 GB (every graph page) and, for each worker, its own copy and its caches (0.93 GB, the answers it keeps 0.07 GB, the join reports it keeps 0.03 GB): 5.19 + 3 × (5.19 + 1.03) = 23.9 GB (24.7 GB with every worker's sending buffer full), twice the container's 12 GiB. So the server renews each worker after its requests (`IDTRACK_WEB_WORKER_MAX_REQUESTS`): the worker answers what it holds and stops, and the master forks a fresh one, which shares the graphs' pages again.

**Measured**: the five graphs of release 116, three workers, caches of 20,000 entries, two hours of `scripts/measure_load.py` (below) on a node of a shared compute cluster, against the API's own address: 46 clients converting one identifier at a time, each drawn from its graph's whole id set (every id, name and synonym the graph holds; human 3.5 million), with its paths, to release 100, and 2 clients sending batches of 300. The server's footprint (PSS summed over its processes, `/api/v1/status`), in GB, every ten minutes:

| Workers renewed after | 0 | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90 | 100 | 110 | 120 min | Peak |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| never (`0`) | 5.21 | 9.75 | 10.01 | 10.13 | 10.21 | 10.32 | 10.43 | 10.50 | 10.57 | 10.65 | 10.74 | 10.82 | 10.91 | 10.91, still rising |
| 150,000 requests (the default) | 5.24 | 9.78 | 9.94 | 10.09 | 8.60 | 9.88 | 10.06 | 10.12 | 9.49 | 9.69 | 9.89 | 10.00 | 8.71 | 10.18 |
| 300,000 requests | 6.11 | 9.78 | 10.01 | 10.12 | 10.20 | 10.32 | 10.10 | 9.88 | 10.09 | 10.27 | 10.38 | 10.50 | 8.91 | 10.54 |

Never renewed, the footprint rose 8.6 MB a minute to the end: at that pace it reaches "memory high" (90 % of the bound, 11.6 GB) after about 3 h 20 min of this load and the bound after about 5 h 50 min. Renewed, it falls back at each round of renewals and climbs again: after 150,000 requests the rounds fell at about 40, 80 and 120 minutes (to 8.60, 9.49 and 8.71 GB), and no climb between them passed 10.2 GB.

**The default and its rule.** A worker is renewed after the requests at which the footprint never renewed stands one fresh worker's warm-up below "memory high", so that a fresh worker's climb cannot take the server past it. A fresh worker adds 1.15 GB over its first 52,000 requests (5.21 to 9.75 GB for three in the first 10 minutes), so the line is 11.6 − 1.15 = 10.45 GB; the footprint never renewed reaches it at about 63 minutes, about 330,000 requests per worker. The server adds to each worker's count up to a tenth of it, drawn at random, so that the workers are not renewed at once: 300,000 keeps the last of them at or under 330,000. Measured, 300,000 still went past the line: after the first round of renewals (at 57 to 62 minutes) the footprint climbed again from 9.9 GB and reached 10.54 GB at 113 minutes, just before the second round. At 150,000 it peaked at 10.18 GB, under the line throughout, with eight renewals and no worker stopped by the kernel: the default is 150,000. On another machine, with other organisms or workers, measure the footprint never renewed (`IDTRACK_WEB_WORKER_MAX_REQUESTS=0`), take the requests the rule gives for its own bound, and measure two hours at them, halving them until the peak stays under the line.

**What a renewal costs.** No request was lost at a renewal: the worker stops after answering what it holds, and the master forks its successor 4 to 6 s later. A fresh worker answers more slowly for its first two minutes, its caches empty: its conversions' median was 202 to 294 ms in its first two minutes against 182 to 230 ms for the same worker later (one p95 reached 782 ms in a first 30 s). The answers `503 server_busy` came in bursts behind batches, not at the renewals.

**This load and a public instance's.** The load sent conversions without pause, 259 a second (about 22 million a day) beside a batch of 300 every 0.43 s, from clients that never wait between requests. A public instance answers people and their scripts, who wait between requests and stop: far less. At this load each worker answered about 86 conversions a second and reached 150,000 requests in about half an hour, hence the renewals every half hour; at one request a second in all, each worker is renewed about every five days.

**Three workers**: under this load each held 2.5 to 2.8 GB of its own; a fourth would take the footprint past "memory high".

**Past the memory**, the kernel acts inside the api's container only: `deploy/compose.yaml` bounds it at 12 GiB (`IDTRACK_WEB_API_MEMORY`; swap included: 12.9 GB, about three quarters of the machine), so a server that needs more has a process of its own stopped, never the system, Docker or Caddy. Rehearsed on the test graph with two workers under a bound of 377 MB: at 94 % of it the kernel stopped a worker, the master forked its successor 73 ms later, the health check answered all 156 of its probes, and one request was lost (the one the stopped worker held). `/api/v1/status` counts the workers stopped so (`workers_exited`, `last_worker_exit_at`) apart from those renewed after their requests (`workers_recycled`); the daily check alarms on the first alone (10.10). Were the master itself stopped, Docker would start the container again (`restart: unless-stopped`; not rehearsed: 10.12).

**What the load monitor shows here** (web/DESIGN.md, "The load monitor"): memory against this bound, the peak of 79 % (10.18 GB), which reads ok; "memory high" from 90 % (11.6 GB). CPU against the workers' capacity, a core for each worker (a search holds the interpreter's lock), and against the machine's cores (the panel shows both). Busy from 70 % of the workers searching (here, all three); saturated while any search or connection waits for a worker.

**Twelve organisms.** The package publishes the graphs of twelve organisms (`/api/v1/version`, its catalogue); this machine serves five (`IDTRACK_WEB_ORGANISMS`). Twelve need about 20 GiB: three workers with caches of 50,000 entries, never renewed, reached 19.2 GB in an hour of this load (16.1 GB with 10,000 entries).

**Throughput by number of workers** is measured on the deployed machine itself, through Caddy, at each deployment of a release (10.11), by these steps (`/var/lib/idtrack-web/sizing/` keeps what they write):

1. The id lists, once per release of graphs, by the image's own IDTrack, one graph at a time:

   ```console
   $ sudo docker run --rm --user 0:0 --entrypoint /opt/venv/bin/python \
       -v /srv/idtrack-web/store:/srv/store:ro -v /opt/idtrack-web/scripts:/scripts:ro -v /var/lib/idtrack-web/sizing:/out \
       idtrack-web:<version> /scripts/sizing_ids.py /srv/store idtrack/7/manifest.json /out/ids
   ```

2. For each number of workers, 2, 3 and 4: in `deploy/idtrack-web.env` set `IDTRACK_WEB_WORKERS=<n>` and `IDTRACK_WEB_RATE_PER_MINUTE=0` (the rate limit would refuse a client of this load after its first 30 requests), start it with `cd /opt/idtrack-web/deploy && sudo docker compose up -d --wait --wait-timeout 400`, then load it for three minutes:

   ```console
   $ python3 /opt/idtrack-web/scripts/measure_load.py https://<domain> /var/lib/idtrack-web/sizing/ids --minutes 3 \
       --out /var/lib/idtrack-web/sizing/<version>_workers_<n>.json
   ```

3. Set both settings back (`IDTRACK_WEB_WORKERS=3`, the rate limit's line removed) and `sudo docker compose up -d --wait --wait-timeout 400`.

Each file holds the conversions a second, their p50 / p95 / p99, the batches' p50 / p95, every status counted, and the server's footprint after the start, at its peak and every 2 s. The figures of this version are entered here, a row for each number of workers, when it is deployed.

### 10.8 Reboots, updates and the images' refresh

The service comes back by itself after every reboot: Docker starts at boot, and both containers restart `unless-stopped` (an administrator's `docker compose stop` or `down`). After a reboot SSH answers first and the site once the api has loaded the graphs, Caddy answering `503` (the maintenance page) meanwhile; the time is measured at the deployment (rehearsed: the machine booted in 9.7 s, and SSH answered after 14.7 s).

Security updates in the night, the weekly window for the reboot they may need, and the weekly refresh of the two images (with `IDTRACK_WEB_UPDATES=institute` in `deploy/.env`, the refresh alone):

```console
$ cd /opt/idtrack-web && sudo deploy/vm/install_host.sh updates
installed /etc/apt/apt.conf.d/52idtrack-web-unattended-upgrades
installed /etc/systemd/system/apt-daily-upgrade.timer.d/idtrack-web.conf
installed /etc/systemd/system/reboot-if-required.service
...
install_host: updates installed
$ systemctl list-timers --no-pager apt-daily-upgrade.timer reboot-if-required.timer idtrack-web-refresh.timer | head -n 4
NEXT                            LEFT LAST PASSED UNIT                      ACTIVATES
Sun 2026-11-29 03:31:10 UTC 5h 15min -         - apt-daily-upgrade.timer   apt-daily-upgrade.service
Thu 2026-12-03 01:00:13 UTC   4 days -         - idtrack-web-refresh.timer idtrack-web-refresh.service
Thu 2026-12-03 02:20:22 UTC   4 days -         - reboot-if-required.timer  reboot-if-required.service
$ sudo unattended-upgrade --dry-run --debug 2>&1 | grep 'Allowed origins'
Allowed origins are: o=Ubuntu,a=resolute, o=Ubuntu,a=resolute-security, o=UbuntuESMApps,a=resolute-apps-security, o=UbuntuESM,a=resolute-infra-security, origin=Docker,label=Docker CE,a=resolute
$ sudo unattended-upgrade -v | tail -n 1       # once now: the pending updates, and a run for the daily check to find
All upgrades installed
$ sudo systemctl start idtrack-web-refresh.service    # once now, likewise
```

Ubuntu's `unattended-upgrades` installs Ubuntu's security updates and, with `52idtrack-web-unattended-upgrades`, Docker's; it never reboots. Its timer runs at 06:00 UTC, 08:00 in Berlin's summer; `apt-daily-upgrade.conf` moves it to 04:30 to 05:00 Berlin time all year, after the Thursday refresh and reboot window, before the daily check. An update that needs a reboot writes `/run/reboot-required`, and `reboot-if-required.timer` reboots on Thursday between 03:00 and 03:30 Berlin time if and only if that file is there. Rehearsed: `sudo unattended-upgrade -v` installed the 42 packages then pending in 117 s, a new kernel and the C library among them; the window's service rebooted into the new kernel (7.0.0-44); with no reboot pending it does nothing.

What faces the internet is in the two images, which the machine's updates do not reach: Caddy (with Go and its TLS) and the api's base (Debian 13 and Python 3.14, with OpenSSL and the C library). `deploy/vm/refresh_images.sh`, on Thursday night between 02:00 and 02:30 Berlin time, pulls Caddy's newest 2.11 release, builds the api's image again from the checked-out release on the newest base (`--pull`), and recreates only a container whose image changed (when nothing changed: 3 to 4 s, nothing recreated; when the api's changed, the maintenance page for the api's start, within the window). It first tags the images the containers run as `idtrack-web:<version>-previous` and `caddy:2.11-previous`; if the new ones are not healthy within 400 s, it starts those again and fails, which raises the alert of 10.10. Rehearsed with an api image whose command exits 1: the previous images ran healthy again (the maintenance page meanwhile, until Caddy's next check of the api), and the alert named it; so did the way back by hand (10.12). It refuses to build when the checkout is not the release `deploy/.env` runs. The packages of the api's environment are those of the release's lock file: their fixes come with a new version (10.11).

### 10.9 Disk

The 50 GB disk is far from full, and every part that grows is bounded, so the 10 GB the machine allows each month are not used: once every bound is reached (in a few weeks), the service grows no further. Rehearsed: the fresh system used 2.3 GB of 48 GB. The images and Docker's build cache depend on the release and are measured at the deployment (`sudo docker system df`).

| What | Measured | Bound |
| --- | --- | --- |
| The system, Docker Engine and its packages | 2.7 GB (0.4 GB of it Ubuntu's downloaded packages, `/var/cache/apt`) | Ubuntu's packages cleaned weekly (`AutocleanInterval`), old kernels removed (`Remove-Unused-Kernel-Packages`) |
| The graph store, `/srv/idtrack-web/store` | 520 MB for the five graphs of release 116, their lineages files and crosswalk manifests (section 7; the files of 10.4 published on a node of a compute cluster) | A release of graphs adds about 0.52 GB (nothing is ever replaced); `sudo python3 deploy/prune_store.py /srv/idtrack-web/store` lists what the two newest releases do not name (a release is its set of graph files, so publishing it again is not a new one), `--delete` removes it: about 1.04 GB |
| The images | the api's and Caddy's, measured at the deployment (`sudo docker images`) | Each with the one it replaced at the last refresh (`-previous`, the way back); an update removes the version before's (10.11): four images, six while an update runs |
| Docker's build cache | measured at the deployment, after the first build (`sudo docker system df`) | What the builds of the last ten days used (`docker builder prune -f --filter until=240h`, after each update and each refresh): the cache of two builds |
| Caddy's access and error logs | 2.1 KB per request (one line per request, its headers included) | A file a day in Caddy's volume (`/data/logs`), rolled at 100 MB, six earlier files kept, compressed with gzip: a line is deleted at most seven days after it was written, as the site's privacy page says; at most 0.7 GB for each of the two logs |
| The containers' logs | 200 bytes per request in the api's log (without the client's address); Caddy's own messages | Five files of 20 MB per container (`deploy/compose.yaml`, `logging`; and for every container, `deploy/vm/docker-daemon.json`): 200 MB in all, about 500,000 requests of the api's log |
| The system journal | 16 MB | 1 GB, at least 5 GB left free, 3 months (`deploy/vm/journald.conf`, installed in 10.3); 4 GB without it |
| Caddy's certificates and state | 72 KB | |
| A graph's build, `/srv/idtrack-web/build` (10.4, only where the release's files cannot be had) | Ensembl's tables while it runs: at most 3.3 GB (the mouse's; the human graph is built on a larger machine) | Removed once its graph is moved: 0 after |

The worst case, every bound reached at once: the system 2.7 GB, the store of two releases 1.04 GB, Caddy's logs 1.4 GB, the containers' logs 0.2 GB, the journal 1 GB: about 6.3 GB of the 48 GB, and the images and the build cache of two builds beside them (measured at the deployment); a graph's build adds at most 3.3 GB while it runs (10.4).

**No backup: what lives only on this machine.** All of it can be made again from this section, but for:

- `deploy/.env` and `deploy/idtrack-web.env` (10.4; with R2, the server's read token: keep it in the owner's password store);
- the certificate and its key in way (b), `/etc/idtrack-web/tls/` (keep the key where the owner keeps secrets, or ask for a new certificate);
- Caddy's volume `caddy-data`: in way (a) the Let's Encrypt account and certificates (obtained again at a new machine's first start, within Let's Encrypt's five certificates for one name a week), and the logs of the last seven days, kept nowhere else by design;
- the graph store: made again from the release's graph files (10.4).

### 10.10 The daily check and its alert

`deploy/vm/check.sh` reads the service, its workers and memory, the disk, the updates, the images' refresh, the host's files, the certificate, Caddy's logs and `security.txt`, and ends with `check: ok`, or with each problem and exit status 1: the api not healthy; a worker ended in the last 24 hours (only the memory bound or a crash ends one: `workers_exited`, `last_worker_exit_at` of `/api/v1/status`); the server at 90 % of its memory bound (10.7's two hours of load peaked at 79 %); a graph file the server runs that `deploy/graphs.sha256` does not name (10.4); a stop by the kernel at a memory bound in the last 24 hours, across a reboot; the disk 80 % full; a timer or Docker not enabled; no completed run of the security updates for three days; a reboot pending for more than eight days; a host file that is not the checkout's (`install_host.sh --check`); a container on an older image than its tag names; images not refreshed for 30 days; a certificate within 14 days of its end; a log file of Caddy older than seven days, or a line of Caddy's own log naming a client; a `security.txt` not served or expiring within 30 days (each build writes one a year ahead: a site not updated for eleven months needs a new version, 10.11). `idtrack-web-check.timer` runs it at 08:00 Berlin time; when it or the weekly refresh fails, `idtrack-web-alert@.service` (`deploy/vm/alert.sh`) writes the problems to the journal at priority `err`, to a notice every administrator sees at login until a check passes, and to `IDTRACK_WEB_ALERT_EMAIL` of `deploy/.env` where the machine can send mail (10.1).

```console
$ cd /opt/idtrack-web && sudo deploy/vm/install_host.sh check
$ sudo /opt/idtrack-web/deploy/vm/check.sh
== machine: 7.0.0-43-generic, up since 2026-11-28 22:09:19
...
== workers and memory
workers: 3 of 3 alive; 0 killed since the server started (the last: -); 0 replaced after their requests
memory: the server's footprint <n> MiB of its bound 12288 MiB (<share>)
the kernel's stops for want of memory in the last 24 h: 0
...
== updates and reboots
unattended-upgrades, the last run that completed: 2026-11-28 22:18:25,173 INFO All upgrades installed
...
a reboot is pending for 0 days, for: libc6 linux-image-7.0.0-44-generic linux-base
the host's files are those of this checkout (docker site updates check)
== images
...
the images last refreshed: 2026-11-28T22:18:31Z (0 days ago)
== certificate
idtrack.example.org: valid until Feb 26 12:07:12 2027 GMT (89 days)
== logs and the site's own files
...
check: ok
```

Rehearsed: with the api stopped, the check's service failed and raised its alert, in the journal and at the next login:

```console
$ sudo journalctl -p err -t idtrack-web -n 1 -o short-iso
2026-11-28T22:19:01+00:00 idtrack-vm idtrack-web[19426]: idtrack-web on idtrack-vm: idtrack-web-check.service failed at 2026-11-28 22:19 UTC: check: the api is not healthy: 'not running' (docker compose logs api)
                                                         check: /api/v1/status could not be read
                                                         check: /.well-known/security.txt is not served
$ cat /etc/motd.d/90-idtrack-web
*** idtrack-web on idtrack-vm: idtrack-web-check.service failed at 2026-11-28 22:19 UTC ***
check: the api is not healthy: 'not running' (docker compose logs api)
...
```

With the api started again, the check passed and the notice was gone. So were the new problems: a stop for want of memory in the kernel's log before a reboot was reported after it; with `/run/reboot-required` nine days old, no completed run of the updates (then one 8 days old), `apt-daily-upgrade.timer` disabled and a timer edited by hand, the check named all four (`check: a reboot has been pending for 9 days ...`), and passed once they were undone and `install_host.sh` run. Caddy's own log holds no line naming a client (after downloads broken off, a batch whose client went away and plain http to the https port, the errors file held them, each with the client's address); every compose combination passes `docker compose config`, the three Caddy files `caddy validate`, and the units `systemd-analyze verify`.

### 10.11 Updating

- **A new version of the web app** (a release tag), every step every time; first compare `deploy/vm/idtrack-web.env.example`, `deploy/idtrack-web.env.example` and `deploy/compose.env.example` with the machine's files for new settings (the release's changes name them):

  ```console
  $ cd /opt/idtrack-web && sudo git fetch --tags && sudo git checkout v<version>
  $ sudo deploy/build_image.sh <version> docker
  $ sudo sed -i 's/^IDTRACK_WEB_IMAGE=.*/IDTRACK_WEB_IMAGE=idtrack-web:<version>/' deploy/.env
  $ sudo deploy/vm/install_host.sh                 # every host file as the release has it
  $ sudo docker run --rm --user 0:0 -v /srv/idtrack-web/store:/srv/store idtrack-web:<version> publish --directory /srv/store \
      $(python3 -c "import json; print(' '.join('--graph /srv/store/' + g['file']['key'] for g in json.load(open('/srv/idtrack-web/store/idtrack/7/manifest.json'))['graphs']))")
  $ cd deploy && sudo docker compose up -d --wait --wait-timeout 400
  $ sudo docker images --format '{{.Repository}}:{{.Tag}}' --filter 'reference=idtrack-web:<old version>*' | xargs -r sudo docker image rm
  $ sudo docker builder prune -f --filter until=240h
  ```

  The store is published again from the graph files it holds, so that their lineages files and manifest are what the new version reads (a graph published with crosswalk files keeps them only where `--crosswalks` is given again, with the release's crosswalk files fetched into `incoming/` as in 10.4: the store holds their manifest but not the files, which publishing checks again) (a server started on files it does not read refuses them, 10.12; rehearsed: the graphs kept and their manifest written anew); a version that reads another graph format publishes its own graphs instead (10.4). The api restarts: the maintenance page for the api's start. The weekly refresh builds the release checked out, so the checkout and `IDTRACK_WEB_IMAGE` change together.
- **A new release of graphs** comes with a new version of the web app, whose `deploy/graphs.sha256` names its files and whose `api/idtrack_web_api/showcase_data/` holds each graph's showcase searched on it (section 3; without it a graph serves an empty showcase): update as above, with its files fetched, checked and published into the store as in 10.4 in place of publishing the store again; once the server runs it, `deploy/prune_store.py` (10.9) frees what the two newest releases do not name, and the throughput by number of workers is measured on the machine and entered in 10.7 (its steps).
- **A release's date**: it comes with IDTrack (section 3, "A release IDTrack's table does not date"), so with a new version of the web app that pins it, deployed as above; no graph is built or published for it.
- **A setting**: edit `idtrack-web.env` or `.env`, then `sudo docker compose up -d` (it recreates what changed); after `IDTRACK_WEB_DOCS_URL`, `sudo deploy/vm/install_host.sh site` first.

### 10.12 Troubleshooting, and what was not rehearsed

| What you see | Why, and what to do |
| --- | --- |
| `permission denied while trying to connect to the docker API at unix:///var/run/docker.sock` | Docker's commands need root: `sudo` |
| `required variable IDTRACK_WEB_DOMAIN is missing a value` | `deploy/.env` is missing, or compose ran outside `deploy/`: `cd /opt/idtrack-web/deploy`, then `sudo docker compose ...` |
| `... is not a graph this IDTrack reads: ... PermissionError` when publishing | The publication ran as the image's user: `--user 0:0` (10.4) |
| `sudo docker compose ps` shows the api `Restarting (2)`; its log: `The manifest idtrack/7/manifest.json in the folder /srv/store is of layout 1, which names no lineages file of each graph; this server reads layout 2. Publish the graphs again ...` | The store was published by a version before lineages files: publish it again with the running version's image (10.11), then `sudo docker compose restart api` |
| The api's log: `The lineages file of <organism> that the manifest names cannot be used (...)` | The lineages file is missing or damaged: publish the store again (10.11) |
| `sudo docker compose ps` shows the api `Restarting (2)`; its log: `idtrack/7/<organism>/<sha256>.lineages.json is a lineages file of layout 1; this server reads layout 2, whose values mean something else; publish the graphs again (idtrack-web publish).` | The store was published by an earlier version, whose lineages files mean something else: publish it again with the running version's image (10.11), then `sudo docker compose restart api` |
| Caddy answers `502`, its log says `cannot assign requested address` | Caddy ran out of local ports for its connections to the api (one per request, each held 60 s by TCP afterwards; measured at 560 requests a second without the remedy): `deploy/compose.yaml` sets `net.ipv4.tcp_tw_reuse` and a wider port range in Caddy's container, and `deploy/systemd/60-idtrack-web.conf` on a machine without containers (section 12) |
| Caddy answers `503` (its maintenance page) for the api's start (section 9) after a start, an update, a refresh that changed the api's image, or a reboot | The api is loading the graphs (section 9); `sudo docker compose ps` shows `health: starting` |
| A notice at login, `*** idtrack-web on <machine>: idtrack-web-check.service failed at ... ***`, with the problems | The daily check found them (10.10); `sudo journalctl -u idtrack-web-check` gives the whole check; the notice goes once `sudo /opt/idtrack-web/deploy/vm/check.sh` passes |
| `refresh: deploy/.env runs 'idtrack-web:<version>', but /opt/idtrack-web has '...' checked out` | The checkout and `IDTRACK_WEB_IMAGE` disagree: finish the update (10.11) |
| The alert: `refresh: the new images did not start, and the site runs on the previous ones again` | A new base or Caddy release gave an image that was not healthy; the previous images run again (10.8). What the new one said: `sudo journalctl -u idtrack-web-refresh`; next week's refresh tries again |
| The site stays on the maintenance page after a refresh | Go back by hand: `sudo docker tag idtrack-web:<version>-previous idtrack-web:<version> && sudo docker tag caddy:2.11-previous docker.io/library/caddy:2.11 && cd /opt/idtrack-web/deploy && sudo docker compose up -d` (without `-previous` images: build the release again, 10.3) |
| `check: unattended-upgrades last completed a run <n> days ago` | The updates stopped: read `/var/log/unattended-upgrades/unattended-upgrades.log` (a held package, a lock, a source), then `sudo unattended-upgrade -v` |
| `check: a reboot has been pending for <n> days` | The Thursday window did not reboot: `sudo journalctl -u reboot-if-required`; reboot in a quiet hour |
| `check: <file> is not deploy/vm/<file> of this checkout` | A host file changed by hand, or an update without `install_host.sh`: `sudo /opt/idtrack-web/deploy/vm/install_host.sh` |
| `compose up`: `bind source path does not exist: /var/lib/idtrack-web/maintenance` | `sudo deploy/vm/install_host.sh site` (10.4) |
| Hosts of the institute unreachable once Docker runs | Docker's ranges are in use there: other ranges (10.1, 10.3) |
| What a visitor did, from their address and time | Caddy's access log, seven days kept: `sudo docker compose exec caddy sh -c 'cat /data/logs/access.log; zcat /data/logs/access-*.gz'`; the api's line of the same request has its id (`X-Request-ID` in the access line's answer headers); a request Caddy could not finish (the client broke off, the api failed), in `errors.log` beside it |
| Let's Encrypt fails (`sudo docker compose logs caddy`: `challenge failed`, a timeout) | The domain does not point at the machine, or 80 and 443 are closed from outside (10.1) |
| `Forbidden: this server answers the institute's proxy only.` (`403`) | Way (c): the request did not come from an address of `IDTRACK_WEB_TRUSTED_PROXIES` |
| Every client limited as one (`429 rate_limited`) behind the institute's proxy | The proxy's address is missing from `IDTRACK_WEB_TRUSTED_PROXIES`, or the proxy sends no `X-Forwarded-For` |
| Every IPv6 visitor logged as `172.30.80.1`, and limited as one | IPv6 reaches Caddy through Docker's proxy rather than the network's own IPv6 (10.6): a Docker Engine before 27, or `ip6tables` turned off in `/etc/docker/daemon.json`; until fixed, publish no `AAAA` record |
| `sudo journalctl -k`: `Memory cgroup out of memory: Killed process ... (idtrack-web)` | The server reached its 12 GiB: workers renewed after fewer requests (`IDTRACK_WEB_WORKER_MAX_REQUESTS`, by the rule of 10.7), fewer workers or fewer organisms (`IDTRACK_WEB_ORGANISMS`) |

Not rehearsed: the institute's DNS, firewall and reverse proxy themselves (way (c) was run with the machine's host as the proxy), an outbound proxy (10.2), a graph's build under its memory bound (10.4), the master's own stop at the memory's bound and Docker's start of the container again (a worker's stop and its successor were rehearsed, 10.7), the daily check's comparison of the graph files with `deploy/graphs.sha256` (tested with a stand-in for Docker, `api/tests/test_deploy.py`), a range of the institute's network in use by Docker, a kernel without IPv6 (the IPv4 network was run on a machine with IPv6), a certificate from Let's Encrypt (no public name), visitors over IPv6 (10.6: how to check it on the machine), the alert's mail (no mail transfer agent), and a refresh in which Caddy's or the base's publisher had released a new image. Everything else ran on such a machine from Ubuntu's own image.

## 11. Deploy on the Hetzner node

1. **The node**: Ubuntu 24.04 LTS, Docker Engine with the compose plugin (`https://docs.docker.com/engine/install/ubuntu/`); firewall open on 22, 80 and 443 only; a DNS `A` (and `AAAA`) record of the domain pointing at the node.
2. **The image**, built where the repository is (or in CI) and copied to the node, or built on the node:

   ```console
   $ git checkout v0.2.0 && deploy/build_image.sh 0.2.0 docker          # or podman
   ...
   Successfully tagged localhost/idtrack-web:0.2.0          (podman's words; Docker prints `naming to ...idtrack-web:0.2.0`)
   ```
   The image (its size measured at the deployment, 10.3) holds the api and its environment and the built frontend (section 14.8); no graph and no credential. Its default command is `idtrack-web serve`, as user `idtrack-web` (uid 10001), with a health check on `/api/v1/health`.
3. **Configuration** on the node, never in git: `cp deploy/idtrack-web.env.example deploy/idtrack-web.env`, fill in the R2 read token (or `IDTRACK_WEB_SOURCE=directory` with the store mounted from `IDTRACK_WEB_STORE`); `cp deploy/compose.env.example deploy/.env`, set `IDTRACK_WEB_IMAGE`, `IDTRACK_WEB_DOMAIN` and `COMPOSE_FILE=compose.yaml` (the overrides of `deploy/vm/` are the virtual machine's); `chmod 600 deploy/idtrack-web.env deploy/.env`. Docker's settings of section 10.3 (`deploy/vm/docker-daemon.json`) suit the node as well, and so do the bounds of `compose.yaml` (the api at 12 GiB, its caches at 20,000 entries and its workers renewed after 150,000 requests: 10.7; a node of another size: `IDTRACK_WEB_API_MEMORY` in `deploy/.env`, about three quarters of its memory).
4. **Start**:

   ```console
   $ cd deploy && sudo docker compose up -d          # compose reads deploy/.env
   $ sudo docker compose ps                         # api: healthy (after the graphs are loaded), caddy: running
   $ curl -s https://<domain>/api/v1/health
   {"status":"ok","organisms":["homo_sapiens","macaca_fascicularis","macaca_mulatta","mus_musculus","sus_scrofa"]}
   $ curl -s https://<domain>/api/v1/version          # IDTrack's version and commit, every graph's SHA-256 and digest
   ```
   Caddy obtains the TLS certificate from Let's Encrypt on first start (ports 80 and 443 must reach the node) and renews it; it compresses what the api did not, adds HSTS, gives a client 10 s to send a request's head and 30 s for its body, reads a body whole (at most 2 MB) before it passes the request on (so a slow upload holds Caddy's buffer, never an api worker), refuses a head over 64 KB, and passes the client's address and scheme to the api, which trusts them from Caddy's network only; every other header (the Content-Security-Policy and the other security headers, CORS, caching) is the api's. The api closes each connection after its answer, so that every request is routed afresh (README.md, "How it runs"): Caddy opens one connection to the api per request, while a browser keeps its own connection to Caddy (HTTP/2) as with any site. Caddy's health check (`health_uri`, every 30 s, 10 s to answer, the api marked down after 3 failures in a row) and the container's (4 s to answer) are answered at once by whichever worker takes them, even while every worker is in a search (README.md, "How it runs", says what the tests hold). A client that stops reading an answer stops Caddy reading it from the api, whose own deadlines then close the connection (README.md, "How a search is served"). The api container runs read-only, without capabilities, with the graph cache on a named volume.
5. **A new release of graphs**: publish it (section 7), then `sudo docker compose restart api` in `deploy/`; the server fetches what is new, verifies, loads, and becomes healthy again (Caddy holds requests to a server that is not healthy). **A new version of the api**: build and tag the image, set `IDTRACK_WEB_IMAGE` in `deploy/.env`, `sudo docker compose up -d`, then `sudo docker image prune -f && sudo docker builder prune -f` (section 10.9).

Verified on 2026-11-24 with IDTrack 0.1.0 (a record of that day, not repeated for each release), the image built with rootless podman 5.8 on a machine without subordinate user ids (`PODMAN_OPTIONS="--cgroup-manager cgroupfs --root <local disk> --runroot <local disk> --storage-driver overlay --storage-opt overlay.ignore_chown_errors=true" BUILD_OPTIONS="--build-arg SINGLE_ID_BUILDER=true" deploy/build_image.sh <version> podman`; run there with `--user 0:0`) and run read-only without capabilities: a folder store of all five graphs (`scripts/check_endpoints.py`, no failure; the end-to-end tests with `E2E_DATA=pig` in Chromium and Firefox, 156 passed and 12 skipped each); an S3-compatible store (moto in R2's place, credentials as files: fetched, verified, loaded, and on a restart verified from its cache without fetching); and Caddy 2.11.9 in front (HTTPS with HSTS, `308` for `http://`, a body over 2 MB refused by Caddy and one over 1 MiB by the api). Compose itself ran on the virtual machine of section 10. On the node, after step 4: `sudo docker compose ps` (api healthy), `curl -sI https://<domain>/` (HTTP/2 200 with `strict-transport-security`), and `scripts/check_endpoints.py https://<domain> sus_scrofa` from a machine with the api's environment (with `IDTRACK_WEB_RATE_PER_MINUTE=0` set on the node for the check, then removed).

## 12. Deploy without containers

The server under systemd and Caddy from its own package, on Ubuntu 26.04 (rehearsed as written on a fresh machine of section 10's size, as an administrator with `sudo`, as section 10 says):

```console
$ sudo apt-get update && sudo apt-get install -y git curl ca-certificates xz-utils gnupg debian-keyring debian-archive-keyring apt-transport-https
$ sudo useradd --system --home-dir /opt/idtrack-web --shell /usr/sbin/nologin idtrack-web
$ sudo install -d -m 755 /opt/idtrack-web /srv/idtrack-web/store
$ curl -LsSf https://astral.sh/uv/0.11.28/install.sh | sudo env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh
$ sudo git clone https://github.com/theislab/idtrack-web.git /opt/idtrack-web/src && cd /opt/idtrack-web/src && sudo git checkout v0.2.0
$ cd /opt/idtrack-web/src/api && sudo env UV_PROJECT_ENVIRONMENT=/opt/idtrack-web/venv UV_PYTHON_INSTALL_DIR=/opt/idtrack-web/python \
    uv sync --locked --no-dev --no-editable
$ /opt/idtrack-web/venv/bin/python -c "import sys, idtrack, idtrack_web_api; print(sys.version.split()[0], idtrack.__version__, idtrack_web_api.__version__)"
3.14.<n> 0.2.0 0.2.0                  (Ubuntu's Python 3.14, then the versions of IDTrack and of the api: the release's)
```

uv takes the Python 3.14 of Ubuntu 26.04 (`/usr/bin/python3.14`, which every user can run); `UV_PYTHON_INSTALL_DIR` keeps a Python uv would download in `/opt`, where the service can read it, and not in root's home. The frontend is built once with Node 24.22.3 (section 14.1; Ubuntu's own Node is 22) and copied to the folder the unit serves:

```console
$ curl -fsSL https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz | sudo tar -xJ -C /opt/idtrack-web
$ cd /opt/idtrack-web/src/web && sudo env PATH=/opt/idtrack-web/node-v24.22.3-linux-x64/bin:/usr/bin:/bin sh -c 'npm ci --no-audit --no-fund && npm run build'
$ sudo cp -r dist /opt/idtrack-web/web
```

The graphs (section 7, or as in 10.4 with the environment's own command): `sudo /opt/idtrack-web/venv/bin/idtrack-web publish --directory /srv/idtrack-web/store --graph <graph.npz> ...`. The configuration, the service and Caddy:

```console
$ sudo install -d -m 750 /etc/idtrack-web
$ sudo install -m 600 /opt/idtrack-web/src/deploy/idtrack-web.env.example /etc/idtrack-web/idtrack-web.env
$ sudo nano /etc/idtrack-web/idtrack-web.env    # IDTRACK_WEB_SOURCE=directory, IDTRACK_WEB_DIRECTORY=/srv/idtrack-web/store, IDTRACK_WEB_PUBLIC_URL=https://<domain>, IDTRACK_WEB_HTTPS_ROUTE=lets_encrypt; the S3 lines commented out
$ sudo install -m 644 /opt/idtrack-web/src/deploy/systemd/journald@idtrack-web.conf /etc/systemd/
$ sudo install -m 644 /opt/idtrack-web/src/deploy/systemd/idtrack-web.service /etc/systemd/system/
$ sudo systemctl daemon-reload && sudo systemctl enable --now idtrack-web
$ curl -LsSf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
$ curl -LsSf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | sudo tee /etc/apt/sources.list.d/caddy-stable.list
$ sudo apt-get update && sudo apt-get install -y caddy && caddy version
v2.11.9 h1:bhZtcRKQOq0fuLvEgCdPYvUxXyGn9kzjG4lh2332DTE=
$ sudo install -D -m 644 /opt/idtrack-web/src/deploy/systemd/caddy-idtrack-web.conf /etc/systemd/system/caddy.service.d/idtrack-web.conf
$ sudo sed -i 's/<domain>/<the domain>/' /etc/systemd/system/caddy.service.d/idtrack-web.conf
$ sudo install -m 644 /opt/idtrack-web/src/deploy/Caddyfile /etc/caddy/
$ sudo /opt/idtrack-web/src/deploy/maintenance_page.sh /etc/idtrack-web/idtrack-web.env /etc/caddy/maintenance.html
$ sudo install -m 644 /opt/idtrack-web/src/deploy/systemd/60-idtrack-web.conf /etc/sysctl.d/ && sudo sysctl --system
$ sudo systemctl daemon-reload && sudo systemctl restart caddy
$ curl -s https://<domain>/api/v1/health
{"status":"ok","organisms":["homo_sapiens","macaca_fascicularis","macaca_mulatta","mus_musculus","sus_scrofa"]}
```

Caddy comes from Caddy's own repository: Ubuntu 26.04's package (Caddy 2.6.2) refuses `deploy/Caddyfile` (`unrecognized subdirective request_buffers`). The kernel settings of `60-idtrack-web.conf` are those the compose file gives Caddy's container (local ports reused after a closed connection, a wider range of them): without them Caddy answers `502` past about 470 requests a second, since the api closes every connection. The drop-in `caddy-idtrack-web.conf` gives Caddy the domain, the api's address on this machine (`IDTRACK_WEB_UPSTREAM=127.0.0.1:8000`, in place of the compose service `api`) and the folder of its access and error logs (`IDTRACK_WEB_LOG_DIR=/var/log/caddy`, which Caddy's package makes; seven days kept, as in a container); the Caddy files of section 10.5 serve the same way (for (b), with the certificate's paths in their `tls` line). The unit runs the server as `idtrack-web` with a read-only system and a writable cache folder only, the built frontend from `/opt/idtrack-web/web` (`IDTRACK_WEB_STATIC_DIR`), and restarts it after any exit (`Restart=always`); both services are enabled at boot. The service answers once the api has started (section 9; the time on the machine is measured at the deployment). Rehearsed there: a worker stopped with `SIGKILL` (as the kernel stops one for want of memory) was replaced by the server while the service stayed up (`OOMPolicy=continue`), and the server itself stopped so was started again by systemd. The unit bounds the server's memory as `deploy/compose.yaml` bounds the container's (10.7): 12 GiB, no swap (`MemoryMax=12G`, `MemorySwapMax=0`), so the kernel stops a worker, never the machine's other processes; on a machine of another size, `sudo systemctl set-property idtrack-web MemoryMax=<about three quarters of its memory>` (applied at once, kept across reboots). The api's log goes to a journal of its own, five files of 20 MB at most as in a container (`journald@idtrack-web.conf`; `sudo journalctl --namespace=idtrack-web -u idtrack-web`; rehearsed: 20,000 lines in a second all kept, none in the system journal). The security updates, the reboot window and the system journal's bounds of section 10 apply (their files of `deploy/vm/`, installed where `install_host.sh` lists them); the images' refresh and the daily check of section 10 read the containers and do not apply: read `systemctl status idtrack-web caddy` instead, and update Caddy, whose repository the unattended upgrades do not name, by hand (`sudo apt-get update && sudo apt-get install --only-upgrade caddy`).

## 13. Troubleshooting

| What you see | Why, and what to do |
| --- | --- |
| `idtrack-web: IDTRACK_WEB_SOURCE=None; set it to one of directory, s3.` (exit 2) | The configuration is missing; section 6 |
| `idtrack-web: Unknown variables (a misspelling?): IDTRACK_WEB_WORKER. Known: ...` | A misspelt variable |
| `idtrack-web: idtrack/7/manifest.json cannot be read from the bucket ...: NoSuchKey (...)` | Nothing published for this graph format; publish (section 7), or set `IDTRACK_WEB_MANIFEST_KEY` |
| `idtrack-web: idtrack/7/<organism>/<sha>.npz: the SHA-256 of <path> is ...; the manifest says ...` | A damaged file: in a folder store, copy it again; in a bucket, the object was replaced behind the publisher's back: publish again |
| `idtrack-web: The manifest ... lists graphs of format version 6; this IDTrack reads format version 7.` | Graphs built by another IDTrack; publish graphs built by this one |
| `... is not the graph the manifest names: {...}` | The manifest and the file disagree (organism, snapshot, digest): publish again |
| `The manifest ... is of layout 1, which names no lineages file of each graph; this server reads layout 2. ...` | A store published before lineages files: publish the graphs again (section 7) |
| `The lineages file of <organism> that the manifest names cannot be used (...)` | The lineages file is missing or damaged: publish the graphs again (section 7) |
| `uv sync --locked` fails: `The lockfile ... needs to be updated` | `pyproject.toml` changed without `uv lock` (section 3) |
| A test fails in `test_openapi.py`: `api/openapi.json is not what the app generates` | Regenerate it (section 5), and the frontend's types from it |
| Answers `429 rate_limited` from one address for every user | The proxy's address is not in `IDTRACK_WEB_FORWARDED_ALLOW_IPS`, so every request counts as the proxy's; the message says which allowance was used up (searching requests, other requests, or seconds of search) |
| `503 request_budget_exceeded` | The request's search needed more than `IDTRACK_WEB_REQUEST_SECONDS`, counted from when its search began (the wait for a worker is bounded apart, `server_busy`): under load, more workers; for one large batch, fewer identifiers per request |
| `503 server_busy` | Every worker was in a search and `IDTRACK_WEB_QUEUE_MAX` times the workers searches already waited for one, the search would wait (or waited) longer for a worker than `IDTRACK_WEB_QUEUE_SECONDS`, a worker held `IDTRACK_WEB_SENDING_MAX_BYTES` of answers its clients had not taken, or the server is stopping; more workers, or fewer clients that read slowly |
| `429 rate_limited` with `allowance` `concurrent_searches` | The client already had `IDTRACK_WEB_RATE_CONCURRENT_SEARCHES` searching requests in progress; send the next when one has been answered |

## 14. The frontend

The frontend (`web/`) is a TypeScript and React application built with Vite: its own components (no UI kit), the drawings in SVG and canvas (of d3 only `d3-scale`). It talks to the api only at `/api/v1` of its own origin and shares nothing with the api but `api/openapi.json`, from which its types are generated. Its visual direction and the path view: [web/DESIGN.md](web/DESIGN.md).

| Path | What |
| --- | --- |
| `web/src/` | The application: `api/` (the client, the generated types `schema.ts` and the shapes of the answers `shapes.ts`), `lib/` (the path view's model, layout and reading, the words for the api's codes, numbers as the api writes them), `components/`, `pages/`, `styles/` (the design tokens and the page's styles) |
| `web/tests/` | Unit tests (Vitest), with `fixtures/`: real answers of the api recorded from the graphs (14.7) |
| `web/e2e/` | End-to-end tests (Playwright, headless Chromium), with `data/<graph>.json`: the identifiers each flow uses on a graph |
| `web/scripts/` | The generators of the files the build ships and their checks (`generate-types.ts`, `limitations.ts`, `idtrack-docs.ts`, `benchmarks.ts`, `licences.ts`, `icons.ts`, `maintenance.ts`; 14.3, 14.4), the build's steps (`prerender.ts`, `site-files.ts`, `compress.ts`) and its size report (`build-size.ts`), the checks (`check.ts`, `names.ts`, `unused-classes.ts`; 14.4), and `fixtures/` (the scripts that record the fixtures, 14.7) |
| `web/package.json`, `web/package-lock.json` | The packages, exact versions; install only with `npm ci` |

### 14.1 The Node toolchain

The version is Node.js 24.22.3 (LTS), with the npm it ships (11.19.1): `web/.nvmrc`, `web/environment.yml` (for mamba or conda), `engines` in `web/package.json` and the image's `NODE_IMAGE` name it. Install it in one of these ways, never with a system package of another version; the first needs nothing but `curl` and `tar` (Linux on x86-64; other systems: the matching file of `https://nodejs.org/dist/v24.22.3/`):

```console
$ curl -fsSL https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz | tar -xJ -C <folder> && export PATH=<folder>/node-v24.22.3-linux-x64/bin:$PATH   # the official archive
$ mamba env create -p <env folder> -f web/environment.yml && export PATH=<env folder>/bin:$PATH   # with mamba or conda (conda-forge)
$ cd web && nvm install      # with nvm already installed (https://github.com/nvm-sh/nvm): it reads web/.nvmrc
$ node --version && npm --version
v24.22.3
11.19.1
```

Network: HTTPS to `registry.npmjs.org` (packages) and, for the end-to-end tests, to Playwright's download host (Chromium).

Notes on the tools' versions (every version is exact in `web/package-lock.json`):

- **ESLint stays at 9** (9.39.5), which npm marks as no longer supported: the accessibility lint, `eslint-plugin-jsx-a11y` 6.10.2, accepts no ESLint after 9, and the page's accessibility rules matter more than the newer ESLint. It is a development tool only; move to ESLint 10 when that plugin accepts it.
- **TypeScript stays at 5.9**: `openapi-typescript` (which generates the api's types) and `typescript-eslint` accept no TypeScript 6 or 7 yet.
- **`npm audit`** finds no advisory in the lock's packages, the development tools included (`npm audit`: found 0 vulnerabilities); an advisory found later in a development tool (Vite, Vitest, ESLint) reaches nothing of the built page (`npm audit --omit=dev`), and a release moves the lock past it where a fixed version exists.

### 14.2 Install

```console
$ cd web
$ npm ci
npm warn deprecated eslint@9.39.5: This version is no longer supported. ...
added ... packages, and audited ... packages in ...
...
$ npm audit
found 0 vulnerabilities
```

From an empty npm cache this took 1.5 minutes. `npm ci` installs exactly `package-lock.json` and fails if it disagrees with `package.json`. One warning is known and accepted (14.1): the deprecation notice of ESLint 9. A package is added with `npm install --save-exact <package>@<version>` and the lock file committed with it; the versions of this lock were chosen at least two weeks old (`npm install --before=<date>`).

### 14.3 The api's types and IDTrack's limitations

`web/src/api/schema.ts` (the types), `web/src/api/shapes.ts` (the shape of every answer: its fields and their JSON types) and `web/src/api/timing.ts` (what each metric of `Server-Timing` measures) are generated from `api/openapi.json` and never edited. The client checks every JSON answer against its endpoint's shape before a page reads it (`web/src/api/shape.ts`), so that an answer of another form is stated as "an answer the page cannot read", never a page that breaks; enumerations are not part of a shape, so a code the document does not list yet is shown as itself.

```console
$ npm run types:check            # CI runs it: the three files must be what the document gives
src/api/schema.ts matches api/openapi.json
src/api/shapes.ts matches api/openapi.json
src/api/timing.ts matches api/openapi.json
$ npm run types                  # after a change of api/openapi.json (section 3, 5), then commit them
wrote src/api/schema.ts from api/openapi.json
wrote src/api/shapes.ts from api/openapi.json
wrote src/api/timing.ts from api/openapi.json
```

A change of IDTrack's results changes the document, then the types and the shapes; `npm run typecheck` shows every place the frontend must follow, and the fixtures are recorded again (14.7): every recorded answer must have its endpoint's shape (`web/tests/shell.test.tsx`).

The answer's evidence cites the known limitations of IDTrack in IDTrack's own words: `web/src/generated/limitations.json`, generated from the section "Limitations" of IDTrack's `docs/limitations.rst` at the documentation commit, the same commit as `web/src/generated/idtrack_docs.json` (the Method page's text): the commit of `api/uv.lock`, or a later commit of IDTrack whose changes since it touch only `docs/` and `README.rst`, which the generator checks and otherwise refuses. One item per limitation, the section's subsections: the lead sentence that opens it, which IDTrack writes in bold, its title and anchor, with a link to the section at that commit. The file is never edited; a unit test fails while it names another code commit than `api/uv.lock` or another documentation commit than `idtrack_docs.json`:

```console
$ npm run limitations:check      # CI runs it: the file must be what IDTrack's page at the pinned commit gives
src/generated/limitations.json matches idtrack f37b9dd5efa0 (33 items)
$ npm run limitations            # after a change of the idtrack commit (section 3), then commit the file
$ npm run limitations -- --from <checkout of idtrack> [--docs-commit <sha>]   # the same from a local checkout, offline
```

The same holds for what the pages quote from IDTrack's documentation (the citation, the data sources, what each database name holds, the assembly changes Ensembl maps, the mapping score, the version events, the limitations, the answers that change with each version (`docs/changes.rst`), the comparison with other tools (`docs/comparison.rst`), what each count of a build is, what a build of each graph costs, what a crosswalk is for (`docs/crosswalks.rst`), the budget of a search and the largest search measured in each organism): `web/src/generated/idtrack_docs.json`, made by `npm run idtrack-docs` (or `-- --from <checkout>`), checked by `npm run idtrack-docs:check` in CI. It is read at the pinned commit or at a later commit of IDTrack whose changes since it are documentation only (`-- --docs-commit <sha>`; the generator verifies that the changes touch only `docs/` and `README.rst`, and keeps the commit until the pin changes), so that the pages quote the documentation IDTrack has written since the release for the same code. The benchmarks' rates on the Method page are `web/src/generated/benchmarks.json`, made from `idtrack-reproducibility`'s published results at one commit (`npm run benchmarks -- --commit <sha>`, or `-- --from <checkout>` for a local clone at its HEAD) and checked by `npm run benchmarks:check` in CI against the files of the commit it names; make it again when that repository publishes new results.

The generators of the limitations and of the documentation's quotations read the page from `raw.githubusercontent.com` at the pinned commit (or the file given), and stop on a limitation that does not open with a lead sentence in bold, so the file holds one item per limitation of the page. A unit test fails while the file names another commit than `api/uv.lock`.

### 14.4 Checks and tests

Every check of the frontend, in one run: `npm run check` runs them in order, each whatever the ones before found, prints each one's own report, then a table (the check, its result, what it counted, how long it took), and ends with exit status 1 when any failed (`npm run check -- --only eslint,knip` runs the checks named). `scripts/check.sh` at the repository's root runs the api's checks (section 5) and then this one, with one table of both. CI runs the same checks, each a step of its own (`npm run check -- --only <name>` in `.github/workflows/web.yml`; `web/tests/workflow.test.ts` fails while a check has no step there).

```console
$ npm run check
...
The frontend's checks (web/):
check              result  count                                  time
-----------------  ------  -------------------------------------  ----
types              pass    current                                ...
limitations        pass    current                                ...
idtrack-docs       pass    current                                ...
benchmarks         pass    current                                ...
licences           pass    current                                ...
icons              pass    current                                ...
maintenance        pass    current                                ...
prettier           pass    0 files                                ...
eslint             pass    0 errors, ... warnings of ... allowed  ...
names              pass    0 bare names                           ...
stylelint          pass    0 problems                             ...
typecheck          pass    0 errors                               ...
unused classes     pass    0 classes                              ...
knip               pass    0 findings                             ...
knip (production)  pass    0 findings                             ...
unit tests         pass    ... passed                             ...

Every check passed.
```

(The counts and times are the tree's and the machine's: the table states them on each run, so they are not quoted here.)

| Check | What it holds the code to |
| --- | --- |
| `types`, `limitations`, `idtrack-docs`, `benchmarks` | The generated files (`src/api/schema.ts`, `src/api/shapes.ts`, `src/api/timing.ts`, `src/generated/*.json`) are what their sources give (section 14.3); the last three read IDTrack's documentation and the benchmarks' results from GitHub. |
| `licences` | `src/generated/licences.json` and `public/licences/` are the packages of the production bundle and their licence texts: `scripts/licences.ts` builds the site in memory with Vite and lists every package of `node_modules` whose code or fonts the bundle holds, with its version, its licence as it declares it and its licence text as it ships it (the licences page shows them; `npm run licences` writes them after a change of the dependencies). |
| `maintenance` | `deploy/maintenance.html` holds the site's faces (the latin files of Inter and Source Serif 4, written into its one style, since nothing can be fetched while the api is down) and the three Caddy files allow that style by its hash: `npm run maintenance` writes both after a change of the page or of the faces. |
| `icons` | The icons and the card in `public/` (`favicon.svg` and `favicon.ico`, the mark's optical size for a tab, the ICO in 16, 32 and 48 px; `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `social-card.png`) are what `scripts/icons.ts` renders from the mark (`src/components/logoPaths.ts`), Inter (the name, as the masthead sets it) and Source Serif 4: `scripts/icons.lock.json` records the digest of those sources and of each file, so the check needs no browser; `npm run icons` renders them again with Playwright's Chromium after a change of the mark. |
| `prettier` | One format for every file (`.prettierrc.json`). |
| `names` (`scripts/names.ts`) | The name is IDTrack in every text a person reads, `idtrack` only as code: the pages' words (every JSX text of `src/` and the attributes read or heard: `title`, `alt`, `aria-label`, `aria-description`, `placeholder`, outside `<code>`, `<pre>`, `<kbd>`, `<samp>` and `Mono`) and every Markdown file of the repository (outside code spans and blocks, link targets, addresses, tags and quotations); code is also the name joined to a path, an address, a package, a command or a header (`idtrack-web`, `idtrack.API`). The texts the api serves are held to the same rule by `api/tests/test_names.py`. |
| `eslint` (`eslint.config.js`) | typescript-eslint's `strictTypeChecked` and `stylisticTypeChecked` with the type checker; a `switch` over a union names every member (`switch-exhaustiveness-check`); React's rules of hooks and of a pure render (`eslint-plugin-react-hooks`, with the React Compiler's checks) and of JSX (`@eslint-react`'s strict set: keys, props declared and not read, context values made anew each render, default props made anew each render, leaked conditional rendering); accessibility (`jsx-a11y`, strict); imports (`import-x`: no cycle, no module importing itself, no module imported twice); no text set as HTML (`innerHTML`, `insertAdjacentHTML`, `document.write`); a directive that turns a rule off names the rule and says why on its line (`-- reason`), and one that turns off nothing is an error. Every rule is an error, but two guards of size, which are warnings: a function of cyclomatic complexity over 30, or of more than 300 lines. Their number is bounded: the check fails past `ESLINT_MAX_WARNINGS` of `web/scripts/check.ts`, the count the code has, so a new one fails while the old ones are split (the bound is lowered as they are, never raised). Each rule turned off says why in the config. |
| `stylelint` (`stylelint.config.js`) | `stylelint-config-standard` (unknown properties and invalid values, duplicate selectors and properties, empty blocks, deprecated properties, shorthands), with BEM-like class names and the code's own conventions; each rule changed says why in the config. |
| `typecheck` | TypeScript, `strict` with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, unused locals and parameters, no unreachable code or unused labels (`tsconfig.base.json`), for the app (`tsconfig.app.json`), the tests, end-to-end tests and configs (`tsconfig.node.json`, the JavaScript configs with `checkJs`) and the scripts (`tsconfig.scripts.json`). The scripts are TypeScript that Node runs as it is (type stripping: `node scripts/<name>.ts`, `erasableSyntaxOnly`), so the functions the unit tests import from them have one source and no declaration file to keep beside it. |
| `unused classes` (`scripts/unused-classes.ts`) | No class a stylesheet of `src/` styles that no code of the app names (a class built from a variable is named by its template). |
| `knip` (`knip.json`) | No file, export, type or dependency that nothing uses. |
| `knip (production)` | The same for the site's code alone (`knip --production`): a file or an export that no page, script or build runs is stale even where a test calls it. |
| `unit tests` | Vitest (below). |

```console
$ npm run build                  # into web/dist
✓ built in ...
$ npm run size
   ...
   ... KiB   ... KiB gzip  all files (..., source maps left out)
   ... KiB   ... KiB gzip  loaded by every page before its own scripts (... files: the page, the files it names, the Latin faces of its fonts)
   ... KiB   ... KiB gzip  scripts loaded when a page needs them (...; the largest ... KiB)
```

`npm run size` lists every file of the build, raw and compressed, then three totals: all files (source maps left out); what every page loads before its own scripts, which is `index.html`, every file it names (its script, the scripts it preloads, its style) and the Latin faces of its three fonts at their normal style (what a page in English draws); and the scripts loaded only when a page needs them (each page's own, the figures). A visit transfers the first total, the scripts of the page visited and the answers of the api it asks (the home: its figure's script and `/showcase`; and a font's italic face where the page sets italic type): measure it in a browser (the network panel, or Lighthouse), on the build being shipped. The largest file stays under Vite's warning of 400 kB. It fails when a script that `index.html` names holds a source of a figure (`components/figure`, `path`, `hero`, `explore` or `NotFound.tsx`, read from the scripts' source maps): a figure's code arrives with the page that draws it.

What the unit tests prove, on the recorded conversions of the real pig and human graphs of format 7 (those with a path hold every reason of step but three, `final_other_release`, `kept_translation` and the refused step's `mitochondrial_genome`, every place relation but `no_place` and every rule of a link through a shared identifier but two, `mitochondrial_genome` and `shared_at_one_release`; web/DESIGN.md, "Accuracy"): each candidate's drawn path is its api path then final path, step for step, a continuous line at the releases the api gives; every score shown is the api's own text (compared with the raw JSON; floats are written as Python writes them, checked on 114 values); the reading lists every step of every candidate in order; each kind of statement of an answer is read with how it stood and the rows it rests on, every way an answer is decided and every standing among the recorded answers (`decision.test.ts`); every bridge considered, refused step, other reading and reason is listed with its values; a field the api's document does not name is kept and shown; the limitations on the Method page are those of the pinned IDTrack commit; every status, reason, step reason, criterion and error code of the answers has its entry in the api's vocabulary, read as served; no value is shown in a programming language's spelling; the four hues of the path view stay apart for colour-blind readers and at contrast in both themes.

### 14.5 Run locally

With the api running (section 8) on `127.0.0.1:8000`, either:

- **Development** (reloads on every change): Vite serves the page and forwards `/api` to the api.

  ```console
  $ IDTRACK_WEB_API=http://127.0.0.1:8000 npm run dev
    VITE v8.3.5  ready in ... ms
    ➜  Local:   http://127.0.0.1:5173/
  ```
- **As in production**: the api serves the built page itself (`IDTRACK_WEB_STATIC_DIR`), at the same address as the api.

  ```console
  $ npm run build
  $ cd ../api && IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=<store> IDTRACK_WEB_HOST=127.0.0.1 IDTRACK_WEB_PORT=8000 \
      IDTRACK_WEB_STATIC_DIR=<repository>/web/dist uv run --no-sync idtrack-web serve
  $ curl -s -o /dev/null -w "%{http_code} %{content_type}\n" http://127.0.0.1:8000/
  200 text/html; charset=utf-8
  ```

  Every path that is not a file and not under `/api` answers the page (`/batch`, `/organisms/sus_scrofa`, ...), so each view's address can be linked to and reloaded.

  `npm run build` also writes the frame of every page (`dist/frames.json`, `scripts/prerender.ts`: the masthead and the page's head as HTML, the site's own pages and the page of an address that is no page whole, the links that fetch the page's own code beside the entry, and the page's title, description, canonical address and link cards; and the list of the pages, for `/sitemap.xml`), which the server writes into the page it sends for each address, so a page's head is drawn before its code runs; `dist/.well-known/security.txt` (`scripts/site-files.ts`, expiring 364 days after the build); and the Brotli form of every text file beside it (`<file>.br`, `scripts/compress.ts`). The server compresses the page's text files with gzip once at start and sends a browser that accepts Brotli the build's Brotli form, else gzip; the files of `assets/`, named by their content's hash, are cached for a year as immutable, and every other file (the page itself) is revalidated (`no-cache`, with an `ETag`, answered `304` while unchanged). A file rebuilt while the server runs is sent from disk, uncompressed, until the server restarts. README.md, "How it runs", says more.

  ```console
  $ curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip, br' http://127.0.0.1:8000/assets/<script>.js | grep -iE 'content-(encoding|length)|cache-control|vary'
  cache-control: public, max-age=31536000, immutable
  vary: Accept-Encoding
  content-encoding: br
  content-length: 90602
  ```

The page keeps its state in its address (`/convert?organism=sus_scrofa&id=INS&to=80&db=HGNC%20Symbol`); what it keeps in the browser (the theme, the organism in view, the last five conversions opened, the last release each graph's home showed, the choice about analytics, the api page's language, a draft of a list, a reload for new code) is listed key by key on the privacy page, from `web/src/lib/site/storage.ts`, which a unit test keeps equal to every key the code stores under.

### 14.6 End-to-end tests

The end-to-end tests run headless Chromium (or Firefox or WebKit: `E2E_BROWSER`) against a server that serves the api and the built page, as in production, at four sizes and themes (1440 px and 390 px wide, light and dark): every main flow, one spec file each in `web/e2e/` (converting one identifier and its path drawing with real data, by keyboard alone; the answer's rules; the convoluted cases of the showcase; a conversion back in time; every state without an answer, the loading state, the api's refusals and the api unreachable; a list with its exports compared byte for byte with the api's own, a file upload, names; the home and its picture; Explore, its journeys and stories, an organism's page; Method; the API page and the load monitor; the dates of releases; the shell; the grammar of interaction; the hand of the drawings; the site's own pages and the consent; the theme), real paths of every kind of step and check whose every number and title the page must state as the api sent it (`web/e2e/cases.spec.ts`, the `cases` of the graph's data: version changes, a split, a merge, a split and merge, a replacement back in time, the same coordinates, a transcript's record, a contested decision, links through a shared identifier taken, refused and beside the path, a reading at another release, a name of another release, ties of genes and of entry genes, no id in the database asked for, an answer in an external database; each step's releases, score, splits and merges and places, each link's places and rules, the steps not followed, the other readings and every note by its title), axe-core on every state (the rules of WCAG 2.0, 2.1 and 2.2, A and AA, and axe's best practices) with no violation of any impact but a rule `web/e2e/helpers.ts` accepts with its reason (none), a check of every screen that no value is cut by its box, that a table wider than its frame says so, that the page never scrolls sideways, that no figure's text runs out of its figure or overlaps another (the figure grammar, `web/DESIGN.md`) and that no value is written in a programming language's spelling; every page again at six sizes (320 by 640 and by 256 px, 720 by 450, 768, 1024 and 2560 px wide), the masthead (opaque, one layout on every page, what scrolls into view stopping below it) and focus in forced colours (`web/e2e/system.spec.ts`); and a full-page screenshot of each flow at each size and theme.

```console
$ npx playwright install chromium            # once; on Linux without the browser's system libraries: npx playwright install --with-deps chromium (as root)
$ npm run build
$ cd ../api && uv run --no-sync idtrack-web publish --graph tests/data/graph_sus_scrofa_cut.npz --directory /tmp/idtrack-store \
    --crosswalks tests/data/crosswalks
$ IDTRACK_WEB_SOURCE=directory IDTRACK_WEB_DIRECTORY=/tmp/idtrack-store IDTRACK_WEB_HOST=127.0.0.1 IDTRACK_WEB_PORT=8000 \
    IDTRACK_WEB_RATE_PER_MINUTE=0 IDTRACK_WEB_STATIC_DIR=<repository>/web/dist uv run --no-sync idtrack-web serve &
$ cd ../web && E2E_BASE_URL=http://127.0.0.1:8000 E2E_DATA=cut npm run e2e
...
  ... skipped
  ... passed
```

- `E2E_DATA` names the graph the server holds: `cut` (the api tests' small pig graph, as CI), `pig` (the real pig graph: publish it instead, section 7) or `human` (the real human graph, which needs a server with more memory, section 9; it adds a very large answer, 368 candidates, and genes on alternative loci). Each is `web/e2e/data/<name>.json`, the identifiers each flow uses (and its `cases`); a new graph needs its own file. The counts of passed and skipped tests are the run's (a test of one size or one graph is skipped elsewhere), so they are not quoted here.
- `IDTRACK_WEB_RATE_PER_MINUTE=0`: the tests send several hundred requests from one address, which the default rate limit would refuse.
- The skipped: a test of one size runs at that size only (the masthead's tests the wide screens', a phone's layout the phones'); the sweep of every page at six sizes (from 320 by 256 px, a zoom of 400 %, to 2560 px wide) sets its own sizes and runs once per theme, in the desktop projects; the test of what Google would receive needs `E2E_GTAG` (below); the two flows of `web/e2e/graph.spec.ts` run only where the graph's data names their identifiers (human).
- Screenshots go to `web/test-results/screenshots/<flow>--<desktop|phone>-<light|dark>.png` (or `E2E_SCREENSHOTS`); a report to `web/playwright-report/` (`npx playwright show-report`). CI keeps both as the artefact `e2e-report`.
- `E2E_GTAG` names a copy of Google's tag recorded once for the site's property (the file `https://www.googletagmanager.com/gtag/js?id=<id>` sends): the tests of counting visits (`web/e2e/consent.spec.ts`) then serve it in Google's place as recorded, every automatic measurement of the property on, under the server's policy (a server that counts none gets the policy counting adds), answer every hit themselves, and check that only the site's page views leave, each with the page's path and name alone, nothing after Decline, and that the tag's cookies stay on the site's host. Without it, those checks are skipped and the rest of the file runs on the page's own data layer. No request of the tests leaves the machine: every other host is answered by the tests.
- `E2E_PAGES` (a comma-separated list of the page names of `web/e2e/interaction.spec.ts`) walks the grammar of interaction on those pages only.
- `PLAYWRIGHT_BROWSERS_PATH` sets where the browsers are kept (by default the user's cache).
- `E2E_BROWSER=firefox` (after `npx playwright install firefox`) runs the same tests in Firefox (on 2026-11-24, with IDTrack 0.1.0: `pig` 156 passed, 12 skipped). `webkit` needs the browser's system libraries (`npx playwright install --with-deps webkit`, as root) and has not been run.

### 14.7 The recorded answers (fixtures)

`web/tests/fixtures/<organism>/` holds real answers of the api on the graphs of Ensembl 116, byte for byte, with `index.json` naming each request, its status and its file, and for each conversion every feature its answer shows (`features`, by `scan_features.py`'s `features_of`). Record them again whenever the api's results change (a new IDTrack), then run the tests: they must pass on the new answers without change to their assertions, or the frontend is not ready for them. With the api's environment (section 4) and a server holding the graphs (here on port 8000):

```console
$ uv run --no-sync python ../web/scripts/fixtures/scan_features.py <pig graph file> /tmp/scan_pig.json 30000 1500
conversions 270000 features 153
$ uv run --no-sync python ../web/scripts/fixtures/record_fixtures.py http://127.0.0.1:8000 sus_scrofa /tmp/scan_pig.json \
    ../web/tests/fixtures/sus_scrofa --curated ../web/scripts/fixtures/curated_common.json --curated ../web/scripts/fixtures/curated_sus_scrofa.json
...
recorded 90
```

`scan_features.py` converts a sample of the graph's identifiers in nine ways (as they are; to the first and to the middle release; from the first release, from a range of two releases one assembly serves, and with `infer`; to `HGNC Symbol` and to `RefSeq_mRNA`; without inference) and keeps, for every feature the pages draw, how often it was seen and a few examples: every status, route, change, `decided_by`, agreement, origin, relation of assemblies and note code of a result; match kinds and other readings; the step kinds and reasons, handoffs, splits, merges and Ensembl's scores; the links through shared identifiers with their rules and places; the evidence kinds and place classes; gene places, external entries and finals; the candidates' authority, display rank and content. `record_fixtures.py` chooses from them few conversions that together show every feature found, from the rarest on (each named after the feature it was chosen for, `convert_<feature>`), and the longest path whose answer has at most 330 kB (`LONG_BYTES`) of each step kind and of handoffs, splits and merges (`convert_<feature>_long`); it asks the api for these, then for the curated requests (strings typed otherwise, ranges and `infer`, the batch as JSON and as IDTrack's table, the dating of a list, names, refusals, the showcase, lineages), then for its health, its version and the graph's description and final databases. The human graph: the same two commands with `homo_sapiens` and `curated_homo_sapiens.json` (270000 conversions, 167 features, 111 recorded). A code of IDTrack's tables that no answer of a folder shows is one the scan did not meet on that graph; the notes of strings typed otherwise (a spreadsheet's date, a Greek letter, full-width characters, punctuation, an isoform, a `_PAR_Y` copy, a separator) are curated for the human graph, since the scan converts names as the graph holds them. Recording twice from the same graph gives the same files except the request ids of the refusals, the tables of the batch included. The join of two lists (the list page's second view) has its own requests, `web/scripts/fixtures/curated_join.json` (the cut graph's two lists of `api/tests/test_join.py`, as JSON, TSV and page, the same with each setting, one refusal, and the vocabulary that titles the report), recorded into `web/tests/fixtures/sus_scrofa/join/` by `record_join.py` from a server holding the api tests' cut graph: `uv run --no-sync python ../web/scripts/fixtures/record_join.py http://127.0.0.1:8000 sus_scrofa ../web/scripts/fixtures/curated_join.json ../web/tests/fixtures/sus_scrofa/join`. The other organisms' folders hold only what a test needs of them (the mouse's: the requests of `curated_mus_musculus.json` and its graph's description; each macaque's: its showcase); each is recorded again by the `again` form, which asks the requests its `index.json` lists: `record_fixtures.py <base url> <organism> again ../web/tests/fixtures/<organism>`. `web/tests/fixtures/status_answer.json` is an answer of `GET /api/v1/status` of the same server (the five graphs, two workers), taken a minute after it started.

### 14.8 The frontend in the image

The `web` stage of `deploy/Containerfile` installs the packages with `npm ci`, checks the types against `api/openapi.json` and builds (the limitations file is the one committed, 14.3); the runtime stage copies `web/dist` to `/srv/idtrack-web/web`, which the server serves (`IDTRACK_WEB_STATIC_DIR` in the image). The server sends the page compressed and with its caching headers itself (14.5), so the page is served compressed and cached with or without a proxy in front (the image or the server reached directly); Caddy (sections 10 and 11) does not compress an answer that is compressed already. Nothing else is needed to deploy the page: wherever the image runs (section 10 on the Helmholtz virtual machine, section 11 on the Hetzner node, or any server with the graphs in R2 or a folder), the page is at `/` and the api at `/api/v1`. A frontend served from another origin must have that origin in `IDTRACK_WEB_CORS_ORIGINS` and the api's address in front of `/api/v1`; it is not needed and not done here.

Verified on 2026-11-24 with IDTrack 0.1.0 (a record of that day): the image run with the five graphs from a folder store; the end-to-end tests with `E2E_DATA=pig` against the container: 156 passed, 12 skipped, in Chromium and in Firefox (section 11).

### 14.9 Troubleshooting

| What you see | Why, and what to do |
| --- | --- |
| `npm ci` fails: `` `npm ci` can only install packages when your package.json and package-lock.json ... are in sync `` | `package.json` changed without the lock; `npm install` and commit both |
| `npm warn EBADENGINE Unsupported engine`, naming `node: '>=24.22.3 <25'` | Another Node; install 24.22.3 (14.1) |
| `src/api/schema.ts (or shapes.ts) is not what api/openapi.json gives` | The api's document changed: `npm run types`, then `npm run typecheck` |
| `browserType.launch: Executable doesn't exist` | Chromium not installed: `npx playwright install chromium` |
| `browserType.launch: ... error while loading shared libraries` | The browser's system libraries are missing: `npx playwright install --with-deps chromium` as root |
| End-to-end tests fail with `rate_limited` | The server's rate limit is on: `IDTRACK_WEB_RATE_PER_MINUTE=0` for the tests |
| End-to-end tests fail on identifiers (`not_found`, an empty table) | `E2E_DATA` does not match the graph the server holds |
| The page shows "The api cannot be reached" | The api is not running, still loading its graphs, or (development) `IDTRACK_WEB_API` names another address |
| `/batch` or another view answers 404 from the server | `IDTRACK_WEB_STATIC_DIR` is not set or not the built `dist` |
