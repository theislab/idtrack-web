"""The schemas of the API's requests and responses.

The results of IDTrack (:py:data:`idtrack_web_api.adapter.RESULT_CLASSES`) are frozen dataclasses whose
``to_dict()`` is what the API sends, unchanged. Their response schemas are made here from those dataclasses: one
field per dataclass field that ``to_dict()`` writes, in the same order, every field required (``to_dict()`` writes
every key), with the field's text from the dataclass's docstring. So the schema follows IDTrack exactly, and a change
of IDTrack's results shows as a change of ``api/openapi.json``, which a test compares with what the app serves.
"""

from __future__ import annotations

import dataclasses
import importlib
import inspect
import re
import types
import typing
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, create_model

from idtrack_web_api.adapter import (
    ANNOTATION_NAMES,
    COPY_SUFFIX_WORDS,
    DATABLE_YEARS,
    IDS_PERCENT,
    JOIN_COLUMNS,
    JOIN_NUMBER_COLUMNS,
    JOIN_TABLE_COLUMNS,
    JOIN_TOP,
    JOIN_TOP_COLUMNS,
    OWN_NAMES_PERCENT,
    READ_AT_RELEASES_MAX,
    RESULT_CLASSES,
    STANDARD_COLUMNS,
    release_dates,
)
from idtrack_web_api.around import NAMED_LISTED
from idtrack_web_api.had_by import HAD_MOST
from idtrack_web_api.lanes import QUEUES
from idtrack_web_api.lives import NAMED_MOST

_STRICT = ConfigDict(extra="forbid", strict=True, frozen=True)


def points(first: str, *items: str) -> str:
    """Return the text of an argument: one short sentence that says what it is, then its rules as a list.

    Args:
        first: The sentence.
        items: The rules, one sentence or two each.

    Returns:
        str: Markdown.
    """
    return "\n".join([first, "", *(f"- {item}" for item in items)]) if items else first


_ATTRIBUTE = re.compile(r"^(?P<name>[A-Za-z_][A-Za-z0-9_]*) \((?P<type>.+?)\): (?P<text>.*)$")


_ROLE = re.compile(r":py:\w+:`~?([^`]+)`")
_LITERAL = re.compile(r"``([^`]+)``")
#: Python's spellings of JSON's literals, as code spans of IDTrack's texts write them, and JSON's: the API's answers
#: carry JSON, so its texts name JSON's values.
_JSON_WORDS = {"None": "null", "True": "true", "False": "false"}
_JSON_SPELLING = re.compile(r"`(None|True|False)`")


#: Where the fields of IDTrack's result classes stand in an answer of the API (a step's in several places: its name).
_IN_JSON = {
    "ConversionResult": "",
    "Candidate": "candidates[].",
    "OtherReading": "other_readings[].",
    "ExplainedPath": "path.",
    "PathStep": "",
    "SharedIdentifierCheck": "path.shared_identifiers[].",
    "Note": "notes[].",
    "EvidenceRow": "evidence[].",
    "ListDate": "dating.",
}
_FIELDS = {
    f"{name}.{field.name}": f"{place}{field.name}"
    for name, place in _IN_JSON.items()
    for field in dataclasses.fields(RESULT_CLASSES[name])
}
_CODE = r"`[^`]+`"
#: What only Python has of the results: the functions of their module, and the methods and properties of their classes.
_FUNCTIONS = "|".join(
    sorted(
        {
            name
            for owner in (inspect.getmodule(RESULT_CLASSES["Candidate"]), *RESULT_CLASSES.values())
            for name, held in vars(owner).items()
            if inspect.isfunction(held) or isinstance(held, property)
        }
        - {field.name for cls in RESULT_CLASSES.values() for field in dataclasses.fields(cls)}
    )
)
#: A code span of a dotted name (of the package or of one of its classes) or of one of those.
_IN_PYTHON = rf"`(?:idtrack\.[\w.]+|[A-Z]\w*\.\w+|{_FUNCTIONS})(?:\(\))?`"
#: A number that the package has by name.
_CONSTANT = re.compile(r"`(idtrack\.\w+)\.([A-Z_]+)`")
#: The bracket with which the meaning of a column names the field of the same name (``match``).
_ITSELF = re.compile(rf" \(`[A-Z]\w*\.(?:{'|'.join(STANDARD_COLUMNS)})`\)")
#: A bracket that such a name leads, the end of a bracket that is one, and a clause or a sentence whose subject it is.
_FOR_PYTHON = re.compile(
    rf" \((?:[^()`]*: |as )?{_IN_PYTHON}(?:[^()`]|{_CODE})*\)"
    rf"|[,;] {_IN_PYTHON}(?=\))"
    rf"|; {_IN_PYTHON}(?:[^.;`]|{_CODE})*(?=[.;])"
    rf"|(?<=\.) {_IN_PYTHON}(?:[^.`]|{_CODE})*\."
)


def plain_text(text: str) -> str:
    """Return docstring text as a client of the API reads it, who has no Python.

    Args:
        text: Docstring text.

    Returns:
        str: The text with ``:py:attr:`~a.b``` as ```b``` (the last part where the docstring asks for it with ``~``,
        else the whole name) and double back quotes as single ones; Python's ``None``, ``True`` and ``False`` in code
        spans as JSON's ``null``, ``true`` and ``false``; a field of a result (``Candidate.links``) by its place in
        the answer (``candidates[].links``); a number of the package by its value; and without what only names a
        function or a class of the package.
    """

    def role(match: re.Match[str]) -> str:
        name = match.group(1)
        return f"`{name.rsplit('.', 1)[-1]}`" if match.group(0).count("`~") else f"`{name}`"

    def number(match: re.Match[str]) -> str:
        value = getattr(importlib.import_module(match.group(1)), match.group(2))
        return str(value) if isinstance(value, int) else match.group(0)

    text = _ITSELF.sub("", _LITERAL.sub(r"`\1`", _ROLE.sub(role, text)))
    text = re.sub(_CODE, lambda m: f"`{_FIELDS.get(m.group(0)[1:-1], m.group(0)[1:-1])}`", text)
    text = _FOR_PYTHON.sub("", _CONSTANT.sub(number, text))
    return _JSON_SPELLING.sub(lambda m: f"`{_JSON_WORDS[m.group(1)]}`", text)


def attribute_docs(cls: type) -> dict[str, str]:
    """Return the text of each attribute of a Google-style ``Attributes:`` section of a class's docstring.

    Args:
        cls: The class.

    Returns:
        dict[str, str]: Attribute name to its text, continuation lines joined by single spaces.
    """
    doc = inspect.getdoc(cls) or ""
    lines = doc.splitlines()
    try:
        start = lines.index("Attributes:") + 1
    except ValueError:
        return {}
    docs: dict[str, str] = {}
    current: str | None = None
    for line in lines[start:]:
        if line and not line.startswith(" "):
            break
        stripped = line.strip()
        if not stripped:
            continue
        indent = len(line) - len(line.lstrip(" "))
        match = _ATTRIBUTE.match(stripped) if indent == 4 else None
        if match:
            current = match["name"]
            docs[current] = match["text"].strip()
        elif current is not None:
            docs[current] += " " + stripped
    return {name: plain_text(text) for name, text in docs.items()}


def _summary(cls: type) -> str:
    """Return the docstring of a class up to its ``Attributes:`` section."""
    doc = inspect.getdoc(cls) or ""
    return plain_text(doc.split("\nAttributes:")[0].strip())


_MODELS: dict[type, type[BaseModel]] = {}


class GeneRunsVersion(BaseModel):
    """One version of a gene ID and the runs of releases it is listed at."""

    model_config = _STRICT
    version: int = Field(..., description="The version's number.")
    active: list[tuple[int, int]] = Field(
        ..., description="The runs of releases that list this version, `[first, last]` each, ascending."
    )


class GeneRunsName(BaseModel):
    """A symbol of a gene and the runs of releases at which it is the gene's."""

    model_config = _STRICT
    name: str = Field(..., description="The symbol, as the database spells it there.")
    database: str = Field(..., description="The symbol database that gives it.")
    releases: list[tuple[int, int]] = Field(..., description="The runs of releases, `[first, last]` each, ascending.")


class GeneRuns(BaseModel):
    """The life of one gene ID over the graph's releases, as runs: what a drawing of a path needs around the path.

    A life is the ID's, all its versions together: where Ensembl lists it, before the release read and after the
    target release too. Every run is counted on the assembly that serves the release.
    """

    model_config = _STRICT
    gene: str = Field(..., description="The Ensembl gene ID, without version.")
    active: list[tuple[int, int]] = Field(
        ..., description="The runs of releases that list the gene ID, `[first, last]` each, ascending."
    )
    versions: list[GeneRunsVersion] = Field(..., description="Its versions, ascending, each with its runs.")
    names: list[GeneRunsName] = Field(
        ...,
        description=(
            "Its symbols by first release: at each release those of the first of the organism's symbol databases "
            "(`symbol_databases` of `GET .../databases`, in that order) that gives the gene one there, no synonym. A "
            "release without a symbol is in none of them; a database that gives two at one release has both."
        ),
    )
    asked: list[tuple[int, int]] = Field(
        ...,
        description=(
            "The runs of releases at which the identifier asked stands for this gene: as its ID, its name or synonym, "
            "or an identifier attached to the gene, to one of its transcripts or to one of its proteins. Empty where "
            "it never does (a gene reached only by history or by an inferred link)."
        ),
    )
    synonym: list[tuple[int, int]] = Field(
        ...,
        description=(
            "The runs of `asked` at which the identifier is only a synonym of the gene: a database records it beside "
            "the gene's own name, and none gives it as the name."
        ),
    )


class DatabaseName(BaseModel):
    """A name in one database."""

    model_config = _STRICT
    database: str = Field(..., description="The database.")
    name: str = Field(..., description="The name, as the database writes it.")


class OtherMeaning(BaseModel):
    """Other genes that had the text at releases at which none of the answer's genes had it."""

    model_config = _STRICT
    databases: list[str] = Field(..., description="The databases that gave them the text there.")
    releases: list[int] = Field(..., description="The releases at which they did, ascending.")
    named: list[str] = Field(
        ..., description="The Ensembl ID, without version, of each gene that had the text at one of these releases."
    )
    genes: list[str] | None = Field(
        ...,
        description=(
            "The genes that these lead to at the target release, with their versions; `null` where that search needed "
            "more than its budget."
        ),
    )


class GivenBy(BaseModel):
    """What one database gave a gene the text as, and when."""

    model_config = _STRICT
    database: str = Field(..., description="The database.")
    kind: str = Field(..., description="What the text is to the gene there, a key of `name_kinds` of the vocabulary.")
    of: Literal["gene", "transcript", "translation"] = Field(
        ...,
        description=(
            "What the database's entries are of: a number of a transcript is its gene's only through the transcript."
        ),
    )
    releases: list[tuple[int, int]] = Field(
        ..., description="The runs of releases at which it did, each its first and last release."
    )


class Bearer(BaseModel):
    """A gene that had the text, as a name, a synonym or an identifier."""

    model_config = _STRICT
    gene: str = Field(..., description="The Ensembl gene ID, without version.")
    given_by: list[GivenBy] = Field(
        ..., description="What each database gave it as: names before synonyms, each by its first release."
    )
    genes: list[str] | None = Field(
        ...,
        description=(
            "The genes that this gene ID leads to at the target release, with their versions: itself where it is "
            "listed there; empty where it leads to none; `null` where that search needed more than its budget."
        ),
    )


class HadBy(BaseModel):
    """Every gene that had a text, over all releases of the graph and whatever release the text was read at."""

    model_config = _STRICT
    count: int = Field(..., description="How many gene IDs had it.")
    genes: list[Bearer] = Field(
        ...,
        description=(
            f"Each of them, by the first release at which it had the text; empty where more than {HAD_MOST} had it: "
            "such a text names a kind of gene."
        ),
    )


class SymbolRead(BaseModel):
    """What a gene an identifier was read as was called there, and whose symbol that is at the target release."""

    model_config = _STRICT
    gene: str = Field(
        ...,
        description="The gene read, with its version: one of `answer_read`, or, where no gene came back, one that the "
        "identifier stood for at the release read.",
    )
    symbol: str = Field(..., description="Its symbol by the organism's name authority.")
    release: int = Field(
        ..., description="The release at which it had it: the one read, or the nearest at which the gene ID had one."
    )
    symbol_of: list[str] = Field(
        ..., description="The genes whose symbol it is at the target release, with their versions."
    )


class TextForm(BaseModel):
    """What a text is by its form, and the identifiers to ask in its place."""

    model_config = _STRICT
    code: str = Field(..., description="The form, a key of `text_forms` of the vocabulary.")
    identifiers: list[str] = Field(
        ...,
        description="Those that the text holds or stands for and the graph has, in the order of the text: ask one.",
    )


class Rival(BaseModel):
    """A gene beside an answer with a claim of its own on the text, or on the gene it was read as."""

    model_config = _STRICT
    gene: str = Field(..., description="The gene at the target release, with its version.")
    claims: list[str] = Field(..., description="What speaks for it, keys of `claims` of the vocabulary.")
    symbol: str | None = Field(..., description="Its symbol at the target release; `null`: it has none.")


class Certainty(BaseModel):
    """Whether an answer is settled, or someone has to decide."""

    model_config = _STRICT
    code: str = Field(..., description="A key of `certainties` of the vocabulary.")
    because: list[str] = Field(
        ...,
        description=(
            "Why it is left to decide, or what there is to know of it: keys of `claims` of the vocabulary; empty where "
            "it is settled."
        ),
    )
    rivals: list[Rival] = Field(
        ...,
        description="The genes beside the answer with a claim: first the one that had the text at the date of its list "
        "(`name_at_date`), then the one of the number in it (`number_in_name`), then that with the most.",
    )


class DatabaseId(BaseModel):
    """An identifier in a database."""

    model_config = _STRICT
    database: str = Field(..., description="The database, such as `HGNC`.")
    id: str = Field(..., description="The identifier, as the database writes it, such as `HGNC:11998`.")


