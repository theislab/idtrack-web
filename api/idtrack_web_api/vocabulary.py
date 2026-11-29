"""What the codes of the answers mean (``/vocabulary``): IDTrack's own tables, and the API's where IDTrack has none.

Every code IDTrack's results carry is listed from IDTrack's own table of it (:py:mod:`idtrack_web_api.adapter`), with
IDTrack's text wherever IDTrack gives one. Two readings IDTrack does not give as data are the API's, kept here and
nowhere else, each marked as the API's (``source``), and each tied by a test (``tests/test_vocabulary.py``) to
IDTrack's set of codes, so that a change of IDTrack fails the tests until the table follows it:

- :py:data:`STATUS_MEANINGS`: the meaning of each status (IDTrack's ``STATUSES`` holds the codes only; the words below
  restate IDTrack's documentation of ``ConversionResult.status`` and ``reasons``).
- :py:data:`CRITERION_FIELDS`: for each criterion, the ``Candidate`` fields the ranking compares and which value ranks
  first, and the parts of a field that is a tuple (IDTrack names them only in the field's text and in
  ``idtrack.engine.ranking``).
"""

from __future__ import annotations

from typing import Any, Literal

from idtrack_web_api import schemas
from idtrack_web_api.adapter import (
    BRIDGE_RULES,
    BRIDGE_RULES_TAKEN,
    CRITERIA,
    MATCH_PREFIXES,
    MATCH_STEPS,
    PLACE_RELATIONS,
    READING_REASONS,
    REASONS,
    RELEASE_DATE_SOURCES,
    RESULT_CLASSES,
    SOURCE_MODES,
    STATUSES,
    STEP_REASONS,
)
from idtrack_web_api.cautions import vocabulary_terms
from idtrack_web_api.errors import ALLOWANCES, CODES, RETRY, RETRYABLE, TITLES, retry_words

#: The meaning of each value of ``ConversionResult.status``, in the API's words: IDTrack's table ``STATUSES`` holds the
#: codes only. Each restates IDTrack's documentation of the status (its usage guide, "Outcome", and the attributes of
#: ``ConversionResult``); the keys are IDTrack's set of statuses, which a test compares.
STATUS_MEANINGS: dict[str, str] = {
    "converted": "One best answer: the identifier leads to one target in the requested database.",
    "tie": (
        "Several genes or targets are equal in all the evidence that decides; all of them are the best answer, in "
        "ascending order of gene id and target id."
    ),
    "no_target": (
        "Genes were reached at the target release, but none of the genes of the best answer has an id in the "
        "requested database: the candidates are the genes themselves, never another gene's id."
    ),
    "not_found": "The identifier is not in the graph: unknown, or of a database the graph does not include.",
    "unknown_version": (
        "An Ensembl id or a sequence accession with a version the graph does not hold; the versions that exist are "
        "listed (`known_versions`), and no other version's gene is answered."
    ),
    "no_conversion": (
        "The identifier is in the graph, but no gene at the target release descends from it (a retired id, for "
        "instance); `reasons` says why."
    ),
    "error": "In a batch: the conversion of this identifier raised an error (`error`); the batch went on.",
}

#: The statuses whose best candidates answer in the database asked (the API's reading of IDTrack's documentation of
#: ``ConversionResult.status``: every other status has no best candidate, or, for ``no_target``, the genes reached in
#: place of the missing id); a test ties it to :py:data:`STATUS_MEANINGS`.
ANSWERING_STATUSES: frozenset[str] = frozenset({"converted", "tie"})

First = Literal["yes", "lower", "higher"]

#: For each criterion of IDTrack's ``CRITERIA``: the ``Candidate`` fields the ranking compares, in order, each with the
#: value that ranks first, and for a field that is a tuple the names of its parts (each part the negated count, as the
#: field's text in IDTrack states: ``(-external ids, -transcripts, -translations)``). Read from IDTrack's ranking
#: (``idtrack.engine.ranking.make_pair``, ``decided_by``); the keys are IDTrack's criteria, which a test compares.
CRITERION_FIELDS: dict[str, tuple[tuple[str, First, tuple[str, ...] | None], ...]] = {
    "own_version": (("own_version", "yes", None),),
    "final_confidence": (("final_confidence", "lower", None),),
    "bridges": (("bridges", "lower", None),),
    "bridge_gap": (("bridge_gap", "lower", None),),
    "display_name": (("display_rank", "lower", None),),
    "entry_support": (("entry_support", "higher", None),),
    "score": (("unscored_steps", "lower", None), ("score", "higher", None)),
    "same_as_query": (("same_as_query", "yes", None),),
    "annotation": (("annotation", "lower", ("external ids", "transcripts", "translations")),),
}

