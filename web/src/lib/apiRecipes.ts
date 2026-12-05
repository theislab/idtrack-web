// The API page's recipes for a whole feature list over HTTP, in Python (requests) and R (httr2). Written as plain text
// (String.raw: a backslash in the recipe is the recipe's own, never JavaScript's), and checked by tests/apiRecipes.test.ts:
// the Python is parsed by Python, the R by R where it is installed.
//
// A list is read as it was written: the release or the range of releases of its annotation is given (FROM_RELEASE), or
// the list is dated once, whole, by IDTrack (`POST .../dating`), of at most `batch_max` of its distinct identifiers:
// all of them where there are no more, else that many evenly spaced through the list (the i-th of n is the one at
// floor(i * N / n), counted from 0: the same identifiers in Python and R, drawn from the whole list whatever its order,
// where its first ones would be, for one, a single chromosome's). Where the dating dates the list (`dating.datable`),
// every request is read at its range, sent as `from_release` in IDTrack's text of a range (`"74-75"`, or `"74"` for
// one release); where it does not, no `from_release` is sent (the key is left out of the body): each identifier is
// read by the default reading, with a warning that quotes the dating's sentence. The list is dated once rather than
// sent with `from_release` `"infer"`: a list sent in several requests would then be dated request by request, each
// part on its own, where the whole list dates itself best. The range, with the month Ensembl published its first and
// last release, and the dating's sentence are written in the table's first line, with the versions of the API and of
// IDTrack (`GET /version`).
//
// A batch's answers can depend on its members (`read_copies`, on by default: IDTrack answers an item that is another
// item of the batch with `-`, `_` or `.` and a number appended as its copy, `idtrack.ids.NUMBERED_SUFFIX`), so the
// recipes never split a name from its copies: they tie the items by IDTrack's rule, through chains (as the API's own
// `batch_groups` does), fill each request with whole groups up to `batch_max`, and write the answers in the order
// given, each with IDTrack's own fields: how it was read (`match`), what it rests on (`route`), what became of the
// identifier (`change`), what decided it (`decided_by`) and the codes of its notes of tone `warning` (what to review
// before relying on the answer; the notes of tone `fact` are left out). A refusal is sent
// again where the API's vocabulary says a retry helps (`retryable` of `GET /vocabulary`, read first; before it is
// read, where the answer names its wait): after the `Retry-After` it names (429 and 503), longer each time; after a
// few seconds, longer each time, for a fault of the server's own without one (500); at once for a request that came
// too slowly (408). Where `request_budget_exceeded` comes again for the same request it is sent in halves, groups
// kept whole. The graph is the one every answer names (`Idtrack-Graph-Digest` of each batch's answer, checked to be
// one), written with the releases in the table's first line, each with the month Ensembl published it (`GET
// /releases`; a release the table does not date is written as its number alone).