#: The fields the API adds to IDTrack's results, by result class: the additions to IDTrack's ``to_dict()``. A batch
#: item's error carries the API's stable code of its kind, as the same input sent alone would be answered (the
#: frontend and other programs branch on codes, not on IDTrack's class names); a path and a gene's page carry the
#: lives of their genes (:py:mod:`idtrack_web_api.lives`), which a drawing of them needs.
API_FIELDS: dict[str, dict[str, tuple[Any, str]]] = {
    "GraphDescription": {
        "package_version_note": (
            str | None,
            (
                "The build record's own text where it gives no version (a graph built from a source folder rather "
                "than an installed IDTrack); `package_version` is then `null`, as in `GET /api/v1/version`. `null` "
                "where the record gives a version. Added by the API to IDTrack's description."
            ),
        ),
        "synonyms_until": (
            dict[str, int],
            (
                "The databases of `synonym_databases` whose synonyms Ensembl carried only up to a release before the "
                "last one, with that release: a synonym that ends there was not given up by its database, and nothing "
                "is known of it since. Added by the API to IDTrack's description."
            ),
        ),
    },
    "Candidate": {
        "symbol": (
            str | None,
            (
                "The symbol the organism's name authority (HGNC for human, MGI for mouse) gives `gene` at the target "
                "release; several, joined by `,`; `null` where it gives none. The table's column `symbol`, "
                "added by the API to IDTrack's candidate. A gene outside the reference sequence has its symbol here "
                "and in the API's tables; IDTrack's own table leaves it empty."
            ),
        )
    },
    "ConversionResult": {
        "answers_requested_database": (
            bool,
            (
                "Whether the answer holds IDs of the database asked (`to_database`; Ensembl genes where none is "
                "given): `true` where the best candidates' `target` is one; `false` where no gene was found, and where "
                "the genes found have no ID there and stand in for it (`final_database` is then `ensembl_gene`). That "
                "is so for every `no_target`, and for a `tie` read at a range of releases whose genes have no ID "
                "there. Added by the API to IDTrack's result."
            ),
        ),
        "symbols": (
            dict[str, str],
            (
                "The symbol at the target release of every gene the answer names, by gene ID with version: those of "
                "`candidates`, `alternative_locus_genes`, `other_readings`, `had_by`, `symbols_read`, `record_answer` "
                "and `no_target_genes`. A gene without a symbol is left out. Added by the API to IDTrack's result."
            ),
        ),
        "display_names": (
            dict[str, DatabaseName],
            (
                "For the genes among those of `symbols` that have no symbol: the name Ensembl shows for the gene at "
                "the target release (its display name) and the database it is of, by gene ID with version. It is no "
                "official symbol. A gene for which Ensembl shows no name is left out. Added by the API to IDTrack's "
                "result."
            ),
        ),
        "symbol_of": (
            list[str],
            (
                "The genes whose symbol the identifier is at the target release, by the organism's name authority, by "
                "gene ID with version: those on the reference sequence or, where none of them has it, those outside. "
                "Empty for an ID and for a name that is no gene's symbol there. Where it lists other genes than the "
                "answer, the name is another gene's today: `change` says `reassigned` where that gene lies on the "
                "reference sequence, and can say `renamed` where it lies outside. Added by the API to IDTrack's result."
            ),
        ),
        "certainty": (
            Certainty | None,
            (
                "Whether the answer is settled, stands with something to know, or is left to decide, with the reasons "
                "and the genes that stand against it. One gene is not always a settled answer: IDTrack follows the "
                "record of the release read, and the name can be another gene's today. A list is sorted by it. "
                "`null` where there is no gene and none to propose. Added by the API to IDTrack's result."
            ),
        ),
        "had_by": (
            HadBy | None,
            (
                "Every gene that had the text the identifier was read as: when, by which database, and as its symbol, "
                "a name, a synonym or an identifier; with what the gene is at the target release. It does not depend "
                "on the release the text was read at, so a reader sees whether another gene had the name too, and a "
                "list made then can be asked with its release. It is the look-up of `GET .../genes-named`. Empty for "
                "an Ensembl ID; with `evidence=false`, `null` for an answer that is settled. Added by the API to "
                "IDTrack's result."
            ),
        ),
        "other_meanings": (
            list[OtherMeaning],
            (
                "Where a list made at another release means another gene: those of `had_by` that had the text at "
                "releases at which none of the answer's genes had it, as a name, a synonym or an identifier of the "
                "gene, one entry for each different gene they lead to, by release. To read the text as it was then, "
                "give one of `releases` as `from_release`. Added by the API to IDTrack's result."
            ),
        ),
        "symbols_read": (
            list[SymbolRead],
            (
                "What each gene of `answer_read` was called where it was read, and whose symbol that is at the target "
                "release. Where that is a gene beside the answer, the symbol went elsewhere than the answer did. Where "
                "no gene came back, the same of the genes that the identifier stood for there. "
                "Empty for an identifier read at the target release. Added by the API to IDTrack's result."
            ),
        ),
        "current_version": (
            str | None,
            (
                "For an accession asked with a version (`NM_000492.3`): the accession with the version its database "
                "gives it at the target release (`NM_000492.4`), where that is another one. Else `null`. Added by the "
                "API to IDTrack's result."
            ),
        ),
        "authority_ids": (
            dict[str, DatabaseId],
            (
                "The number of each gene of the answer at the organism's name authority (`HGNC:11998`), at the target "
                "release, by gene ID with version. A gene without one is left out. Added by the API to IDTrack's "
                "result."
            ),
        ),
        "y_copies": (
            list[str],
            (
                "Of the genes that the answer names beside its own (`alternative_locus_genes`, `symbol_of`, "
                "`symbols_read`, `had_by`), those that are the copies on Y of a gene on X, in a region that X and Y "
                "share. They lie on the reference sequence, but for reads the two are one gene. Added by the API to "
                "IDTrack's result."
            ),
        ),
        "form": (
            TextForm | None,
            (
                "What a text that was not found is by its form (a variant, a number of OMIM, a place on the genome, "
                "two names in one), and which identifiers in it to ask; also of six digits that begin with 1 to 6, "
                "found or not, since OMIM's numbers look so. IDTrack read none of it: the status stays as it is. Else "
                "`null`. Added by the API to IDTrack's result."
            ),
        ),
        "other_organism": (
            str | None,
            (
                "For an identifier the graph does not hold (`not_found`): the organism (`mus_musculus`) whose Ensembl "
                "IDs begin as it does, where that is another than the graph's; IDTrack stays within one organism: "
                "ask that organism's graph. Else `null`. Added by the API to IDTrack's result."
            ),
        ),
        "not_added": (
            list[str],
            (
                "The fields added by the API that a fault of the server kept from being made for this answer, by name "
                "(`certainty`, `path.lives`); empty as a rule. Such a field holds `null` or nothing here, which then "
                "says that it is not known, and not that there is none; where `symbols` is named, a candidate's "
                "`symbol` is not known either. IDTrack's own answer is whole. Added by the API to IDTrack's result."
            ),
        ),
    },
    "ErrorInfo": {
        "code": (
            str,
            (
                "The API's stable code of the error (one of the error codes of `GET /api/v1/vocabulary`, as the same "
                "identifier sent alone to `/convert` would be answered: `missing_value` for an empty one or a "
                "spelling of a missing value, `search_budget_exceeded` for a search over its budget, `internal_error` "
                "for a fault). Added by the API to IDTrack's error record."
            ),
        )
    },
    "ExplainedPath": {
        "lives": (
            list[GeneRuns],
            (
                "The life of each gene ID the steps pass, over all releases of the graph, in the order they first meet "
                "it; where no step passes a gene, of the genes the identifier stands for at the release it is read "
                "at. Added by the API to IDTrack's explained path."
            ),
        )
    },
    "GeneLife": {
        "lives": (
            list[GeneRuns],
            (
                "The gene ID's life as runs, then that of every gene ID an event `before` or `after` joins it to, in "
                "the order of those events. Added by the API to IDTrack's gene life."
            ),
        )
    },
}


def _translate(annotation: Any) -> Any:
    """Replace every result dataclass inside a type by its model."""
    if isinstance(annotation, type) and dataclasses.is_dataclass(annotation):
        return model_of(annotation)
    origin = typing.get_origin(annotation)
    if origin is None:
        return annotation
    args = tuple(_translate(a) for a in typing.get_args(annotation))
    if origin in (typing.Union, types.UnionType):
        return typing.Union[args]  # noqa: UP007 - built from a runtime tuple of types
    return origin[args]


#: The texts of IDTrack's fields that hold more in the API's answers than in IDTrack's own.
API_TEXTS: dict[str, dict[str, str]] = {
    "NameMatch": {
        "releases": (
            "The releases at which the database attaches the name to the gene, or to a transcript or a protein of it, "
            "on the assembly that serves each, ascending."
        ),
    },
    "GeneLife": {
        "names": (
            "Every name external databases give any of its versions, per database and releases, wherever the version "
            "lies: those attached to the gene itself and, of a database of genes, those that Ensembl attached to its "
            "transcripts or proteins in early releases. Sorted by database, names before synonyms, then by first "
            "release."
        ),
    },
}


def model_of(cls: type) -> type[BaseModel]:
    """Return the response model of one of IDTrack's result dataclasses (made once).

    Args:
        cls: A dataclass of :py:mod:`idtrack.results`.

    Returns:
        type[BaseModel]: The model: the dataclass's fields that ``to_dict()`` writes, in order, all required, documented
        from its docstring.

    Raises:
        TypeError: If a field of the dataclass has no text in its docstring (the schema would be undocumented).
    """
    if cls in _MODELS:
        return _MODELS[cls]
    hints = typing.get_type_hints(cls, localns=ANNOTATION_NAMES)
    docs = attribute_docs(cls)
    definitions: dict[str, Any] = {}
    for f in dataclasses.fields(cls):
        if not f.metadata.get("written", True):  # a field ``to_dict()`` leaves out
            continue
        if f.name not in docs:
            msg = f"{cls.__name__}.{f.name} has no text in the docstring of {cls.__name__}."
            raise TypeError(msg)
        text = API_TEXTS.get(cls.__name__, {}).get(f.name, docs[f.name])
        definitions[f.name] = (_translate(hints[f.name]), Field(..., description=text))
    for name, (kind, text) in API_FIELDS.get(cls.__name__, {}).items():
        definitions[name] = (kind, Field(..., description=text))
    model: type[BaseModel] = create_model(
        cls.__name__, __config__=_STRICT, __doc__=_summary(cls), __module__=__name__, **definitions
    )
    _MODELS[cls] = model
    return model


ConversionResultModel = model_of(RESULT_CLASSES["ConversionResult"])
GraphDescriptionModel = model_of(RESULT_CLASSES["GraphDescription"])
NameMatchModel = model_of(RESULT_CLASSES["NameMatch"])
GeneLifeModel = model_of(RESULT_CLASSES["GeneLife"])
ListDateModel = model_of(RESULT_CLASSES["ListDate"])
ReleaseDateModel = model_of(RESULT_CLASSES["ReleaseDate"])


# ------------------------------------------------------------------------------------------------------------------
# The API's own responses


class ValidationDetail(BaseModel):
    """One problem of a request that does not have the shape the endpoint takes."""

    model_config = _STRICT
    location: list[str | int] = Field(
        ..., description="Where the problem is: `query`, `path` or `body`, then the field."
    )
    message: str = Field(..., description="What is wrong.")
    limit: str | None = Field(
        default=None,
        description=(
            "For a request over a bound (`413`, `414`): the bound's key in `GET /api/v1/limits` (`batch_max`, "
            "`dating_max`, `join_max`, `join_readings_max`, `body_max_bytes`, `list_body_max_bytes`, "
            "`uri_max_bytes`); absent otherwise."
        ),
    )
    most: int | None = Field(default=None, description="For a request over a bound: the bound's value.")
    given: int | None = Field(
        default=None,
        description=(
            "For a request over a bound: the request's size in the bound's unit; `null` where it is not known (a "
            "body refused while it still arrives)."
        ),
    )


class Progress(BaseModel):
    """How far a request's search went before its time budget ran out."""

    model_config = _STRICT
    answered: int = Field(..., description="The items answered within the budget.")
    of: int = Field(..., description="The items the request asked for.")
    items: Literal["identifiers", "databases"] = Field(
        ...,
        description=(
            "What was counted: the distinct identifiers of a list, or the databases of `GET .../convert/each-database`."
        ),
    )


class ErrorBody(BaseModel):
    """An error: a stable code, a message that says what to change, and the request's ID."""

    model_config = _STRICT
    code: str = Field(
        ...,
        description=(
            "A stable code of the kind of error: branch on it (its meaning, title and whether to retry: `errors` of "
            "`GET /api/v1/vocabulary`)."
        ),
    )
    message: str = Field(..., description="What went wrong and what to change, in words.")
    argument: str | None = Field(..., description="The argument the error is about, where one is.")
    allowed: list[str | int] | None = Field(
        ..., description="The values the argument accepts, where they can be listed."
    )
    details: list[ValidationDetail] | None = Field(
        ...,
        description=(
            "Every problem found, for `invalid_request` and `invalid_identifier`; for a request over a bound (`413`, "
            "`414`), the bound (`limit`, `most`) and the request's size (`given`)."
        ),
    )
    request_id: str = Field(
        ...,
        description=(
            "The ID of the request (also the `X-Request-ID` header): the client's own `X-Request-ID` where it sent a "
            "well-formed one, else one the server made; quote it when reporting an internal error."
        ),
    )
    retry_after: int | None = Field(
        default=None,
        description=(
            "For an error that passes with time (`429`, `503`): the whole seconds to wait, as the `Retry-After` header "
            "says; `null` otherwise."
        ),
    )
    allowance: Literal["searches", "reads", "search_seconds", "concurrent_searches"] | None = Field(
        default=None,
        description=(
            "For `rate_limited`: which of the client's allowances it used up (`/api/v1/limits` gives each); `null` "
            "otherwise."
        ),
    )
    progress: Progress | None = Field(
        default=None,
        description=(
            "For `request_budget_exceeded` of a list or of each-database: how far the search went (`answered` of "
            "`of` `items`), so that a client can send the request again in pieces small enough; `null` otherwise."
        ),
    )


class ErrorResponse(BaseModel):
    """The body of every response that is not a success."""

    model_config = _STRICT
    error: ErrorBody = Field(..., description="The error: its code, the message, and what the request got wrong.")


#: What the build says of itself, in ``/health`` and in ``/version``.
COMMIT_TEXT = (
    "The commit of `theislab/idtrack-web` this server was built from: 40 hexadecimal digits, with `-dirty` after them "
    "where files were changed since; `null` where the build does not say (a server run from a checkout)."
)


class HealthResponse(BaseModel):
    """The server is up and its graphs are loaded."""

    model_config = _STRICT
    status: Literal["ok"] = Field(..., description="Always `ok` (a server that is not ready does not answer).")
    organisms: list[str] = Field(..., description="The organisms whose graphs this server holds.")
    version: str = Field(..., description="The version of this API (`api_version` of `GET /api/v1/version`).")
    commit: str | None = Field(..., description=COMMIT_TEXT)


class GraphFile(BaseModel):
    """A published file as the server verified it."""

    model_config = _STRICT
    key: str = Field(..., description="The key of the file in the store: `idtrack/<format>/<organism>/<sha256>.npz`.")
    sha256: str = Field(..., description="The SHA-256 of the file's bytes, verified before loading.")
    size: int = Field(..., description="The size of the file in bytes.")


class CrosswalkFileVersion(BaseModel):
    """One crosswalk file of a graph, as IDTrack's manifest of the release's crosswalks lists it."""

    model_config = _STRICT
    file: str = Field(
        ...,
        description=(
            "The file's name, as IDTrack's `tools/make_crosswalks.py` writes it: "
            "`crosswalk_<organism>_<from_release>_<to_release>[_all_ids].<format>`."
        ),
    )
    from_release: int = Field(..., description="The earlier release, whose gene IDs the table holds.")
    to_release: int = Field(..., description="The later release, at which each gene ID is answered.")
    all_ids: bool = Field(
        ...,
        description=(
            "`true`: every gene ID of `from_release`; `false`: only those no longer active at `to_release` "
            "(IDTrack's `API.crosswalk`, `all_ids`)."
        ),
    )
    format: Literal["tsv", "parquet"] = Field(..., description="The file's format.")
    rows: int = Field(..., description="The table's rows (one per gene ID).")
    bytes: int = Field(..., description="The file's size in bytes.")
    sha256: str = Field(..., description="The SHA-256 of the file's bytes, as the manifest gives it.")
    download: str | None = Field(
        ...,
        description=(
            "Where the file can be downloaded: the server's folder of the release's files (`IDTRACK_WEB_GRAPHS_URL`, "
            "where the graph files lie) and the file's name; `null` where the server offers no download."
        ),
    )