#: The kinds of database of ``GET /api/v1/organisms/{organism}/databases`` (the API's reading of the graph's own
#: record: its ``label_databases`` and IDTrack's two gene namespaces), in the API's words.
DATABASE_KINDS: dict[str, str] = {
    "ensembl": (
        "One of IDTrack's two Ensembl gene namespaces: `ensembl_gene`, the gene id with its version, and "
        "`base_ensembl_gene`, without (`versioned` says which)."
    ),
    "accession": (
        "An external database whose ids are accessions (NCBI's gene numbers in `EntrezGene`, RefSeq's and UniProt's "
        "accessions); where the graph holds its labels apart, `labels` names their database."
    ),
    "label": (
        "An external database whose ids are labels (display names, symbols) rather than accessions (the graph's "
        "`label_databases`): a name authority's symbols, NCBI's official symbols, UniProt's gene names; `labels_of` "
        "names the accession databases whose labels it holds."
    ),
}

#: The modes of IDTrack's ``API.source_inference`` and what an origin is in each (its text of the argument ``mode``).
SOURCE_MODE_MEANINGS: dict[str, str] = {
    "assembly_release": "An origin is `[assembly, release]`: the release and the genome assembly it was read on.",
    "release": "An origin is a release (counted only on the assembly that serves it).",
    "assembly": "An origin is a genome assembly (its number in IDTrack's organism table).",
    "complete": "An origin is `[database, assembly, release]`.",
}

#: The names of the parts of ``Candidate.annotation`` as IDTrack's text of that field writes them (a test reads them
#: there): each part is the negated count.
ANNOTATION_TEXT = "(-external ids, -transcripts, -translations)"


def _terms(table: dict[str, str]) -> list[dict[str, Any]]:
    return [{"code": code, "meaning": schemas.plain_text(text), "source": "idtrack"} for code, text in table.items()]


def vocabulary() -> dict[str, Any]:
    """Return the body of ``/vocabulary``.

    Returns:
        dict[str, Any]: As :py:class:`idtrack_web_api.schemas.VocabularyResponse` describes it.
    """
    candidate = schemas.attribute_docs(RESULT_CLASSES["Candidate"])
    return {
        "statuses": [
            {
                "code": code,
                "meaning": STATUS_MEANINGS[code],
                "source": "idtrack-web",
                "answers_requested_database": code in ANSWERING_STATUSES,
            }
            for code in STATUSES
        ],
        "reasons": _terms(REASONS),
        "step_reasons": _terms(STEP_REASONS),
        "criteria": [
            {
                "code": code,
                "meaning": candidate.get(code),
                "source": "idtrack",
                "fields": [
                    {"field": field, "first": first, "parts": None if parts is None else list(parts)}
                    for field, first, parts in CRITERION_FIELDS[code]
                ],
            }
            for code in CRITERIA
        ],
        "candidate_fields": _terms(candidate),
        "match_steps": _terms(MATCH_STEPS),
        "match_prefixes": _terms(MATCH_PREFIXES),
        "reading_reasons": _terms(READING_REASONS),
        "place_relations": _terms(PLACE_RELATIONS),
        "bridge_rules": [
            {
                "code": code,
                "meaning": schemas.plain_text(text),
                "source": "idtrack",
                "taken": code in BRIDGE_RULES_TAKEN,
            }
            for code, text in BRIDGE_RULES.items()
        ],
        "release_date_sources": _terms(RELEASE_DATE_SOURCES),
        "errors": [
            {
                "code": code,
                "status": status,
                "title": TITLES[code],
                "meaning": text,
                "retryable": code in RETRYABLE,
                "retry_after": code in RETRY and RETRY[code][0],
                "retry": retry_words(code),
                "source": "idtrack-web",
            }
            for code, (status, text) in CODES.items()
        ],
        "database_kinds": [{"code": c, "meaning": t, "source": "idtrack-web"} for c, t in DATABASE_KINDS.items()],
        "allowances": [{"code": c, "meaning": t, "source": "idtrack-web"} for c, t in ALLOWANCES.items()],
        "source_modes": [
            {"code": mode, "meaning": SOURCE_MODE_MEANINGS[mode], "source": "idtrack-web"} for mode in SOURCE_MODES
        ],
        "cautions": vocabulary_terms(),
    }


__all__ = [
    "ANNOTATION_TEXT",
    "ANSWERING_STATUSES",
    "CRITERION_FIELDS",
    "DATABASE_KINDS",
    "SOURCE_MODE_MEANINGS",
    "STATUS_MEANINGS",
    "vocabulary",
]
