"""What the codes of the answers mean (``/vocabulary``): IDTrack's own tables, and the API's tables of its own codes.

Every code IDTrack's results carry is listed from IDTrack's own table of it (:py:mod:`idtrack_web_api.adapter`), with
IDTrack's text and, for notes and step reasons, IDTrack's titles (:py:func:`idtrack_web_api.adapter.note_title`,
:py:func:`idtrack_web_api.adapter.step_title`); the codes of the other tables read as their titles once spaced
(:py:func:`idtrack_web_api.adapter.title_of`). The API keeps words only for what is its own, each marked as the API's
(``source``): its error codes, its allowances, the kinds of database of ``/organisms/{organism}/databases``, the
sections of IDTrack's limitations a note falls under (:py:mod:`idtrack_web_api.cautions`), and its reading of which
statuses answer in the database asked (:py:data:`ANSWERING_STATUSES`, tied by a test to IDTrack's statuses).
"""

from __future__ import annotations

from typing import Any

from idtrack_web_api import schemas
from idtrack_web_api.adapter import (
    AGREEMENTS,
    ASSEMBLY_RELATIONS,
    CHANGES,
    DECIDED_BY,
    EVIDENCE_KINDS,
    JOIN_METHODS,
    LIST_KINDS,
    MATCH_PREFIXES,
    MATCH_STEPS,
    METHOD_OUTCOMES,
    NOTE_CODES,
    NOTE_TONES,
    ORIGINS,
    PLACE_CLASSES,
    PLACE_RELATIONS,
    READING_REASONS,
    RELEASE_DATE_SOURCES,
    REPORT_CLASSES,
    RESULT_CLASSES,
    ROUTES,
    SHARED_IDENTIFIER_RULES,
    SHARED_IDENTIFIER_RULES_TAKEN,
    STANDARD_COLUMNS,
    STATEMENTS,
    STATUS_NOTE_CODES,
    STATUSES,
    STEP_KINDS,
    STEP_REASONS,
    note_title,
    step_title,
    title_of,
)
from idtrack_web_api.cautions import limitations_of
from idtrack_web_api.errors import ALLOWANCES, CODES, RETRY, RETRYABLE, TITLES, retry_words

#: The statuses whose best candidates answer in the database asked: the API's reading of IDTrack's meanings of
#: ``ConversionResult.status`` (every other status has no best candidate, or, for ``no_target``, the genes reached in
#: place of the missing id); a test ties it to IDTrack's statuses.
ANSWERING_STATUSES: frozenset[str] = frozenset({"converted", "tie"})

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


def _term(code: str, meaning: str | None, title: str | None = None, source: str = "idtrack") -> dict[str, Any]:
    return {
        "code": code,
        "meaning": None if meaning is None else schemas.plain_text(meaning),
        "title": title_of(code) if title is None else title,
        "source": source,
    }


def _terms(table: dict[str, str]) -> list[dict[str, Any]]:
    return [_term(code, text) for code, text in table.items()]


def vocabulary() -> dict[str, Any]:
    """Return the body of ``/vocabulary``.

    Returns:
        dict[str, Any]: As :py:class:`idtrack_web_api.schemas.VocabularyResponse` describes it.
    """
    candidate = schemas.attribute_docs(RESULT_CLASSES["Candidate"])
    return {
        "statuses": [
            {**_term(code, text), "answers_requested_database": code in ANSWERING_STATUSES}
            for code, text in STATUSES.items()
        ],
        "routes": _terms(ROUTES),
        "changes": _terms(CHANGES),
        "decided_by": _terms(DECIDED_BY),
        "agreements": _terms(AGREEMENTS),
        "origins": _terms(ORIGINS),
        "assembly_relations": _terms(ASSEMBLY_RELATIONS),
        "statements": _terms(STATEMENTS),
        "evidence_kinds": [
            {
                **_term(code, str(kind["meaning"])),
                "statement": kind["statement"],
                "origin": kind["origin"],
                "route": kind["route"],
                "step": kind["step"],
            }
            for code, kind in EVIDENCE_KINDS.items()
        ],
        "place_classes": _terms(PLACE_CLASSES),
        "notes": [
            {
                **_term(code, meaning, note_title(code)),
                "tone": tone,
                "explains_status": code in STATUS_NOTE_CODES,
                "limitations": limitations_of(code),
            }
            for code, (tone, meaning) in NOTE_CODES.items()
        ],
        "note_tones": _terms(NOTE_TONES),
        "step_kinds": _terms(STEP_KINDS),
        "step_reasons": [_term(code, text, step_title(code)) for code, text in STEP_REASONS.items()],
        "candidate_fields": _terms(candidate),
        "match_steps": _terms(MATCH_STEPS),
        "match_prefixes": _terms(MATCH_PREFIXES),
        "reading_reasons": _terms(READING_REASONS),
        "place_relations": _terms(PLACE_RELATIONS),
        "shared_identifier_rules": [
            {**_term(code, text), "taken": code in SHARED_IDENTIFIER_RULES_TAKEN}
            for code, text in SHARED_IDENTIFIER_RULES.items()
        ],
        "standard_columns": _terms(STANDARD_COLUMNS),
        "report_classes": {report: _terms(classes) for report, classes in REPORT_CLASSES.items()},
        "join_methods": _terms(JOIN_METHODS),
        "method_outcomes": _terms(METHOD_OUTCOMES),
        "list_kinds": _terms(LIST_KINDS),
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
        "database_kinds": [_term(c, t, source="idtrack-web") for c, t in DATABASE_KINDS.items()],
        "allowances": [_term(c, t, source="idtrack-web") for c, t in ALLOWANCES.items()],
    }


__all__ = ["ANSWERING_STATUSES", "DATABASE_KINDS", "vocabulary"]
