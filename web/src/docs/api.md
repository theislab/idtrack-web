JSON or a table over HTTPS, without a key, for up to {limit:batch_max} identifiers a request. A program gets the same answers as the pages.
also: HTTP, REST, programmatic access, script, API key, account, JSON, curl, Python, R, JavaScript, requests, httr2, developers

## Convert one identifier {#one}

A list of 2016 says GNB2L1. Send the name with the release it was written at (`from_release`) and with what you want back (`to_database`).

`status` says what came back, and the answer's gene is the candidate marked `best`. Here the gene is the same and its symbol is now RACK1.

Give the source release whenever you know it. SEPT2 with `from_release=84` is SEPTIN2. Without a release the same text is a [[tie]] of SEPTIN6 and SEPTIN2, because today it is a [[synonym]] of both.

```request
GET /organisms/{organism}/convert
organism: homo_sapiens
identifier: GNB2L1
from_release: 84
to_database: HGNC Symbol
shows: status, change, candidates.0.gene, candidates.0.target, candidates.0.best
```

## Convert a list {#list}
also: batch, many identifiers, POST, CSV, TSV

Write one identifier on each line of a file and send the file. The answer is a table with a row for each identifier, in your order. Blank lines are left out, and cells are quoted as in CSV.

`target` has IDs of the database you asked for where `answers_requested_database` is `true`, several of them parted by `;`. `certainty` is `settled`, `noted` or `to_decide`: check the last before you trust the row. It is empty where there is no gene and none to propose, so count these rows too. It is `not_known` where the server could not tell it: ask for these again. `because` says why, and `rivals` gives the genes beside the answer. The table has [more columns](/docs/codes#standard-columns), which say how each identifier was read and what decided.

**A tie is told by `status`, not by a `;`.** `target` has each ID once and leaves out a gene that has none, so a tie of two genes can show a single symbol. To see every gene of a tie, ask for `ensembl_gene`.

One request takes {limit:batch_max} identifiers. One that is not found is a row like the others and stops nothing. The line for curl stops at an error (`-f`), so that no error is saved as a table. Leave out `-f` to read the reason.

```request
POST /organisms/{organism}/convert/batch
organism: homo_sapiens
from_release: 84
to_database: HGNC Symbol
file: GNB2L1 SEPT2 NAA38
shows: query, status, target, gene, certainty
```

### Longer lists, and pipelines {#programs}
also: pipeline, Nextflow, Snakemake, script, automate, thousands, large lists, client

These programs convert a list of any length. Each dates the whole list once, sends it in parts, waits where the server asks it to, and writes one table, whose first lines begin with `#` and say how it was made. An interrupted run goes on from its finished parts when you give the same command again. A program is one file, so keep it with your pipeline.

On a server with two cores and little else to do, 1 000 names of a known release took 4 seconds, 10 000 took 40 seconds, and 30 000 took 2 minutes. Beside the lists of others it takes longer, because lists take turns. The [Python package](/docs#python) on your own machine does not wait.

All three take the same options. Give `--from-release 84` where you know the release: a list read at one release is converted soonest, while over a range each name is searched at every release of it. `--help` lists the others.

The Nextflow process converts one list after another, since the server counts the requests of an address together. A task that was interrupted, or that the server could not answer for now, goes on from its finished parts, which are in the folder `idtrack_parts` of the pipeline's work folder. For whole matrices, or for data that must stay on your machine, use the [Python package](/docs#python), which gives the same answers without a server. To convert a whole annotation, look first at the [crosswalk files](/docs/lists#crosswalks), which have all gene IDs of a release.

{programs}

To write your own:

- An answer of the API may have `"error": null`, so ask whether `error` has a value, not whether the key is there.
- Date the whole list once. Send its `read_at` as `from_release` and the `range` of its `dating` as `list_releases` with every part, and leave out the one that is `null`. The range is not the `from_release`: some names would then get other answers. Of more than {limit:dating_max} names, date that many, spread evenly over the list.
- Keep a name and its numbered copies (`TBCE`, `TBCE.1`) in one part, because a copy is read by the name beside it.

## When was it written? {#dating}
also: which release, infer

If you do not know the source release, ask. A list fits the releases at which its identifiers existed. `read_at` is what to send as `from_release`, the `range` of `dating` is what to send as `list_releases`, and `sentence` says how far to trust it. If you know the year, send it as `written`, such as `"2012"`: only the releases published by then are left.

These twelve names fit releases 83 to 100 alike, which is more than three years, so they have no date. None of them is a name that only Ensembl's annotation gives, so `read_at` is `null`: each is read as it is used today, and `reading` names the [[range]] you can send instead. A full list is dated more sharply, above all by its gene IDs.

With `from_release=infer` a list is dated and read in one request. Names are read as they are used today, but a list that Ensembl's own annotation wrote, or one with Ensembl IDs for half or more of it, is read at its date. Where the range is wider than 30 releases or includes the target release, `read_at` is `null` for these too. A release or a range you send is always the one read. With `infer`, `certainty` also marks each name that was another gene's at the releases your list fits (`name_at_date`). For a list you send in parts, give each part this range as `list_releases`. [How a list is read](/docs/lists#undated-rule) says more.

```request
POST /organisms/{organism}/dating
organism: homo_sapiens
list: RACK1 PRKN NECTIN1 MRE11 GPAT3 SEPT2 SEPT7 MARCH1 MARCH5 HIST1H4C TMEM173 CTGF
shows: dating.sentence, dating.datable, read_at, reading
```

## Join two lists {#join}

Equal names can be two genes, and one gene can have two names. A join reads each list as its [date](#dating) says and joins two rows where they reach the same gene.

Here GNB2L1 is paired with RACK1 (`restored`), and the two NAA38 are not paired, because the name moved to another gene between the lists (`another_gene_by_symbol`). [Every class](/docs/codes#report-classes-join) of a row is with the codes. With `certainty` the answer also says [how sure](/docs/codes#certainties) each gene is, as for a list converted alone. A list to join has {limit:join_max} identifiers at most. For longer ones convert both to one release, each with the `read_at` of its own [date](#dating), and join them where they share a gene in `gene`.

```request
POST /organisms/{organism}/join
organism: homo_sapiens
json: {"a": ["GNB2L1", "TP53", "NAA38"], "from_release_a": 75, "b": ["RACK1", "TP53", "NAA38"], "from_release_b": 116}
shows: join.table.0.query, join.table.0.partner, join.table.0.report_class, join.table.1.query, join.table.1.partner, join.table.1.report_class, join.table.2.query, join.table.2.partner, join.table.2.report_class
```

## Reading an answer {#answer}

Every identifier gets one of [seven values of `status`](/docs/codes#statuses). Two of them can answer in the database you asked for: `converted` is one gene, and `tie` is several genes, or several IDs of one gene, that the evidence cannot rank. `answers_requested_database` says whether an answer does: read `target` only where it is `true`.

To link to the page of an answer, write the same names after `/convert`: `/convert?organism=homo_sapiens&identifier=GNB2L1&from_release=84` opens it for a reader.

**Take no answer whose `certainty` is `to_decide` without a look.** One gene can still be the wrong one: read at release 48, `HBB` leads to HBD, because Ensembl had one gene over both. `because` says why, and what there is to know of an answer that is `noted`; `rivals` gives the genes beside it. The table has the three as columns. These fields say the rest.

| Field | What it says |
| --- | --- |
| `candidates` | Every gene the search reached. The answer is the one marked `best`; a tie has several. |
| `candidates[].gene`, `target`, `symbol` | The gene ID with its version, its ID in the database you asked for, and its official symbol. |
| `answers_requested_database` | Whether the answer has IDs of the database you asked for. `false`: no gene was found, or the genes found have no ID there. |
| `display_names` | For a gene without an official symbol, the name Ensembl shows for it, with its database. |
| `symbol_of` | The genes whose official symbol your text is at the target release. Other genes than the answer's: the name has passed on. |
| `read_at` | The releases your identifier was read at. |
| `read_at_fallback` | `true` where the release you gave does not have it, so it was read elsewhere. |
| `match` | [How your text was matched](/docs/codes#match-steps): `exact`, or as a synonym, in another letter case, without its version. |
| `change` | [What became of it](/docs/codes#changes): `unchanged`, `renamed`, `replaced`, `split` and others. |
| `route` | [What the answer rests on](/docs/codes#routes), from the same gene ID to an [[inferred link]]. |
| `agreement` | How many independent sources name the answer, or that they contradict each other. |
| `other_readings` | Other meanings of the text that the search met, each with its reason. None replaces the answer. One of other releases whose `genes` include the answer's gene says only that another gene had the name too. |
| `certainty` | [Whether to go on with the answer](/docs/codes#certainties): `settled`, `noted`, or `to_decide`, with the reasons (`because`) and the genes beside it (`rivals`). `null` where there is no gene and none to propose, or where `not_added` names it. |
| `had_by` | Every gene that had your text: which database gave it, as a symbol, a synonym or an ID, at which releases, and what the gene is today. The same whatever release you ask. |
| `other_meanings` | Those of them that had it while the answer’s gene did not. If your list is from then, send one of these `releases` as `from_release`. |
| `form` | Where your text was not found: [what it is by its form](/docs/codes#text-forms), such as a variant or a number of OMIM, and the identifiers in it to ask. |
| `notes` | Each [warning and note](/docs/codes#notes), with its `code`, its `tone` and a sentence. |

[Reading an answer](/docs/answers) explains each, and [Every code](/docs/codes) says what each value means. A program reads the same from `GET /api/v1/vocabulary`.

## What to ask for {#databases}
also: gene symbol, HGNC symbol, Entrez, UniProt, database names

Send one of these as `to_database`.

| Database | You get | Such as |
| --- | --- | --- |
| `ensembl_gene` | Gene IDs with their version, also if you leave it out | `ENSG00000204628.14` |
| `base_ensembl_gene` | Gene IDs without version, as most count matrices have them | `ENSG00000204628` |
| `HGNC Symbol`, `MGI Symbol` | The official symbol, human and mouse | `RACK1` |
| `EntrezGene` | NCBI's gene numbers | `10399` |
| `Uniprot/SWISSPROT` | UniProt's reviewed accessions | `P63244` |

All gene IDs of a release are already converted in its [crosswalk file](/docs/lists#crosswalks), where IDTrack publishes one.

A release has its own set: [the databases of a release](/docs/api/reference/final-databases). To see one identifier in all of them, [convert it into each](/docs/api/reference/convert-each-database).

## Errors and limits {#errors}
also: 429, 503, 500, error, error code, retry, Retry-After, too many requests

An error is one JSON object. Its `code` never changes its meaning, so let your program decide by it. Its `message` tells a person what to change, and `allowed` lists the values that would do.

```request
GET /organisms/{organism}/convert
organism: homo_sapiens
identifier: SEPT2
from_release: 2018
shows: error.code, error.argument, error.message
```

| You get | What to do |
| --- | --- |
| `429`, or `503` | Wait the seconds of the header `Retry-After`, then send the same request again. |
| `503` `request_budget_exceeded` a second time | Send half of the list. |
| `413` `too_many_readings` | Name the one release each list of the join was written at. |
| Any other `413` | Send the list in parts. |
| `408` | Send it again, whole and at once: it did not arrive in time. |
| `500` | Send it again after a few seconds, and wait longer each time. |
| Any other `4xx` | Change the request. The same request gets the same error. |

### Limits {#limits}
also: rate limit, how many requests, quota, maximum

| What | Limit |
| --- | --- |
| Identifiers to convert in one request | {limit:batch_max} |
| Identifiers to date in one request | {limit:dating_max} |
| Identifiers in each list of a join | {limit:join_max} |
| Readings of a join: each identifier once for every release its list is read at | {limit:join_readings_max} |
| Size of a list to convert or to join | {limit:list_body_max_bytes} |
| Size of a list to date | {limit:body_max_bytes} |
| Time to search for one request | {limit:request_seconds} |
| Requests that search, a minute from one address (the rate limit) | {limit:rate_per_minute} |
| Searches at once from one address | {limit:rate_concurrent_searches} |
| Search time a minute from one address | {limit:rate_search_seconds} |
| Search time an address can save up | {limit:rate_search_burst_seconds} |

A server can set others: `GET /api/v1/limits` gives [all of its limits](/docs/api/reference/limits).

[Every error](/docs/api/reference#errors) is in the reference, with what raises it.

## The same answer next year {#reproduce}
also: reproducible, reproducibility, permalink, pin a version, ETag, cache, provenance

An answer depends on the release you convert to, on the version of IDTrack and on the graph, which has all identifiers of an organism over its releases. Tables name all three in their first lines.

The [programs for a list](#programs) take the release and the graph as options, and stop where the server has another graph. The Python package fetches the graph you name, whatever the server has by then. To compare two tables, leave out the lines `# command` and `# written`.

In a request of your own, send `to_release`: without it you get the last release the server has, which moves on with a new graph. Keep the headers `Idtrack-Version` and `Idtrack-Graph-Digest`, or ask for a table with `provenance=true`. An equal digest next year means the same data.

{pinned}

What the API itself promises:

{promise}

[Every change](/docs/api/reference#promise) is in the reference, by day.

The answers of a `GET` carry an `ETag`. Send it back as `If-None-Match`, and an unchanged answer is a `304` without a body.

## Every endpoint {#endpoints}
also: routes, OpenAPI, Swagger

[The reference](/docs/api/reference) lists all of them by what they answer. Each has a page with a form that writes its request, sends it and shows the answer.