class CrosswalksResponse(BaseModel):
    """``GET /api/v1/organisms/{organism}/crosswalks``."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str = Field(..., description="The digest of the content of the graph the files were made from.")
    files: list[CrosswalkFileVersion] = Field(
        ...,
        description=(
            "The crosswalk files of the release made from this graph (IDTrack's `crosswalk_<organism>_manifest.json`, "
            "checked against the graph and against every file's bytes when the graph was published, and read at "
            "start): per file its pair of releases, rows, size and SHA-256 and where to download it; empty for a "
            "graph published without crosswalks."
        ),
    )


class GraphVersion(BaseModel):
    """What a loaded graph is and what built it."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    snapshot_release: int = Field(..., description="The last Ensembl release of the graph.")
    file: GraphFile = Field(..., description="The graph's file as the server verified it (key, SHA-256, size).")
    format_version: int = Field(..., description="The graph file's format version.")
    content_digest: str = Field(..., description="The digest of the graph's content, as its build recorded it.")
    package_version: str | None = Field(
        ...,
        description=(
            "The IDTrack version that built the graph, where its build record gives one; `null` where the record "
            "holds a text instead (`package_version_note`)."
        ),
    )
    package_version_note: str | None = Field(
        default=None,
        description=(
            "The build record's own text where it gives no version (for a graph built from a source folder rather "
            "than an installed IDTrack); `null` where it gives a version. The graph's description "
            "(`GET /api/v1/organisms/{organism}`) gives the same pair."
        ),
    )
    package_commit: str | None = Field(..., description="The IDTrack commit that built the graph, where known.")
    build_date: str | None = Field(..., description="When the graph was built.")
    download: str | None = Field(
        default=None,
        description=(
            "Where the graph's file can be downloaded: the server's folder of published graph files "
            "(`IDTRACK_WEB_GRAPHS_URL`) and the name IDTrack gives the file "
            "(`graph_<organism>_assembly<assembly>_min<first>_max<snapshot>.npz`, `idtrack.API.graph_path`), the same "
            "bytes as `file` (its SHA-256 and size); `null` where the server offers no download."
        ),
    )


class ReleasedGraph(BaseModel):
    """A graph IDTrack's catalogue publishes, of the file format this IDTrack reads."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism (Ensembl's production name).")
    snapshot_release: int = Field(..., description="The graph's snapshot release.")
    served: bool = Field(..., description="Whether this server holds a graph of the organism.")


class VersionResponse(BaseModel):
    """The versions of the server, of IDTrack and of each loaded graph."""

    model_config = _STRICT
    api_version: str = Field(..., description="The version of this API.")
    commit: str | None = Field(..., description=COMMIT_TEXT)
    idtrack_version: str = Field(..., title="IDTrack version", description="The version of IDTrack that answers.")
    idtrack_commit: str | None = Field(
        ..., title="IDTrack commit", description="The IDTrack commit that answers, where known."
    )
    graph_format_version: int = Field(..., description="The graph file format this IDTrack reads.")
    manifest: GraphFile = Field(..., description="The manifest the graphs were read from.")
    manifest_from_cache: bool = Field(
        ...,
        description=(
            "Whether the store of the graphs did not answer when the server started, so that it reads the manifest and "
            "the files it had verified at an earlier start: a newer release of graphs may be published."
        ),
    )
    graphs: list[GraphVersion] = Field(..., description="The loaded graphs.")
    catalogue: list[ReleasedGraph] = Field(
        ...,
        description=(
            "The graphs IDTrack's catalogue publishes that this IDTrack reads (`idtrack.catalogue`, shipped with the "
            "package), by organism: what a user of the package fetches by name, whether this server serves it or not."
        ),
    )
    docs_url: str = Field(
        ...,
        description=(
            "The address of IDTrack's documentation this server links to (its root, ending in `/`; "
            "`IDTRACK_WEB_DOCS_URL`, by default Read the Docs' stable version)."
        ),
    )
    analytics_id: str | None = Field(
        default=None,
        description=(
            "The Google Analytics measurement ID the site counts visits with, after a visitor's consent "
            "(`IDTRACK_WEB_ANALYTICS_ID`); `null`: the site counts nothing."
        ),
    )
    https_route: Literal["lets_encrypt", "institute_certificate", "behind_proxy"] | None = Field(
        default=None,
        description=(
            "How visitors reach this server over https (`IDTRACK_WEB_HTTPS_ROUTE`, SETUP.md section 10.5), so that the "
            "privacy page says who holds the certificate and who sees a visitor's address: `lets_encrypt` (the "
            "server's proxy holds a certificate of Let's Encrypt), `institute_certificate` (it holds one the "
            "institute gave), `behind_proxy` (the institute's reverse proxy holds the certificate and passes each "
            "request, with the visitor's address, on); `null`: not stated."
        ),
    )


class OrganismNames(BaseModel):
    """The names by which the path of the API takes an organism."""

    model_config = _STRICT
    organism: str = Field(..., description="Its Ensembl production name (`homo_sapiens`).")
    aliases: list[str] = Field(
        ...,
        description=(
            "The short names IDTrack declares for it (`idtrack.organisms.ALIASES`: `human`). The path also takes the "
            "production name with spaces for underscores and in any letter case (`Homo sapiens`); no other name, and "
            "no taxon ID: IDTrack resolves names without the network only so."
        ),
    )


class OrganismsResponse(BaseModel):
    """Every loaded organism and what its graph holds."""

    model_config = _STRICT
    organisms: list[GraphDescriptionModel] = Field(..., description="One description per loaded graph.")  # type: ignore[valid-type]
    names: list[OrganismNames] = Field(
        default_factory=list,
        description="The names the path `{organism}` takes for each loaded organism, in the order of `organisms`.",
    )


class FinalDatabasesResponse(BaseModel):
    """The databases a conversion to a release can end in."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    to_release: int = Field(..., description="The target release.")
    final_databases: list[str] = Field(..., description="The values `to_database` accepts for this release.")


class DatabaseReleases(BaseModel):
    """An external database (or one of Ensembl's gene namespaces) and the releases a conversion can end in it."""

    model_config = _STRICT
    name: str = Field(..., description="The database, as `to_database` takes it.")
    form: str | None = Field(
        ...,
        description=(
            "The Ensembl form the database connects through (`gene`, `transcript`, `translation`: IDTrack's "
            "`API.database_forms()`); `null` for IDTrack's own gene namespaces `ensembl_gene` and `base_ensembl_gene`, "
            "which that table does not list."
        ),
    )
    releases: list[int] = Field(
        ...,
        description=(
            "The releases whose `final_databases` include it (IDTrack's `API.final_databases(to_release)`), ascending."
        ),
    )
    kind: Literal["ensembl", "accession", "label"] = Field(
        ...,
        description=(
            "What its values are (`database_kinds` of `GET /api/v1/vocabulary`): `ensembl`, one of IDTrack's two "
            "Ensembl gene "
            "namespaces; `label`, a database whose IDs are labels (display names, symbols) rather than accessions "
            "(the graph's `label_databases`); `accession`, any other external database."
        ),
    )
    versioned: bool | None = Field(
        ...,
        description=(
            "For `ensembl`: whether its values carry the Ensembl version (`ensembl_gene`: `ENSG00000141510.20`; "
            "`base_ensembl_gene`: `ENSG00000141510`); `null` for an external database."
        ),
    )
    authority: bool = Field(
        ...,
        description=(
            "Whether it is a database of a name authority of the organism (the graph's `authority_databases`: its "
            "symbol databases and NCBI's official symbols)."
        ),
    )
    labels: str | None = Field(
        ...,
        description=(
            "For an `accession` database whose labels the graph holds apart: the database of its labels (the graph's "
            "`label_names`: `EntrezGene`, NCBI's gene numbers, has its official symbols in `NCBI gene (formerly "
            "Entrezgene)`); `null` otherwise."
        ),
    )
    labels_of: list[str] = Field(
        ...,
        description=(
            "For a `label` database: the accession databases whose labels it holds (empty for none, or another kind)."
        ),
    )
    former_names: list[str] = Field(
        ...,
        description=(
            "Names Ensembl gave the database at some release that the graph does not use (the graph's "
            "`renamed_databases`): sent as `to_database` or `from_database`, such a name is `unknown_database`, with "
            "the graph's name in the message."
        ),
    )


class DatabasesResponse(BaseModel):
    """What a conversion to each release of a graph can end in: a release-by-database matrix, and per assembly."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    releases: list[int] = Field(..., description="Every release of the graph, ascending: the matrix's columns.")
    databases: list[DatabaseReleases] = Field(
        ...,
        description=(
            "Every database a conversion to some release can end in, sorted by name: the matrix's rows. The cell of "
            "a release and a database is set when the release is in the database's `releases`."
        ),
    )
    by_assembly: dict[str, list[str]] = Field(
        ...,
        description=(
            "The external databases of each genome assembly of the graph (IDTrack's `API.databases_by_assembly()`; "
            "an assembly by its number, as text). A release's databases are those of the assembly that serves it "
            "(`assemblies[].serves` of `/organisms/{organism}`) and the two gene namespaces."
        ),
    )
    symbol_databases: list[str] = Field(
        ...,
        description=(
            "The organism's symbol databases, its name authorities, in IDTrack's order "
            "(`idtrack.organisms.SYMBOL_DATABASES`): the first one a conversion to a release can end in is the one "
            "IDTrack's harmonization uses by default there."
        ),
    )


class BatchArguments(BaseModel):
    """The arguments of a list as the API read them (`null`: not given, the default applies)."""

    model_config = _STRICT
    from_release: int | str | None = Field(..., description="The release, the range or `infer` given; `null`: none.")
    to_release: int | None = Field(
        ..., description="The target release given; `null`: none, and each answer's `to_release` is the one used."
    )
    to_database: str | None = Field(..., description="The target database given; `null`: none, Ensembl gene IDs.")
    from_database: str | None = Field(..., description="The source database given; `null`: none, any.")
    explain: bool = Field(..., description="Whether each answer has its paths.")
    inference: bool = Field(..., description="Whether IDTrack's own inferred links count beside Ensembl's history.")
    evidence: bool = Field(..., description="Whether each answer lists its rows of evidence.")
    read_copies: bool = Field(..., description="Whether `TP53-1` beside `TP53` is read as its copy.")
    list_releases: int | str | None = Field(..., description="The releases given that the list fits; `null`: none.")


class BatchResponse(BaseModel):
    """A list converted: how it was read, and one result per identifier in the order given."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: BatchArguments = Field(..., description="What was asked of the list, its identifiers aside.")
    dating: ListDateModel | None = Field(  # type: ignore[valid-type]
        ..., description="With `from_release` `infer`: the list's dating (IDTrack's `ListDate.to_dict()`); else `null`."
    )
    read_at: str | None = Field(
        ...,
        description=(
            "The release or range every identifier was read at (`93`, `92-94`); `null`: each where it holds at the "
            "target release, else at the last release that had it."
        ),
    )
    reading: str | None = Field(
        ..., description="With `from_release` `infer`: where the list is read and why, in words; else `null`."
    )
    count: int = Field(..., description="The number of results (the number of identifiers given).")
    results: list[ConversionResultModel] = Field(..., description="One result per identifier, in input order.")  # type: ignore[valid-type]


class GenesNamedArguments(BaseModel):
    """The arguments of `genes-named` as the API read them."""

    model_config = _STRICT
    name: str = Field(..., description="The name, as sent.")
    fold_case: bool = Field(..., description="Whether letter case was ignored.")
    release: int | None = Field(..., description="The release the matches hold at; `null`: every match.")


class NamesNearArguments(BaseModel):
    """The arguments of `names-near` as the API read them."""

    model_config = _STRICT
    name: str = Field(..., description="The text, as sent.")


class NearName(BaseModel):
    """A gene's symbol that is one letter away from a text."""

    model_config = _STRICT
    name: str = Field(..., description="The symbol, as its database writes it.")
    last_release: int = Field(..., description="The last release at which it is a gene's symbol.")


class NamesNearResponse(BaseModel):
    """The symbols that differ from a text by one letter, the likeliest first."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: NamesNearArguments = Field(..., description="What was asked.")
    copy_of: str | None = Field(
        ...,
        description=(
            f"The name the text is a numbered copy of ({COPY_SUFFIX_WORDS}), where the graph holds that name; `null`: "
            "it is none. A list that holds both reads the text as that name (`read_copies`)."
        ),
    )
    names: list[NearName] = Field(
        ...,
        description=(
            "At most 6 symbols: those of the last release first; among them those that differ by a separator or by two "
            "letters exchanged, then those that lack or add a letter, then those with another one."
        ),
    )


class GenesAroundArguments(BaseModel):
    """The arguments of `genes-around` as the API read them."""

    model_config = _STRICT
    genes: str = Field(..., description="The genes, as sent.")
    name: str | None = Field(..., description="The name whose releases on each gene are given; `null`: none.")
    identifier: str | None = Field(
        ..., description="The identifier whose releases on each gene are given, before those of `name`; `null`: none."
    )


class GeneCalled(BaseModel):
    """A gene ID with the symbol it had last."""

    model_config = _STRICT
    gene: str = Field(..., description="The Ensembl gene ID, without version.")
    symbol: str | None = Field(..., description="The last symbol of `lives` of the gene; `null`: it never had one.")


class GeneEvent(BaseModel):
    """What Ensembl's gene history says of a gene between two releases: the other gene IDs it came from and led to."""

    model_config = _STRICT
    old_release: int = Field(..., description="The last release before the event.")
    new_release: int = Field(..., description="The first release after it.")
    before: list[GeneCalled] = Field(..., description="The other gene IDs that passed into this gene, by ID.")
    after: list[GeneCalled] = Field(..., description="The other gene IDs it passed to, by ID.")


class GeneAround(BaseModel):
    """A gene with what lies around it."""

    model_config = _STRICT
    life: GeneRuns = Field(
        ...,
        description=(
            "The gene's life; `asked` and `synonym` hold the releases of the `identifier` sent, else of the `name`, on "
            "this gene."
        ),
    )
    events: list[GeneEvent] = Field(
        ..., description="Its recorded links to other gene IDs, one entry for each two releases, ascending."
    )


class NameAround(BaseModel):
    """The genes that have had a name."""

    model_config = _STRICT
    name: str = Field(..., description="The name.")
    genes: list[GeneCalled] = Field(
        ...,
        description=(
            f"The gene IDs that have had it, those asked about too, in the order it came to them: the first "
            f"{NAMED_LISTED}."
        ),
    )
    total: int | None = Field(
        ...,
        description=(
            "How many gene IDs have had it; `null`, with no `genes`, for the name of a family of hundreds of genes, "
            "which `GET .../genes-named` lists."
        ),
    )


class GenesAroundResponse(BaseModel):
    """Several genes with their events and the other genes that have had their names."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: GenesAroundArguments = Field(..., description="The arguments, as read.")
    genes: list[GeneAround] = Field(..., description="The genes in the order sent, each once.")
    names: list[NameAround] = Field(..., description="The `name` sent, then each symbol of the genes, each once.")


class NamesOfArguments(BaseModel):
    """The arguments of `names-of` as the API read them."""

    model_config = _STRICT
    gene: str = Field(..., description="The gene, as sent.")
    release: int | None = Field(..., description="The release the names hold at; `null`: every release.")


class NamesResponse(BaseModel):
    """The names of a gene, per database and release, with the organism and the arguments read."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: NamesOfArguments = Field(..., description="What was asked.")
    matches: list[NameMatchModel] = Field(..., description="The matches, as IDTrack orders them.")  # type: ignore[valid-type]


