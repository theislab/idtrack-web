"""How sure an answer is: settled, settled with something to know, or left to whoever asked.

IDTrack answers with one gene wherever the record leads to one, and says beside it what speaks against it: that a lower
witness names another gene, that the name is another gene's today. A reader of one answer sees it. A list of thousands
is read by a count, and a program by a field, and both must tell the answer that stands from the one that has another
gene beside it with a claim of its own. This module draws that line, from facts of the answer and of the record of its
text (:py:mod:`idtrack_web_api.had_by`), the same for a question with a release and one without. It changes no answer.

**A rival** is a gene beside the answer that the text, or the gene it was read as, can mean as well or better:

- ``symbol_today``: the text is its symbol at the target release, exactly so or in other letters (``Vma21`` is a synonym
  of one gene, and ``VMA21`` the symbol of another);
- ``name_today``: a database lists the text for it at the target release, as a synonym say, and for no gene of the
  answer; or Ensembl lists the transcript or the protein typed in it there, whose gene has passed it on;
- ``named_longest``: it had the text at more releases than any gene of the answer, or at as many where the answer's gene
  does not have it as its symbol today. Counted as the best the text ever was: as a symbol where the name authority ever
  gave it as one, else as a name or a number, else as a synonym;
- ``evidence``: the record, the transcripts or the place of the gene read lead to it, against the answer;
- ``symbol_read``: the gene read was replaced by one of another ID, and what it was called is the symbol of this one; or
  it was replaced by none, and nothing else names a gene;
- ``copy``: the text is the numbered copy of a name (``RGS5.1``), and this gene had the name too. The tools that write
  such a table number a name where two gene IDs have it, so the copy is as likely the other gene's;
- ``last_release``: the text is a gene ID, read at a release given from which nothing leads to a gene, and what the last
  release that lists it says of it leads to this one: the release given shall not tell less than none does;
- ``number_in_name``: the text is a name that NCBI made of its number (``LOC7157``), and the number leads to this gene;
- ``name_at_date``: the list that holds the text fits an earlier range of releases, and this gene had it at half of them
  or more while the answer's gene did not. A list of names is read as names are used today (the API's rule for
  ``infer``), so only its date can say that this one was another gene's when the list was written. Such a gene stands
  first beside the answer.

``evidence`` and ``symbol_read`` are weighed only where the text is not itself the symbol of the answer's gene at the
target release: a name that the answer still has is a witness of its own for it.

An answer with a rival is not settled, though IDTrack rightly gives one gene: in 2007 Ensembl had one gene over HBB and
HBD, and its record leads from it to HBD, while HBB has a gene of its own since.

**What there is to know** of an answer that no rival leaves open is less: that another gene has the text too, or had it,
that no database gives it to a gene any more, or that the ID of its gene was replaced. What only a transcript or a
protein of a gene had counts where the text was never given so to a gene itself: the accession of a protein is its
gene's. Elsewhere it says little, for an early release gave a protein the names of its neighbours.

**Settled** is an answer of which there is nothing to know: no other gene has its text at the target release, and none
had it at the release given. Both count beside a name that is the symbol of the answer's gene, whatever the other gene
had it as. A synonym of today is used as the symbol is (a panel that lists ``BACH1`` can mean BRIP1), and a table made
with a release where two genes had one name has a row of each. Only a gene that had the name at other releases, while it
was the symbol of the answer's gene all along, calls for no second look: ``had_by`` tells of it.

**A number alone** does not say whose it is. Digits are read as a number of the graph's databases, NCBI's genes first of
all; six that begin with 1 to 6 are also how OMIM writes the number of a gene or of a disease, which the graph does not
hold. Unless the question names the database, such an answer is no settled one (``other_number``).

**An identifier that a database gave up** has no other witness than the release that last had it. As a rule its entry
was merged into another, and its gene is the answer's. It was not where the database kept another entry for the gene all
the while, and gives a gene one entry as a rule (UniProt's reviewed entries, NCBI's genes): two entries then stood at
one gene, the one that is gone from it was of another, and Ensembl had joined it by its likeness (``other_entry``).
Where another gene has that entry at the target release, nothing is concluded: the gene is named (``name_today``).

**A name that NCBI made of a number** (``LOC`` and the number, for a gene that has no symbol) says whose it is by that
number alone, and Ensembl kept such names at a gene by likeness too. So the number is asked, as if it were typed by
itself. Where it leads to another gene, that gene is a rival (``number_in_name``). Where it leads to the same one, the
name is as sure as the number: another entry than the gene has now (``other_entry``), or, where the number is the gene's
still, no name that nobody gives any more.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, NamedTuple, TypedDict

from idtrack.results import EVIDENCE_KINDS, STATEMENTS
from idtrack.settings import NON_BRIDGING_DATABASES

from idtrack_web_api.had_by import HAD_MOST, releases_of

if TYPE_CHECKING:
    from collections.abc import Collection, Iterable

    from idtrack.releases import ReleaseRange
    from idtrack.results import ConversionResult

    from idtrack_web_api.had_by import Bearer, HadBy, OtherMeaning
    from idtrack_web_api.lives import SymbolRead

#: How sure an answer is: code to meaning.
CERTAINTIES: dict[str, str] = {
    "settled": (
        "One gene. No other gene has the text at the target release, and none had it at the release given. One that "
        "had it at other releases, while it was the symbol of this gene, is named in `had_by` alone."
    ),
    "noted": (
        "One gene, and something to know of it, which `because` names: another gene has the text too, or had it, no "
        "database gives it to a gene any more, the gene's ID was replaced, the number can be one of OMIM, or a note of "
        "IDTrack's warns of the link."
    ),
    "to_decide": (
        "Someone has to decide: several genes that nothing ranks, one gene with a rival, no gene where the text, a "
        "later release of it or the symbol of its gene leads to one, or a link that rests on fewer than half of the "
        "transcripts."
    ),
}

#: Why an answer is left to decide, what makes a gene a rival, and what there is to know of an answer that is noted:
#: code to meaning.
CLAIMS: dict[str, str] = {
    "name_at_date": (
        "This gene had the text at half or more of the releases that its list fits (`list_releases`), where the gene "
        "of the answer did not have it."
    ),
    "tie": "The answer is several genes, and nothing ranks them.",
    "no_gene": (
        "The answer has no gene, and the text is another gene's symbol or synonym, or a spreadsheet's date, or a gene "
        "ID that leads to a gene from a later release, or a name of NCBI's whose number leads to one, or what its gene "
        "was called is another gene's symbol."
    ),
    "symbol_today": "The text is this gene's symbol at the target release, in these letters or others (`Vma21`).",
    "name_today": (
        "A database lists the text for this gene at the target release, and for no gene of the answer; or it is the "
        "gene that Ensembl lists the transcript or protein typed in there."
    ),
    "named_longest": (
        "This gene had the text at more releases than any gene of the answer, or at as many where the text is not the "
        "symbol of the answer's gene at the target release."
    ),
    "ended": "The gene that had the text at the most releases has no successor at the target release.",
    "evidence": "The history, the transcripts or the place of the gene read name this gene against the answer.",
    "symbol_read": "What the gene read was called is this gene's symbol at the target release.",
    "minority": "The answer holds fewer than half of the transcripts of the gene read, and nothing else confirms it.",
    "copy": (
        "The text is the numbered copy of a name (`RGS5.1`), as tools number a name that two gene IDs have. Of a "
        "rival: this gene had the name too."
    ),
    "last_release": (
        "The text is a gene ID, and read at the last release that lists it, it leads to this gene. From the release "
        "given it leads to none."
    ),
    "other_entry": (
        "The identifier, or NCBI's number in it (`LOC100506746`), is linked to no gene any more, and the gene of the "
        "answer had another entry of that database beside it, which it still has. The database gives a gene one "
        "entry as a rule, so this one was of another gene."
    ),
    "other_number": (
        "The text is six digits that begin with 1 to 6, as OMIM writes its numbers too, and was read as the number of "
        "a gene at NCBI: name the database (`from_database`) if it is one."
    ),
    "number_in_name": (
        "The text is `LOC` and a number, the name NCBI makes for a gene without a symbol (`LOC100506746`), and the "
        "number leads to this gene."
    ),
    "another_gene_at_release": "Another gene had the text at the release given too.",
    "another_gene_today": "Another gene has the text at the target release too, as a synonym or by another database.",
    "another_gene_then": "Another gene had the text at other releases than the target.",
    "many_genes": f"More than {HAD_MOST} gene IDs had the text: it names a kind of gene.",
    "last_seen": (
        "No database gives the text to a gene at the target release: the answer rests on the release read, the last "
        "that has it where none was given. Not said of a `LOC` name whose number is that gene's at NCBI still."
    ),
    "replaced": (
        "The gene read has another ID at the target release, and the text is not its symbol there: Ensembl's records, "
        "the transcripts or what databases say of both lead to it."
    ),
    "note": "A note of the answer warns of its link: read `notes`.",
}

#: The notes that say how a text was spelled or found: they warn of nothing in the answer. What a text holds beside the
#: part that was read can say something else, so that note counts.
_OF_THE_SPELLING = "match_"
_NOW_ANOTHERS = "name_now_another_gene"
_OF_A_PART = "match_embedded"
#: The notes that say that a name is another gene's too, or was: whom a name was given to is weighed from ``had_by``,
#: which holds the text in its own letters alone.
_OF_OTHER_GENES = frozenset({"other_release", "other_reading", "name_elsewhere", _NOW_ANOTHERS})
#: How the match of a numbered copy begins.
_COPY = "copy:"
_AT_DATE = "name_at_date"
_BY_NUMBER = "number_in_name"
#: What a text can be to a gene, the best first: the genes that had it as the best of them are compared.
_SYMBOL = "symbol"
_RANKS = ((_SYMBOL,), ("name", "identifier"), ("synonym",))
_CONTENT = "content"
_SAME_ID = "same_id"
#: The readings of a text without an answer that a reader can take instead.
_INSTEAD = frozenset({"spreadsheet_date", "synonym_of_another_gene"})


class Numbered(NamedTuple):
    """What the number in a name that NCBI made of it leads to.

    Attributes:
        genes: The genes at the target release, with version.
        copies: The genes that are one of these once more, on another sequence or on Y.
        other_entry: Whether the number is another entry than the one those genes have
            (:py:func:`idtrack_web_api.forms.is_other_entry`).
        today: Whether the number is a gene's at the target release.
    """

    genes: list[str]
    copies: Collection[str]
    other_entry: bool
    today: bool


class Rival(TypedDict):
    """A gene beside the answer, and what speaks for it."""

    gene: str
    claims: list[str]


class Certainty(TypedDict):
    """How sure an answer is, as :py:class:`idtrack_web_api.schemas.Certainty` describes it."""

    code: str
    because: list[str]
    rivals: list[Rival]


def certainty_of(
    result: ConversionResult,
    had: HadBy,
    symbols_read: Iterable[SymbolRead],
    symbol_of: Collection[str],
    *,
    part_of: Collection[str] = (),
    copies: Collection[str] = (),
    from_its_last: Collection[str] = (),
    other_entry: bool = False,
    other_number: bool = False,
    number: Numbered | None = None,
) -> Certainty | None:
    """Return how sure an answer is.

    Args:
        result: The conversion.
        had: Every gene that had its text.
        symbols_read: What the genes read were called (:py:func:`idtrack_web_api.lives.symbols_read`).
        symbol_of: The genes whose symbol the text is at the target release.
        part_of: The genes that hold a transcript or a protein typed, at the target release.
        copies: The genes that are one of the answer's or of the others once more, on another sequence or on Y: never
            another one.
        from_its_last: Of a gene ID that leads to no gene from the release given, the genes that it leads to from the
            last release that lists it.
        other_entry: Whether the text is another entry of its database than the one the answer's gene has
            (:py:func:`idtrack_web_api.forms.is_other_entry`).
        other_number: Whether the text is a number that a database outside the graph can have given as well
            (:py:func:`idtrack_web_api.forms.is_as_of_omim`), and the question names no database.
        number: What NCBI's number in the text leads to (``None``: it holds none, or the graph does not have it).

    Returns:
        Certainty | None: ``code``, a key of :py:data:`CERTAINTIES`; ``because``, why it is left to decide or what there
        is to know, keys of :py:data:`CLAIMS`; ``rivals``, each gene beside the answer with a claim, the one with the
        most first. ``None`` where the answer has no gene and no other is known.
    """
    read = [set(one["symbol_of"]) for one in symbols_read]
    answer = set(result.answer_genes)
    named = not answer.isdisjoint(symbol_of)
    longest, ended = _longest(result, had)
    claims = {
        "symbol_today": [*symbol_of, *_in_other_letters(result)],
        "name_today": _today(result, had) or (list(part_of) if answer.isdisjoint(part_of) else []),
        "named_longest": longest,
        "evidence": _against(result) if result.agreement == "contested" and not named else [],
        "symbol_read": sorted(set().union(*read)) if _replaced(result) and not named else [],
        "copy": _named_beside(result, had) if (result.match or "").startswith(_COPY) else [],
        "last_release": from_its_last,
        _BY_NUMBER: number.genes if number and answer.isdisjoint(number.copies) else [],
    }
    apart = {*result.answer_genes, *copies}
    # A name made of a number is as sure as the number: it is of the gene whose entry that is.
    by_number = number is not None and answer == set(number.genes)
    if number and by_number:
        other_entry = number.other_entry
    if not answer and not any(set(genes) - apart for genes in claims.values()):
        # Nothing else names a gene: what the gene of the text was called may.
        claims["symbol_read"] = sorted(set().union(*read))
    rivals: dict[str, list[str]] = {}
    for claim, genes in claims.items():
        for gene in dict.fromkeys(genes):
            if gene not in apart:
                rivals.setdefault(gene, []).append(claim)
    told = [claim for claim in claims if any(claim in of for of in rivals.values())]
    if not result.answer_genes:
        if rivals or any(reading.reason in _INSTEAD and reading.genes for reading in result.other_readings):
            return _certainty("to_decide", ["no_gene", *told], rivals)
        return None
    because = ["tie"] if len(result.answer_genes) > 1 else []
    because += told
    if ended:
        because.append("ended")
    if _minority(result) and not named and not any(one & answer for one in read):
        because.append("minority")
    if other_entry and "name_today" not in told:  # an entry that another gene has now is that gene's
        because.append("other_entry")
    if because:
        return _certainty("to_decide", because, rivals)
    known = ["symbol_read"] if any(one and one.isdisjoint(answer) for one in read) else []
    known += ["other_number"] if other_number else []
    known += _to_know(result, had, apart, named=named, by_number=number is not None and by_number and number.today)
    return _certainty("noted" if known else "settled", known, {})


def at_the_date(
    sure: Certainty | None,
    result: ConversionResult,
    meanings: Iterable[OtherMeaning],
    fits: ReleaseRange | None,
    copies: Collection[str] = (),
) -> Certainty | None:
    """Return how sure an answer is when the releases are known that the list holding its text fits.

    A list that fits the target release is as good as one of today, and a settled answer has no other gene to tell of:
    both stay as they are.

    Args:
        sure: How sure the answer is by itself (:py:func:`certainty_of`).
        result: The conversion.
        meanings: The genes that had the text at releases at which no gene of the answer had it
            (:py:func:`idtrack_web_api.had_by.other_meanings`).
        fits: The releases that the list fits (``None``: not known).
        copies: As :py:func:`certainty_of` takes them.

    Returns:
        Certainty | None: ``sure``, or, where another gene had the text at half or more of the list's releases, one that
        is ``to_decide``, with ``name_at_date`` as its first reason and that gene as its first rival.
    """
    if sure is None or sure["code"] == "settled" or not result.answer_genes:
        return sure
    if fits is None or fits.first <= result.to_release <= fits.last:
        return sure
    apart, dated = {*result.answer_genes, *copies}, range(fits.first, fits.last + 1)
    then = [
        gene
        for meaning in meanings
        if 2 * len(set(meaning["releases"]).intersection(dated)) >= len(dated)
        for gene in meaning["genes"] or ()
        if gene not in apart
    ]
    if not then:
        return sure
    rivals = {gene: [_AT_DATE] for gene in then}
    for rival in sure["rivals"]:
        rivals.setdefault(rival["gene"], []).extend(rival["claims"])
    return _certainty("to_decide", [_AT_DATE, *sure["because"]], rivals)


def _to_know(
    result: ConversionResult, had: HadBy, apart: Collection[str], *, named: bool, by_number: bool
) -> list[str]:
    """Return what there is to know of an answer that nothing speaks against, keys of :py:data:`CLAIMS`.

    Args:
        result: The conversion.
        had: The genes that had its text.
        apart: The genes that are no others: those of the answer, and their copies.
        named: The text is the symbol of the answer's gene at the target release.
        by_number: NCBI's number in the text is the answer's gene's at the target release.

    Returns:
        list[str]: The claims, in the order of :py:data:`CLAIMS`.
    """
    today, given = result.to_release, result.read_at_given
    asked = set() if given is None else set(range(given.first, given.last + 1))
    own, own_symbol = set[int](), set[int]()
    others: list[tuple[set[int], set[int]]] = []
    whole = _of_genes(had)
    for bearer in _weighed(result, had):
        by = [one for one in bearer["given_by"] if one["of"] == "gene" or one["kind"] not in whole]
        at, symbol = releases_of(by), releases_of(one for one in by if one["kind"] == _SYMBOL)
        if bearer["genes"] is not None and not set(bearer["genes"]).isdisjoint(apart):
            own |= at
            own_symbol |= symbol
        elif by:
            others.append((at, symbol))
    if named:  # its own name all along: of those that had it at other releases alone, ``had_by`` tells
        others = [
            (at, symbol)
            for at, symbol in others
            if today in at or not at.isdisjoint(asked) or not (at <= own and symbol <= own_symbol)
        ]
    seen = {release for bearer in had["genes"] for release in releases_of(bearer["given_by"])}
    known = ["copy"] if (result.match or "").startswith(_COPY) else []
    if any(not releases.isdisjoint(asked - {today}) for releases, _ in others):
        known.append("another_gene_at_release")
    if any(today in releases for releases, _ in others):
        known.append("another_gene_today")
    if any(releases - {today} for releases, _ in others):
        known.append("another_gene_then")
    many = had["count"] > len(had["genes"])
    if many:
        known.append("many_genes")
    vouched = by_number or (result.read_at_given is not None and _shown_under_it(result))
    if seen and today not in seen and not vouched:
        known.append("last_seen")
    if _replaced(result) and not (named or by_number):
        known.append("replaced")
    named_in = {*apart, *(gene for bearer in had["genes"] for gene in bearer["genes"] or ())}
    known_of = _OF_OTHER_GENES if many else set[str]()
    told = {
        note.code
        for note in result.notes
        if note.tone == "warning" and note.code not in known_of
        if note.code not in _OF_OTHER_GENES or not named_in.issuperset(note.genes)
    }
    if any(code == _OF_A_PART or not code.startswith(_OF_THE_SPELLING) for code in told):
        known.append("note")
    return known


def _in_other_letters(result: ConversionResult) -> list[str]:
    """Return the genes whose symbol the text is at the target release in any letter case, as IDTrack notes them."""
    return [gene for note in result.notes if note.code == _NOW_ANOTHERS for gene in note.genes]


def _shown_under_it(result: ConversionResult) -> bool:
    """Return whether Ensembl showed the gene read under the text, and the gene kept its ID.

    The ID then vouches for the answer, whatever the gene is called since.
    """
    return any(one.best and one.display_name and one.route == _SAME_ID for one in result.candidates)


def _named_beside(result: ConversionResult, had: HadBy) -> list[str]:
    """Return the genes beside the answer that had its text, at the releases given or, without any, at some release."""
    answer = set(result.answer_genes)
    read = result.read_at_given
    others = [
        (releases_of(bearer["given_by"]), bearer["genes"])
        for bearer in had["genes"]
        if bearer["genes"] and answer.isdisjoint(bearer["genes"])
    ]
    if read is not None:
        others = [(at, genes) for at, genes in others if any(read.first <= one <= read.last for one in at)]
    return [gene for _, genes in others for gene in genes]


def _certainty(code: str, because: list[str], rivals: dict[str, list[str]]) -> Certainty:
    """Return the record: the rivals of the list's date first, then those of the number typed, then by their claims."""
    order = sorted(
        rivals, key=lambda gene: (_AT_DATE not in rivals[gene], _BY_NUMBER not in rivals[gene], -len(rivals[gene]))
    )
    return Certainty(code=code, because=because, rivals=[Rival(gene=gene, claims=rivals[gene]) for gene in order])


