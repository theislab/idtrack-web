#!/usr/bin/env Rscript
# Convert a list of gene identifiers of any length over IDTrack's HTTP API, and write one table.
#
#   Rscript idtrack_list.R genes.txt converted.tsv --to-database "HGNC Symbol"
#
# The list holds one identifier a line. It is dated once as a whole, sent in parts that the server accepts, and written
# as one table (tab-separated values) with one row per identifier, in the order of the list. The server is asked again
# where it says to wait, and where its answer breaks off. The finished parts stand in converted.tsv.part until the table
# is whole: the same command goes on from them after an interruption. Needs R 4.1 or later and the packages httr2 and
# jsonlite.
#
# Options: --organism, --to-database, --to-release, --from-release (93, 92-94, none, or infer: dated from the list, the
# default), --from-database, --graph, --parts, --server, each with its value, and --no-inference.
#
# For the same table next year, name the release and the data, both of which stand in the first lines of a table: with
# --to-release 116 --graph 0c48a186f46a the program converts with the graph of that digest, and stops where the server
# holds another. --parts names a folder for the finished parts, instead of the table's own.
#
# From R:
#
#   source("idtrack_list.R")
#   table <- convert_list(c("GNB2L1", "SEPT2"), to_database = "HGNC Symbol", from_release = 84)  # a data frame

server_of_idtrack <- "https://idtrack.app"

# How IDTrack is cited; the line "# cite" of a table names the version that answered too.
citation_of_idtrack <- paste(
  "Inecik, K. (2026). IDTrack: Cross-Temporal and Cross-Database Biological Identifier Mapping [Software].",
  "https://github.com/theislab/idtrack"
)

# An error with a stable code to branch on, which is also its class.
api_error <- function(code, message) {
  errorCondition(paste0(code, ": ", message), class = c(code, "idtrack_error"))
}

# What `read` makes of an answer's text (`found`), and what answered (`data`: the graph and IDTrack's version). `body`
# (lines of text) makes the request a POST. It is sent again, ten times at most, where the server says to wait and where
# no answer comes or one breaks off; twice where it needs too much time (`request_budget_exceeded`), and three times
# where `read` finds another thing than was asked for.
ask_idtrack <- function(address, read, body = NULL) {
  request <- httr2::request(address) |>
    httr2::req_user_agent("idtrack_list.R") |>
    httr2::req_timeout(120) |>
    httr2::req_error(is_error = \(answer) FALSE)
  if (!is.null(body)) {
    request <- httr2::req_body_raw(request, enc2utf8(paste(body, collapse = "\n")), "text/plain; charset=utf-8")
  }
  slow <- 0
  broken <- 0
  for (attempt in 1:10) {
    wait <- min(60, 2^(attempt - 1))
    answer <- tryCatch(httr2::req_perform(request), httr2_failure = identity)
    if (inherits(answer, "error")) {
      cause <- if (is.null(answer$parent)) answer else answer$parent
      problem <- api_error("no_answer", conditionMessage(cause))
      last <- FALSE
    } else if (httr2::resp_status(answer) < 400) {
      found <- tryCatch(read(httr2::resp_body_string(answer)), error = identity)
      if (!inherits(found, "error")) {
        data <- vapply(c("Idtrack-Graph-Digest", "Idtrack-Version"), \(name) {
          c(httr2::resp_header(answer, name), "")[1]
        }, "")
        return(list(found = found, data = unname(data)))
      }
      problem <- api_error("broken_answer", conditionMessage(found))
      broken <- broken + 1
      last <- broken == 3
    } else {
      status <- httr2::resp_status(answer)
      said <- tryCatch(jsonlite::fromJSON(httr2::resp_body_string(answer))$error, error = \(problem) NULL)
      if (is.null(said)) said <- list(code = paste0("http_", status), message = httr2::resp_status_desc(answer))
      problem <- api_error(said$code, said$message)
      slow <- slow + (said$code == "request_budget_exceeded")
      last <- slow == 2 || !(status %in% c(408, 429) || status >= 500)
      asked <- c(httr2::resp_header(answer, "Retry-After"), "")[1]
      if (grepl("^[0-9]+$", asked)) wait <- max(wait, as.numeric(asked))
    }
    if (last || attempt == 10) stop(problem)
    known <- inherits(answer, "httr2_response") && httr2::resp_status(answer) >= 400
    message("waiting ", wait, " s (", if (known) said$code else conditionMessage(problem), ")")
    Sys.sleep(wait)
  }
}