class GeneNow(BaseModel):
    """A gene at the graph's last release, with what it is called there."""

    model_config = _STRICT
    gene: str = Field(..., description="The Ensembl gene ID with version.")
    symbol: str | None = Field(
        ...,
        description="The symbol the organism's name authority gives the gene there (`candidates[].symbol`); "
        "`null`: none.",
    )
    names: list[DatabaseName] = Field(
        ...,
        description=(
            "What each database that gave the gene the name looked up calls it there (its names of the gene itself, no "
            "synonyms), by database."
        ),
    )


class GeneToday(BaseModel):
    """What became of one gene of the matches by the graph's last release."""

    model_config = _STRICT
    gene: str = Field(..., description="The Ensembl gene ID of the matches, without version.")
    status: str = Field(
        ..., description="The status of its conversion to the graph's last release (`GET .../convert` of the ID alone)."
    )
    genes: list[GeneNow] = Field(
        ..., description="The genes it leads to there: the best answer of that conversion; empty where it has none."
    )


class GenesNamedResponse(BaseModel):
    """The genes a name names, per database and release, and what each is called at the graph's last release."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: GenesNamedArguments = Field(..., description="What was asked.")
    matches: list[NameMatchModel] = Field(..., description="The matches, as IDTrack orders them.")  # type: ignore[valid-type]
    last_release: int = Field(..., description="The graph's last release, the one `genes` is about.")
    genes: list[GeneToday] = Field(
        ..., description="Each gene of the matches at the graph's last release, in the order the matches name them."
    )
    had_by: HadBy = Field(
        ...,
        description=(
            "The matches gene by gene; with `fold_case=true` as an answer to the name holds them (`had_by` of "
            "`GET .../convert`)."
        ),
    )
    lives: list[GeneRuns] = Field(
        ...,
        description=(
            "The life of each gene ID of the matches over all releases of the graph, in the order the name came to "
            f"them, of the first {NAMED_MOST}; `asked` holds the releases at which the matches give it the name."
        ),
    )


class Term(BaseModel):
    """A code of the API's answers, what it means and its title, from the one place that defines it."""

    model_config = _STRICT
    code: str = Field(..., description="The code, as answers carry it.")
    meaning: str | None = Field(
        ..., description="What it means, in the defining table's words; `null` where that table gives no text."
    )
    title: str = Field(
        ...,
        description=(
            "A few words that name it, for a page: the defining table's title where it gives one (notes and step "
            "reasons), else the code with `_` as spaces."
        ),
    )
    source: Literal["idtrack", "idtrack-web"] = Field(
        ...,
        description=(
            "Whose table it is: `idtrack` (its own table of the codes, its words), or `idtrack-web` (the API's own "
            "table, of what is the API's)."
        ),
    )


class StatusTerm(Term):
    """A status of a conversion, what it means, and whether a result with it can answer in the target database."""

    answers_requested_database: bool = Field(
        ...,
        description=(
            "The API's reading of the status: whether a result with it can hold IDs of the target database "
            "(`to_database` as requested): `true` for `converted` and `tie`; for `no_target` the candidates are genes "
            "standing in for the missing ID, and the other statuses have no best candidate. Whether one answer holds "
            "them is its own `answers_requested_database`."
        ),
    )


class NoteTerm(Term):
    """A code of `notes`: its tone, meaning and title, and where IDTrack's documentation describes it."""

    tone: str = Field(..., description="Its tone (`note_tones`): `warning` or `fact`.")
    explains_status: bool = Field(
        ...,
        description=(
            "Whether it says why a result has no target or answers another question than the one asked (IDTrack's "
            "`STATUS_NOTE_CODES`; a result lists these first)."
        ),
    )
    limitations: list[str] = Field(
        ...,
        description=(
            "The addresses of the sections of IDTrack's documentation that describe a note of this code, in the "
            "document's order; empty where none does."
        ),
    )


class EvidenceKindTerm(Term):
    """A kind of evidence (`evidence[].kind`, `candidates[].links`), the strongest first, and where it belongs."""

    statement: str = Field(..., description="The kind of statement its rows belong to (`statements`).")
    origin: str = Field(..., description="The independent origin behind it (`origins`).")
    route: str = Field(..., description="The route of an answer that rests on it first (`routes`).")
    step: str | None = Field(
        ..., description="The kind of the step that shows it on an explained path (`step_kinds`); `null`: none."
    )


class SharedIdentifierRuleTerm(Term):
    """A rule that takes or leaves a link through a shared identifier (`path.shared_identifiers[].through`)."""

    taken: bool = Field(..., description="`true`: the link is taken under this rule; `false`: it is not.")


class ErrorTerm(BaseModel):
    """An error code of the API, its status and when it is answered."""

    model_config = _STRICT
    code: str = Field(..., description="The code, as `error.code` carries it.")
    status: int = Field(..., description="The HTTP status it is answered with.")
    title: str = Field(
        ..., description="A few plain words for the heading of the error shown to a person (no code, no header name)."
    )
    meaning: str = Field(..., description="When it is answered, and what to change.")
    retryable: bool = Field(
        ...,
        description=(
            "`true`: the same request may succeed when sent again (after the `Retry-After` header's seconds where it "
            "is given); `false`: the same request gets the same answer until it is changed."
        ),
    )
    retry_after: bool = Field(
        ...,
        description=(
            "`true`: the error carries the `Retry-After` header and `retry_after`, the seconds to wait before "
            "sending it again."
        ),
    )
    retry: str = Field(
        ...,
        description=(
            "How a client goes on after this code, in words: when and how to send the request again, or that it must "
            "change."
        ),
    )
    source: Literal["idtrack-web"] = Field(
        default="idtrack-web", description="Whose words `title` and `meaning` are: the API's (its own codes)."
    )


class VocabularyResponse(BaseModel):
    """What the codes of the answers mean: IDTrack's own tables, and the API's tables of what is the API's.

    Every code of an answer is IDTrack's, with IDTrack's words and, for notes and step reasons, its titles. The API's
    own tables (`source` `idtrack-web`) are of its own codes: the errors, the allowances, the kinds of database and of
    identifier, and its reading of which statuses can answer in the target database. The same codes are the enumerations
    of the OpenAPI document.
    """

    model_config = _STRICT
    statuses: list[StatusTerm] = Field(..., description="The values of `status`, in IDTrack's order.")
    routes: list[Term] = Field(..., description="The values of `route` and `candidates[].route`, the strongest first.")
    changes: list[Term] = Field(..., description="The values of `change`.")
    decided_by: list[Term] = Field(..., description="The values of `decided_by`.")
    agreements: list[Term] = Field(..., description="The values of `agreement`.")
    origins: list[Term] = Field(..., description="The values of `origins_for` and `origins_against`.")
    assembly_relations: list[Term] = Field(..., description="The values of `assembly_relation`.")
    statements: list[Term] = Field(..., description="The kinds of statement an answer is decided by, in their order.")
    evidence_kinds: list[EvidenceKindTerm] = Field(
        ..., description="The values of `evidence[].kind` and `candidates[].links`, the strongest first."
    )
    place_classes: list[Term] = Field(..., description="The values of `evidence[].place`, the nearest first.")
    notes: list[NoteTerm] = Field(..., description="The values of `notes[].code`, in IDTrack's order.")
    note_tones: list[Term] = Field(..., description="The values of `notes[].tone`.")
    step_kinds: list[Term] = Field(..., description="The values of `path.steps[].kind`.")
    step_reasons: list[Term] = Field(..., description="The values of `path.steps[].reason`.")
    candidate_fields: list[Term] = Field(
        ..., description="Every field of `Candidate`, in order, with IDTrack's text of it."
    )
    match_steps: list[Term] = Field(..., description="The last part of `match` and `other_readings[].match`.")
    match_prefixes: list[Term] = Field(
        ...,
        description="The parts of a match before its step, each followed by `:`, in this order.",
    )
    reading_reasons: list[Term] = Field(..., description="The values of `other_readings[].reason`.")
    place_relations: list[Term] = Field(
        ..., description="The values of `path.shared_identifiers[].places` and `path.steps[].places`."
    )
    shared_identifier_rules: list[SharedIdentifierRuleTerm] = Field(
        ..., description="The rules of `path.shared_identifiers[].through`."
    )
    standard_columns: list[Term] = Field(
        ..., description="The columns of a list's table (`format=tsv` of `POST .../convert/batch`), in order."
    )
    report_classes: dict[str, list[Term]] = Field(
        ...,
        description=(
            "The classes of the rows of a join (`join`) and of the files of `GET .../crosswalks` (`crosswalk`)."
        ),
    )
    join_methods: list[Term] = Field(..., description="The ways of joining two gene lists a join report compares.")
    method_outcomes: list[Term] = Field(
        ...,
        description=(
            "What a way of joining does with a feature of a join (`POST .../join`): the values of the columns of "
            "`join_methods` in its table, and the keys of `summary.methods`."
        ),
    )
    list_kinds: list[Term] = Field(..., description="The kinds of file IDTrack reads a gene list from.")
    release_date_sources: list[Term] = Field(
        ...,
        description="The statements of Ensembl a release's month is taken from: the values of `releases[].sources`.",
    )
    errors: list[ErrorTerm] = Field(..., description="The API's error codes (`error.code`), with their HTTP status.")
    database_kinds: list[Term] = Field(
        ...,
        description="The values of `kind` of a database of `GET /api/v1/organisms/{organism}/databases`.",
    )
    identifier_kinds: list[Term] = Field(
        ...,
        description="What an identifier of a join is to its gene: the values of `kind` in `each_identifier`.",
    )
    name_kinds: list[Term] = Field(
        ..., description="What a text is to a gene that had it: the values of `kind` in `had_by`."
    )
    certainties: list[Term] = Field(..., description="How sure an answer is: the values of `code` in `certainty`.")
    claims: list[Term] = Field(
        ..., description="Why an answer is left to decide: the values of `because` and of a rival's `claims`."
    )
    text_forms: list[Term] = Field(
        ..., description="What a text can be by its form alone: the values of `code` in `form`."
    )
    allowances: list[Term] = Field(..., description="The values of `allowance` of a `429 rate_limited` error.")


class ReleaseDateSource(BaseModel):
    """The file one statement of the release dates was read from, as IDTrack's table records it."""

    model_config = _STRICT
    address: str = Field(..., description="The address the file was read from (for a page, the one it answered at).")
    release: int | None = Field(
        default=None,
        description="For `ens_release`: the release of Ensembl's archive database whose dump was read; else `null`.",
    )
    sha256: str = Field(..., description="The SHA-256 of the file as it was read.")


class ReleaseDateDisagreement(BaseModel):
    """A release the two statements give differently (its month, or the archive site serving it), and the one taken."""

    model_config = _STRICT
    release: int = Field(..., description="The Ensembl release.")
    about: Literal["month", "archive"] = Field(
        ...,
        description="What the statements disagree on: the month of the release, or the archive site that serves it.",
    )
    ens_release: str | None = Field(
        ...,
        description=(
            "What `ens_release` states: for `month`, the month, `YYYY-MM`; for `archive`, the archive site's address "
            "(`null`: none)."
        ),
    )
    archive_list: str | None = Field(
        ...,
        description=(
            "What `archive_list` states: for `month`, the month, `YYYY-MM`; for `archive`, the archive site's address "
            "(`null`: none)."
        ),
    )
    taken: str = Field(..., description="The statement the table takes (a code of `sources`).")


class ReleaseDateTable(BaseModel):
    """Where IDTrack's table of release dates comes from (IDTrack's `idtrack.releases.provenance()`)."""

    model_config = _STRICT
    retrieved: str = Field(..., description="The day the statements were read from Ensembl, `YYYY-MM-DD`.")
    sources: dict[str, ReleaseDateSource] = Field(
        ...,
        description=(
            "Each statement the dates are taken from, by its code (`release_date_sources` of "
            "`GET /api/v1/vocabulary`): the file read, its address and SHA-256."
        ),
    )
    disagreements: list[ReleaseDateDisagreement] = Field(
        ..., description="Every release both statements give with different months; empty where they agree."
    )


class ReleasesResponse(BaseModel):
    """The month Ensembl published each of its releases, as IDTrack states it, and where IDTrack's table comes from.

    The dates are Ensembl's, the same for every organism and every graph: IDTrack's table that ships with the package
    (`idtrack.releases.release_dates()`), not read from a graph. A date is a month and a year: Ensembl states no day.
    A release the table does not list has no date known to IDTrack.
    """

    model_config = _STRICT
    releases: list[ReleaseDateModel] = Field(  # type: ignore[valid-type]
        ...,
        description=(
            "Every release IDTrack's table dates, ascending: also releases no loaded graph covers. IDTrack's "
            "`ReleaseDate.to_dict()`."
        ),
    )
    table: ReleaseDateTable = Field(..., description="Where the table comes from (`idtrack.releases.provenance()`).")


class ChangeModel(BaseModel):
    """One change of the API."""

    model_config = _STRICT
    kind: Literal["added", "changed"] = Field(
        ...,
        description=(
            "`added`: new, and nothing a client did before changes; `changed`: an answer is different from before."
        ),
    )
    text: str = Field(..., description="What a client may use since, or must know (Markdown).")


class DatedChanges(BaseModel):
    """The changes published on one day."""

    model_config = _STRICT
    date: str = Field(..., description="The day (`2026-12-23`).", pattern=r"^\d{4}-\d{2}-\d{2}$")
    changes: list[ChangeModel] = Field(..., description="The changes, additions first.")


class ChangesResponse(BaseModel):
    """What v1 of the API promises, and its changes by day."""

    model_config = _STRICT
    promise: list[str] = Field(..., description="What a client of v1 may rely on, a sentence each (Markdown).")
    changes: list[DatedChanges] = Field(..., description="The changes by day, newest first.")