def _today(result: ConversionResult, had: HadBy) -> list[str]:
    """Return the genes that have a text at the target release, where no gene of the answer has it any more."""
    whole = _of_genes(had)
    now = [
        gene
        for bearer in had["genes"]
        if result.to_release
        in releases_of(by for by in bearer["given_by"] if by["of"] == "gene" or by["kind"] not in whole)
        for gene in bearer["genes"] or ()
    ]
    return now if set(now).isdisjoint(result.answer_genes) else []


def _of_genes(had: HadBy) -> set[str]:
    """Return what a text was given to a gene itself as, and not only to its transcripts or proteins.

    What a gene had as the same by one of its proteins alone says little beside that: an early release gave a protein
    the names of its neighbours. An accession of a protein is given to proteins alone, and is of the gene that holds
    them.
    """
    return {by["kind"] for bearer in had["genes"] for by in bearer["given_by"] if by["of"] == "gene"}


def _weighed(result: ConversionResult, had: HadBy) -> list[Bearer]:
    """Return the genes that had a text, without those that say nothing of the release that the question gives.

    Ensembl names a gene without another name after its place in a clone, and counts afresh as the genes of the clone
    change: such a name (IDTrack's databases that never stand between two genes) is each time another gene's by plan.
    Asked at a release, it is that release's gene; asked without one, any of them may be meant. A text that the name
    authority ever gave as a symbol is no such name, whatever else gave it.
    """
    read = result.read_at_given
    given_by = [one for bearer in had["genes"] for one in bearer["given_by"]]
    placed = any(one["database"] in NON_BRIDGING_DATABASES for one in given_by)
    if read is None or not placed or any(one["kind"] == _SYMBOL for one in given_by):
        return had["genes"]
    asked = range(read.first, read.last + 1)
    return [bearer for bearer in had["genes"] if not releases_of(bearer["given_by"]).isdisjoint(asked)]


