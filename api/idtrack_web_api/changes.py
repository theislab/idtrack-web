# ruff: noqa: E501 - the Markdown texts are written one sentence or paragraph per line (Markdown is never hard-wrapped)
"""What v1 of the API promises, and its changes, each with its date: ``GET /api/v1/changes`` and the texts made from it.

The promise is what a client may rely on; the list says what a client may use since, or must know. An entry is written
with the change it describes, newest first, and dated by the day the change is published.
"""

from __future__ import annotations

from datetime import date
from typing import Literal, TypedDict

#: The day the list of changes was first published: the promise holds from then on, and what changed until then is the
#: first entry of the list.
SINCE = date(2026, 12, 23)

#: What a client of v1 may rely on, a sentence each. The guide, the reference and ``/changes`` give these words.
PROMISE: tuple[str, ...] = (
    f"The form of v1 stays, from {SINCE.day} {SINCE:%B %Y} on: endpoints, parameters and fields are added, never removed or renamed, so a client leaves out the fields it does not know.",
    "The values of an error's `code` and of the codes of an answer (`GET /api/v1/vocabulary`) keep their meaning; new ones may be added.",
    "A change that cannot be made so gets an address of its own (`/api/v2`).",
    "The answers can change with a new version of IDTrack or a new graph, so every answer names both (`Idtrack-Version`, `Idtrack-Graph-Digest`).",
    "To repeat an answer, install that version of the package and take the graph with that digest; `GET /api/v1/version` gives its address.",
)


class Change(TypedDict):
    """One change: whether something was ``added`` or ``changed``, and what a client may do or must know."""

    kind: Literal["added", "changed"]
    text: str


class Dated(TypedDict):
    """The changes published on one day."""

    date: str
    changes: list[Change]


