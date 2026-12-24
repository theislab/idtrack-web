"""The organism an Ensembl ID is of, read from its prefix: ``ENSMUSG00000059552`` is a mouse gene.

Ensembl writes the species into every stable ID it gives (``ENS``, the species' letters, the letter of the feature, 11
digits; human has no letters). IDTrack converts within one organism, so an ID of another one is ``not_found`` in the
graph asked, which is true of the graph and misleading of the ID: the API says which organism it is of. The prefixes
are Ensembl's published table (https://www.ensembl.org/info/genome/stable_ids/prefixes.html) for the organisms IDTrack
has a graph of; a test holds the table to IDTrack's catalogue, and to the IDs of the graphs it can read.
"""

from __future__ import annotations

import re

from idtrack_web_api.adapter import organism_aliases

#: The letters each organism's Ensembl IDs begin with, by production name.
PREFIXES: dict[str, str] = {
    "callithrix_jacchus": "ENSCJA",
    "danio_rerio": "ENSDAR",
    "gorilla_gorilla": "ENSGGO",
    "homo_sapiens": "ENS",
    "macaca_fascicularis": "ENSMFA",
    "macaca_mulatta": "ENSMMU",
    "microcebus_murinus": "ENSMIC",
    "mus_musculus": "ENSMUS",
    "oryctolagus_cuniculus": "ENSOCU",
    "pan_troglodytes": "ENSPTR",
    "rattus_norvegicus": "ENSRNO",
    "sus_scrofa": "ENSSSC",
}
_ORGANISMS = {prefix: organism for organism, prefix in PREFIXES.items()}
#: A stable ID: the species' part, the feature (exon, gene, transcript, protein), 11 digits, perhaps a version.
_STABLE_ID = re.compile(r"(ENS[A-Z]*?)[EGPT][0-9]{11}(?:\.[0-9]+)?", re.IGNORECASE)


def organism_of_id(identifier: str) -> str | None:
    """Return the organism whose Ensembl IDs an identifier is one of, by its prefix.

    Args:
        identifier: Any identifier.

    Returns:
        str | None: The production name; ``None`` for a text that is no Ensembl ID, or one of a species not in
        :py:data:`PREFIXES`.
    """
    found = _STABLE_ID.fullmatch(identifier.strip())
    return None if found is None else _ORGANISMS.get(found.group(1).upper())


def other_organism(identifier: str, organism: str) -> str | None:
    """Return the organism an identifier is an Ensembl ID of, where that is another than the graph's.

    Args:
        identifier: Any identifier.
        organism: The graph's organism.

    Returns:
        str | None: The production name; ``None`` where the identifier says nothing of another organism.
    """
    found = organism_of_id(identifier)
    return None if found == organism else found


def other_organism_words(identifier: str, organism: str) -> str | None:
    """Return the sentence that an identifier is an Ensembl ID of another organism (:py:func:`other_organism`).

    Args:
        identifier: Any identifier.
        organism: The graph's organism.

    Returns:
        str | None: The sentence; ``None`` likewise.
    """
    found = other_organism(identifier, organism)
    if found is None:
        return None
    short = organism_aliases(found)
    return (
        f"`{identifier.strip()}` is an Ensembl ID of `{found}`{f' ({short[0]})' if short else ''}, not of "
        f"`{organism}`: IDTrack converts within one organism."
    )


__all__ = ["PREFIXES", "organism_of_id", "other_organism", "other_organism_words"]