class LimitsResponse(BaseModel):
    """The bounds this server enforces, as configured (SETUP.md, "Configuration")."""

    model_config = _STRICT
    batch_max: int = Field(..., description="The most identifiers of one list (`POST .../convert/batch`).")
    dating_max: int = Field(..., description="The most identifiers of a list to date (`POST .../dating`).")
    join_max: int = Field(
        ...,
        description=(
            "The most identifiers of each list of a join (`POST .../join`; at most `batch_max`); `join_readings_max` "
            "bounds the two together. Larger lists are joined with IDTrack itself (`idtrack join`)."
        ),
    )
    join_readings_max: int = Field(
        ...,
        description=(
            "The most readings of a join: each different identifier of its two lists, once for every release its list "
            "is read at (one, where it is read at a release or at none in particular). A list that fits many releases "
            "alike is joined at its full length when its release is given (`from_release_a`, `from_release_b`)."
        ),
    )
    identifier_max_length: int = Field(..., description="The longest identifier or name, in characters.")
    body_max_bytes: int = Field(..., description="The largest request body, in bytes.")
    list_body_max_bytes: int = Field(
        ...,
        description=(
            "The largest body of a list to convert or of a join, in bytes: what the most identifiers it takes hold at "
            "their longest, `body_max_bytes` at most."
        ),
    )
    uri_max_bytes: int = Field(
        ..., description="The longest path and query of a request, in bytes (`414 uri_too_long` beyond)."
    )
    response_max_bytes: int = Field(
        ..., description="The largest answer, in bytes; a larger one is `422 response_too_large`, never cut."
    )
    request_seconds: float = Field(
        ...,
        description=(
            "The time budget of one request's search, in seconds, from when its search begins (a list: all its "
            "identifiers); a list out of it is answered `503 request_budget_exceeded`, with the count it converted."
        ),
    )
    queue_seconds: float = Field(
        ...,
        description=(
            "The longest a search waits for a free search thread, in seconds: a search still waiting then is "
            "answered `503 server_busy` without being searched."
        ),
    )
    search_seconds: float = Field(..., description="The time budget of one identifier's search, in seconds.")
    search_states: int = Field(
        ...,
        description=(
            "The most search states (IDTrack's `budget_states`, steps of work) each search of one identifier may count."
        ),
    )
    rate_per_minute: int = Field(
        ...,
        description=(
            "Searching requests (conversions, lists, names) per minute per client; `0`: no per-client allowance of "
            "any kind. A client is its address, an IPv6 address by its `/64`. A searching request answered an "
            "error for what it holds before any search (a `4xx` other than `408`, `422` and `429`: a malformed or "
            "unknown argument, a list over `batch_max`) is not counted here but among the reads."
        ),
    )
    rate_burst: int = Field(..., description="Searching requests a client may make at once before the rate applies.")
    read_share: int = Field(
        ...,
        description=(
            "Every other request of the API (the tables and documents answered from memory, an answer sent again from "
            "the server's memory, a `304`) draws on an allowance this many times `rate_per_minute` and `rate_burst`; "
            "`/health` on none."
        ),
    )
    network_share: int = Field(
        ...,
        description=(
            "The clients of one IPv6 `/48` network (65,536 `/64`) share, beside each one's own, allowances of "
            "searching requests and of reads this many times one client's; a `429` that one of them used up names "
            "the network in its message."
        ),
    )
    rate_search_seconds: float = Field(
        ...,
        description=(
            "Seconds of search per minute per client: each search's own time (with writing and compressing its "
            "answer) is charged when its answer is written, and a client whose balance is below zero is answered `429` "
            "until it is back to zero; `0`: not limited."
        ),
    )
    rate_search_burst_seconds: float = Field(..., description="The most seconds of search a client's balance holds.")
    queue_max: int = Field(
        ...,
        description=(
            "Searches that may wait for a search thread, per worker and kind (lists, long searches of one identifier, "
            "every other): when `queue_max` times the workers of its kind wait, a search is answered `503 server_busy`."
        ),
    )
    head_seconds: float = Field(
        ..., description="The longest a connection may take to send its request's head; it is closed after."
    )
    body_seconds: float = Field(
        ..., description="The longest a request's body may take to arrive (`408 request_timeout` after)."
    )
    answer_cache_bytes: int = Field(
        ...,
        description=(
            "The answers each worker keeps to send again without a search (GETs, by `ETag`), in bytes; `0`: none."
        ),
    )
    allowances_enforced: bool = Field(
        default=False,
        description=(
            "Whether the per-client allowances apply on this server (`rate_per_minute` above 0). When `false`, the "
            "bounds `allowance_fields` names are configured but not applied, and no answer is `429`; every other "
            "bound applies on every server."
        ),
    )
    allowance_fields: list[str] = Field(
        default_factory=list,
        description=(
            "The fields of this answer that are per-client allowances (applied only where `allowances_enforced` is "
            "`true`), in this answer's order; every other field is a bound of the server as a whole, always applied."
        ),
    )
    rate_concurrent_searches: int = Field(
        default=0,
        description=(
            "Searching requests a client may have in progress at once, from their admission until their answer is "
            "sent; more are answered `429` (`allowance` `concurrent_searches`) at once; `0`: not limited."
        ),
    )
    send_seconds: float = Field(
        default=0.0,
        description=(
            "The longest a client may leave an answer untaken (reading none of it) before its connection is closed."
        ),
    )
    send_min_bytes_per_second: int = Field(
        default=0,
        description=(
            "The slowest a client may take an answer, in bytes per second on average, once `send_seconds` have passed "
            "since its answer began; a slower client has its connection closed."
        ),
    )
    sending_max_bytes: int = Field(
        default=0,
        description=(
            "The most bytes of answers one worker holds for clients that have not taken them yet; an answer beyond "
            "is `503 server_busy`."
        ),
    )


class ProcessLoad(BaseModel):
    """One process of the server (the master, or a worker): its CPU and memory as last sampled."""

    model_config = _STRICT
    started_at: str = Field(
        ...,
        description=(
            "When it began serving (UTC, ISO 8601): for the master, when the graphs were loaded; for a worker, its "
            "first request or sample after the fork."
        ),
    )
    cpu_share: float | None = Field(
        ...,
        description=(
            "The share of one core it used over the last sampling interval: CPU time (user and system, all threads) "
            "over wall time between two samples; `1.0` is one core kept busy, and a process with several busy threads "
            "can exceed it. `null` until two samples exist, or where it cannot be measured."
        ),
    )
    cpu_seconds: float | None = Field(..., description="The CPU time it has used since it started, in seconds.")
    rss_bytes: int | None = Field(
        ...,
        description=(
            "Resident set size: its pages in memory. A page the workers share with the master (the graphs, loaded "
            "before the fork) is counted in full in every process that maps it, so the RSS of the processes do not "
            "add up to the server's footprint."
        ),
    )
    pss_bytes: int | None = Field(
        ...,
        description=(
            "Proportional set size: its resident pages, each shared page divided by the number of processes sharing "
            "it. The sum over the server's processes is the server's real footprint."
        ),
    )
    uss_bytes: int | None = Field(
        ..., description="Unique set size: its pages no other process maps (what it would free on exit)."
    )
    cpu_sample_age_seconds: float | None = Field(
        ..., description="Seconds between its last sample of CPU and this answer; `null` if it was never sampled."
    )
    memory_sample_age_seconds: float | None = Field(
        ..., description="Seconds between its last sample of memory and this answer; `null` if it was never sampled."
    )


class WorkerLoad(ProcessLoad):
    """One worker: its CPU and memory, and the requests it holds and has answered."""

    worker: int = Field(
        ...,
        description=(
            "The worker's row in the server's table, from 1 (a worker that replaces one that ended may take its row); "
            "process IDs are not published."
        ),
    )
    requests: int = Field(..., description="Requests it answered since it began (requests to `/status` not counted).")
    in_flight: int = Field(..., description="Requests it holds now: arrived and not yet answered.")
    searches_running: int = Field(..., description="Searches its search threads run now.")
    searches_waiting: int = Field(..., description="Requests waiting for one of its search threads.")
    sending_bytes: int | None = Field(
        default=None, description="Bytes of answers it holds for clients that have not taken them yet."
    )
    last_60_seconds: int = Field(
        ..., description="Requests it answered in the last 60 seconds (counted per whole second)."
    )
    errors_4xx: int = Field(..., description="Requests it answered with a status of 400 to 499.")
    errors_5xx: int = Field(..., description="Requests it answered with a status of 500 or more.")


class CpuLoad(BaseModel):
    """The server's CPU use against the cores available to it."""

    model_config = _STRICT
    cores_used: float | None = Field(
        ...,
        description=(
            "The sum of `cpu_share` over the master and the workers: cores kept busy over the last interval. `null` "
            "when a process's share is unknown."
        ),
    )
    share_of_available: float | None = Field(
        ..., description="`cores_used` over `cores_available`: `1.0` is every available core busy."
    )
    cores_available: float = Field(
        ..., description="The cores the server may use: the smaller of `affinity_cores` and `quota_cores`."
    )
    affinity_cores: int = Field(
        ...,
        description="The CPUs the processes may run on (their CPU affinity set; off Linux, the machine's CPU count).",
    )
    quota_cores: float | None = Field(
        ...,
        description=(
            "A cgroup v2 `cpu.max` quota in cores (quota over period), the smallest of the server's cgroup and its "
            "ancestors (a container's limit); `null` when none is set."
        ),
    )
    source: Literal["cgroup", "affinity", "cpu_count"] = Field(
        ...,
        description="What sets `cores_available`: the cgroup quota, the affinity set, or the machine's CPU count.",
    )


class MemoryLoad(BaseModel):
    """The server's memory: its processes summed, and the limit it runs under."""

    model_config = _STRICT
    pss_bytes: int | None = Field(
        ...,
        description=(
            "The sum of PSS over the master and the workers: the server's real footprint (each shared page counted "
            "once in all)."
        ),
    )
    rss_bytes: int | None = Field(
        ...,
        description=(
            "The sum of RSS over the processes: shared pages counted once per process, so more than the footprint "
            "when workers share the graphs."
        ),
    )
    uss_bytes: int | None = Field(..., description="The sum of USS: the pages that belong to one process alone.")
    limit_bytes: int | None = Field(
        ...,
        description=(
            "The memory the server runs under: the smallest cgroup v2 `memory.max` of its cgroup and its ancestors "
            "(`source` `cgroup`), else the machine's total memory (`source` `meminfo`)."
        ),
    )
    limit_used_bytes: int | None = Field(
        ...,
        description=(
            "What is used of that limit: the limiting cgroup's `memory.current` (every process in it, page cache "
            "included), or the machine's total less its available memory."
        ),
    )
    source: Literal["cgroup", "meminfo"] | None = Field(
        ..., description="Where the limit comes from; `null` when neither can be read."
    )


class LatencyLoad(BaseModel):
    """How long the server's recent requests took, from arrival to the last byte sent."""

    model_config = _STRICT
    count: int = Field(..., description="The requests the percentiles are over.")
    most_recent: int = Field(
        ..., description="The percentiles are over at most this many of the most recent requests..."
    )
    window_seconds: float = Field(..., description="...that ended within this many seconds before the sample.")
    p50_ms: float | None = Field(..., description="The median, in milliseconds (nearest rank); `null` with no request.")
    p95_ms: float | None = Field(..., description="The 95th percentile, in milliseconds (nearest rank).")
    p99_ms: float | None = Field(..., description="The 99th percentile, in milliseconds (nearest rank).")
    max_ms: float | None = Field(..., description="The longest, in milliseconds.")


class RequestsLoad(BaseModel):
    """The server's requests, over every worker (requests to `/status` are counted apart, in `status_requests`)."""

    model_config = _STRICT
    total: int = Field(
        ..., description="Requests answered since the server started, by every worker, replaced ones included."
    )
    in_flight: int = Field(..., description="Requests held now by the live workers.")
    searched: int = Field(..., description="Requests answered by a search since the server started.")
    from_memory: int = Field(
        ..., description="Requests answered since then from an answer a worker kept, without a search or a wait."
    )
    revalidated: int = Field(
        ..., description="Requests answered `304` since then: the client held the answer (`If-None-Match`)."
    )
    searches_running: int = Field(..., description="Searches running now.")
    search_threads: int = Field(
        ...,
        description=(
            "Searches the live workers can run at once: each has two threads for one identifier or name at a time, "
            "one for lists (a batch, a dating) and one for joins, so that a list never stands before another visitor's "
            "search, nor a join before another's list."
        ),
    )
    searches_waiting: int = Field(
        ...,
        description=(
            "Searches a worker holds that wait for one of its own search threads. The three counts "
            "of waiting requests (this, `searches_queued` and `connections_waiting`) never hold the same request "
            "twice: their sum is every request waiting."
        ),
    )
    connections_waiting: int | None = Field(
        ...,
        description=(
            "Connections in the kernel's listen queue that no worker has taken yet (the kernel's count); `null`: not "
            "read, as when the app runs without the server."
        ),
    )
    searches_queued: int | None = Field(
        default=None,
        description=(
            f"Searches waiting for a search thread in the {len(QUEUES)} queues the workers share "
            f"({'; '.join(QUEUES.values())}); `null` when the app runs without the server."
        ),
    )
    sending_bytes: int | None = Field(
        default=None,
        description=(
            "Bytes of answers the live workers hold for clients that have not taken them yet (bounded per worker by "
            "`sending_max_bytes` of `GET /api/v1/limits`)."
        ),
    )
    last_60_seconds: int = Field(
        ..., description="Requests answered in the last 60 seconds (counted per whole second)."
    )
    errors_4xx: int = Field(
        ...,
        description=(
            "Requests answered with a status of 400 to 499 since the server started (`abandoned` ones not counted)."
        ),
    )
    errors_5xx: int = Field(
        ...,
        description=(
            "Requests answered with a status of 500 or more since the server started: the `faults` answered so, and "
            "the refusals of a busy server (`503`)."
        ),
    )
    abandoned: int = Field(
        ...,
        description=(
            "Requests whose client closed its connection before the answer was made, since the server started (`499` "
            "in its log): no error of either side."
        ),
    )
    faults: int = Field(
        ...,
        description=(
            "Requests a fault of the server left without their whole answer since it started: `500 internal_error`, an "
            "answer broken off, a list in which an identifier failed so, or an answer without a part that the API adds "
            "(`not_added`). 0 where the server is well."
        ),
    )
    faults_last_300_seconds: int = Field(
        ..., description="The `faults` of the last 300 seconds (counted by parts of 10 seconds)."
    )
    last_fault_at: str | None = Field(
        ..., description="When the last of the `faults` was (UTC, ISO 8601); `null` if there was none."
    )
    lost: int = Field(
        ...,
        description=(
            "Requests lost: the connections a worker held when it ended without giving back its row (killed by the "
            "master's timeout, the kernel's out-of-memory killer or a signal), each taken and not yet answered and "
            "closed; their clients got no answer (a connection that had not yet sent all its request counts too)."
        ),
    )
    status_requests: int = Field(
        ..., description="Requests to `/status` since the server started (counted apart from every count above)."
    )
    latency: LatencyLoad = Field(
        ..., description="The latency of the server's most recent requests (`/status` not counted), in milliseconds."
    )


class StatusSample(BaseModel):
    """The server's totals at one moment of the recent past."""

    model_config = _STRICT
    sampled_at: str = Field(..., description="When it was taken (UTC, ISO 8601).")
    cores_used: float | None = Field(
        ..., description="The cores the server's processes used then (`cpu.cores_used`); `null`: not measured."
    )
    pss_bytes: int | None = Field(
        ..., description="The server's footprint then (`memory.pss_bytes`); `null`: not measured."
    )
    waiting: int | None = Field(
        ...,
        description=(
            "All the work waiting then: `requests.searches_waiting`, `requests.searches_queued` and "
            "`requests.connections_waiting` summed; `null` where one of them was not read."
        ),
    )


class StatusHistory(BaseModel):
    """The server's totals over the last minutes, so that a reader sees them at once."""

    model_config = _STRICT
    interval_seconds: float = Field(..., description="Seconds between two samples.")
    most_samples: int = Field(..., description="The samples kept at most (the oldest is dropped for a new one).")
    samples: list[StatusSample] = Field(
        ..., description="The samples, oldest first (empty until the first is taken, at the server's start)."
    )


