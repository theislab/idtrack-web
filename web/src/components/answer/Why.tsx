// Why this gene, for a reader who doubts the answer: what each kind of evidence says, where the identifier was read and
// what it is now with the places on the genome, the steps from gene to gene, the genes the search reached and left, what
// else the text stood for, and the evidence checked once more. What the plate has said is not said again; the links the
// search weighed and left, which few answers have and fewer readers need, fold.
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { byAnswer } from "../../lib/answer/returned";
import { evidenceOfAnswer, placesOf, reachedGenes, readAtWords, setApart } from "../../lib/answer/why";
import { coveredBy, heldLines, ownOf, recordOf, type NameKind, type NameRecord } from "../../lib/answer/record";
import { contentMoved, isGeneName, symbolOf, type Weighed as Line } from "../../lib/answer/words";
import { convertHref, type ConvertParameters } from "../../lib/convertParameters";
import { databaseLabel } from "../../lib/databases";
import type { AskedQuery } from "../../lib/evidenceCheck";
import { ensemblGeneHref, ensemblHistoryHref } from "../../lib/ensemblSite";
import { href } from "../../lib/router";
import type { LifeModel } from "../../lib/life/model";
import { joinedBy } from "../../lib/life/words";
import { groupedInteger, pythonFloat, releaseRanges } from "../../lib/numbers";
import { stableId } from "../../lib/path/steps";
import { assemblyNames } from "../../lib/pathReading";
import { usePrinting } from "../../lib/printing";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { matchTerms, termsOf } from "../../lib/terms";
import { capitalized, titleOf } from "../../lib/vocabulary";
import { useNear } from "../../lib/useNear";
import { useVocabulary } from "../../lib/vocabularyContext";
import { EvidenceCheck } from "../EvidenceCheck";
import { GeneId } from "../Identifier";
import { Match } from "../ResultParts";
import { Button, Link, Mono, OutLink, TableFrame } from "../ui";
import { Expandable } from "../v2/Expandable";
import { InfoPanel } from "../v2/InfoPanel";
import { Section } from "./Section";
import { Disc } from "./StatusMark";
import { Weighed } from "./Weighed";

// The links weighed and left are drawn from a model of the whole search: its code and its work wait for the press.
const SearchChecks = lazy(() => import("./SearchChecks").then((m) => ({ default: m.SearchChecks })));

function Part({ title, info, children }: { title: string; info?: ReactNode; children: ReactNode }) {
  return (
    <div className="why__part">
      <h3 className="why__title">
        {title}
        {info}
      </h3>
      {children}
    </div>
  );
}

/** A gene by its ID, a link to its page, with its symbol. */
function Gene({ result, gene, organism }: { result: ConversionResult; gene: string; organism: string }) {
  const symbol = symbolOf(result, gene);
  return (
    <span className="gene-named">
      <GeneId id={gene} organism={organism} />
      {symbol === null ? null : <span className="gene-named__symbol mono"> {symbol}</span>}
    </span>
  );
}

/** The genes a cell or a sentence names at once; a press names the rest. */
const GENES_NAMED = 6;

function Genes({ result, genes, organism }: { result: ConversionResult; genes: readonly string[]; organism: string }) {
  const [opened, setOpened] = useState(false);
  const named = opened || genes.length <= GENES_NAMED + 1 ? genes : genes.slice(0, GENES_NAMED);
  return (
    <>
      {named.map((gene, i) => (
        <span key={gene}>
          {i ? ", " : ""}
          <Gene result={result} gene={gene} organism={organism} />
        </span>
      ))}
      {genes.length > named.length ? (
        <>
          {" and "}
          <button
            type="button"
            className="why__more"
            onClick={() => {
              setOpened(true);
            }}
          >
            {groupedInteger(genes.length - named.length)} more
          </button>
        </>
      ) : null}
    </>
  );
}