# The list's distinct identifiers in groups: a name together with its numbered copies (TP53, TP53-1), which the server
# answers together, so that they stay in one request.
groups_of <- function(identifiers) {
  distinct <- unique(identifiers)
  original <- match(sub("[-_.][0-9]+$", "", distinct), distinct)
  original[is.na(original)] <- which(is.na(original))
  while (!identical(original, original[original])) original <- original[original]  # through chains: TP53-1-2
  split(distinct, factor(original, unique(original)))
}

# Groups joined into parts of at most `size` identifiers.
parts_of <- function(tied, size) {
  part <- integer(length(tied))
  number <- 0
  room <- 0
  for (i in seq_along(tied)) {
    if (length(tied[[i]]) > room) {
      number <- number + 1
      room <- size
    }
    room <- room - length(tied[[i]])
    part[i] <- number
  }
  unname(split(tied, part))
}

# An answer's lines: what made it, the column names, and the rows, one for each of `sent` in their order. The lines
# above the column names begin with "# ". So may an identifier, and so its row: only the first run counts.
table_of <- function(answer, sent) {
  lines <- strsplit(answer, "\n", fixed = TRUE)[[1]]
  above <- made_by(lines)
  rows <- lines[seq_along(lines) > length(above) + 1]
  first <- sub("\t.*", "", rows)
  quoted <- startsWith(first, '"')
  first[quoted] <- gsub('""', '"', substring(first[quoted], 2, nchar(first[quoted]) - 1), fixed = TRUE)
  if (!identical(first, sent)) {
    stop("the ", length(rows), " rows answered are not those of the ", length(sent), " identifiers sent")
  }
  list(above = above, columns = lines[length(above) + 1], rows = rows)
}

# The first lines of a table, each beginning with "# ", which say what made it.
made_by <- function(lines) lines[cumprod(startsWith(lines, "# ")) == 1]

# The answers of a run as they come, kept in a file, so that an interrupted run goes on from them: a line of JSON each,
# with the key of what was asked (the answers to another list, with other options, of another server or of other data
# are passed over). Without a path they are held for this run alone.
kept_in <- function(path, asked) {
  key <- rlang::hash(asked)
  answers <- list()
  if (!is.null(path)) {
    text <- readBin(path, "raw", file.size(path))
    if (length(text) && text[length(text)] != charToRaw("\n")) cat("\n", file = path, append = TRUE)  # cut off
    for (line in readLines(path, encoding = "UTF-8", warn = FALSE)) {
      answer <- tryCatch(jsonlite::fromJSON(line, simplifyVector = FALSE), error = \(problem) NULL)
      if (identical(answer$of, key)) answers <- c(answers, list(answer))
    }
  }
  list(
    with = \(field) Filter(\(answer) field %in% names(answer), answers),
    add = \(...) {
      line <- jsonlite::toJSON(list(of = key, ...), auto_unbox = TRUE, null = "null")
      answers <<- c(answers, list(jsonlite::fromJSON(line, simplifyVector = FALSE)))
      if (!is.null(path)) {
        file <- file(path, "ab")
        on.exit(close(file))
        writeLines(line, file, useBytes = TRUE)
      }
    },
    clear = \() {
      answers <<- list()
      if (!is.null(path)) file.create(path)
    }
  )
}

# When a list was written and the releases it fits, dated once and whole. A longer list than the server dates (`count`)
# is dated by identifiers spread evenly over it.
date_whole <- function(address, distinct, count, kept) {
  if (!length(kept$with("dating"))) {
    count <- min(length(distinct), count)
    sample <- distinct[floor((seq_len(count) - 1) * length(distinct) / count) + 1]
    found <- ask_idtrack(address, from_json, sample)$found
    fits <- found$dating$range
    kept$add(
      read_at = found$read_at, list_releases = if (!is.null(fits)) paste0(fits$first, "-", fits$last),
      dating = found$dating$sentence, reading = found$reading
    )
  }
  kept$with("dating")[[1]]
}