def _longest(result: ConversionResult, had: HadBy) -> tuple[list[str], bool]:
    """Return the genes that had a text at more releases than any gene of an answer, as the best the text ever was.

    Args:
        result: The conversion.
        had: The genes that had the text.

    Returns:
        tuple[list[str], bool]: The genes, by ID; and whether one that had it so long has no successor.
    """
    answer, today = result.answer_genes, result.to_release
    for kinds in _RANKS:
        held: dict[str, set[int]] = {}
        ended: list[set[int]] = []
        for bearer in _weighed(result, had):
            releases = releases_of(by for by in bearer["given_by"] if by["kind"] in kinds and by["of"] == "gene")
            for gene in bearer["genes"] or () if releases else ():
                held.setdefault(gene, set()).update(releases)
            if releases and bearer["genes"] == []:
                ended.append(releases)
        if held or ended:
            own = [held.get(gene, set()) for gene in answer]
            least = max(map(len, own), default=0) + (kinds == _RANKS[0] and any(today in at for at in own))
            most = max(map(len, [*held.values(), *ended]))
            if most < max(least, 1):
                return [], False
            return sorted(gene for gene, at in held.items() if len(at) == most), most in map(len, ended)
    return [], False


def _replaced(result: ConversionResult) -> bool:
    """Return whether the answer is reached by another way than the ID of the gene read."""
    return any(candidate.best and candidate.route != _SAME_ID for candidate in result.candidates)


