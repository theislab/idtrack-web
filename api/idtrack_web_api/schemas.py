"""The schemas of the API's requests and responses.

The results of IDTrack (:py:data:`idtrack_web_api.adapter.RESULT_CLASSES`) are frozen dataclasses whose
``to_dict()`` is what the API sends, unchanged. Their response schemas are made here from those dataclasses: one
field per dataclass field that ``to_dict()`` writes, in the same order, every field required (``to_dict()`` writes
every key), with the field's text from the dataclass's docstring. So the schema follows IDTrack exactly, and a change
of IDTrack's results shows as a change of ``api/openapi.json``, which a test compares with what the app serves.
"""

from __future__ import annotations

import dataclasses
import inspect
import re
import types
import typing
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, create_model

from idtrack_web_api import limitations
from idtrack_web_api.adapter import (
    ANNOTATION_NAMES,
    COPY_SUFFIX_WORDS,
    DATABLE_YEARS,
    JOIN_COLUMNS,
    JOIN_NUMBER_COLUMNS,
    JOIN_TABLE_COLUMNS,
    JOIN_TOP,
    JOIN_TOP_COLUMNS,
    RESULT_CLASSES,
    STANDARD_COLUMNS,
    release_dates,
)

_STRICT = ConfigDict(extra="forbid", strict=True, frozen=True)
_ATTRIBUTE = re.compile(r"^(?P<name>[A-Za-z_][A-Za-z0-9_]*) \((?P<type>.+?)\): (?P<text>.*)$")


_ROLE = re.compile(r":py:\w+:`~?([^`]+)`")
_LITERAL = re.compile(r"``([^`]+)``")
#: Python's spellings of JSON's literals, as code spans of IDTrack's texts write them, and JSON's: the API's answers
#: carry JSON, so its texts name JSON's values.
_JSON_WORDS = {"None": "null", "True": "true", "False": "false"}
_JSON_SPELLING = re.compile(r"`(None|True|False)`")


def plain_text(text: str) -> str:
    """Return docstring text with Sphinx roles and double back quotes as plain Markdown code spans.

    Args:
        text: Docstring text.

    Returns:
        str: The text with ``:py:attr:`~a.b``` as ```b``` (the last part where the docstring asks for it with ``~``,
        else the whole name), double back quotes as single ones, and Python's ``None``, ``True`` and ``False`` in
        code spans as JSON's ``null``, ``true`` and ``false``.
    """

    def role(match: re.Match[str]) -> str:
        name = match.group(1)
        return f"`{name.rsplit('.', 1)[-1]}`" if match.group(0).count("`~") else f"`{name}`"

    text = _LITERAL.sub(r"`\1`", _ROLE.sub(role, text))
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


#: The fields the API adds to IDTrack's results, by result class: the additions to IDTrack's ``to_dict()``. A batch
#: item's error carries the API's stable code of its kind, as the same input sent alone would be answered (the
#: frontend and other programs branch on codes, not on IDTrack's class names).
API_FIELDS: dict[str, dict[str, tuple[Any, str]]] = {
    "GraphDescription": {
        "package_version_note": (
            str | None,
            (
                "The build record's own text where it gives no version (a graph built from a source folder rather "
                "than an installed IDTrack); `package_version` is then `null`, as in `GET /api/v1/version`. `null` "
                "where the record gives a version. Added by the API to IDTrack's description."
            ),
        )
    },
    "ErrorInfo": {
        "code": (
            str,
            (
                "The API's stable code of the error (one of the error codes of `GET /api/v1/vocabulary`, as the same "
                "identifier sent alone to `/convert` would be answered: `missing_value` for an empty string or a "
                "spelling of a missing value, `search_budget_exceeded` for a search over its budget, `internal_error` "
                "for a fault). Added by the API to IDTrack's error record."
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
        definitions[f.name] = (_translate(hints[f.name]), Field(..., description=docs[f.name]))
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
            "`join_max`, `body_max_bytes`, `uri_max_bytes`); absent otherwise."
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
            "What was counted: the distinct identifiers of a batch, or the databases of "
            "`GET .../convert/each-database`."
        ),
    )


class ErrorBody(BaseModel):
    """An error: a stable code, a message that says what to change, and the request's id."""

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
            "The id of the request (also the `X-Request-ID` header): the client's own `X-Request-ID` where it sent a "
            "well-formed one, else one the server made; quote it when reporting an internal error."
        ),
    )
    retry_after: int | None = Field(
        default=None,
        description=(
            "For a refusal to retry later (`429`, `503`): the whole seconds to wait, as the `Retry-After` header says; "
            "`null` otherwise."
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
            "For `request_budget_exceeded` of a batch or of each-database: how far the search went (`answered` of "
            "`of` `items`), so that a client can send the request again in pieces small enough; `null` otherwise."
        ),
    )


class ErrorResponse(BaseModel):
    """The body of every response that is not a success."""

    model_config = _STRICT
    error: ErrorBody = Field(..., description="The error: its code, the message, and what the request got wrong.")