# The row of every identifier, asked in parts of at most `size`; those kept are not asked again.
convert_parts <- function(address, tied, size, data, kept) {
  distinct <- unlist(tied, use.names = FALSE)
  rows <- character(length(distinct))
  for (answer in kept$with("rows")) rows[match(unlist(answer$names), distinct)] <- unlist(answer$rows)
  if (any(nzchar(rows))) message(sum(nzchar(rows)), " of ", length(distinct), " identifiers, by an earlier run")
  done <- distinct[nzchar(rows)]
  waiting <- parts_of(Filter(\(group) !group[1] %in% done, tied), size)
  while (length(waiting)) {
    part <- waiting[[1]]
    waiting <- waiting[-1]
    sent <- unlist(part, use.names = FALSE)
    read <- \(text) table_of(text, sent)
    answer <- tryCatch(ask_idtrack(address, read, sent), request_budget_exceeded = \(problem) {
      if (length(part) == 1) stop(problem)
      NULL
    })
    if (is.null(answer)) {  # too much work for one request: sent in halves
      half <- length(part) %/% 2
      waiting <- c(list(part[seq_len(half)], part[-seq_len(half)]), waiting)
      next
    }
    table <- answer$found
    kept$add(made = I(table$above), columns = table$columns, names = I(sent), rows = I(table$rows))
    if (!identical(answer$data, data) || table$columns != kept$with("rows")[[1]]$columns) {
      kept$clear()
      stop(api_error("server_changed", "the server's data or version changed during the run; run it again"))
    }
    rows[match(sent, distinct)] <- table$rows
    message(sum(nzchar(rows)), " of ", length(distinct), " identifiers")
  }
  stats::setNames(rows, distinct)
}

from_json <- function(text) jsonlite::fromJSON(text, simplifyVector = FALSE)

# Stop where the server's graph (`held`) is not the one named by the first 12 characters or more of its digest.
check_graph <- function(graph, held, organism) {
  if (is.null(graph)) return(invisible())
  if (nchar(graph) < 12) {
    stop(api_error("no_digest", paste0("a graph is named by 12 or more characters of its digest, not by '", graph, "'")))
  }
  if (!startsWith(held, tolower(graph))) {
    stop(api_error("other_graph", paste0(
      "the server converts ", organism, " with the graph ", held, ", not ", graph,
      ". The Python package converts with the one you name: idtrack fetch --digest ", graph
    )))
  }
}

# Convert a list and return the lines of its table: those that say what made it, each beginning with "#", the column
# names, then one row per identifier in the order given. `from_release`: the release the list was written at (93), a
# range ("92-94"), "infer" (dated from the list) or NULL (each identifier is read where it holds at the target release,
# else at the last release that had it). `to_database` NULL: Ensembl gene IDs; `to_release` NULL: the last release the
# server holds. `inference` FALSE: Ensembl's gene and transcript history alone, without IDTrack's inferred links.
# `graph`: the digest of the graph to convert with, or its first 12 characters or more; where the server holds another,
# nothing is converted. `kept`: a file for the finished parts, from which the same call goes on after an interruption;
# it stays until you remove it.
convert_lines <- function(identifiers, to_database = NULL, organism = "homo_sapiens", to_release = NULL,
                          from_release = "infer", from_database = NULL, server = server_of_idtrack,
                          inference = TRUE, graph = NULL, kept = NULL) {
  identifiers <- gsub("\ufeff", "", enc2utf8(as.character(identifiers)), fixed = TRUE)  # a file's byte order mark
  identifiers <- trimws(identifiers, whitespace = "[\\h\\v]")
  identifiers <- identifiers[nzchar(identifiers)]
  if (!length(identifiers)) stop(api_error("empty_list", "the list holds no identifier"))
  if (!is.null(kept)) {
    if ((!file.exists(kept) && !suppressWarnings(file.create(kept))) || file.access(kept, 2) != 0) {
      stop(api_error("no_table", paste("cannot write", kept)))
    }
  }
  done <- NULL
  ended <- FALSE
  on.exit(if (!is.null(kept) && file.exists(kept)) {
    if (!file.size(kept)) {
      unlink(kept)
    } else if (!ended && !is.null(done) && length(done$with("of"))) {
      message("What is done is kept in ", kept, ": asked again, the run goes on from there.")
    }
  })
  api <- paste0(sub("/+$", "", server), "/api/v1")
  lists <- paste0(api, "/organisms/", utils::URLencode(organism, reserved = TRUE))
  limits <- ask_idtrack(paste0(api, "/limits"), from_json)$found
  data <- ask_idtrack(lists, from_json)$data
  check_graph(graph, data[1], organism)
  asked <- list(
    from_release = from_release, to_release = to_release, to_database = to_database, from_database = from_database,
    inference = if (!inference) "false"
  )
  done <- kept_in(kept, list(lists, data, lapply(asked, as.character), identifiers))
  tied <- groups_of(identifiers)

  said <- list()
  if (identical(from_release, "infer")) {
    address <- httr2::url_modify_query(paste0(lists, "/dating"), to_release = to_release)
    dated <- date_whole(address, unlist(tied, use.names = FALSE), limits$dating_max, done)
    asked[c("from_release", "list_releases")] <- list(dated$read_at, dated$list_releases)
    said <- dated[c("dating", "reading")]
    message("Dating: ", said$dating, ".\n", said$reading)
  }
  address <- httr2::url_modify_query(paste0(lists, "/convert/batch"), !!!asked, provenance = "true")
  rows <- convert_parts(address, tied, limits$batch_max, data, done)

  # What made the table, as IDTrack writes and reads it, for the whole list rather than for its first part.
  answers <- done$with("rows")
  header <- unlist(answers[[1]]$made)
  requests <- paste0("# command idtrack_list.R, ", length(answers), " requests to ", server)
  header[startsWith(header, "# command ")] <- requests
  options <- startsWith(header, "# options ")
  made <- c(from_json(sub("# options ", "", header[options], fixed = TRUE)), said)
  header[options] <- paste("# options", jsonlite::toJSON(made, auto_unbox = TRUE, null = "null"))
  ended <- TRUE
  c(header, answers[[1]]$columns, unname(rows[match(identifiers, names(rows))]))
}