_ADDED = (
    "`POST .../convert/batch` and `POST .../dating` take a list as text, one identifier a line (`Content-Type: text/plain`), with the arguments in the query; a list converted so is answered as a table (TSV).",
    "`POST .../dating` takes a whole list (`dating_max` of `GET /api/v1/limits`) and `to_release`, and says where to read the list: `read_at`, with the reason in `reading`. A list asked with `from_release` `infer` carries `dating`, `read_at` and `reading` too.",
    "`each_identifier` of `POST .../dating`: the releases at which each identifier of the list was found, as runs.",
    "`each_identifier` of `POST .../join`: what each identifier of the two lists is to its gene, and at which releases, as runs.",
    "`certainty` of `POST .../join`: how sure the answer of each identifier of the two lists is, as a conversion of its list says it. Each of the `rivals` of a `certainty` holds its `symbol`.",
    "`symbol` in every candidate: the gene's official symbol at the target release, whatever `to_database` asks.",
    "`symbols` in every answer: the symbol of every gene the answer names, those of its other readings too.",
    "A gene outside the reference sequence (on a haplotype, a patch or an alternative locus) has its names and its symbol in every answer; IDTrack's own table and `API.names_of` leave them out.",
    "`display_names` in every answer and in a join: the name Ensembl shows for a gene that has no symbol, with its database.",
    "`answers_requested_database` in every answer, and the last column of the table (TSV): whether it holds IDs of the database asked, or genes that have none there.",
    "`symbol_of` in every answer: the genes whose symbol the identifier is at the target release.",
    "`other_meanings` in every answer: the other genes a name stood for at other releases, where it was read without one.",
    "`other_organism` in every answer: the organism an unknown Ensembl ID is of.",
    "`path.lives` in every explained answer, and `lives` in `GET .../genes/{gene}`: when each gene ID is listed, in which versions and under which symbols, and when the identifier asked stands for it (`asked`) and is only its synonym (`synonym`), as runs of releases.",
    "`evidence=false` leaves the rows of evidence out of an answer.",
    "`warnings`, a column of the table (TSV) after IDTrack's: the codes of the notes to check.",
    "`GET .../genes-named` answers `genes`: each gene of the name, with its names at the last release, and `lives`: when each is listed and under which symbols.",
    "`GET .../genes-around`: several genes at once, each with its life, the recorded links that join it to other gene IDs, and the other gene IDs that have had its names.",
    "`GET .../names-near`: the gene names of the graph that differ by one letter from a text that is none, and the name such a text is a numbered copy of (`copy_of`).",
    'Where one identifier is to be sent, a list of one may be the text itself (`"identifiers": "TP53"`).',
    "The clients `/clients/idtrack_list.py`, `/clients/idtrack_list.R` and `/clients/idtrack_list.nf`, which convert a list of any length.",
    "`requests` of `GET /api/v1/status` counts the answers that were `searched`, sent `from_memory` and `revalidated`.",
    "`GET .../layers`: every gene ID counted by the release that lists it first, and how many of them each release lists.",
    "`commit` of `GET /api/v1/version` and of `GET /api/v1/health`: the build of the site that answers; `/health` also gives its `version`.",
    "`faults`, `faults_last_300_seconds`, `last_fault_at` and `abandoned` of `requests` of `GET /api/v1/status`: the requests the server failed to answer, and those whose client had gone, which no error count holds any more.",
    "`last_worker_exit_cause` of `GET /api/v1/status`: whether the last worker process that ended was stuck (`silent`) or `killed`.",
    "`manifest_from_cache` of `GET /api/v1/version`: whether the store of the graphs did not answer when the server started, which then serves the files it had kept.",
    "`GET /api/v1/changes`: this list.",
)
_CHANGED = (
    "`from_release` `infer` reads a list at the range its identifiers fit best only where that range spans at most 30 releases and does not hold the target release; else each identifier is read as without a source release. Before, the list was read at any range.",
    "`GET .../genes/{gene}` answers `404 unknown_gene` where the address names no gene of the graph; before, `400 unknown_identifier` or `400 invalid_argument`.",
    "Each list of a join takes `join_max` identifiers, now 1,000; before, 100. A join takes at most `join_readings_max` readings (each different identifier once for every release its list is read at): one that would take more is `413 too_many_readings`, before any search, and its `details` name each list to be read at one release. A join that needs more than the time of one request is `503 request_budget_exceeded`.",
    "The crosswalk files of a graph are at `GET /api/v1/organisms/{organism}/crosswalks`; before, in `GET /api/v1/version`.",
    "The body of a list to convert, or of a join, holds at most `list_body_max_bytes` of `GET /api/v1/limits`; before, `body_max_bytes`.",
    "The clients give each identifier its own row also where a line of the list begins with `#`, as a comment on top of it does, and stop where the rows answered are not those asked for. Before, the rows of such a list were shifted by one from that line on: convert it again.",
    'The clients ask again where an answer breaks off, and go on from their finished parts after an interruption. The one in R takes the options of the one in Python (`--to-database "HGNC Symbol"`; before, the database and the organism by their places), and the Nextflow process takes them all as its second input; before, the database alone.',
    "A cell of a list's table (TSV) that holds a `#` stands in quotes, so that a reader told to skip comments leaves out no row.",
    "`report_classes` of `GET /api/v1/vocabulary` holds the classes of the two reports that the API and its files have, `join` and `crosswalk`; before, also those of one that the Python package alone makes.",
    "`GET .../showcase` and `GET .../showcase/queries` are gone. `GET .../lineages` gives its families in one fixed order; before, some came first, counted by `focus_families`.",
)