def _minority(result: ConversionResult) -> bool:
    """Return whether the transcripts decided, and fewer than half of them."""
    return result.decided_by == _CONTENT and any(
        candidate.best and candidate.content is not None and 2 * candidate.content[0] < candidate.content[1]
        for candidate in result.candidates
    )


def _against(result: ConversionResult) -> list[str]:
    """Return the genes that a kind of statement names where it names none of the answer.

    As IDTrack counts it: the rows about the genes read that count, by the kind they are of; the transcripts name the
    genes that hold the most of them.
    """
    votes: dict[str, dict[str, int]] = {}
    for row in result.evidence:
        kind = EVIDENCE_KINDS[row.kind]
        if row.votes and kind.step is not None and row.entry_gene in result.answer_read:
            of = votes.setdefault(kind.statement, {})
            of[row.gene] = of.get(row.gene, 0) + max(1, len(row.objects))
    named: list[str] = []
    for statement in STATEMENTS:
        of = votes.get(statement, {})
        if statement == _CONTENT and of:
            of = {gene: count for gene, count in of.items() if count == max(of.values())}
        if set(of).isdisjoint(result.answer_genes):
            named += of
    return named


__all__ = ["CERTAINTIES", "CLAIMS", "Certainty", "Rival", "at_the_date", "certainty_of"]