class GraphLoad(BaseModel):
    """A graph the server holds in memory."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    file_bytes: int = Field(..., description="The size of its graph file.")


class StatusResponse(BaseModel):
    """The server's load: every worker and the master, measured by the server (see README, "The server's load").

    Each worker keeps its facts in memory shared by the server's processes and samples its own CPU every
    `sample_interval_seconds` and its memory every `memory_sample_interval_seconds`; any worker reads them all to
    answer. What cannot be measured here is `null` and named in `unavailable`.
    """

    model_config = _STRICT
    sampled_at: str = Field(..., description="When this answer was made (UTC, ISO 8601).")
    started_at: str = Field(..., description="When the server had loaded its graphs and began (UTC, ISO 8601).")
    uptime_seconds: float = Field(..., description="Seconds since `started_at`.")
    sample_interval_seconds: float = Field(..., description="Seconds between two samples of a process's CPU.")
    memory_sample_interval_seconds: float = Field(
        ...,
        description=(
            "Seconds between two samples of a process's memory (reading PSS makes the kernel walk the process's page "
            "tables, so memory is sampled less often than CPU)."
        ),
    )
    cache_seconds: float = Field(
        ..., description="An answer is reused for this long by the worker that made it (polling stays cheap)."
    )
    workers_configured: int = Field(..., description="The workers the server is configured to run.")
    workers_alive: int = Field(..., description="The workers running now.")
    workers_exited: int = Field(
        ...,
        description=(
            "Workers that ended without stopping on their own since the server started (killed: by the kernel at the "
            "memory's bound, by the master when it was silent, by a signal), each replaced by the master; their "
            "requests in progress are added to `requests.lost`. A worker that stopped on its own is counted in "
            "`workers_recycled` instead."
        ),
    )
    workers_recycled: int = Field(
        ...,
        description=(
            "Workers renewed since the server started: replaced by a fresh worker forked from the master, then "
            "stopped, their requests answered. After `IDTRACK_WEB_WORKER_MAX_REQUESTS` requests (so that the graphs' "
            "pages are shared again), after one of its searches was stopped at its budget, or at a reload."
        ),
    )
    last_worker_exit_at: str | None = Field(
        ..., description="When the last worker counted in `workers_exited` ended (UTC, ISO 8601); `null` if none has."
    )
    last_worker_exit_cause: Literal["silent", "killed"] | None = Field(
        ...,
        description=(
            "Why that worker ended. `silent`: it was stuck, and the master ended it (the server's log holds where it "
            "stood); `killed`: anything else, by the kernel at the memory's bound first of all. `null` if none has."
        ),
    )
    master: ProcessLoad | None = Field(
        ...,
        description=(
            "The master process that loaded the graphs and forked the workers; `null` when the application runs in a "
            "single process (no master)."
        ),
    )
    workers: list[WorkerLoad] = Field(..., description="The live workers, by their row.")
    cpu: CpuLoad = Field(..., description="The cores the server's processes use, and the cores available to it.")
    memory: MemoryLoad = Field(..., description="The memory of the server's processes, and the limit it runs under.")
    requests: RequestsLoad = Field(
        ..., description="The requests of every worker: answered, in progress, searching, waiting, failed, by latency."
    )
    history: StatusHistory = Field(
        ...,
        description=(
            "The server's totals every `interval_seconds` over the last minutes (cores used, footprint, work waiting), "
            "taken by the server whether or not anyone asks."
        ),
    )
    graphs: list[GraphLoad] = Field(..., description="The graphs loaded, in the manifest's order.")
    graphs_file_bytes: int = Field(..., description="The sizes of the graph files, summed.")
    unavailable: list[str] = Field(
        ...,
        description=(
            "The fields that could not be measured on this server (each `null` above), by their place in the answer "
            "(`master.pss_bytes`, `memory.limit_bytes`, ...); empty when everything was measured."
        ),
    )


class IndexEndpoint(BaseModel):
    """One endpoint of the API."""

    model_config = _STRICT
    method: str = Field(..., description="The HTTP method (a `GET` endpoint also takes `HEAD`).")
    path: str = Field(..., description="The path, `{organism}` for the organism's name.")
    operation_id: str = Field(..., description="Its `operationId` in the OpenAPI document.")
    summary: str = Field(..., description="What it answers.")


class IndexResponse(BaseModel):
    """Where everything is: the API's documents and every endpoint."""

    model_config = _STRICT
    api_version: str = Field(..., description="The version of this API.")
    openapi: str = Field(..., description="The OpenAPI document: every endpoint, parameter, field, code and example.")
    llms_txt: str = Field(..., description="The index for language models (the llms.txt convention).")
    llms_full_txt: str = Field(..., description="Every rule, code and example of the API as one Markdown text.")
    reference: str | None = Field(
        ...,
        description="The guide and the reference for people, with a form per endpoint; `null` where no page is served.",
    )
    vocabulary: str = Field(..., description="The meanings of every code (`GET`).")
    releases: str = Field(..., description="The month Ensembl published each of its releases (`GET`).")
    changes: str = Field(..., description="What v1 promises, and its changes with their dates (`GET`).")
    clients: list[str] = Field(
        ..., description="Programs to download that convert a list of any length: in Python, in R, and for Nextflow."
    )
    limits: str = Field(..., description="The bounds this server enforces (`GET`).")
    organisms: str = Field(..., description="The organisms this server holds (`GET`).")
    endpoints: list[IndexEndpoint] = Field(..., description="Every endpoint, in the document's order.")


class HistoryRelease(BaseModel):
    """One release of the graph: the gene IDs active and those created."""

    model_config = _STRICT
    release: int = Field(..., description="The Ensembl release.")
    genes_active: int = Field(
        ...,
        description=(
            "The gene IDs of the graph's history with a version active at the release (IDTrack's "
            "`TheGraph.active_releases` of each version; every assembly and region the graph holds, alternative loci "
            "included)."
        ),
    )
    versions_active: int = Field(..., description="Gene versions (`<id>.<version>`) active at the release.")
    created: int = Field(
        ...,
        description=(
            "Links from Ensembl's creation marker of a gene ID (`<id>.Void`) to its first version at this "
            "release: gene IDs that begin here."
        ),
    )


class HistoryTransition(BaseModel):
    """The history edges between two releases: the last release of their earlier side and the first of their later."""

    model_config = _STRICT
    from_release: int = Field(..., description="The last release of the edges' earlier side.")
    to_release: int = Field(..., description="The first release of the edges' later side.")
    version_changes: int = Field(..., description="Links from a version of a gene ID to another version of the same.")
    id_changes: int = Field(..., description="Links from a version of a gene ID to a version of another.")
    same_version: int = Field(
        ...,
        description=(
            "Links from a version to itself, with Ensembl's mapping score: the gene ID and its version kept across a "
            "mapping session (the link of one alive at the graph's last release, which has no later side, is not "
            "counted)."
        ),
    )
    retired: int = Field(
        ..., description="Links from a version to Ensembl's retirement marker of its gene ID (`<id>.Retired`)."
    )
    scored: int = Field(..., description="Of these edges, those with a mapping score of Ensembl's.")
    one_to_many: int | None = Field(
        default=None,
        description=(
            "Gene versions with history edges to two or more distinct gene versions across these releases (the "
            "version itself among them where it is kept; retirements not counted): the fan out of Ensembl's mapping, "
            "counted from the edges' ends, not IDTrack's reading of a path's step (`split` of `path.steps[].reason`). "
            "Sent by every answer of this version."
        ),
    )
    many_to_one: int | None = Field(
        default=None,
        description=(
            "Gene versions reached by history edges from two or more distinct gene versions across these releases: "
            "the fan in of Ensembl's mapping, counted the same way (not `merge` of `path.steps[].reason`). Sent by "
            "every answer of this version."
        ),
    )


class HistoryResponse(BaseModel):
    """Ensembl's gene history as the graph holds it, counted per release and per transition."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str | None = Field(..., description="The digest of the graph's content counted.")
    releases: list[HistoryRelease] = Field(..., description="Every release of the graph, ascending.")
    transitions: list[HistoryTransition] = Field(
        ..., description="Every pair of releases some history edge spans, ascending."
    )
    compute_seconds: float = Field(..., description="The seconds it took to count it, once for the graph.")


class Layer(BaseModel):
    """The gene IDs one release of the graph lists first, and how many of them each release lists."""

    model_config = _STRICT
    release: int = Field(..., description="The release that lists these gene IDs first.")
    created: int = Field(
        ...,
        description=(
            "The gene IDs of the layer: `created` of the release in `GET .../history`; at the graph's first release "
            "all it lists, since the graph does not know which of them are older."
        ),
    )
    listed: list[int] = Field(
        ...,
        description=(
            "Per release of `releases`, how many of the layer's gene IDs it lists (0 before the layer's own). The rest "
            "of `created` it does not list: they are gone there."
        ),
    )


class LayersResponse(BaseModel):
    """Every gene ID of one graph, counted by the release that lists it first and by release."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str = Field(..., description="The digest of the graph's content read.")
    releases: list[int] = Field(..., description="Every release of the graph, ascending.")
    genes: int = Field(
        ...,
        description=(
            "The gene IDs of the graph's history (those with a version active at some release: every assembly and "
            "region the graph holds, alternative loci included): the sum of `created`."
        ),
    )
    layers: list[Layer] = Field(..., description="A layer for every release of `releases`, in its order.")
    returned: list[int] = Field(
        ...,
        description=(
            "Per release of `releases`, the gene IDs it lists again after one or more releases that did not. They stay "
            "in their own layer and are not among the release's `created`."
        ),
    )