_ADDED_SINCE = (
    "`certainty` in every answer: whether it is settled, stands with something to know, or is left to decide, why (`because`), and the genes beside it with a claim of their own (`rivals`).",
    "`certainty`, `because` and `rivals`, the last columns of the table (TSV): how sure each row is, why, and the genes beside it.",
    "`list_releases` of `POST .../convert/batch`: the releases that your whole list fits. A name that was another gene's then is `to_decide`, with `name_at_date` first in `because`. The answers are the same.",
    "`synonyms_until` in `GET /organisms` and `GET /organisms/{organism}`: the databases whose synonyms Ensembl carried only up to a release before the last, with that release. A synonym that ends there was not given up by its database.",
    "`had_by` in every answer (with `evidence=false`, in each that is not settled) and in `GET .../genes-named`: every gene that had the text, when, by which database, as its symbol, a name, a synonym or an identifier, and what the gene is at the target release. It is the same whatever release is asked.",
    "`symbols_read` in every answer: what the genes read were called there, and whose symbol that is at the target release.",
    "`form` in every answer: what a text that was not found is by its form (a variant, a number of OMIM or HGNC, a place on the genome, two names in one), and the identifiers in it to ask.",
    "`current_version` in every answer: the version an accession has at the target release, where another was asked.",
    "`authority_ids` in every answer: the numbers of its genes at the name authority (`HGNC:11998`).",
    "`not_added` in every answer, in a join and in each `certainty` of a join: the added fields that a fault of the server kept from being made. Before, one such fault failed the whole request. In the table (TSV) the `certainty` of such a row is `not_known`.",
    "`y_copies` in every answer: which of the genes beside it are copies on Y of a gene on X.",
    "`POST .../convert/genes`: the IDs of a list of genes in several databases at once, without a search of the list again.",
    "`certainties`, `claims`, `name_kinds` and `text_forms` of `GET /api/v1/vocabulary`.",
    "A table asked with `provenance=true`, and a table of the clients, names in its line `# cite` how IDTrack is cited, after IDTrack's own lines. A reader that skips a fixed number of lines skips one more.",
    "The clients in Python and R take `--graph`, the digest of the graph to convert with, and stop where the server holds another; `--parts`, a folder for the finished parts; and `--help`.",
    "`standard_columns` of `GET /api/v1/vocabulary` also names the API's own columns of the table (TSV), each with what it holds; before, IDTrack's alone.",
)
_CHANGED_SINCE = (
    "`from_release` `infer`, and `read_at` of `POST .../dating`, read names as they are used today, and a list that Ensembl's own annotation wrote at its date: one where 10% or more of the names are ones that only the annotation gives. Before, every list was read at its date. A list with Ensembl IDs for half or more of its identifiers still is, and the date is read only where it spans at most 30 releases and does not hold the target release, as before. To read any list at its date, send the releases of `dating.range` as `from_release` (`62-63`), which `reading` names too.",
    "`other_meanings` of an answer also holds the genes that had the text as a synonym or as a number, and is given for a text read at a release too; before, only for a name read without one.",
    "`GET .../genes-named` finds a name also where Ensembl gives it to a transcript or a protein of the gene, as it did with the names of NCBI and UniProt before release 63, and finds the accession of a transcript or a protein; `GET .../names-of` and `GET .../genes/{gene}` hold those names too.",
    "`/clients/idtrack_list.py` exits with 75 where the same command may do later, and with 1 where something must change; before, with 1 for both. The Nextflow process repeats a task that left with 75, from its finished parts.",
    "The balance of search time that an address can save up holds 120 seconds (`rate_search_burst_seconds` of `GET /api/v1/limits`); before, 30. What comes back a minute is as it was.",
    "The OpenAPI document leaves the answers open, as v1 adds fields and codes: the schema of an answer takes a field it does not name, and each list of codes takes another text beside those it names. Before, a client made from the document failed on what was added later. The bodies of requests still take no other key.",
    "The `title` of a code in `GET /api/v1/vocabulary` is written as a person would say it (`named_longest`: had the name longest); before, many were the code without its underscores.",
)

#: The changes by day, newest first.
CHANGES: tuple[Dated, ...] = (
    {
        "date": date(2026, 12, 24).isoformat(),
        "changes": [
            *(Change(kind="added", text=text) for text in _ADDED_SINCE),
            *(Change(kind="changed", text=text) for text in _CHANGED_SINCE),
        ],
    },
    {
        "date": SINCE.isoformat(),
        "changes": [
            *(Change(kind="added", text=text) for text in _ADDED),
            *(Change(kind="changed", text=text) for text in _CHANGED),
        ],
    },
)


def body() -> dict[str, object]:
    """Return the body of ``GET /api/v1/changes``.

    Returns:
        dict[str, object]: As :py:class:`idtrack_web_api.schemas.ChangesResponse` describes it.
    """
    return {"promise": list(PROMISE), "changes": list(CHANGES)}


def change_lines() -> list[str]:
    """Return the promise and the changes as Markdown.

    Returns:
        list[str]: The lines.
    """
    lines = [f"- {sentence}" for sentence in PROMISE]
    for day in CHANGES:
        lines += ["", f"### {day['date']}", ""]
        lines += [f"- {change['kind'].capitalize()}: {change['text']}" for change in day["changes"]]
    return lines


__all__ = ["CHANGES", "PROMISE", "SINCE", "Change", "Dated", "body", "change_lines"]