/** Where the identifier was read and what it is at the release asked, each gene with its place there. */
function ReadAndAnswered({ result, description }: { result: ConversionResult; description: GraphDescription }) {
  const { dates } = useReleaseDates();
  const vocabulary = useVocabulary();
  const names = useMemo(() => assemblyNames(description.assemblies), [description]);
  const today = useMemo(() => new Date(), []);
  const places = useMemo(() => placesOf(result), [result]);
  const organism = description.organism;
  const at = readAtWords(result, dates);
  const read = [...new Set(byAnswer(result).flatMap((c) => (c.best ? [c.entry_gene] : [])))];
  const databases = result.from_databases.map(databaseLabel);
  const apart = setApart(result);
  const last = result.read_at?.last;
  // One gene ID with one version at one release is one line: read there, it is the answer.
  const answers = last === result.to_release ? [] : result.answer_genes;
  const rows = [
    ...read.map((gene) => ({ what: "Read", gene, release: last })),
    ...answers.map((gene) => ({ what: "Answered", gene, release: result.to_release })),
  ].map((row) => ({
    ...row,
    // The gene on Ensembl's site of that release, where it still has one; else Ensembl's history of the ID.
    site: row.release === undefined ? null : ensemblGeneHref(organism, row.gene, row.release, dates, today),
    history: ensemblHistoryHref(organism, row.gene),
  }));
  return (
    <Part
      title="How it was read"
      info={
        <InfoPanel
          about="match"
          name="How it was read"
          terms={termsOf(vocabulary, [
            ...matchTerms(vocabulary, result.match),
            ["notes", result.read_at_fallback ? "read_at_another_release" : null],
          ])}
        />
      }
    >
      <p>
        {result.match ? (
          <span className="why__match">
            <Match match={result.match} />
            {databases.length ? `, in ${databases.join(", ")}.` : "."}
          </span>
        ) : null}{" "}
        {at ? `${at}.` : ""}
      </p>
      {rows.length ? (
        <TableFrame label="Where it was read and answered" className="table-frame--cards">
          <table className="table table--cards">
            <thead>
              <tr>
                <td />
                <th scope="col">Release</th>
                <th scope="col">Gene</th>
                {places.length ? (
                  <>
                    <th scope="col">Assembly</th>
                    <th scope="col">Place</th>
                  </>
                ) : null}
                <th scope="col">At Ensembl</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ what, gene, release, site, history }, i) => {
                const place = places.find((p) => p.gene === gene && p.release === release)?.place;
                return (
                  <tr key={`${what}|${gene}`}>
                    <th scope="row">
                      {rows[i - 1]?.what === what ? <span className="visually-hidden">{what}</span> : what}
                    </th>
                    <td data-label="Release">
                      <Mono>{release}</Mono>
                    </td>
                    <td data-label="Gene">
                      <Gene result={result} gene={gene} organism={organism} />
                    </td>
                    {places.length ? (
                      <>
                        <td data-label="Assembly">
                          {place ? <Mono>{names.get(place.assembly) ?? place.assembly}</Mono> : null}
                        </td>
                        <td data-label="Place" className="cell-wrap">
                          {place ? (
                            <>
                              <Mono>
                                {place.region}:{groupedInteger(place.start)}–{groupedInteger(place.end)}
                              </Mono>{" "}
                              {place.strand > 0 ? "forward" : place.strand < 0 ? "reverse" : ""}
                              {place.reference
                                ? ""
                                : place.region === "Y"
                                  ? ", in the part that Y shares with X"
                                  : ", outside the reference sequence"}
                            </>
                          ) : null}
                        </td>
                      </>
                    ) : null}
                    <td data-label="At Ensembl">
                      {site ? (
                        <OutLink href={site}>its page at release {release}</OutLink>
                      ) : history ? (
                        <OutLink href={history}>its ID history</OutLink>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableFrame>
      ) : null}
      {apart ? (
        <p id="set-apart">
          Set apart: <Genes result={result} genes={apart.genes} organism={organism} />, {apart.what}.
        </p>
      ) : null}
    </Part>
  );
}

/** The steps of the path from one gene to another, as Ensembl records them or as they were inferred: from the top of the
 *  drawing down, by the line each arrives at. */
function Steps({ result, life }: { result: ConversionResult; life: LifeModel }) {
  const links = [...life.links].sort((a, b) => a.to - b.to || a.left - b.left);
  const steps = links.flatMap((link) => {
    const [from, to] = [life.lanes[link.from]?.gene, life.lanes[link.to]?.gene];
    if (from === undefined || to === undefined) return [];
    const score = link.steps.map((i) => result.path?.steps[i]?.weight).find((one) => typeof one === "number") ?? null;
    return [{ link, from, to, score }];
  });
  if (!steps.length) return null;
  const scored = steps.some(({ score }) => score !== null);
  return (
    <Part title="From gene to gene">
      <TableFrame label="The steps from gene to gene" className="table-frame--cards">
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Releases</th>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">What joins them</th>
              {scored ? (
                <th scope="col" className="num">
                  Ensembl’s score
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {steps.map(({ link, from, to, score }) => (
              <tr key={`${from}|${to}|${String(link.left)}|${link.kind}`}>
                <th scope="row">
                  <Mono>{link.left === link.entered ? link.left : `${String(link.left)}→${String(link.entered)}`}</Mono>
                </th>
                <td data-label="From">
                  <Mono>{from}</Mono>
                </td>
                <td data-label="To">
                  <Mono>{to}</Mono>
                </td>
                <td data-label="What joins them" className="cell-wrap">
                  {joinedBy(link)}
                </td>
                {scored ? (
                  <td data-label="Ensembl’s score" className="num">
                    {score === null ? "" : pythonFloat(score)}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
    </Part>
  );
}

const DISCS = { answer: "filled", part: "half", other: "open", beside: "none", none: "none" } as const;

/** What each kind of evidence says, all of them in one order on every answer: a disc where it names the answer. */
function Votes({ result, organism }: { result: ConversionResult; organism: string }) {
  const vocabulary = useVocabulary();
  const evidence = useMemo(() => evidenceOfAnswer(result, vocabulary), [result, vocabulary]);
  if (!evidence) return null;
  return (
    <div className="why__part">
      <ul className="votes" aria-label="What the evidence says">
        {evidence.lines.map((line) => (
          <li key={line.kind} className={line.names === "none" ? "is-silent" : undefined}>
            <Disc kind={DISCS[line.names]} />
            <span className="votes__who">{line.who}</span>
            <span>
              {line.says}
              {line.genes.length && line.names !== "answer" ? (
                <>
                  {", "}
                  <Genes result={result} genes={line.genes} organism={organism} />
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {evidence.record && !contentMoved(result) ? (
        <p>
          Ensembl’s gene history alone gives <Genes result={result} genes={evidence.record} organism={organism} />.
        </p>
      ) : null}
    </div>
  );
}

/** The genes reached that the table shows at once. */
const REACHED_SHOWN = 8;

function Reached({ result, organism }: { result: ConversionResult; organism: string }) {
  const vocabulary = useVocabulary();
  const [opened, setOpened] = useState(false);
  const all = usePrinting() || opened;
  const genes = useMemo(() => reachedGenes(result, vocabulary), [result, vocabulary]);
  // Where the answer holds them all, the drawing and the lines above have said it.
  if (genes.every((g) => g.best)) return null;
  const shown = all || genes.length <= REACHED_SHOWN + 2 ? genes : genes.slice(0, REACHED_SHOWN);
  const held = genes.some((g) => g.held !== null);
  const placed = genes.some((g) => g.place !== null);
  return (
    <Part
      title={`The ${String(genes.length)} genes reached`}
      info={
        <InfoPanel
          about="candidates"
          name="The genes reached"
          terms={termsOf(vocabulary, [held ? ["candidateFields", "content"] : ["candidateFields", null]])}
        />
      }
    >
      <TableFrame label="The genes reached" className="table-frame--cards">
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Gene</th>
              <th scope="col">In the answer</th>
              <th scope="col">Named by</th>
              {held ? (
                <th scope="col" className="num">
                  Transcripts
                </th>
              ) : null}
              {placed ? <th scope="col">Place</th> : null}
            </tr>
          </thead>
          <tbody>
            {shown.map((g) => (
              <tr key={g.gene} className={g.best ? "is-best" : undefined}>
                <th scope="row">
                  <Gene result={result} gene={g.gene} organism={organism} />
                </th>
                <td data-label="In the answer">{g.best ? "yes" : "no"}</td>
                <td data-label="Named by" className="cell-wrap">
                  {g.by}
                </td>
                {held ? (
                  <td data-label="Transcripts" className="num">
                    {g.held}
                  </td>
                ) : null}
                {placed ? <td data-label="Place">{g.place}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      {genes.length > shown.length ? (
        <Button
          className="answer__all"
          onClick={() => {
            setOpened(true);
          }}
        >
          Show all {genes.length} genes
        </Button>
      ) : null}
    </Part>
  );
}

const KINDS_SAID: Readonly<Record<NameKind, string>> = {
  symbol: "symbol",
  name: "name",
  identifier: "ID",
  synonym: "synonym",
};

/** The lines of the record of a text that the table shows at once. */
const HELD_SHOWN = 10;

/** Every gene that had the text, as what, by whom and when: the whole record that the answer's sentences are made from. */
function WhoHad({
  result,
  record,
  organism,
  parameters,
}: {
  result: ConversionResult;
  record: NameRecord;
  organism: string;
  parameters: ConvertParameters;
}) {
  const [opened, setOpened] = useState(false);
  const all = usePrinting() || opened;
  const own = useMemo(() => ownOf(result, record), [result, record]);
  const lines = useMemo(() => heldLines(record, own), [record, own]);
  const shown = all || lines.length <= HELD_SHOWN + 2 ? lines : lines.slice(0, HELD_SHOWN);
  const isName = isGeneName(result);
  const title = isName ? "Who had the name" : "Who had the ID";
  return (
    <Part title={title} info={<InfoPanel about="other-readings" name={title} />}>
      <TableFrame label={title} className="table-frame--cards">
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Gene</th>
              <th scope="col">As</th>
              <th scope="col">By</th>
              <th scope="col">Releases</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ holder, ids: named, kind, givers, releases }, i) => {
              const last = releases.at(-1);
              const ids = named.filter((id) => !holder.genes.some((gene) => stableId(gene) === id));
              const above = shown[i - 1];
              const isRepeated = above?.holder === holder && above.ids.join() === named.join();
              const gene = (
                <>
                  <Genes result={result} genes={holder.genes} organism={organism} />
                  {ids.length && holder.genes.length ? ", as " : null}
                  {ids.length ? <Genes result={result} genes={ids} organism={organism} /> : null}
                  {holder.genes.length ? null : ", ended"}
                </>
              );
              return (
                <tr key={`${holder.ids.join()}|${kind}`} className={own.includes(holder) ? "is-best" : undefined}>
                  <th scope="row" className="cell-wrap">
                    {isRepeated ? <span className="visually-hidden">{gene}</span> : gene}
                  </th>
                  <td data-label="As">{KINDS_SAID[kind]}</td>
                  <td data-label="By">{givers.join(", ")}</td>
                  <td data-label="Releases">
                    <Link to={convertHref(organism, { ...parameters, fromRelease: last ?? null })}>
                      {releaseRanges(releases)}
                      <span className="visually-hidden">: read it at release {last}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
      {lines.length > shown.length ? (
        <Button
          className="answer__all"
          onClick={() => {
            setOpened(true);
          }}
        >
          Show all {lines.length} lines
        </Button>
      ) : null}
      {isName ? (
        <p>
          <Link to={href("/names", { organism, name: record.text })}>The name, release by release</Link>
        </p>
      ) : null}
    </Part>
  );
}

/** What else IDTrack reads the text as: another spelling, a date of a spreadsheet, an ID in a longer text. The same text
 *  at other releases is the record's (`WhoHad`), and stands here only where there is none. */
function OtherMeanings({
  result,
  organism,
  parameters,
  recorded,
}: {
  result: ConversionResult;
  organism: string;
  parameters: ConvertParameters;
  recorded: boolean;
}) {
  const vocabulary = useVocabulary();
  // The answer's own genes are what it means; a reading of these alone is no other meaning.
  const own = new Set(result.candidates.flatMap((c) => (c.best ? [stableId(c.gene)] : [])));
  const readings = result.other_readings.flatMap((reading) => {
    if (recorded && reading.reason === "other_release") return [];
    const genes = reading.genes.filter((gene) => !own.has(stableId(gene)));
    return genes.length || !reading.genes.length ? [{ ...reading, genes }] : [];
  });
  if (!readings.length || !result.candidates.length) return null;
  return (
    <Part
      title="What else it could mean"
      info={
        <InfoPanel
          about="other-readings"
          name="What else it could mean"
          terms={termsOf(
            vocabulary,
            readings.flatMap((reading) => [
              ["readingReasons", reading.reason] as const,
              ...matchTerms(vocabulary, reading.match),
            ]),
          )}
        />
      }
    >
      <TableFrame label="What else it could mean" className="table-frame--cards">
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Read as</th>
              <th scope="col">How</th>
              <th scope="col">At releases</th>
              <th scope="col">Gene</th>
            </tr>
          </thead>
          <tbody>
            {readings.map((reading) => {
              const last = reading.releases[reading.releases.length - 1];
              return (
                <tr key={[reading.graph_id, reading.reason, ...reading.releases, ...reading.genes].join("|")}>
                  <th scope="row">
                    <Mono>{reading.graph_id}</Mono>
                  </th>
                  <td data-label="How" className="cell-wrap">
                    {capitalized(titleOf(vocabulary, "readingReasons", reading.reason))}
                  </td>
                  <td data-label="At releases" className="cell-wrap">
                    {last === undefined ? (
                      "the one read"
                    ) : (
                      <Link
                        to={convertHref(organism, { ...parameters, identifier: reading.graph_id, fromRelease: last })}
                      >
                        {releaseRanges(reading.releases)}
                        <span className="visually-hidden">: read it at release {last}</span>
                      </Link>
                    )}
                  </td>
                  <td data-label="Gene" className="cell-wrap">
                    {reading.genes.length ? (
                      <Genes result={result} genes={reading.genes} organism={organism} />
                    ) : reading.reason === "not_followed" ? (
                      "not followed"
                    ) : (
                      "none"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
    </Part>
  );
}

export function Why({
  result,
  description,
  parameters,
  life,
  notes,
  query,
}: {
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
  life: LifeModel | null;
  /** The facts of the answer that change nothing about it. */
  notes: readonly Line[];
  /** The conversion's query, to check its evidence again. */
  query: AskedQuery;
}) {
  const organism = description.organism;
  const vocabulary = useVocabulary();
  const { near, ref } = useNear("why");
  const weighed = result.path ? result.path.shared_identifiers.length + result.path.refused.length : 0;
  const genes = result.answer_genes.length;
  const record = useMemo(() => recordOf(result, coveredBy(description)), [result, description]);
  return (
    <Section
      ref={ref}
      id="why"
      title={genes > 1 ? "Why these genes" : genes ? "Why this gene" : "Why no gene"}
      info={
        genes ? (
          <InfoPanel
            about="decided-by"
            name={genes > 1 ? "Why these genes" : "Why this gene"}
            terms={termsOf(vocabulary, [
              ["decidedBy", result.decided_by],
              ["agreements", result.agreement],
              ...result.evidence.map((row) => ["evidenceKinds", row.kind] as const),
              ...[...result.origins_for, ...result.origins_against].map((origin) => ["origins", origin] as const),
            ])}
          />
        ) : null
      }
    >
      <Votes result={result} organism={organism} />
      <ReadAndAnswered result={result} description={description} />
      {life ? <Steps result={result} life={life} /> : null}
      <Reached result={result} organism={organism} />
      {record && record.holders.length > 1 ? <WhoHad {...{ result, record, organism, parameters }} /> : null}
      <OtherMeanings {...{ result, organism, parameters }} recorded={Boolean(record?.holders.length)} />
      {notes.length ? (
        <Part title="Also noted">
          <Weighed lines={notes} organism={organism} label="Also noted" />
        </Part>
      ) : null}
      {result.path && weighed ? (
        <Expandable summary="Links the search weighed" meta={String(weighed)} className="why__checks">
          <Suspense fallback={<p className="muted">Reading the search…</p>}>
            <SearchChecks result={result} description={description} />
          </Suspense>
        </Expandable>
      ) : null}
      {result.evidence.length ? (
        near ? (
          <EvidenceCheck organism={organism} query={query} rows={result.evidence.length} />
        ) : (
          <p className="evidence-check evidence-check--waiting">Checking the evidence again…</p>
        )
      ) : null}
    </Section>
  );
}