class HealthResponse(BaseModel):
    """The server is up and its graphs are loaded."""

    model_config = _STRICT
    status: Literal["ok"] = Field(..., description="Always `ok` (a server that is not ready does not answer).")
    organisms: list[str] = Field(..., description="The organisms whose graphs this server holds.")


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
    from_release: int = Field(..., description="The earlier release, whose gene ids the table holds.")
    to_release: int = Field(..., description="The later release, at which each gene id is answered.")
    all_ids: bool = Field(
        ...,
        description=(
            "`true`: every gene id of `from_release`; `false`: only those no longer active at `to_release` "
            "(IDTrack's `API.crosswalk`, `all_ids`)."
        ),
    )
    format: Literal["tsv", "parquet"] = Field(..., description="The file's format.")
    rows: int = Field(..., description="The table's rows (one per gene id).")
    bytes: int = Field(..., description="The file's size in bytes.")
    sha256: str = Field(..., description="The SHA-256 of the file's bytes, as the manifest gives it.")
    download: str | None = Field(
        ...,
        description=(
            "Where the file can be downloaded: the server's folder of the release's files (`IDTRACK_WEB_GRAPHS_URL`, "
            "where the graph files lie) and the file's name; `null` where the server offers no download."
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
    crosswalks: list[CrosswalkFileVersion] | None = Field(
        default=None,
        description=(
            "The crosswalk files of the release made from this graph (IDTrack's `crosswalk_<organism>_manifest.json`, "
            "checked against the graph and against every file's bytes when the graph was published, and read at "
            "start): per file its pair of releases, rows, size and SHA-256 and where to download it; `null` for a "
            "graph published without crosswalks."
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
    idtrack_version: str = Field(..., title="IDTrack version", description="The version of IDTrack that answers.")
    idtrack_commit: str | None = Field(
        ..., title="IDTrack commit", description="The IDTrack commit that answers, where known."
    )
    graph_format_version: int = Field(..., description="The graph file format this IDTrack reads.")
    manifest: GraphFile = Field(..., description="The manifest the graphs were read from.")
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
            "The Google Analytics measurement id the site counts visits with, after a visitor's consent "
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
            "no taxon id: IDTrack resolves names without the network only so."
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
            "namespaces; `label`, a database whose ids are labels (display names, symbols) rather than accessions "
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
            "`renamed_databases`): sent as `to_database` or `from_database`, such a name is refused with the "
            "graph's name in the message."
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
            "an assembly by its number, as a string). A release's databases are those of the assembly that serves it "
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
    """The arguments of a batch as the API read them (`null`: not given, the default applies)."""

    model_config = _STRICT
    from_release: int | str | None = Field(..., description="`from_release` of the body.")
    to_release: int | None = Field(
        ..., description="`to_release` of the body (each result's `to_release` is the one used)."
    )
    to_database: str | None = Field(..., description="`to_database` of the body.")
    from_database: str | None = Field(..., description="`from_database` of the body.")
    explain: bool = Field(..., description="`explain` of the body.")
    inference: bool = Field(..., description="`inference` of the body.")
    read_copies: bool = Field(..., description="`read_copies` of the body.")


class BatchResponse(BaseModel):
    """The results of a batch, one per identifier, in the order given, with the organism and the arguments read."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: BatchArguments = Field(..., description="The arguments of the batch, as read (its identifiers aside).")
    count: int = Field(..., description="The number of results (the number of identifiers given).")
    results: list[ConversionResultModel] = Field(..., description="One result per identifier, in input order.")  # type: ignore[valid-type]


class GenesNamedArguments(BaseModel):
    """The arguments of `genes-named` as the API read them."""

    model_config = _STRICT
    name: str = Field(..., description="The name, as sent.")
    fold_case: bool = Field(..., description="Whether letter case was ignored.")
    release: int | None = Field(..., description="The release the matches hold at; `null`: every match.")


class NamesOfArguments(BaseModel):
    """The arguments of `names-of` as the API read them."""

    model_config = _STRICT
    gene: str = Field(..., description="The gene, as sent.")
    release: int | None = Field(..., description="The release the names hold at; `null`: every release.")


class NamesResponse(BaseModel):
    """Names and the genes they name, per database and release, with the organism and the arguments read."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: GenesNamedArguments | NamesOfArguments = Field(
        ...,
        description=(
            "The arguments as read: `name`, `fold_case`, `release` (genes-named); `gene`, `release` (names-of)."
        ),
    )
    matches: list[NameMatchModel] = Field(..., description="The matches, as IDTrack orders them.")  # type: ignore[valid-type]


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
    """A status of a conversion, what it means, and whether its best candidates answer in the database asked."""

    answers_requested_database: bool = Field(
        ...,
        description=(
            "The API's reading of the status: whether the best candidates of a result with it hold answers in the "
            "database asked (`to_database` as requested): `true` for `converted` and `tie`; for `no_target` the "
            "candidates are genes standing in for the missing id (`final_database` is then `ensembl_gene`), and the "
            "other statuses have no best candidate."
        ),
    )


class NoteTerm(Term):
    """A code of `ConversionResult.notes`: its tone, meaning and title, and the limitations it falls under."""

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
            "The addresses of the sections of IDTrack's documented limitations that a note of this code falls under, "
            "in the document's order; empty where none does. The API's table "
            "(`api/idtrack_web_api/cautions.py`)."
        ),
    )


class EvidenceKindTerm(Term):
    """A kind of evidence (`EvidenceRow.kind`, `Candidate.links`), the strongest first, and where it belongs."""

    statement: str = Field(..., description="The kind of statement its rows belong to (`statements`).")
    origin: str = Field(..., description="The independent origin behind it (`origins`).")
    route: str = Field(..., description="The route of an answer that rests on it first (`routes`).")
    step: str | None = Field(
        ..., description="The kind of the step that shows it on an explained path (`step_kinds`); `null`: none."
    )


class SharedIdentifierRuleTerm(Term):
    """A rule that takes or refuses a link through a shared identifier (`SharedIdentifierCheck.through`)."""

    taken: bool = Field(..., description="`true`: the link is taken under this rule; `false`: refused.")


class ErrorTerm(BaseModel):
    """An error code of the API, its status and when it is answered."""

    model_config = _STRICT
    code: str = Field(..., description="The code, as `error.code` carries it.")
    status: int = Field(..., description="The HTTP status it is answered with.")
    title: str = Field(
        ..., description="A few plain words for the heading of the refusal shown to a person (no code, no header name)."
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
            "`true`: the refusal carries the `Retry-After` header and `retry_after`, the seconds to wait before "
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
    own tables (`source` `idtrack-web`) are of its own codes: the errors, the allowances, the kinds of database, and its
    reading of which statuses answer in the database asked. The same codes are the enumerations of the OpenAPI
    document.
    """

    model_config = _STRICT
    statuses: list[StatusTerm] = Field(..., description="The values of `ConversionResult.status`, in IDTrack's order.")
    routes: list[Term] = Field(
        ..., description="The values of `ConversionResult.route` and `Candidate.route`, the strongest first."
    )
    changes: list[Term] = Field(..., description="The values of `ConversionResult.change`.")
    decided_by: list[Term] = Field(..., description="The values of `ConversionResult.decided_by`.")
    agreements: list[Term] = Field(..., description="The values of `ConversionResult.agreement`.")
    origins: list[Term] = Field(..., description="The values of `ConversionResult.origins_for` and `origins_against`.")
    assembly_relations: list[Term] = Field(..., description="The values of `ConversionResult.assembly_relation`.")
    statements: list[Term] = Field(..., description="The kinds of statement an answer is decided by, in their order.")
    evidence_kinds: list[EvidenceKindTerm] = Field(
        ..., description="The values of `EvidenceRow.kind` and `Candidate.links`, the strongest first."
    )
    place_classes: list[Term] = Field(..., description="The values of `EvidenceRow.place`, the nearest first.")
    notes: list[NoteTerm] = Field(..., description="The values of `Note.code`, in IDTrack's order.")
    note_tones: list[Term] = Field(..., description="The values of `Note.tone`.")
    step_kinds: list[Term] = Field(..., description="The values of `PathStep.kind`.")
    step_reasons: list[Term] = Field(..., description="The values of `PathStep.reason`.")
    candidate_fields: list[Term] = Field(
        ..., description="Every field of `Candidate`, in order, with IDTrack's text of it."
    )
    match_steps: list[Term] = Field(
        ..., description="The last part of `ConversionResult.match` and `OtherReading.match`."
    )
    match_prefixes: list[Term] = Field(
        ...,
        description="The parts of a match before its step, each followed by `:`, in this order.",
    )
    reading_reasons: list[Term] = Field(..., description="The values of `OtherReading.reason`.")
    place_relations: list[Term] = Field(
        ..., description="The values of `SharedIdentifierCheck.places` and `PathStep.places`."
    )
    shared_identifier_rules: list[SharedIdentifierRuleTerm] = Field(
        ..., description="The rules of `SharedIdentifierCheck.through`."
    )
    standard_columns: list[Term] = Field(
        ..., description="The columns of a batch's table (`format=tsv` of `POST .../convert/batch`), in order."
    )
    report_classes: dict[str, list[Term]] = Field(
        ..., description="The classes of the rows of each of IDTrack's reports (`join`, `crosswalk`, `vocab`)."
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
        description="The statements of Ensembl a release's month is taken from: the values of `ReleaseDate.sources`.",
    )
    errors: list[ErrorTerm] = Field(..., description="The API's error codes (`error.code`), with their HTTP status.")
    database_kinds: list[Term] = Field(
        ...,
        description="The values of `kind` of a database of `GET /api/v1/organisms/{organism}/databases`.",
    )
    allowances: list[Term] = Field(..., description="The values of `allowance` of a `429 rate_limited` refusal.")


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


class LimitsResponse(BaseModel):
    """The bounds this server enforces, as configured (SETUP.md, "Configuration")."""

    model_config = _STRICT
    batch_max: int = Field(..., description="The most identifiers of one batch.")
    join_max: int = Field(
        ...,
        description=(
            "The most identifiers of each list of a join (`POST .../join`; at most `batch_max`): a join is one call of "
            "IDTrack that cannot be stopped inside, so each list is bounded so that the measured worst case fits "
            "`request_seconds`; larger lists are joined with IDTrack itself (`idtrack join`)."
        ),
    )
    identifier_max_length: int = Field(..., description="The longest identifier or name, in characters.")
    body_max_bytes: int = Field(..., description="The largest request body, in bytes.")
    uri_max_bytes: int = Field(
        ..., description="The longest path and query of a request, in bytes (`414 uri_too_long` beyond)."
    )
    response_max_bytes: int = Field(
        ..., description="The largest answer, in bytes; a larger one is refused, never cut."
    )
    request_seconds: float = Field(
        ...,
        description=(
            "The time budget of one request's search, in seconds, from when its search begins (a batch: all its "
            "identifiers); a batch out of it is refused `503 request_budget_exceeded`, with the count it converted."
        ),
    )
    queue_seconds: float = Field(
        ...,
        description=(
            "The longest a search waits for a worker free of searches, in seconds: a search still waiting then is "
            "answered `503 server_busy` without being searched, and one whose wait, estimated from the searches "
            "waiting before it and the recent searches' mean time, would pass it is answered so at once."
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
            "Searching requests (conversions, batches, names) per minute per client; `0`: no per-client allowance of "
            "any kind. A client is its address, an IPv6 address by its `/64`. A searching request refused for what it "
            "holds before any search (a `4xx` other than `408`, `422` and `429`: a malformed or unknown argument, a "
            "batch over `batch_max`) is not counted here but among the reads."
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
            "Searches that may wait for a worker, per worker: when every worker is in a search and `queue_max` times "
            "the workers wait, a search is answered `503 server_busy`."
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
            "is refused with `503 server_busy`."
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
            "process ids are not published."
        ),
    )
    requests: int = Field(..., description="Requests it answered since it began (requests to `/status` not counted).")
    in_flight: int = Field(..., description="Requests it holds now: arrived and not yet answered.")
    searches_running: int = Field(..., description="Searches its search thread runs now (0 or 1).")
    searches_waiting: int = Field(..., description="Requests waiting for its search thread.")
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
    searches_running: int = Field(..., description="Searches running now (at most one per worker).")
    searches_waiting: int = Field(
        ...,
        description=(
            "Searches a worker holds that wait for its own search thread (behind the search it runs). The three counts "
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
            "Searches waiting in the queue the workers share for a worker free of searches (every worker is in one); "
            "`null` when the app runs without the server."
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
    errors_4xx: int = Field(..., description="Requests answered with a status of 400 to 499 since the server started.")
    errors_5xx: int = Field(..., description="Requests answered with a status of 500 or more since the server started.")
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
            "memory's bound, by the master after its timeout, by a signal), each replaced by the master; their "
            "requests in progress are added to `requests.lost`. A worker that stopped on its own is counted in "
            "`workers_recycled` instead."
        ),
    )
    workers_recycled: int = Field(
        ...,
        description=(
            "Workers that stopped on their own since the server started, their requests answered, and were replaced "
            "by a fresh worker forked from the master: the server's recycling after `IDTRACK_WEB_WORKER_MAX_REQUESTS` "
            "requests (so that the graphs' pages are shared again), or a reload."
        ),
    )
    last_worker_exit_at: str | None = Field(
        ..., description="When the last worker counted in `workers_exited` ended (UTC, ISO 8601); `null` if none has."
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
        ..., description="The reference for people, with a console per endpoint; `null` where no page is served."
    )
    vocabulary: str = Field(..., description="The meanings of every code (`GET`).")
    releases: str = Field(..., description="The month Ensembl published each of its releases (`GET`).")
    limits: str = Field(..., description="The bounds this server enforces (`GET`).")
    organisms: str = Field(..., description="The organisms this server holds (`GET`).")
    endpoints: list[IndexEndpoint] = Field(..., description="Every endpoint, in the document's order.")


class ShowcaseQuery(BaseModel):
    """A conversion as `GET .../convert` takes it (`explain` always `true`)."""

    model_config = _STRICT
    identifier: str = Field(..., description="The identifier.")
    from_release: int | None = Field(..., description="The release it is read at; `null`: the default reading.")
    to_release: int | None = Field(..., description="The target release; `null`: the snapshot release.")
    to_database: str | None = Field(..., description="The database of the targets; `null`: `ensembl_gene`.")
    explain: bool = Field(..., description="Always `true`: every result holds its paths.")


class ShowcaseItem(BaseModel):
    """A chosen conversion and its answer."""

    model_config = _STRICT
    query: ShowcaseQuery = Field(..., description="The conversion as `GET .../convert` takes it.")
    result: ConversionResultModel | None = Field(  # type: ignore[valid-type]
        ..., description="The answer, exactly as `GET .../convert` gives it; `null` when the request was refused."
    )
    error: ErrorBody | None = Field(
        ...,
        description="The refusal (as `GET .../convert` would answer it), with `request_id` `showcase`; else `null`.",
    )


class ShowcaseCase(ShowcaseItem):
    """A chosen conversion that shows one phenomenon of Ensembl's history."""

    kind: str = Field(
        ...,
        description=(
            "The phenomenon its answer shows, read from the answer's own fields: `new_version`, `replaced`, `merge` "
            "or `final` (the best candidate's path takes a step of that reason), `renamed` (a step `final`, the "
            "identifier read in the database it is answered in, and no best target the identifier itself), `split` "
            "(a step `split` or `split_and_merge`), `handoff` (a history step between two assemblies), `bridge` "
            "(steps `shared_identifier_out` and `shared_identifier_in`: a link through a shared identifier), "
            "`other_release` (an other reading of reason `other_release`), `tie` (status `tie`), `retired` (status "
            "`unresolved` with the note `no_path_to_target`), `refused` "
            "(a refused step of reason `mitochondrial_genome` in `path.refused`), `lineage` (the best candidate's "
            "path holds steps on every assembly of the graph)."
        ),
    )


class ShowcaseResponse(BaseModel):
    """Chosen conversions of one graph, answered once when the server started (the home page's figures)."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str | None = Field(..., description="The digest of the graph's content that answered.")
    checked_on: str | None = Field(
        ...,
        description=(
            "The content digest of the graph the cases were checked on (each case's answer shows its kind there); the "
            "cases are given only when it is `content_digest`; `null`: no cases chosen for this organism."
        ),
    )
    journeys: list[ShowcaseItem] = Field(..., description="Conversions that show the kinds of journey, in order.")
    cases: list[ShowcaseCase] = Field(..., description="Conversions that show phenomena of Ensembl's history.")


class ShowcaseQueryItem(BaseModel):
    """A chosen conversion of the showcase, without its answer."""

    model_config = _STRICT
    query: ShowcaseQuery = Field(..., description="The conversion as `GET .../convert` takes it.")
    notes: list[str] = Field(
        ...,
        description=(
            "The codes of its answer's `notes`, in their order (`notes` of `GET /api/v1/vocabulary`): a conversion "
            "that shows a code, one request away."
        ),
    )


class ShowcaseQueryCase(ShowcaseQueryItem):
    """A chosen conversion that shows one phenomenon of Ensembl's history, without its answer."""

    kind: str = Field(..., description="The phenomenon its answer shows (`kind` of `GET .../showcase`'s cases).")


class ShowcaseQueriesResponse(BaseModel):
    """The showcase's chosen conversions without their answers (``GET .../showcase`` holds them with their answers)."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str | None = Field(..., description="The digest of the graph's content.")
    checked_on: str | None = Field(..., description="As `checked_on` of `GET .../showcase`.")
    journeys: list[ShowcaseQueryItem] = Field(..., description="The journeys' queries, in order.")
    cases: list[ShowcaseQueryCase] = Field(..., description="The cases' queries and kinds, in order.")


class HistoryRelease(BaseModel):
    """One release of the graph: the gene ids active and those created."""

    model_config = _STRICT
    release: int = Field(..., description="The Ensembl release.")
    genes_active: int = Field(
        ...,
        description=(
            "Stable gene ids of the graph's history with a version active at the release (IDTrack's "
            "`TheGraph.active_releases` of each version; every assembly and region the graph holds, alternative loci "
            "included)."
        ),
    )
    versions_active: int = Field(..., description="Gene versions (`<id>.<version>`) active at the release.")
    created: int = Field(
        ...,
        description=(
            "History edges from Ensembl's creation marker of an id (`<id>.Void`) to its first version at this "
            "release: ids that begin here."
        ),
    )


class HistoryTransition(BaseModel):
    """The history edges between two releases: the last release of their earlier side and the first of their later."""

    model_config = _STRICT
    from_release: int = Field(..., description="The last release of the edges' earlier side.")
    to_release: int = Field(..., description="The first release of the edges' later side.")
    version_changes: int = Field(..., description="Edges from a version of an id to another version of the same id.")
    id_changes: int = Field(..., description="Edges from a version of an id to a version of another id.")
    same_version: int = Field(
        ...,
        description=(
            "Edges from a version to itself, with Ensembl's mapping score: the id and its version kept across a "
            "mapping session (the edge of an id alive at the graph's last release, which has no later side, is not "
            "counted)."
        ),
    )
    retired: int = Field(
        ..., description="Edges from a version to Ensembl's retirement marker of its id (`<id>.Retired`)."
    )
    scored: int = Field(..., description="Of these edges, those with a mapping score of Ensembl's.")
    one_to_many: int | None = Field(
        default=None,
        description=(
            "Gene versions with history edges to two or more distinct gene versions across these releases (the "
            "version itself among them where it is kept; retirements not counted): the fan out of Ensembl's mapping, "
            "counted from the edges' ends, not IDTrack's reading of a path's step (`split` of `PathStep.reason`). "
            "Sent by every answer of this version."
        ),
    )
    many_to_one: int | None = Field(
        default=None,
        description=(
            "Gene versions reached by history edges from two or more distinct gene versions across these releases: "
            "the fan in of Ensembl's mapping, counted the same way (not `merge` of `PathStep.reason`). Sent by every "
            "answer of this version."
        ),
    )


class HistoryResponse(BaseModel):
    """Ensembl's stable id history of genes as the graph holds it, counted per release and per transition."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str | None = Field(..., description="The digest of the graph's content counted.")
    releases: list[HistoryRelease] = Field(..., description="Every release of the graph, ascending.")
    transitions: list[HistoryTransition] = Field(
        ..., description="Every pair of releases some history edge spans, ascending."
    )
    compute_seconds: float = Field(..., description="The seconds the server took to count it, at its start.")


class LineagesResponse(BaseModel):
    """The lineages of gene ids of one graph as Ensembl's stable id history gives them, whole families at a time."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    content_digest: str = Field(..., description="The digest of the graph's content read.")
    releases: list[int] = Field(..., description="Every release of the graph, ascending.")
    genes: int = Field(
        ...,
        description=(
            "The stable gene ids of the graph's history (those with a version active at some release: every assembly "
            "and region the graph holds, alternative loci included), given or not."
        ),
    )
    families: int = Field(
        ...,
        description=(
            "The families of the graph: ids joined by history edges between two ids, through any number of others."
        ),
    )
    focus_families: int = Field(
        ...,
        description=(
            "How many of the families given first hold a gene that the answers of the showcase name "
            "(`GET /api/v1/organisms/{organism}/showcase`)."
        ),
    )
    ids: list[str] = Field(
        ...,
        description=(
            "The gene ids given: whole families, first those that hold a gene the showcase's answers name (in the "
            "order they are named), then the others in the order of the SHA-256 digest of each family's smallest "
            "id, until the next family would pass `limit` (so every `limit` from one family's end to the next one's "
            "gives this same answer); within a family by the first release at which it is active, then by the id. "
            "Every other list of an id is in this order."
        ),
    )
    family_starts: list[int] = Field(..., description="The index in `ids` of each family's first id, ascending.")
    active: list[list[list[int]]] = Field(
        ...,
        description=(
            "Per id, the runs of consecutive releases of the graph at which a version of it is active "
            "(IDTrack's `TheGraph.active_releases`), each `[first, last]`."
        ),
    )
    versions: list[list[int]] = Field(
        ...,
        description="Per id, the releases at which a history edge leads from one version of it to another, ascending.",
    )
    edges: list[list[int | float | None]] = Field(
        ...,
        description=(
            "History edges from a version of one id to a version of another, both given: `[from index, to index, "
            "old release, new release, score]`, `score` Ensembl's mapping score (the highest between the two ids "
            "across those releases) or `null` where it gave none. A version's edges to two or more ids at once is "
            "Ensembl's mapping fanning out, two or more ids' edges to one id fanning in; neither is IDTrack's "
            "classification of a step of a path (`PathStep.reason`)."
        ),
    )


#: The text of a release argument, the same in the query and in a body.
RELEASE_TEXT = (
    "A whole number from 0 to 999999999 (anything else is `400 invalid_request`); a release the graph does not cover "
    "is `400 unknown_release`, its releases in `allowed` (`releases` of `GET /api/v1/organisms/{organism}`)."
)
RELEASE_MAX = 999_999_999


#: IDTrack's two readings of an identifier (its documentation, "Reading an identifier"), stated wherever
#: ``from_release`` is taken.
FROM_RELEASE_RULE = (
    "Without it, IDTrack's default reading: where the identifier holds at the target release, else at the latest "
    "release where it does (`read_at`; its other meanings in `other_readings`). A release, a range or `infer` reads it "
    "as that release wrote it (`infer`: at the range of `POST .../dating`). Not held there, it is read by default "
    "(`read_at_fallback`); a range reads it at each of its releases that holds it: one answer where they agree, else "
    "their tie (note `answers_differ_in_range`)."
)

#: The text of ``from_release``, the same in the query and in a body.
FROM_RELEASE_TEXT = (
    "A release (0 to 999999999), a range `<first>-<last>` (`74-75`; anything else is `400 invalid_argument`) or "
    "`infer`; a release the graph does not cover is `400 unknown_release` (its releases in `allowed`; a range needs "
    "one of its releases covered)."
)

_MONTHS = (
    "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
    "December",
)  # fmt: skip


def _release_series() -> str:
    """Return the end of the releases IDTrack's table dates, as the documentation of release dates states it."""
    dated = sorted(release_dates(), key=lambda d: int(d["release"]))
    first, last = dated[0], dated[-1]
    month = f"{_MONTHS[int(last['month']) - 1]} {last['year']}" if last.get("month") else str(last["year"])
    document = limitations.DOCUMENT.replace("/limitations.rst", "/releases.rst")
    return (
        f"IDTrack's table dates releases {first['release']} to {last['release']}; by IDTrack's documentation "
        f"([release dates]({document})), {last['release']}, of {month}, is the last of Ensembl's numbered series: an "
        "Ensembl version after it has no release number to date."
    )


#: The end of the numbered releases (IDTrack's table, as its documentation states it), stated in ``/releases`` and the
#: texts for programs.
RELEASE_SERIES = _release_series()

#: How a list is dated (IDTrack's documentation, "Dating a list"), stated in the endpoint, its answer, README and the
#: texts for programs.
DATING_RULE = (
    "Each kind of identifier (Ensembl ids; every other string) is counted at every release at which the graph reads "
    "it as that release wrote it, and the releases the list fits alike are its range (`dating.range`, with the "
    "assembly that serves it, the years and what it rests on). The range dates the list where it spans one assembly "
    f"and at most {DATABLE_YEARS} years (`dating.datable`); else `dating.sentence` says that the list cannot tell "
    "when it was written. A list none of whose strings is found at any release has no range (`dating.range` "
    "`null`). To read the list as it was written, send the range as `from_release` (`74-75`) when the list is "
    "converted, or send `from_release` `infer`, which dates the batch the same way."
)

#: When a list was written (IDTrack's ``date_list(written=...)``), the same in the request and in its arguments.
WRITTEN_TEXT = (
    'When the list was written, a year or a month (`2014`, `"2014"` or `"2014-06"`): the range is cut to the '
    "releases in use then (IDTrack's `releases.in_use`), and `dating.sentence` says so. `null`: no time is given."
)

#: What ``inference`` asks (IDTrack's text of the argument), the same in the query and in a body.
INFERENCE_TEXT = (
    "Read IDTrack's inferences beside Ensembl's record: the identical place, other databases' records, the nearest "
    "place, overlapping genes and, where every statement is silent, a link through an identifier two genes carried. "
    "`false`: Ensembl's record of genes and transcripts alone."
)

#: The most characters of a database name the API passes on (the longest of Ensembl's is under 50).
DATABASE_MAX_LENGTH = 200


class BatchRequest(BaseModel):
    """A batch of identifiers converted with the same arguments."""

    model_config = ConfigDict(extra="forbid", strict=True)
    identifiers: list[str] = Field(
        ...,
        min_length=1,
        description=(
            "The identifiers, at most `batch_max` of `GET /api/v1/limits` (`413 too_many_identifiers` beyond), "
            "each at most "
            "`identifier_max_length` characters without control characters (else the whole batch is refused with "
            "`400 invalid_identifier`, `details` naming each such item's index)."
        ),
    )
    from_release: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        None,
        description=(
            "Where the identifiers are read (`null`: without it; `infer`: at the dating of the whole batch). "
            f"{FROM_RELEASE_RULE} {FROM_RELEASE_TEXT}"
        ),
    )
    to_release: int | None = Field(
        None,
        ge=0,
        le=RELEASE_MAX,
        description=f"The target release; `null`: the graph's snapshot release. {RELEASE_TEXT}",
    )
    to_database: str | None = Field(
        None,
        json_schema_extra={"minLength": 1, "maxLength": DATABASE_MAX_LENGTH},
        description=(
            "The database of the targets; `null`: `ensembl_gene`. The values a release takes: "
            "`GET /api/v1/organisms/{organism}/final-databases?to_release=` (for example `HGNC Symbol`, "
            "`RefSeq_mRNA`); what "
            "each holds: `kind` of `GET /api/v1/organisms/{organism}/databases` (NCBI's gene numbers are "
            "`EntrezGene`, its "
            "symbols `NCBI gene (formerly Entrezgene)`)."
        ),
    )
    from_database: str | None = Field(
        None,
        json_schema_extra={"minLength": 1, "maxLength": DATABASE_MAX_LENGTH},
        description=(
            "The database the identifiers are meant in; `null`: any. The values: `external_databases` of "
            "`GET /api/v1/organisms/{organism}` (a database's synonyms are read under its name). An identifier "
            "that is not "
            "an id of the database named is read as absent from it (`unresolved` with the note `no_gene_at_start`, or "
            "`not_found`), not as retired; some databases come in two forms, accessions and their labels "
            "(`RefSeq_peptide` and `RefSeq peptide`: `kind` of `GET /api/v1/organisms/{organism}/databases`)."
        ),
    )
    explain: bool = Field(
        default=False, description="Add the path of every candidate (`true` makes answers much larger)."
    )
    inference: bool = Field(default=True, description=f"{INFERENCE_TEXT}")
    read_copies: bool = Field(
        default=True,
        description=(
            "`true` (IDTrack's reading of a batch): an item that is another item of the same batch with "
            f"{COPY_SUFFIX_WORDS}, and is itself no exact name, is answered as that item's copy (`match` begins with "
            "`copy:`), so an item's answer can depend on the other items of its batch; keep such names in one batch. "
            "`false`: every item is converted alone, as `GET .../convert` converts it."
        ),
    )


class DatingRequest(BaseModel):
    """A list of identifiers to date: the releases it was written at."""

    model_config = ConfigDict(extra="forbid", strict=True)
    identifiers: list[str] = Field(
        ...,
        min_length=1,
        description=(
            "The identifiers, as a list from one source holds them (at most `batch_max` of `GET /api/v1/limits`, "
            f"each checked as a batch's). {DATING_RULE}"
        ),
    )
    written: int | str | None = Field(None, description=WRITTEN_TEXT)


class DatingArguments(BaseModel):
    """The arguments of a list's dating as the API read them, its identifiers aside."""

    model_config = _STRICT
    written: int | str | None = Field(..., description=WRITTEN_TEXT)


class DatingResponse(BaseModel):
    """A list's dating: IDTrack's ``API.date_list``."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: DatingArguments = Field(..., description="The arguments of the dating, as read.")
    dating: ListDateModel = Field(  # type: ignore[valid-type]
        ..., description=f"IDTrack's `ListDate.to_dict()`. {DATING_RULE}"
    )


class DatabaseConversion(BaseModel):
    """One identifier converted into one database."""

    model_config = _STRICT
    database: str = Field(..., description="The database asked for (`to_database`).")
    result: ConversionResultModel = Field(  # type: ignore[valid-type]
        ...,
        description=(
            "The result, exactly as `GET .../convert` answers it with this `to_database` (and without `explain`): "
            "for `no_target` its `final_database` is `ensembl_gene`, so `database` keeps the one asked for."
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


class EachDatabaseResponse(BaseModel):
    """One identifier converted into every database a conversion to the target release can end in."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism.")
    arguments: EachDatabaseArguments = Field(..., description="The arguments, as read.")
    to_release: int = Field(..., description="The target release.")
    conversions: list[DatabaseConversion] = Field(
        ...,
        description=(
            "One conversion per database of `GET .../final-databases?to_release=`, in that order (`ensembl_gene` "
            "among them)."
        ),
    )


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
    arguments: EvidenceCheckArguments = Field(..., description="The arguments of the conversion, as read.")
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
        "they are not all Ensembl ids); empty otherwise."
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
        ..., description="Where it was asked to be read: `infer`, a release, a range (`74-75`) or `null`."
    )
    read_at: str | None = Field(
        ...,
        description=(
            "The release or range it was read at (`74-75`); `null` where each identifier was read where the graph "
            "holds it."
        ),
    )
    dating: str | None = Field(
        ..., description="IDTrack's dating of the list in one sentence (with `infer`); `null` without one."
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
            "(`method_outcomes`); `null` where the way does not apply to the list (a list without gene ids is joined "
            "by no gene id)."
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
    "Each list is read as IDTrack reads a list (by default dated from its own identifiers and read at that range: "
    "`from_release_a`, `from_release_b`), every feature carried to `to_release`, and two features are joined where "
    "their answers share a gene; beside that join, IDTrack computes what each exact join (by gene id, by symbol, by "
    "gene id then symbol, and the release-aware baseline) does with every feature, and gives each feature a class "
    "(`report_classes.join` of `GET /api/v1/vocabulary`). Nothing in the report decides a gene: every row is the "
    "answer of the batch's conversion."
)

