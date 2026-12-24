Every endpoint, in four groups, with a request of each. An endpoint has a page of its own, where you fill in its request, send it and read the answer. [Every field](/docs/api/fields) is all of it on one page, for your browser’s search.
also: OpenAPI, Swagger, endpoints, routes, HTTP

## Conversion {#conversion}
also: convert, batch, join, dating

What an identifier, or a list of them, is at the release you name. Ensembl retired ENSG00000117289 after release 75 and names no successor. The answer is TXNIP’s ID of today, which has three of its five transcripts, and a note says so.

```request
GET /organisms/{organism}/convert
organism: homo_sapiens
identifier: ENSG00000117289
to_database: HGNC Symbol
shows: status, decided_by, candidates.0.gene, candidates.0.target, notes.0.text
```

{endpoints:conversion}

## Names {#names}
also: symbols, synonyms

Which genes a name has named, and when. NAA38 named one gene until release 75, and has named another since 76.

```request
GET /organisms/{organism}/genes-named
organism: homo_sapiens
name: NAA38
shows: lives.0.gene, lives.0.names, lives.1.gene, lives.1.names
```

{endpoints:names}

## Organisms {#organisms}
also: genes, releases, databases, history

What the graph of an organism has: its releases, its databases, its history, and the life of every gene ID.

```request
GET /organisms/{organism}/genes/{gene}
organism: homo_sapiens
gene: ENSG00000167548
shows: gene, active, lives.0.names, versions.0.gene, versions.0.active
```

{endpoints:organisms}

## Server {#server}
also: health, status, version, limits, vocabulary

Which IDTrack and which data answer. Keep both with a result.

```request
GET /version
shows: idtrack_version, graphs.0.organism, graphs.0.snapshot_release, graphs.0.content_digest
```

{endpoints:server}

## Headers of an answer {#headers}
also: ETag, RateLimit, Retry-After

{headers}

## Every error {#errors}
also: error codes, status codes, 400, 404, 413, 422, 500, 503

An error has the code of its cause. [What to do](/docs/api#errors) about each status is in the guide.

{codes:errors}

### What a 429 counts {#allowances}
also: rate limit, too many requests, retry

{codes:allowances}

## What v1 promises {#promise}
also: breaking changes, stable, change log, changelog, versioning, deprecation

{changes}