class LineagesResponse(BaseModel):
    """The gene IDs of one graph and the links of Ensembl's gene history between them, whole families at a time."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str = Field(..., description="The digest of the graph's content read.")
    releases: list[int] = Field(..., description="Every release of the graph, ascending.")
    genes: int = Field(
        ...,
        description=(
            "The gene IDs of the graph's history (those with a version active at some release: every assembly "
            "and region the graph holds, alternative loci included), given or not."
        ),
    )
    families: int = Field(
        ...,
        description=("The families of the graph: gene IDs joined by recorded links, through any number of others."),
    )
    ids: list[str] = Field(
        ...,
        description=(
            "The gene IDs given: whole families, in the order of the SHA-256 digest of each family's smallest "
            "ID, until the next family would pass `limit` (so every `limit` from one family's end to the next one's "
            "gives this same answer); within a family by the first release at which it is active, then by the ID. "
            "Every other list is in this order."
        ),
    )
    family_starts: list[int] = Field(..., description="The index in `ids` of each family's first, ascending.")
    active: list[list[list[int]]] = Field(
        ...,
        description=(
            "Per gene ID, the runs of consecutive releases of the graph at which a version of it is active "
            "(IDTrack's `TheGraph.active_releases`), each `[first, last]`."
        ),
    )
    versions: list[list[int]] = Field(
        ...,
        description="Per gene ID, the releases at which a recorded link leads from one of its versions to another.",
    )
    edges: list[list[int | float | None]] = Field(
        ...,
        description=(
            "The recorded links from a version of one gene ID to a version of another, both given: `[from index, to "
            "index, old release, new release, score]`, `score` Ensembl's mapping score (the highest between the two "
            "across those releases) or `null` where it gave none. A version's links to two or more gene IDs at once is "
            "Ensembl's mapping fanning out, two or more to one fanning in; neither is IDTrack's "
            "classification of a step of a path (`path.steps[].reason`)."
        ),
    )


#: What every release argument takes, the same in the query and in a body.
RELEASE_RULES = (
    (
        "A release the graph does not cover is `400 unknown_release`, its releases in `allowed` (`releases` of "
        "`GET /api/v1/organisms/{organism}`)."
    ),
)
RELEASE_MAX = 999_999_999

#: Where a dated list is read: the API's one rule (:py:meth:`idtrack_web_api.adapter.Dating.reading`), stated by the
#: dating itself.
READING_RULE = (
    "Names are read as they are used today, as without a source release; a list that Ensembl's own annotation wrote is "
    f"read at its date. It is such a list where {OWN_NAMES_PERCENT}% or more of its names are ones that only the "
    "annotation gives: those Ensembl makes from a clone or a family of RNAs for a gene without a symbol. A list "
    f"with Ensembl IDs for {IDS_PERCENT}% or more of its identifiers is read at its date too, whatever its names. "
    "The date is the range of releases the list fits best, and a list is read there only where that spans at "
    f"most {READ_AT_RELEASES_MAX} releases and does not hold the target release. A release or a range you send is "
    "always the one read. IDTrack's own `infer` in Python reads every list at its range."
)

#: The same rule wherever ``infer`` is taken.
INFER_RULE = f"{READING_RULE} `POST .../dating` gives the same answer as `read_at`, with the reason in `reading`."

#: What to send of an answer of ``POST .../dating``: where the list is read, and the releases it fits.
AS_DATED = (
    "its `read_at` as `from_release` and the `range` of its `dating` as `list_releases` (`45-54`), each left out where "
    "it is `null`"
)

#: How a list of any length is converted: said by the error for a list that is too long, and wherever a list in parts
#: is spoken of. The range is never sent as ``from_release``: a list is read there only where ``read_at`` says so.
LIST_IN_PARTS = (
    "Date the whole list once (`POST .../dating`; of more than `dating_max` identifiers, that many, spread evenly over "
    f"it), then send it in parts, each with {AS_DATED}"
)

#: The first sentence of ``from_release``, for one identifier and for a list.
FROM_RELEASE_FIRST = "The Ensembl release your {what} written at: `93`, a range `92-94`, or `infer`."

#: IDTrack's readings of an identifier (its documentation, "Reading an identifier"), wherever ``from_release`` is
#: taken.
FROM_RELEASE_RULES = (
    (
        "Left out, an identifier is read where it holds at the target release, else at the last release that had it "
        "(`read_at`); its other meanings are in `other_readings`."
    ),
    (
        "With a release, it is read as that release wrote it. Where that release does not hold it, it is read as if "
        "the release were left out (`read_at_fallback`)."
    ),
    (
        "With a range, it is read at each release of the range that holds it: one answer where they agree, else a "
        "tie of their answers (note `answers_differ_in_range`)."
    ),
    f"With `infer`, the list is dated first (a single identifier by itself). {INFER_RULE}",
    (
        "A release or a range outside the graph is `400 unknown_release`, the graph's releases in `allowed`; a text "
        "that is none of these is `400 invalid_argument`."
    ),
)

_MONTHS = (
    "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
    "December",
)  # fmt: skip


def _release_series() -> str:
    """Return the releases IDTrack's table dates, and that its last ends Ensembl's numbered series."""
    dated = sorted(release_dates(), key=lambda d: int(d["release"]))
    first, last = dated[0], dated[-1]
    month = f"{_MONTHS[int(last['month']) - 1]} {last['year']}" if last.get("month") else str(last["year"])
    return (
        f"IDTrack's table dates releases {first['release']} to {last['release']}, and {last['release']}, of {month}, "
        "is the last of Ensembl's numbered series."
    )


#: The end of the numbered releases (IDTrack's table, as its documentation states it), stated in ``/releases`` and the
#: texts for programs.
RELEASE_SERIES = _release_series()

#: How a list is dated (IDTrack's documentation, "Dating a list"), stated in the endpoint, its answer, README and the
#: texts for programs.
DATING_RULE = (
    "Each kind of identifier (Ensembl IDs; everything else) is counted at every release at which the graph reads "
    "it as that release wrote it, and the releases the list fits alike are its range (`dating.range`, with the "
    "assembly that serves it, the years and what it rests on). The range dates the list where it spans one assembly "
    f"and at most {DATABLE_YEARS} years (`dating.datable`); else `dating.sentence` says that the list cannot tell "
    "when it was written. A list none of whose identifiers is found at any release has no range (`dating.range` "
    "`null`)."
)

#: When a list was written (IDTrack's ``date_list(written=...)``), the same in the request and in its arguments.
WRITTEN_TEXT = points(
    'When the list was written, a year or a month: `2014`, `"2014"` or `"2014-06"`; `null`: not known.',
    "The range is then cut to the releases in use at that time (IDTrack's `releases.in_use`), and `dating.sentence` "
    "says so.",
)

#: What ``inference`` asks (IDTrack's text of the argument), the same in the query and in a body.
INFERENCE_TEXT = points(
    "Whether IDTrack may add its own inferred links to Ensembl's gene and transcript history (`true`, the default).",
    "`true`: also the identical place, other databases' records, the nearest place, overlapping genes and, where these "
    "say nothing, an identifier that two genes carried.",
    "`false`: Ensembl's gene and transcript history alone.",
)

#: What ``evidence`` asks, the same in the query and in a body.
EVIDENCE_TEXT = points(
    "Whether each answer lists what it rests on: its rows of evidence, and every gene that had the text (`true`, the "
    "default).",
    "`false` leaves `evidence` empty and `had_by` `null`, and changes nothing else: about half the size of an answer. "
    "`certainty` still says how sure it is, and why.",
)

#: What ``explain`` asks, the same in the query and in a body.
EXPLAIN_TEXT = points(
    "Whether each answer carries its path, the steps from the identifier to every candidate (`false`, the default).",
    "`true` makes an answer several times larger.",
)

#: What ``each_identifier`` asks of a dating, the same in the query and in a body.
EACH_IDENTIFIER_TEXT = points(
    "Whether the answer also says at which releases each identifier was found (`false`, the default).",
    "`true` makes the answer to a list of 1,000 about forty times larger.",
)

#: What ``each_identifier`` asks of a join.
JOIN_EACH_IDENTIFIER_TEXT = points(
    "Whether the answer also says what each identifier is to its gene (its name, its ID, a synonym), and at which "
    "releases (`false`, the default).",
    "`true` makes the answer about an eighth larger.",
)

#: What ``certainty`` asks of a join.
JOIN_CERTAINTY_TEXT = points(
    "Whether the answer also says how sure the gene of each identifier is, as a conversion of its list does (`false`, "
    "the default).",
    "A list read by its own date (`infer`) is weighed with the releases it fits: a name that was another gene's then "
    "is `to_decide`, also where the list is read as today.",
    "`true` makes the join take about a third longer.",
)

#: What ``to_database`` takes, the same in the query and in a body.
TO_DATABASE_TEXT = points(
    "What to convert to: a database's name, such as `HGNC Symbol`; left out, Ensembl gene IDs with their version.",
    "`ensembl_gene`: Ensembl gene IDs with version (`ENSG00000141510.20`), the default.",
    "`base_ensembl_gene`: Ensembl gene IDs without version (`ENSG00000141510`), as most count matrices hold them.",
    "`HGNC Symbol` (human), `MGI Symbol` (mouse): the official symbol.",
    "`EntrezGene`: NCBI's gene numbers. `Uniprot/SWISSPROT`: UniProt's reviewed accessions.",
    "Every name a target release takes: `GET /api/v1/organisms/{organism}/final-databases?to_release=`; what each "
    "database holds: `GET /api/v1/organisms/{organism}/databases`. Any other is `400 unknown_database`, the names in "
    "`allowed`.",
)

#: What ``from_database`` takes, the same in the query and in a body.
FROM_DATABASE_TEXT = points(
    "The database your identifier belongs to, such as `EntrezGene`; left out, any database.",
    "Give it for plain numbers, which several databases use for different genes.",
    "The names: `external_databases` of `GET /api/v1/organisms/{organism}`. A database's synonyms are read under its "
    "name.",
    "An identifier that is not one of that database is `unresolved` (note `no_gene_at_start`) or `not_found`: absent "
    "from it, not retired.",
    "Some databases have two forms, accessions and labels (`RefSeq_peptide`, `RefSeq peptide`): `kind` of "
    "`GET /api/v1/organisms/{organism}/databases` says which.",
)

#: What ``read_copies`` asks, the same in the query and in a body.
READ_COPIES_TEXT = points(
    "Whether `TP53-1` beside `TP53` in one list is read as its copy (`true`, the default).",
    f"`true`: an item that is another item of the same list with {COPY_SUFFIX_WORDS}, and is itself no exact name, is "
    "answered as that item (`match` begins with `copy:`). Keep such names in one request.",
    "`false`: every item is converted by itself, as `GET .../convert` converts it.",
)

#: What ``list_releases`` asks, the same in the query and in a body.
LIST_RELEASES_TEXT = points(
    "The Ensembl releases your whole list fits, where it is not read there: `48`, or a range `45-54` (`range` of "
    "`POST .../dating`).",
    "It changes `certainty` alone, never an answer: a name that was another gene's at half or more of these releases, "
    "where the gene of the answer did not have it, is `to_decide`, with `name_at_date` first in `because` and that "
    "gene first in `rivals`. A `settled` answer stays settled.",
    "With `from_release` `infer` the list's own dating says it. Give it with a list sent in parts, each of which knows "
    "only its own names.",
    "Releases that hold the target release change nothing.",
)

#: The most characters of a database name the API passes on (the longest of Ensembl's is under 50).
DATABASE_MAX_LENGTH = 200


def _one_as_list(value: Any) -> Any:
    """Read a single value where a list is taken as a list of one (R writes a vector of length one as its value)."""
    return [value] if isinstance(value, (str, int, float)) and not isinstance(value, bool) else value


#: A list of identifiers of a body: an array of strings, or one string for a list of one.
IdentifierList = Annotated[
    list[str],
    BeforeValidator(_one_as_list, json_schema_input_type=Annotated[list[str], Field(min_length=1)] | str),
    Field(min_length=1),
]

#: A list's counts: an array of finite numbers, or one number for a list of one.
_Count = Annotated[float, Field(allow_inf_nan=False)]
CountList = Annotated[list[_Count], BeforeValidator(_one_as_list, json_schema_input_type=list[_Count] | _Count)]


def _identifiers_text(first: str, bound: str, *more: str) -> str:
    """Return the text of a list of identifiers: what it is, its bound, and what each item may hold."""
    return points(
        first,
        f"At most `{bound}` of `GET /api/v1/limits`; a longer list is `413 too_many_identifiers`.",
        "Each at most `identifier_max_length` characters, without control characters; else the whole list is "
        "`400 invalid_identifier`, each such item's place in `details`.",
        *more,
    )


class BatchRequest(BaseModel):
    """A list of identifiers converted with the same arguments."""

    model_config = ConfigDict(extra="forbid", strict=True)
    identifiers: IdentifierList = Field(
        ...,
        description=_identifiers_text(
            "The identifiers to convert, an array of strings; a single string is read as a list of one.",
            "batch_max",
            "A repeated identifier is answered at each of its places.",
        ),
    )
    from_release: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        None, description=points(FROM_RELEASE_FIRST.format(what="list was"), *FROM_RELEASE_RULES)
    )
    to_release: int | None = Field(
        None,
        ge=0,
        le=RELEASE_MAX,
        description=points("The release to convert to; `null`: the graph's last release.", *RELEASE_RULES),
    )
    to_database: str | None = Field(
        None,
        json_schema_extra={"minLength": 1, "maxLength": DATABASE_MAX_LENGTH},
        description=TO_DATABASE_TEXT,
    )
    from_database: str | None = Field(
        None,
        json_schema_extra={"minLength": 1, "maxLength": DATABASE_MAX_LENGTH},
        description=FROM_DATABASE_TEXT,
    )
    explain: bool = Field(default=False, description=EXPLAIN_TEXT)
    inference: bool = Field(default=True, description=INFERENCE_TEXT)
    evidence: bool = Field(default=True, description=EVIDENCE_TEXT)
    read_copies: bool = Field(default=True, description=READ_COPIES_TEXT)
    list_releases: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        None, description=LIST_RELEASES_TEXT
    )


#: The most databases of one request for the IDs of a list of genes.
GENES_DATABASES_MAX = 12


class GenesRequest(BaseModel):
    """A list of genes, and the databases whose IDs of them are asked."""

    model_config = ConfigDict(extra="forbid", strict=True)
    genes: IdentifierList = Field(
        ...,
        description=_identifiers_text(
            "Ensembl gene IDs, as a conversion's `answer_genes` hold them; a single string is read as a list of one.",
            "batch_max",
            "With a version or without; an ID without one is read as the version of the release.",
            "Nothing is converted: an ID that the release does not list is answered with `read_as` `null`. Convert "
            "old IDs, names and IDs of other databases first (`POST .../convert/batch`).",
        ),
    )
    to_databases: Annotated[
        list[Annotated[str, Field(min_length=1, max_length=DATABASE_MAX_LENGTH)]],
        Field(min_length=1, max_length=GENES_DATABASES_MAX),
    ] = Field(
        ...,
        description=points(
            "The databases, each one of `GET .../final-databases?to_release=`, whatever its letter case.",
            f"At most {GENES_DATABASES_MAX}.",
        ),
    )
    to_release: int | None = Field(
        None,
        ge=0,
        le=RELEASE_MAX,
        description=points("The release; `null`: the graph's last release.", *RELEASE_RULES),
    )


class DatingRequest(BaseModel):
    """A list of identifiers to date: the releases it was written at."""

    model_config = ConfigDict(extra="forbid", strict=True)
    identifiers: IdentifierList = Field(
        ...,
        description=_identifiers_text(
            "The identifiers of one list, as its source holds them; a single string is read as a list of one.",
            "dating_max",
            "Send the whole list, not a part: the more names it holds, the narrower its range. Of a longer list, send "
            "identifiers taken evenly from all of it.",
        ),
    )
    to_release: int | None = Field(
        None,
        ge=0,
        le=RELEASE_MAX,
        description=points(
            "The release the list is to be converted to, for `read_at`; `null`: the graph's last release.",
            "The dating itself does not depend on it.",
            *RELEASE_RULES,
        ),
    )
    written: int | str | None = Field(None, description=WRITTEN_TEXT)
    each_identifier: bool = Field(default=False, description=EACH_IDENTIFIER_TEXT)


class DatingArguments(BaseModel):
    """The arguments of a list's dating as the API read them, its identifiers aside."""

    model_config = _STRICT
    to_release: int | None = Field(..., description="`to_release` as sent; `null`: the graph's last release.")
    written: int | str | None = Field(..., description="`written` as sent; `null`: not known.")
    each_identifier: bool = Field(..., description=EACH_IDENTIFIER_TEXT)


class FoundIdentifier(BaseModel):
    """One identifier of a dated list, and the releases at which it was found."""

    model_config = _STRICT
    identifiers: list[str] = Field(
        ..., description="The identifier as sent; several where IDTrack reads them as one, and so counts them once."
    )
    releases: list[list[int]] = Field(
        ...,
        description="The runs of releases at which it was found, `[first, last]` each; empty: found at none.",
    )


class DatingResponse(BaseModel):
    """A list's dating (IDTrack's ``API.date_list``), and where the list is read when it is converted."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: DatingArguments = Field(..., description="What was asked.")
    dating: ListDateModel = Field(  # type: ignore[valid-type]
        ..., description=f"IDTrack's `ListDate.to_dict()`. {DATING_RULE}"
    )
    read_at: str | None = Field(
        ...,
        description=(
            "What to send as `from_release` with every part of the list: its range (`74-75`), or `null`: leave "
            "`from_release` out. The `range` of `dating` goes with every part as `list_releases`, also where this is "
            f"`null`. {READING_RULE}"
        ),
    )
    reading: str = Field(..., description="Where the list is read, why, and what you can send instead, in a sentence.")
    each_identifier: list[FoundIdentifier] | None = Field(
        ...,
        description=(
            "With `each_identifier`: the releases at which each identifier was found, in the order of the list. At "
            "every release, the identifiers found add up to the counts of `dating.by_kind`. Else `null`."
        ),
    )


class DatabaseConversion(BaseModel):
    """One identifier converted into one database."""

    model_config = _STRICT
    database: str = Field(..., description="The target database (`to_database`).")
    result: ConversionResultModel = Field(  # type: ignore[valid-type]
        ...,
        description=(
            "The result, exactly as `GET .../convert` answers it with this `to_database` (and without `explain`): "
            "where its genes have no ID in it (`answers_requested_database` is `false`), its `final_database` is "
            "`ensembl_gene`, so `database` keeps the one asked for."
        ),
    )


class EachDatabaseArguments(BaseModel):
    """The arguments of `convert/each-database` as the API read them (`null`: not given, the default applies)."""

    model_config = _STRICT
    identifier: str = Field(..., description="The identifier, as sent.")
    from_release: int | str | None = Field(..., description="`from_release` of the query.")
    to_release: int | None = Field(..., description="`to_release` of the query (the one used: `to_release` above).")
    from_database: str | None = Field(..., description="`from_database` of the query.")
    inference: bool = Field(..., description="`inference` of the query.")
    evidence: bool = Field(..., description="`evidence` of the query.")


class EachDatabaseResponse(BaseModel):
    """One identifier converted into every database a conversion to the target release can end in."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    arguments: EachDatabaseArguments = Field(..., description="What was asked.")
    to_release: int = Field(..., description="The target release.")
    conversions: list[DatabaseConversion] = Field(
        ...,
        description=(
            "One conversion per database of `GET .../final-databases?to_release=`, in that order (`ensembl_gene` "
            "among them)."
        ),
    )


class GenesArguments(BaseModel):
    """The arguments of `convert/genes` as the API read them, its genes aside."""

    model_config = _STRICT
    to_databases: list[str] = Field(..., description="`to_databases` as sent.")
    to_release: int | None = Field(..., description="`to_release` as sent; `null`: the graph's last release.")


class GeneIds(BaseModel):
    """One gene, and its IDs in each database asked."""

    model_config = _STRICT
    gene: str = Field(..., description="The gene ID, as sent.")
    read_as: str | None = Field(
        ..., description="The gene ID with the version it has at the release; `null`: the release lists no such gene."
    )
    ids: dict[str, list[str]] | None = Field(
        ...,
        description=(
            "Per database asked, by its name in the graph, the gene's IDs there, sorted: those a conversion into it "
            "ends in. An empty list: the gene has none there. `null` where `read_as` is."
        ),
    )


class GenesResponse(BaseModel):
    """The IDs of a list of genes in several databases."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: GenesArguments = Field(..., description="The arguments, as read.")
    to_release: int = Field(..., description="The release the IDs are of.")
    count: int = Field(..., description="How many genes: as many as were sent.")
    genes: list[GeneIds] = Field(..., description="One per gene sent, in that order (a repeated one at each place).")


class EvidenceCheckArguments(BaseModel):
    """The arguments of `convert/evidence-check` as the API read them (`null`: not given, the default applies)."""

    model_config = _STRICT
    identifier: str = Field(..., description="The identifier, as sent.")
    from_release: int | str | None = Field(..., description="`from_release` of the query.")
    to_release: int | None = Field(..., description="`to_release` of the query.")
    to_database: str | None = Field(..., description="`to_database` of the query.")
    from_database: str | None = Field(..., description="`from_database` of the query.")
    inference: bool = Field(..., description="`inference` of the query.")


class EvidenceCheckResponse(BaseModel):
    """An answer's evidence checked again: IDTrack's ``API.verify_evidence``."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: EvidenceCheckArguments = Field(..., description="What was asked.")
    rows: int = Field(
        ...,
        description="The rows of evidence of the answer (`evidence` of `GET .../convert` with the same arguments).",
    )
    problems: list[str] = Field(
        ...,
        description=(
            "IDTrack's sentence for each row of evidence or field of the answer not found again, as it writes it; "
            "empty: every row was found again in the graph's stored tables and the answer decided again from them."
        ),
    )


# ------------------------------------------------------------------------------------------------------------------
# The join of two lists (IDTrack's ``API.join``)

ProvenanceModel = model_of(RESULT_CLASSES["Provenance"])

#: The texts of a join's first three columns (IDTrack documents the others: :py:data:`STANDARD_COLUMNS`,
#: :py:data:`JOIN_COLUMNS`).
_JOIN_LEAD_COLUMNS: dict[str, str] = {
    "side": "The list the feature is of: `a` (the first) or `b` (the second).",
    "position": "The feature's place in its list, counted from 0.",
    "written_symbol": (
        "The name the list wrote, where IDTrack reads the list as names (a list of identifiers alone, as here: where "
        "they are not all Ensembl IDs); empty otherwise."
    ),
}