#: The text of a join's ``from_release_a`` and ``from_release_b``.
_JOIN_FROM_TEXT = (
    "`infer` (the default: the list dated from its own identifiers and read at that range, `POST .../dating`), a "
    "release, a range of releases written `<first>-<last>` (`74-75`), or `null` (each identifier read where the graph "
    "holds it, as a conversion without `from_release`). Whether the graph covers it is IDTrack's to answer "
    "(`400 unknown_release`, with the graph's releases in `allowed`)."
)


class JoinRequest(BaseModel):
    """Two lists of identifiers to join through identifier history."""

    model_config = ConfigDict(extra="forbid", strict=True)
    a: list[str] = Field(
        ...,
        min_length=1,
        description=(
            "The first list, its identifiers in order: at most `join_max` of `GET /api/v1/limits` "
            "(`413 too_many_identifiers` beyond, before any search, `argument` `a`; larger lists are joined with "
            "IDTrack itself, `idtrack join`), each checked as a batch's (`400 invalid_identifier`, `details` naming "
            "each such item's index)."
        ),
    )
    b: list[str] = Field(..., min_length=1, description="The second list, likewise (`argument` `b`).")
    counts_a: list[Annotated[float, Field(allow_inf_nan=False)]] | None = Field(
        None,
        description=(
            "The first list's counts, one finite number per identifier (molecules summed over cells, for example), "
            "as many as `a` holds (else IDTrack's `400 invalid_argument`, `argument` `counts_a`); `null`: none. With "
            "counts, the summary counts each class by its counts too, and `top` lists the most counted features."
        ),
    )
    counts_b: list[Annotated[float, Field(allow_inf_nan=False)]] | None = Field(
        None, description="The second list's counts, likewise (`argument` `counts_b`)."
    )
    from_release_a: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        "infer", description=f"Where the first list is read: {_JOIN_FROM_TEXT}"
    )
    from_release_b: Annotated[int, Field(ge=0, le=RELEASE_MAX)] | str | None = Field(
        "infer", description=f"Where the second list is read, likewise. {_JOIN_FROM_TEXT}"
    )
    to_release: int | None = Field(
        None,
        ge=0,
        le=RELEASE_MAX,
        description=f"The target release of both lists; `null`: the graph's snapshot release. {RELEASE_TEXT}",
    )
    to_database: str | None = Field(
        None,
        json_schema_extra={"minLength": 1, "maxLength": DATABASE_MAX_LENGTH},
        description=(
            "The database of the column `target`; `null`: `ensembl_gene`. It never changes which features are joined: "
            "two features are joined by their genes. The values a release takes: "
            "`GET /api/v1/organisms/{organism}/final-databases?to_release=`."
        ),
    )


