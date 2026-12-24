"""What the codes of the answers mean (``/vocabulary``): IDTrack's own tables, and the API's tables of its own codes.

Every code IDTrack's results carry is listed from IDTrack's own table of it (:py:mod:`idtrack_web_api.adapter`), with
IDTrack's text and, for notes and step reasons, IDTrack's titles (:py:func:`idtrack_web_api.adapter.note_title`,
:py:func:`idtrack_web_api.adapter.step_title`); the codes of the other tables read as their titles once spaced
(:py:func:`idtrack_web_api.adapter.title_of`), and where they do not, the title is written here
(:py:data:`WRITTEN_TITLES`). The API keeps meanings only for what is its own, each marked as the API's
(``source``): its columns of a list's table, its error codes, its allowances, the kinds of database of
``/organisms/{organism}/databases``, the sections of IDTrack's limitations a note falls under
(:py:mod:`idtrack_web_api.cautions`), and its reading of which statuses can answer in the target database
(:py:data:`ANSWERING_STATUSES`, tied by a test to IDTrack's statuses).
"""

from __future__ import annotations

import json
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
    OWN_COLUMNS,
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
from idtrack_web_api.certainty import CERTAINTIES, CLAIMS
from idtrack_web_api.errors import ALLOWANCES, CODES, RETRY, RETRYABLE, TITLES, retry_words
from idtrack_web_api.forms import TEXT_FORMS
from idtrack_web_api.had_by import NAME_KINDS

#: The statuses whose best candidates can answer in the target database: the API's reading of IDTrack's meanings of
#: ``ConversionResult.status`` (every other status has no best candidate, or, for ``no_target``, the genes reached in
#: place of the missing ID); whether one answer does is its own ``answers_requested_database``. A test ties it to
#: IDTrack's statuses.
ANSWERING_STATUSES: frozenset[str] = frozenset({"converted", "tie"})

#: The kinds of database of ``GET /api/v1/organisms/{organism}/databases`` (the API's reading of the graph's own
#: record: its ``label_databases`` and IDTrack's two gene namespaces), in the API's words.
DATABASE_KINDS: dict[str, str] = {
    "ensembl": (
        "One of IDTrack's two Ensembl gene namespaces: `ensembl_gene`, the gene ID with its version, and "
        "`base_ensembl_gene`, without (`versioned` says which)."
    ),
    "accession": (
        "An external database whose IDs are accessions (NCBI's gene numbers in `EntrezGene`, RefSeq's and UniProt's "
        "accessions); where the graph holds its labels apart, `labels` names their database."
    ),
    "label": (
        "An external database whose IDs are labels (display names, symbols) rather than accessions (the graph's "
        "`label_databases`): a name authority's symbols, NCBI's official symbols, UniProt's gene names; `labels_of` "
        "names the accession databases whose labels it holds."
    ),
}

#: What an identifier of a join can be to its gene at the releases it was read at (:py:mod:`idtrack_web_api.tenure`):
#: code to meaning, the strongest first.
IDENTIFIER_KINDS: dict[str, str] = {
    "name": (
        "The gene's name: its symbol from the organism's name authority, or the name Ensembl displays for it. "
        "`releases` are those at which it is."
    ),
    "gene_id": "The gene's Ensembl ID. `releases` are those that list it.",
    "transcript_id": "The Ensembl ID of a transcript. `releases` are those at which the gene holds it.",
    "protein_id": "The Ensembl ID of a protein. `releases` are those at which the gene holds it.",
    "synonym": "A synonym that a database records for the gene. `releases` are those at which one does.",
    "identifier": (
        "Another database's identifier of the gene, of one of its transcripts or of one of its proteins: an accession, "
        "or a name that is not the gene's in Ensembl. `releases` are those at which a database attaches it."
    ),
}


#: The titles of codes that do not read as words once spaced: by the table's key in the answer, then by code.
WRITTEN_TITLES: dict[str, dict[str, str]] = {
    "claims": {
        "name_at_date": "had the name when the list was written",
        "tie": "several genes, none ahead",
        "no_gene": "no gene, though the text leads to one",
        "symbol_today": "its symbol today",
        "name_today": "its name in a database today",
        "named_longest": "had the name longest",
        "ended": "the gene that had it longest has ended",
        "evidence": "history, transcripts or place name this gene",
        "symbol_read": "has the symbol of the gene read",
        "minority": "fewer than half of the transcripts",
        "copy": "numbered copy of a name",
        "last_release": "where the ID led at its last release",
        "other_entry": "another entry than the gene's own",
        "other_number": "can be a number of OMIM",
        "number_in_name": "the gene of the number in the name",
        "another_gene_at_release": "another gene had the name then too",
        "another_gene_today": "another gene has the name too",
        "another_gene_then": "another gene had the name",
        "many_genes": "the name of many genes",
        "last_seen": "in no database today",
        "replaced": "the ID was replaced",
        "note": "a note warns of the link",
    },
    "certainties": {"noted": "something to know"},
    "text_forms": {
        "y_copy": "Y copy",
        "authority_number": "number at the name authority",
        "ncbi_number": "NCBI gene number",
        "omim_number": "OMIM number",
        "omim_or_ncbi_number": "OMIM or NCBI number",
        "uniprot_accession": "UniProt accession",
        "uniprot_isoform": "UniProt isoform",
        "uniprot_entry_name": "UniProt entry name",
        "rnacentral": "RNAcentral ID",
        "holds_identifiers": "text that holds identifiers",
    },
    "identifier_kinds": {"gene_id": "gene ID", "transcript_id": "transcript ID", "protein_id": "protein ID"},
    "database_kinds": {"ensembl": "Ensembl"},
    "allowances": {"search_seconds": "seconds of search", "concurrent_searches": "searches at once"},
    "routes": {"same_id": "same ID"},
    "evidence_kinds": {"same_id": "same ID"},
    "match_prefixes": {"unicode": "Unicode", "par_y": "Y copy", "lrg": "LRG record"},
    "match_steps": {"version_newer_than_graph": "version newer than the graph"},
    "reading_reasons": {
        "make_unique_suffix": "number added to a repeated name",
        "same_step": "read at the same step",
        "greek_letter": "Greek letter",
    },
    "shared_identifier_rules": {
        "copy_id_of_several_genes": "copy ID of several genes",
        "copy_id_elsewhere": "copy ID elsewhere",
    },
    "join_methods": {"by_id": "by ID", "by_id_then_symbol": "by ID, then symbol", "release_aware": "release-aware"},
    "list_kinds": {"10x_h5": "10x HDF5 file", "h5ad": "AnnData file"},
    "release_date_sources": {
        "ens_release": "Ensembl's table of releases",
        "archive_list": "Ensembl's list of archives",
    },
}