/** The recipe in Python, against `base` (the api's address, `…/api/v1`). */
export function pipelinePython(base: string): string {
  return String.raw`import csv, re, sys, time, requests

BASE = "${base}"
ORGANISM = "homo_sapiens"
FROM_RELEASE = None  # the Ensembl release (98) or range ("74-75") of the list's annotation; None: dated from the list


class Smaller(Exception):
    """The API asks for a smaller request: request_budget_exceeded came again for the same one."""


vocabulary = {}  # each error code's meaning (GET /vocabulary): whether a retry helps


def call(method, path, **kwargs):
    budget = 0
    for attempt in range(8):
        answer = requests.request(method, BASE + path, timeout=60, **kwargs)
        is_json = answer.headers.get("Content-Type", "").startswith("application/json")
        error = answer.json()["error"] if answer.status_code >= 400 and is_json else None
        waits = "Retry-After" in answer.headers
        # A retry helps where the vocabulary says so (before it is read: where the answer names its wait).
        if error and (vocabulary.get(error["code"], {}).get("retryable", False) if vocabulary else waits):
            if error["code"] == "request_budget_exceeded":
                budget += 1
                if budget == 2:
                    raise Smaller(error["message"])
            if waits:  # 429, 503: wait as told (Retry-After), longer each time
                time.sleep(int(answer.headers["Retry-After"]) * 2 ** min(attempt, 4))
            elif answer.status_code >= 500:  # a fault of the server's own: a few seconds, longer each time
                time.sleep(2 * 2 ** min(attempt, 4))
            continue  # else (408: the request came too slowly) sent again at once
        if error:
            raise RuntimeError(f"{error['code']}: {error['message']} (request {error['request_id']})")
        answer.raise_for_status()  # not the API's answer (a proxy's page, for one)
        return answer
    raise RuntimeError(f"{path}: still refused after 8 attempts")

vocabulary.update((e["code"], e) for e in call("GET", "/vocabulary").json()["errors"])
versions = call("GET", "/version").json()
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
dates = {d["release"]: f"{MONTHS[d['month'] - 1]} {d['year']}" for d in call("GET", "/releases").json()["releases"]}


def dated(first, last=None, how=""):
    """A release or a range with the months Ensembl published its first and last release (GET /releases; none where
    the table does not date them) and how it was read."""
    last = first if last is None else last
    ends = list(dict.fromkeys((first, last)))
    months = " to ".join(dates[r] for r in ends) if all(r in dates for r in ends) else ""
    words = [w for w in (months, how) if w]
    text = "-".join(str(r) for r in ends)
    return f"{text} ({', '.join(words)})" if words else text


identifiers = ["TP53", "TP53-1", "BRCA1", "ENSG00000146648", "NOT_A_GENE"]  # e.g. adata.var_names
size = call("GET", "/limits").json()["batch_max"]

# The whole list is dated once, here, and its range sent with every request: sent with "infer" as its from_release, a
# list in several requests would be dated request by request, each part on its own.
if FROM_RELEASE is None:  # dated once, the whole list: read at its range where the list tells when it was written
    distinct = list(dict.fromkeys(identifiers))
    n = min(size, len(distinct))  # at most batch_max, evenly spaced through the whole list
    sample = [distinct[i * len(distinct) // n] for i in range(n)]
    dating = call("POST", f"/organisms/{ORGANISM}/dating", json={"identifiers": sample}).json()["dating"]
    spaced = ", evenly spaced" if n < len(distinct) else ""
    how = f"dating of {n} of {len(distinct)} distinct identifiers{spaced}: {dating['sentence']}"
    if dating["datable"]:  # the range, as IDTrack writes it: "74-75", or "74" for one release
        first, last = dating["range"]["first"], dating["range"]["last"]
        FROM_RELEASE = str(first) if first == last else f"{first}-{last}"
        read_at = dated(first, last, how)
    else:  # no from_release is sent: each identifier is read by the default reading
        read_at = f"none, each identifier read by the default reading ({how})"
        print(f"warning: {dating['sentence']}; each identifier is read by the default reading", file=sys.stderr)
else:
    first, _, last = str(FROM_RELEASE).partition("-")
    read_at = dated(int(first), int(last or first), "given")

def batches(identifiers, size):
    """The requests of a list, a name and its copies always in one.

    IDTrack's rule (idtrack.ids.NUMBERED_SUFFIX): an item that is another item of the same batch with "-", "_"
    or "." and a number appended may be answered as that item's copy, within one batch only; such items are
    tied, through chains too (TP53, TP53-1, TP53-1-2), and each tied group goes whole into one request.
    """
    copy_of = re.compile(r"^(.+)([-_.])([0-9]+)$")
    given = set(identifiers)
    root = {name: name for name in identifiers}

    def find(name):
        while root[name] != name:
            name = root[name]
        return name

    for name in identifiers:
        found = copy_of.match(name.strip())
        if found and found.group(1) in given:
            root[find(name)] = find(found.group(1))
    groups = {}
    for name in dict.fromkeys(identifiers):
        groups.setdefault(find(name), []).append(name)
    chunks, chunk = [], []
    for members in groups.values():
        if chunk and len(chunk) + len(members) > size:
            chunks.append(chunk)
            chunk = []
        chunk += members
    return chunks + ([chunk] if chunk else [])

answers, graphs, targets = {}, set(), set()
waiting = batches(identifiers, size)
while waiting:
    chunk = waiting.pop(0)
    body = {"identifiers": chunk, "to_database": "HGNC Symbol"}
    if FROM_RELEASE is not None:  # left out where None: each identifier by the default reading
        body["from_release"] = FROM_RELEASE
    try:
        response = call("POST", f"/organisms/{ORGANISM}/convert/batch", json=body)
    except Smaller:
        halves = batches(chunk, (len(chunk) + 1) // 2)  # a name and its copies stay together
        if len(halves) == 1:
            raise
        waiting[:0] = halves
        continue
    graphs.add(response.headers["Idtrack-Graph-Digest"])  # the graph that answered
    for result in response.json()["results"]:
        targets.add(result["to_release"])
        answered = result["status"] in ("converted", "tie")  # only these answer in the database asked
        best = [c for c in result["candidates"] if c["best"]] if answered else []
        answers[result["query_id"]] = [
            result["status"],
            ";".join(c["target"] for c in best),
            result["match"] or "",  # how the string was read: synonym:, copy:, ...
            result["route"] or "",  # what the answer rests on: same_id, gene_record, transcript_record, inferred
            result["change"] or "",  # what became of the identifier
            result["decided_by"] or "",
            # what to review before relying on the answer (tone "warning"); the facts are left out
            ";".join(n["code"] for n in result["notes"] if n["tone"] == "warning"),
        ]
assert len(graphs) == 1, f"the graph changed during the run: {graphs}"

with open("mapping.tsv", "w", newline="") as out:
    out.write(
        f"# idtrack-web {versions['api_version']} at {BASE}, IDTrack {versions['idtrack_version']}, organism {ORGANISM}, "
        f"graph {graphs.pop()}, from_release {read_at}, to_release {dated(targets.pop())}\n"
    )
    rows = [[name, *answers[name]] for name in identifiers]
    head = ["query", "status", "best", "match", "route", "change", "decided_by", "warnings"]
    csv.writer(out, delimiter="\t", lineterminator="\n").writerows([head, *rows])`;
}