def _join_column(column: str) -> tuple[Any, Any]:
    """Return the type and field of one column of a join's rows: a number where IDTrack writes one, else text."""
    text = _JOIN_LEAD_COLUMNS.get(column) or STANDARD_COLUMNS.get(column) or JOIN_COLUMNS.get(column)
    if text is None:
        msg = f"The column {column!r} of a join's table has no text."
        raise TypeError(msg)
    kind = JOIN_NUMBER_COLUMNS.get(column)
    if kind == "int64":
        return int, Field(..., description=plain_text(text))
    if kind is not None:
        return float | None, Field(..., description=plain_text(f"{text} `null` where the list gives none."))
    return str, Field(..., description=plain_text(text))


_JOIN_ROW: dict[str, Any] = {column: _join_column(column) for column in JOIN_TABLE_COLUMNS}
_JOIN_TOP_ROW: dict[str, Any] = {column: _join_column(column) for column in JOIN_TOP_COLUMNS}
JoinRow: type[BaseModel] = create_model(
    "JoinRow",
    __config__=_STRICT,
    __doc__="One feature of either list, in the columns of IDTrack's table of a join (`idtrack.join.TABLE_COLUMNS`).",
    __module__=__name__,
    **_JOIN_ROW,
)
JoinTopRow: type[BaseModel] = create_model(
    "JoinTopRow",
    __config__=_STRICT,
    __doc__="One of a class's most counted features (`idtrack.join.TOP_COLUMNS`), its cells as in its row.",
    __module__=__name__,
    **_JOIN_TOP_ROW,
)


class JoinCount(BaseModel):
    """How many features of a list hold one value, and their counts summed where the list gives counts."""

    model_config = _STRICT
    features: int = Field(..., description="The features.")
    counts: float | None = Field(
        None, description="Their counts, summed (present only where the list gives counts: `with_counts` of its side)."
    )


class JoinSide(BaseModel):
    """How one list of a join was read."""

    model_config = _STRICT
    source: str = Field(..., description="How IDTrack read the list (here a sequence of identifiers given in memory).")
    kind: str = Field(..., description="The kind of list (a code of `list_kinds` of `GET /api/v1/vocabulary`).")
    features: int = Field(..., description="Its features.")
    distinct: int = Field(..., description="Its different identifiers.")
    from_release: int | str | None = Field(
        ...,
        description=(
            "How it was read: `infer` (at the range its identifiers fit best), a release, a range (`74-75`), or "
            "`null` (each identifier by itself, also where `infer` was asked and the list is not read at its range: "
            "`dating` then says why)."
        ),
    )
    read_at: str | None = Field(
        ...,
        description=(
            "The release or range it was read at (`74-75`); `null`: each identifier where it holds at the target "
            "release, else at the last release that had it."
        ),
    )
    dating: str | None = Field(
        ...,
        description=(
            "With `infer`: the list's dating in words, followed by the reason where it is not read at its range; "
            "`null` without `infer`."
        ),
    )
    counts: bool = Field(..., description="Whether the list gives counts.")


class JoinGenes(BaseModel):
    """The genes the two lists reach at the target release."""

    model_config = _STRICT
    a: int = Field(..., description="The genes the first list's answers reach.")
    b: int = Field(..., description="The genes the second list's answers reach.")
    both: int = Field(..., description="The genes both reach.")


class JoinSummary(BaseModel):
    """A join's summary, as IDTrack makes it (JSON data): each list by class, route and method."""

    model_config = _STRICT
    sides: dict[str, JoinSide] = Field(..., description="How each list (`a`, `b`) was read.")
    to_release: int = Field(..., description="The target release.")
    to_database: str | None = Field(..., description="The database of the column `target`.")
    with_counts: bool = Field(..., description="Whether either list gives counts.")
    classes: dict[str, dict[str, JoinCount]] = Field(
        ...,
        description=(
            "Per list, its features per class of `report_classes.join` of `GET /api/v1/vocabulary`, in that order."
        ),
    )
    routes: dict[str, dict[str, JoinCount]] = Field(
        ..., description="Per list, its features with one gene per route (`routes` of the vocabulary)."
    )
    restored: dict[str, dict[str, JoinCount]] = Field(
        ..., description="Per list, its features of the class `restored` per route."
    )
    methods: dict[str, dict[str, dict[str, JoinCount] | None]] = Field(
        ...,
        description=(
            "Per way of joining (`join_methods` of the vocabulary), per list, its features per outcome "
            "(`method_outcomes`); `null` where the way does not apply to the list (a list without gene IDs is joined "
            "by no gene ID)."
        ),
    )
    genes: JoinGenes = Field(..., description="The genes each list reaches, and both.")


class JoinReportModel(BaseModel):
    """IDTrack's ``JoinReport.to_dict()``: two lists joined through identifier history, beside every exact join."""

    model_config = _STRICT
    table: list[JoinRow] = Field(  # type: ignore[valid-type]
        ..., description="One row per feature of either list, the first list's then the second's, each in its order."
    )
    summary: JoinSummary = Field(..., description="The summary.")
    top: dict[str, list[JoinTopRow]] = Field(  # type: ignore[valid-type]
        ...,
        description=(
            f"Per class of `report_classes.join`, its {JOIN_TOP} most counted features (without counts, its first "
            f"{JOIN_TOP})."
        ),
    )
    provenance: ProvenanceModel = Field(  # type: ignore[valid-type]
        ...,
        description=(
            "What made the report: IDTrack's version, the graph and its content digest, the options of each list's "
            "reading, and the API's request as the `command`."
        ),
    )
    methods_sentence: str = Field(
        ..., description="The sentence a Methods section prints for the join, filled with the call's own numbers."
    )


#: How a join reads each list and what it compares, stated in the endpoint, its request and the texts for programs.
JOIN_RULE = (
    "Each list is dated from its own identifiers and read where that says (`from_release_a`, `from_release_b`), "
    "every identifier is converted to `to_release`, and two are joined where "
    "their answers share a gene; beside that join, IDTrack computes what each exact join (by gene ID, by symbol, by "
    "gene ID then symbol, and the release-aware baseline) does with every identifier, and gives each a class "
    "(`report_classes.join` of `GET /api/v1/vocabulary`). Every row is the "
    "answer `POST .../convert/batch` gives."
)

#: What a join's ``from_release_a`` and ``from_release_b`` take.
_JOIN_FROM_RULES = (
    f"`infer`, the default: the list is dated first. {INFER_RULE}",
    "A release or a range (`74-75`): every identifier is read there.",
    ("`null`: each identifier is read where it holds at the target release, else at the last release that had it."),
    "A release or a range outside the graph is `400 unknown_release`, the graph's releases in `allowed`.",
)


class JoinRequest(BaseModel):
    """Two lists of identifiers to join through identifier history."""

    model_config = ConfigDict(extra="forbid", strict=True)
    a: IdentifierList = Field(
        ...,
        description=_identifiers_text(
            "The first list, its identifiers in order; a single string is read as a list of one.",
            "join_max",
            "Longer lists are joined with IDTrack itself (`idtrack join`).",
        ),
    )
    b: IdentifierList = Field(
        ..., description="The second list, its identifiers in order, with the same bounds as `a`."
    )
    counts_a: CountList | None = Field(
        None,
        description=points(
            "The first list's counts, one number per identifier, such as molecules summed over cells; `null`: none.",
            "As many as `a` holds; else `400 invalid_argument`, `argument` `counts_a`.",
            (
                "With counts, the summary also counts each class by its counts, and `top` lists the identifiers with "
                "the most counts."
            ),
        ),
    )
    counts_b: CountList | None = Field(
        None, description="The second list's counts, one number per identifier of `b`; `null`: none."
    )
    from_release_a: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        "infer",
        description=points(
            "The Ensembl release the first list was written at: `93`, a range `92-94`, or `infer`.", *_JOIN_FROM_RULES
        ),
    )
    from_release_b: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        "infer",
        description=points(
            "The Ensembl release the second list was written at: `93`, a range `92-94`, or `infer`.", *_JOIN_FROM_RULES
        ),
    )
    to_release: int | None = Field(
        None,
        ge=0,
        le=RELEASE_MAX,
        description=points(
            "The release both lists are converted to; `null`: the graph's last release.", *RELEASE_RULES
        ),
    )
    to_database: str | None = Field(
        None,
        json_schema_extra={"minLength": 1, "maxLength": DATABASE_MAX_LENGTH},
        description=points(
            "The database of the column `target`, such as `HGNC Symbol`; `null`: Ensembl gene IDs with version.",
            "It never changes what is joined: two identifiers are joined by their genes.",
            "The names a release takes: `GET /api/v1/organisms/{organism}/final-databases?to_release=`.",
        ),
    )
    each_identifier: bool = Field(default=False, description=JOIN_EACH_IDENTIFIER_TEXT)
    certainty: bool = Field(default=False, description=JOIN_CERTAINTY_TEXT)


class JoinArguments(BaseModel):
    """The arguments of a join as the API read them, its lists and counts aside."""

    model_config = _STRICT
    from_release_a: int | str | None = Field(..., description="`from_release_a` of the body.")
    from_release_b: int | str | None = Field(..., description="`from_release_b` of the body.")
    to_release: int | None = Field(..., description="`to_release` of the body (`summary.to_release` is the one used).")
    to_database: str | None = Field(..., description="`to_database` of the body.")
    each_identifier: bool = Field(..., description=JOIN_EACH_IDENTIFIER_TEXT)
    certainty: bool = Field(..., description=JOIN_CERTAINTY_TEXT)


class JoinedIdentifier(BaseModel):
    """What one identifier of a list is to one gene of its answer, and at which releases it was that."""

    model_config = _STRICT
    side: Literal["a", "b"] = Field(..., description="The list: `a` (the first) or `b` (the second).")
    identifier: str = Field(..., description="The identifier (the column `query` of its rows).")
    gene: str = Field(..., description="The gene, as the column `gene` of its rows writes it.")
    kind: str = Field(
        ...,
        description=(
            "What the identifier is to the gene at the releases it was read at (`identifier_kinds` of `GET "
            "/api/v1/vocabulary`)."
        ),
    )
    releases: list[list[int]] = Field(
        ...,
        description=(
            "The runs of releases at which it is that, `[first, last]` each, under every gene ID by which the two "
            "lists meet the gene."
        ),
    )


class CertainIdentifier(BaseModel):
    """How sure the answer of one identifier of a joined list is."""

    model_config = _STRICT
    side: Literal["a", "b"] = Field(..., description="The list: `a` (the first) or `b` (the second).")
    identifier: str = Field(..., description="The identifier (the column `query` of its rows).")
    certainty: Certainty | None = Field(
        ...,
        description=(
            "As `certainty` of a conversion; `null`: there is no gene and none to propose, or it is not known "
            "(`not_added`)."
        ),
    )
    not_added: list[str] = Field(
        ...,
        description="As `not_added` of a conversion: `certainty` where a fault kept it from being told, else empty.",
    )


class JoinResponse(BaseModel):
    """Two lists joined: IDTrack's report, with the organism and the arguments read."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: JoinArguments = Field(..., description="What was asked, the two lists aside.")
    join: JoinReportModel = Field(..., description=f"IDTrack's `JoinReport.to_dict()`. {JOIN_RULE}")
    display_names: dict[str, DatabaseName] = Field(
        ...,
        description=(
            "For the genes of the rows (the column `gene`) that have no symbol: the name Ensembl shows for the gene at "
            "the target release and the database it is of, by gene ID with version, as in an answer of `GET "
            ".../convert`."
        ),
    )
    each_identifier: list[JoinedIdentifier] | None = Field(
        ...,
        description=(
            "With `each_identifier`: for each different identifier of a list and each gene of its answer, what it is "
            "to the gene and since when, in the order of the table. Of two names of one gene, the second list's took "
            "over at the first of its releases after the one the first list was read at. Else `null`."
        ),
    )
    certainty: list[CertainIdentifier] | None = Field(
        ...,
        description=(
            "With `certainty`: for each different identifier of a list, how sure its answer is, in the order of the "
            "table. Else `null`."
        ),
    )
    not_added: list[str] = Field(
        ...,
        description=(
            "Which of `display_names` and `each_identifier` a fault of the server kept from being made; empty as a "
            "rule. The report is whole without them."
        ),
    )


__all__ = [
    "AS_DATED",
    "DATABASE_MAX_LENGTH",
    "DATING_RULE",
    "EACH_IDENTIFIER_TEXT",
    "EVIDENCE_TEXT",
    "EXPLAIN_TEXT",
    "FROM_DATABASE_TEXT",
    "FROM_RELEASE_FIRST",
    "FROM_RELEASE_RULES",
    "INFERENCE_TEXT",
    "INFER_RULE",
    "JOIN_EACH_IDENTIFIER_TEXT",
    "JOIN_RULE",
    "LIST_IN_PARTS",
    "LIST_RELEASES_TEXT",
    "READING_RULE",
    "READ_COPIES_TEXT",
    "RELEASE_RULES",
    "RELEASE_SERIES",
    "TO_DATABASE_TEXT",
    "BatchArguments",
    "BatchRequest",
    "BatchResponse",
    "ConversionResultModel",
    "CpuLoad",
    "DatabaseConversion",
    "DatabaseName",
    "DatabaseReleases",
    "DatabasesResponse",
    "DatingArguments",
    "DatingRequest",
    "DatingResponse",
    "EachDatabaseArguments",
    "EachDatabaseResponse",
    "ErrorBody",
    "ErrorResponse",
    "ErrorTerm",
    "EvidenceCheckArguments",
    "EvidenceCheckResponse",
    "EvidenceKindTerm",
    "FinalDatabasesResponse",
    "FoundIdentifier",
    "GeneIds",
    "GeneLifeModel",
    "GeneNow",
    "GeneToday",
    "GenesArguments",
    "GenesNamedArguments",
    "GenesNamedResponse",
    "GenesRequest",
    "GenesResponse",
    "GraphDescriptionModel",
    "GraphFile",
    "GraphLoad",
    "GraphVersion",
    "HealthResponse",
    "HistoryRelease",
    "HistoryResponse",
    "HistoryTransition",
    "IndexEndpoint",
    "IndexResponse",
    "JoinArguments",
    "JoinCount",
    "JoinGenes",
    "JoinReportModel",
    "JoinRequest",
    "JoinResponse",
    "JoinRow",
    "JoinSide",
    "JoinSummary",
    "JoinTopRow",
    "JoinedIdentifier",
    "LatencyLoad",
    "LimitsResponse",
    "LineagesResponse",
    "ListDateModel",
    "MemoryLoad",
    "NameMatchModel",
    "NamesOfArguments",
    "NamesResponse",
    "NoteTerm",
    "OrganismNames",
    "OrganismsResponse",
    "ProcessLoad",
    "ProvenanceModel",
    "ReleaseDateDisagreement",
    "ReleaseDateModel",
    "ReleaseDateSource",
    "ReleaseDateTable",
    "ReleasedGraph",
    "ReleasesResponse",
    "RequestsLoad",
    "SharedIdentifierRuleTerm",
    "StatusResponse",
    "StatusTerm",
    "Term",
    "ValidationDetail",
    "VersionResponse",
    "VocabularyResponse",
    "WorkerLoad",
    "attribute_docs",
    "model_of",
    "points",
]