def _term(code: str, meaning: str | None, title: str | None = None, source: str = "idtrack") -> dict[str, Any]:
    return {
        "code": code,
        "meaning": None if meaning is None else schemas.plain_text(meaning),
        "title": title_of(code) if title is None else title,
        "source": source,
    }


#: IDTrack's reports whose rows the api answers (a join) or a file of the site holds (the crosswalk of two releases);
#: the package makes others, which nobody meets here.
REPORTS = ("join", "crosswalk")


def _terms(table: dict[str, str], key: str, source: str = "idtrack") -> list[dict[str, Any]]:
    titles = WRITTEN_TITLES.get(key, {})
    return [_term(code, text, titles.get(code), source) for code, text in table.items()]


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
        "routes": _terms(ROUTES, "routes"),
        "changes": _terms(CHANGES, "changes"),
        "decided_by": _terms(DECIDED_BY, "decided_by"),
        "agreements": _terms(AGREEMENTS, "agreements"),
        "origins": _terms(ORIGINS, "origins"),
        "assembly_relations": _terms(ASSEMBLY_RELATIONS, "assembly_relations"),
        "statements": _terms(STATEMENTS, "statements"),
        "evidence_kinds": [
            {
                **_term(code, str(kind["meaning"]), WRITTEN_TITLES["evidence_kinds"].get(code)),
                "statement": kind["statement"],
                "origin": kind["origin"],
                "route": kind["route"],
                "step": kind["step"],
            }
            for code, kind in EVIDENCE_KINDS.items()
        ],
        "place_classes": _terms(PLACE_CLASSES, "place_classes"),
        "notes": [
            {
                **_term(code, meaning, note_title(code)),
                "tone": tone,
                "explains_status": code in STATUS_NOTE_CODES,
                "limitations": limitations_of(code),
            }
            for code, (tone, meaning) in NOTE_CODES.items()
        ],
        "note_tones": _terms(NOTE_TONES, "note_tones"),
        "step_kinds": _terms(STEP_KINDS, "step_kinds"),
        "step_reasons": [_term(code, text, step_title(code)) for code, text in STEP_REASONS.items()],
        "candidate_fields": _terms(candidate, "candidate_fields"),
        "match_steps": _terms(MATCH_STEPS, "match_steps"),
        "match_prefixes": _terms(MATCH_PREFIXES, "match_prefixes"),
        "reading_reasons": _terms(READING_REASONS, "reading_reasons"),
        "place_relations": _terms(PLACE_RELATIONS, "place_relations"),
        "shared_identifier_rules": [
            {**term, "taken": term["code"] in SHARED_IDENTIFIER_RULES_TAKEN}
            for term in _terms(SHARED_IDENTIFIER_RULES, "shared_identifier_rules")
        ],
        "standard_columns": [
            *_terms(STANDARD_COLUMNS, "standard_columns"),
            *_terms(OWN_COLUMNS, "standard_columns", "idtrack-web"),
        ],
        "report_classes": {report: _terms(REPORT_CLASSES[report], "report_classes") for report in REPORTS},
        "join_methods": _terms(JOIN_METHODS, "join_methods"),
        "method_outcomes": _terms(METHOD_OUTCOMES, "method_outcomes"),
        "list_kinds": _terms(LIST_KINDS, "list_kinds"),
        "release_date_sources": _terms(RELEASE_DATE_SOURCES, "release_date_sources"),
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
        "database_kinds": _terms(DATABASE_KINDS, "database_kinds", "idtrack-web"),
        "identifier_kinds": _terms(IDENTIFIER_KINDS, "identifier_kinds", "idtrack-web"),
        "name_kinds": _terms(NAME_KINDS, "name_kinds", "idtrack-web"),
        "text_forms": _terms(TEXT_FORMS, "text_forms", "idtrack-web"),
        "certainties": _terms(CERTAINTIES, "certainties", "idtrack-web"),
        "claims": _terms(CLAIMS, "claims", "idtrack-web"),
        "allowances": _terms(ALLOWANCES, "allowances", "idtrack-web"),
    }


def vocabulary_text() -> str:
    """Return the vocabulary as the text of ``api/vocabulary.json``, which the site's documentation is made from.

    Returns:
        str: JSON with two-space indentation and a final line break.
    """
    return json.dumps(vocabulary(), indent=2, ensure_ascii=False, allow_nan=False) + "\n"


__all__ = [
    "ANSWERING_STATUSES",
    "DATABASE_KINDS",
    "IDENTIFIER_KINDS",
    "WRITTEN_TITLES",
    "vocabulary",
    "vocabulary_text",
]