/** The recipe in R, against `base`. */
export function pipelineR(base: string): string {
  return String.raw`library(httr2)

base <- "${base}"
organism <- "homo_sapiens"
from_release <- NULL  # the Ensembl release (98) or range ("74-75") of the list's annotation; NULL: dated from the list

vocabulary <- list()  # each error code's meaning (GET /vocabulary): whether a retry helps

# One request, sent again where the vocabulary says a retry helps (before it is read: where the answer names its
# wait): after Retry-After (429, 503), longer each time; after a few seconds, longer each time, for a fault of the
# server's own (500); at once for a request that came too slowly (408). A request_budget_exceeded that comes again for
# the same request stops with the class "smaller": the API asks for a smaller request.
call <- function(req) {
  budget <- 0
  for (attempt in 0:7) {
    response <- req |> req_error(is_error = \(r) FALSE) |> req_perform()
    status <- resp_status(response)
    error <- if (status >= 400 && grepl("json", resp_content_type(response))) resp_body_json(response)$error
    wait <- resp_header(response, "Retry-After")
    retry <- !is.null(error) &&
      (if (length(vocabulary)) isTRUE(vocabulary[[error$code]]$retryable) else !is.null(wait))
    if (retry) {
      if (error$code == "request_budget_exceeded") {
        budget <- budget + 1
        if (budget == 2) stop(structure(class = c("smaller", "error", "condition"),
          list(message = error$message, call = NULL)))
      }
      if (!is.null(wait)) Sys.sleep(as.numeric(wait) * 2^min(attempt, 4))
      else if (status >= 500) Sys.sleep(2 * 2^min(attempt, 4))
      next
    }
    if (!is.null(error)) stop(paste0(error$code, ": ", error$message, " (request ", error$request_id, ")"))
    if (status >= 400) stop(paste("HTTP", status))  # not the API's answer (a proxy's page, for one)
    return(response)
  }
  stop("still refused after 8 attempts")
}

errors <- resp_body_json(call(request(paste0(base, "/vocabulary"))))$errors
vocabulary <- setNames(errors, vapply(errors, \(e) e$code, ""))
versions <- resp_body_json(call(request(paste0(base, "/version"))))
months <- c("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
released <- resp_body_json(call(request(paste0(base, "/releases"))))$releases
dates <- setNames(vapply(released, \(d) paste(months[d$month], d$year), ""),
  vapply(released, \(d) as.character(d$release), ""))
# A release or a range with the months Ensembl published its first and last release (GET /releases; none where the
# table does not date them) and how it was read.
dated <- function(first, last = first, how = "") {
  ends <- unique(c(first, last))
  months <- dates[as.character(ends)]
  months <- if (anyNA(months)) "" else paste(months, collapse = " to ")
  words <- c(months, how)
  words <- words[nzchar(words)]
  text <- paste(ends, collapse = "-")
  if (length(words)) sprintf("%s (%s)", text, paste(words, collapse = ", ")) else text
}
identifiers <- c("TP53", "TP53-1", "BRCA1", "ENSG00000146648", "NOT_A_GENE")
size <- resp_body_json(call(request(paste0(base, "/limits"))))$batch_max

# The whole list is dated once, here, and its range sent with every request: sent with "infer" as its from_release, a
# list in several requests would be dated request by request, each part on its own.
if (is.null(from_release)) {  # dated once, the whole list: read at its range where the list tells when it was written
  distinct <- unique(identifiers)
  n <- min(size, length(distinct))  # at most batch_max, evenly spaced through the whole list
  sample <- distinct[floor((seq_len(n) - 1) * length(distinct) / n) + 1]
  dating <- resp_body_json(call(request(paste0(base, "/organisms/", organism, "/dating")) |>
    req_body_json(list(identifiers = as.list(sample)))))$dating
  how <- sprintf("dating of %s of %s distinct identifiers%s: %s", n, length(distinct),
    if (n < length(distinct)) ", evenly spaced" else "", dating$sentence)
  if (isTRUE(dating$datable)) {  # the range, as IDTrack writes it: "74-75", or "74" for one release
    first <- dating$range$first
    last <- dating$range$last
    from_release <- if (first == last) as.character(first) else sprintf("%s-%s", first, last)
    read_at <- dated(first, last, how)
  } else {  # no from_release is sent: each identifier is read by the default reading
    read_at <- sprintf("none, each identifier read by the default reading (%s)", how)
    warning(sprintf("%s; each identifier is read by the default reading", dating$sentence))
  }
} else {
  ends <- as.integer(strsplit(as.character(from_release), "-", fixed = TRUE)[[1]])
  read_at <- dated(ends[1], ends[length(ends)], "given")
}

# The requests of a list, a name and its copies always in one. IDTrack's rule (idtrack.ids.NUMBERED_SUFFIX): an
# item that is another item of the same batch with "-", "_" or "." and a number appended may be answered as that
# item's copy, within one batch only; such items are tied, through chains too (TP53, TP53-1, TP53-1-2), and each
# tied group goes whole into one request.
batches <- function(identifiers, size) {
  root <- setNames(identifiers, identifiers)
  find <- function(name) {
    while (root[[name]] != name) name <- root[[name]]
    name
  }
  for (name in identifiers) {
    found <- regmatches(trimws(name), regexec("^(.+)([-_.])([0-9]+)$", trimws(name)))[[1]]
    if (length(found) && found[2] %in% identifiers) root[[find(name)]] <- find(found[2])
  }
  distinct <- unique(identifiers)
  groups <- split(distinct, factor(vapply(distinct, find, ""), levels = unique(vapply(distinct, find, ""))))
  chunks <- list()
  chunk <- character()
  for (members in groups) {
    if (length(chunk) > 0 && length(chunk) + length(members) > size) {
      chunks[[length(chunks) + 1]] <- chunk
      chunk <- character()
    }
    chunk <- c(chunk, members)
  }
  if (length(chunk) > 0) chunks[[length(chunks) + 1]] <- chunk
  chunks
}

or_empty <- function(value) if (is.null(value)) "" else value  # a field that may be null, as text
rows <- list()
graphs <- character()
targets <- integer()
waiting <- batches(identifiers, size)
while (length(waiting) > 0) {
  chunk <- waiting[[1]]
  waiting <- waiting[-1]
  body <- list(identifiers = as.list(chunk), to_database = "HGNC Symbol")
  body$from_release <- from_release  # left out where NULL: each identifier by the default reading
  response <- tryCatch(
    call(request(paste0(base, "/organisms/", organism, "/convert/batch")) |> req_body_json(body)),
    smaller = function(refusal) {
      halves <- batches(chunk, ceiling(length(chunk) / 2))  # a name and its copies stay together
      if (length(halves) == 1) stop(refusal)
      waiting <<- c(halves, waiting)
      NULL
    }
  )
  if (is.null(response)) next
  graphs <- union(graphs, resp_header(response, "Idtrack-Graph-Digest"))  # the graph that answered
  for (result in resp_body_json(response)$results) {
    targets <- union(targets, result$to_release)
    answered <- result$status %in% c("converted", "tie")  # only these answer in the database asked
    best <- if (answered) Filter(\(c) c$best, result$candidates) else list()
    rows[[result$query_id]] <- data.frame(
      query = result$query_id, status = result$status,
      best = paste(vapply(best, \(c) c$target, ""), collapse = ";"),
      match = or_empty(result$match),  # how the string was read: synonym:, copy:, ...
      route = or_empty(result$route),  # what the answer rests on: same_id, gene_record, transcript_record, inferred
      change = or_empty(result$change),  # what became of the identifier
      decided_by = or_empty(result$decided_by),
      # what to review before relying on the answer (tone "warning"); the facts are left out
      warnings = paste(vapply(Filter(\(n) n$tone == "warning", result$notes), \(n) n$code, ""), collapse = ";")
    )
  }
}
stopifnot("the graph changed during the run" = length(graphs) == 1)

mapping <- do.call(rbind, rows[identifiers])
out <- file("mapping.tsv", "w")
writeLines(sprintf("# idtrack-web %s at %s, IDTrack %s, organism %s, graph %s, from_release %s, to_release %s",
  versions$api_version, base, versions$idtrack_version, organism, graphs, read_at, dated(targets)), out)
write.table(mapping, out, sep = "\t", quote = FALSE, row.names = FALSE)
close(out)`;
}