class JoinArguments(BaseModel):
    """The arguments of a join as the API read them, its lists and counts aside."""

    model_config = _STRICT
    from_release_a: int | str | None = Field(..., description="`from_release_a` of the body.")
    from_release_b: int | str | None = Field(..., description="`from_release_b` of the body.")
    to_release: int | None = Field(..., description="`to_release` of the body (`summary.to_release` is the one used).")
    to_database: str | None = Field(..., description="`to_database` of the body.")


class JoinResponse(BaseModel):
    """Two lists joined: IDTrack's report, with the organism and the arguments read."""

    model_config = _STRICT
    organism: str = Field(..., description="The organism whose graph answered.")
    arguments: JoinArguments = Field(..., description="The arguments of the join, as read (its lists aside).")
    join: JoinReportModel = Field(..., description=f"IDTrack's `JoinReport.to_dict()`. {JOIN_RULE}")


__all__ = [
    "DATABASE_MAX_LENGTH",
    "DATING_RULE",
    "FROM_RELEASE_RULE",
    "FROM_RELEASE_TEXT",
    "INFERENCE_TEXT",
    "JOIN_RULE",
    "RELEASE_SERIES",
    "BatchArguments",
    "BatchRequest",
    "BatchResponse",
    "ConversionResultModel",
    "CpuLoad",
    "DatabaseConversion",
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
    "GeneLifeModel",
    "GenesNamedArguments",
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
    "ShowcaseCase",
    "ShowcaseItem",
    "ShowcaseQueriesResponse",
    "ShowcaseQuery",
    "ShowcaseQueryCase",
    "ShowcaseQueryItem",
    "ShowcaseResponse",
    "StatusResponse",
    "StatusTerm",
    "Term",
    "ValidationDetail",
    "VersionResponse",
    "VocabularyResponse",
    "WorkerLoad",
    "attribute_docs",
    "model_of",
]
