"""The sections of IDTrack's documented limitations that each note of an answer falls under: a page's links.

IDTrack's result says what a reader should weigh about its answer in its own words (``ConversionResult.notes``: each
note's code, tone and sentence, and the genes and releases it is about); the API passes the notes on unchanged and adds
nothing to a result. What a page adds beside a note is where to read more: the sections of IDTrack's page of
limitations (:py:mod:`idtrack_web_api.limitations`) that describe what a note of the code says. That table is the API's
(IDTrack's notes name no section), kept here and served as ``limitations`` of ``notes`` of ``/vocabulary``; a test
holds its codes to IDTrack's ``NOTE_CODES`` and every section to the page at the documentation commit.

A code is given a section where the section describes what a note of the code says (its own words or its case), so
that a reader of the note finds there how often it matters and what to do; a code whose notes no section describes has
none.
"""

from __future__ import annotations

from idtrack_web_api import limitations

#: For every code of IDTrack's ``NOTE_CODES``, in IDTrack's order: the anchors of the sections of IDTrack's limitations
#: (keys of :py:data:`idtrack_web_api.limitations.SECTIONS`) that a note of the code falls under, in the page's order.
LIMITATIONS: dict[str, tuple[str, ...]] = {
    "not_in_graph": (
        "low-9-quotation-marks",
        "databases-the-graph-does-not-hold",
        "what-idtrack-reads-of-an-identifier-and-what-its-own-database-states",
    ),
    "unknown_version": ("a-version-written-with-a-leading-zero",),
    "not_an_id_of_database": (),
    "never_active": (),
    "no_gene_at_start": (),
    "no_path_to_target": (),
    "no_id_in_final_database": (
        "a-split-gene-converted-to-an-external-database",
        "a-release-without-cross-references",
        "mgi-s-symbols-of-mouse-releases-48-to-54-that-are-havana-ids",
    ),
    "error": (),
    "read_at_another_release": (
        "a-transcript-id-read-at-another-release-than-the-one-asked",
        "a-release-without-cross-references",
    ),
    "version_not_judged": (),
    "match_synonym": (
        "symbols-typed-in-small-letters-where-symbols-are-written-in-capitals",
        "single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol",
    ),
    "match_copy": (
        "single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol",
        "a-string-that-only-looks-like-a-versioned-ensembl-id-in-a-batch",
    ),
    "match_case": ("symbols-typed-in-small-letters-where-symbols-are-written-in-capitals",),
    "match_separator": (),
    "match_version_newer_than_graph": (),
    "match_unicode": (),
    "match_punctuation": (),
    "match_par_y": (),
    "match_lrg": (),
    "match_isoform": (),
    "match_isoform_entry": (),
    "match_embedded": (),
    "bare_number": ("numbers-that-several-numbering-schemes-share",),
    "number_read": ("numbers-that-several-numbering-schemes-share",),
    "other_release": ("without-a-release-a-string-is-what-it-means-today",),
    "other_release_same_gene": (),
    "other_reading": (
        "numbers-that-several-numbering-schemes-share",
        "single-cell-suffixes-after-a-name-that-is-no-authority-s-symbol",
    ),
    "other_reading_not_followed": (),
    "also_read_same_step": (),
    "spreadsheet_date": (),
    "greek_letter": (),
    "answers_differ_in_range": ("what-dating-a-list-cannot-tell",),
    "tie": ("a-split-answers-every-recorded-successor",),
    "renamed": (),
    "name_now_another_gene": (
        "without-a-release-a-string-is-what-it-means-today",
        "a-symbol-of-the-name-authority-can-answer-another-gene",
        "symbols-typed-in-small-letters-where-symbols-are-written-in-capitals",
    ),
    "name_elsewhere": ("a-name-that-another-source-gives-another-gene",),
    "replaced": (),
    "split": (
        "a-split-gene-converted-to-an-external-database",
        "a-split-answers-every-recorded-successor",
    ),
    "merged": (),
    "lowest_score": (),
    "places_apart": ("an-id-that-ensembl-moves-to-another-place",),
    "gene_at_old_place": (),
    "contested": (),
    "id_kept_content_moved": ("an-id-kept-while-its-transcripts-moved-to-another-gene",),
    "record_contradicted": (),
    "history_places_unknown": ("places-across-an-assembly-change",),
    "mitochondrial_genome": (),
    "transcript_record": (
        "a-retired-gene-id-whose-gene-record-names-no-successor",
        "a-retired-gene-whose-accession-another-gene-holds-today",
    ),
    "same_coordinates": (),
    "shared_identifier": (
        "answers-that-only-a-bridge-reaches",
        "cross-references-of-other-databases-travel-with-an-answer-and-decide-nothing",
        "a-retired-gene-whose-accession-another-gene-holds-today",
    ),
    "shared_identifier_beside": ("answers-that-only-a-bridge-reaches",),
    "places_unknown": ("places-across-an-assembly-change",),
    "outside_reference": (
        "copies-on-patches-and-alternative-loci",
        "a-symbol-of-an-old-release-answered-with-an-lrg-record",
    ),
    "answer_gene_without_id": (),
    "listed_as_copy": (
        "copies-on-patches-and-alternative-loci",
        "the-grch37-gene-ids-of-lrg-records-list-their-answer-among-the-copies",
    ),
    "final_other_release": (),
    "one_gene": (),
    "projected_symbols": (),
    "cross_reference": ("what-idtrack-reads-of-an-identifier-and-what-its-own-database-states",),
    "target_at_other_releases": (
        "a-release-without-cross-references",
        "mgi-s-symbols-of-mouse-releases-48-to-54-that-are-havana-ids",
    ),
}


def limitations_of(code: str) -> list[str]:
    """Return the addresses of the sections of IDTrack's limitations that a note of a code falls under.

    Args:
        code: A note code (a key of :py:data:`LIMITATIONS`).

    Returns:
        list[str]: The addresses, in the page's order; empty where no section describes the code.

    Raises:
        KeyError: For a code that is not one of IDTrack's note codes.
    """
    return [limitations.url(anchor) for anchor in LIMITATIONS[code]]


__all__ = ["LIMITATIONS", "limitations_of"]