# Convert a list and return its table as a data frame, one row per identifier in the order given; its attribute
# "made_by" holds the lines that say what made it. The arguments are those of convert_lines.
convert_list <- function(...) {
  lines <- convert_lines(...)
  above <- made_by(lines)
  rows <- lines[seq_along(lines) > length(above)]
  table <- utils::read.delim(text = rows, colClasses = "character", na.strings = NULL, check.names = FALSE)
  attr(table, "made_by") <- above
  table
}

# The lines of a file, whatever ends them: UTF-8, or as spreadsheets write text, UTF-16 or Windows-1252.
lines_of <- function(path) {
  if (!file.exists(path)) stop(api_error("no_list", paste("there is no file", path)))
  file <- file(path, "rb")
  on.exit(close(file))
  data <- raw()
  while (length(more <- readBin(file, "raw", 1e6))) data <- c(data, more)
  text <- NA
  if (length(data) > 1 && paste(data[1:2], collapse = "") %in% c("fffe", "feff")) {
    text <- iconv(list(data), "UTF-16", "UTF-8")
  } else if (!any(data == 0)) {
    text <- iconv(list(data), "UTF-8", "UTF-8")
    if (is.na(text)) text <- iconv(list(data), "CP1252", "UTF-8")
  }
  if (is.na(text)) stop(api_error("not_text", "the list is not a text file with one identifier a line"))
  strsplit(text, "\r\n|\r|\n")[[1]]
}

# Convert a list into a file, which appears once it is whole; until then the finished parts stand beside it, or in the
# folder `parts`, which may outlast the one the table is written in.
convert_into <- function(path, ..., parts = NULL) {
  if (dir.exists(path)) stop(api_error("no_table", paste(path, "is a folder; name the file to write")))
  if (!is.null(parts) && !dir.exists(parts) && !dir.create(parts, recursive = TRUE, showWarnings = FALSE)) {
    message("no folder for the finished parts, which stand beside the table instead: ", parts)
    parts <- NULL
  }
  if (is.null(parts)) parts <- dirname(path)
  part <- file.path(parts, paste0(basename(path), ".part"))
  new <- paste0(path, ".new")
  writeLines(convert_lines(..., kept = part), new, useBytes = TRUE)
  if (!file.rename(new, path)) stop(api_error("no_table", paste("cannot write", path)))
  unlink(part)
}

# Run as a script: the list, the table to write, and the options.
if (sys.nframe() == 0 && !interactive()) {
  given <- commandArgs(trailingOnly = TRUE)
  takes <- paste0("--", c(
    "organism", "to-database", "to-release", "from-release", "from-database", "graph", "parts", "server"
  ))
  files <- character()
  options <- list()
  while (length(given)) {
    if (given[1] == "--no-inference") {
      options$inference <- FALSE
      given <- given[-1]
    } else if (given[1] %in% takes && length(given) > 1) {
      options[[gsub("-", "_", substring(given[1], 3))]] <- given[2]
      given <- given[-(1:2)]
    } else {
      files <- c(files, given[1])
      given <- given[-1]
    }
  }
  if (length(files) != 2 || any(startsWith(files, "--"))) {
    named <- paste0("[", takes, " VALUE]", collapse = " ")
    usage <- paste("usage: Rscript idtrack_list.R genes.txt converted.tsv [--no-inference]", named)
    if (identical(files, "--help")) {
      cat(usage, "\n\nTo cite: ", citation_of_idtrack, "\n", sep = "")
      quit(status = 0)
    }
    stop(usage, call. = FALSE)
  }
  if (identical(options$from_release, "none")) options["from_release"] <- list(NULL)
  do.call(convert_into, c(list(files[2], lines_of(files[1])), options))
}
