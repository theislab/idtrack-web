// One name of a list, opened in place: what became of it in one sentence, what to know before using it, the genes to
// choose among where it leaves a choice, and its life as every answer draws it. The name is asked again, with its copies
// in the list, for the evidence and the path, which the answers of a list come without.
import { usePrinting } from "../../lib/printing";
import { useMemo, useState } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { coveredBy } from "../../lib/answer/record";
import { inDrawnOrder } from "../../lib/answer/returned";
import { numberSaid } from "../../lib/answer/forms";
import type { Said } from "../../lib/answer/said";
import { adviceOf, becameOf, howOf, reasonOf, releasesOfOtherMeanings, sureOf } from "../../lib/answer/words";
import { byName } from "../../lib/byName";
import { convertHref } from "../../lib/convertParameters";
import { databaseIdWords, databaseLabel } from "../../lib/databases";
import { geneHref } from "../../lib/genePage";
import { postsOf } from "../../lib/life/layout";
import { lifeOfAnswer } from "../../lib/life/model";
import { lifeTitle } from "../../lib/life/words";
import {
  chosenOf,
  choicesOf,
  copiedBy,
  genesOf,
  linesOfRow,
  otherDatabase,
  stretchesIn,
  withoutVersion,
  type Answered,
  type Choice,
} from "../../lib/list/outcome";
import { noGeneOf, type NoGene } from "../../lib/list/noGenes";
import { copyGroups } from "../../lib/list/parts";
import { shownDate } from "../../lib/list/read";
import { elsewhereWords, type PlateName } from "../../lib/list/plate";
import { askedOf, bodyOf, BROWSER, choose, isAuthorityNumber, type ListRun } from "../../lib/list/run";
import { plural } from "../../lib/numbers";
import { commonName, organismName } from "../../lib/organismNames";
import { featureOf } from "../../lib/otherOrganism";
import { claimWords } from "../../lib/list/words";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest } from "../../lib/useRequest";
import { Plate } from "../figure/Plate";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { LifeDrawing } from "../life/LifeDrawing";
import { OpenedSteps } from "../life/OpenedSteps";
import { useOpening } from "../life/useOpening";
import { legendOfLives } from "../life/legendOf";
import { OtherOrganism } from "../OtherOrganism";
import { Button, Link } from "../ui";
import { NotRead } from "./NotRead";

/** What a line that is no gene by its form is. */
const NO_GENE: Record<NoGene, string> = {
  contaminant:
    "A protein that a search program lists as a usual contaminant, such as the trypsin of the digest or the albumin of the medium. Your table marks it as one, so it is no gene of your sample.",
  decoy:
    "A decoy: a sequence turned round, which a search program looks for to measure its own errors. No protein has it, and no gene.",
  spike: "An RNA of the ERCC mix, which a lab adds to a sample in known amounts. It is no gene of any organism.",
  sum: "A sum that a counting program writes among its genes: the reads it gave to none of them.",
};

interface Opened {
  row: Answered;
  /** The releases that have the name, as its bar shows them. */
  found: PlateName["found"];
  run: ListRun;
  description: GraphDescription;
  /** The list's own frame, on whose rule the life in the row stands. */
  frame: RuleFrame;
}

export function OpenedRow(opened: Opened) {
  const is = opened.row.kind === "apart" ? noGeneOf(opened.row.id) : null;
  return is ? (
    <div className="list-opened">
      <p className="list-opened__became">{NO_GENE[is]}</p>
    </div>
  ) : (
    <OpenedName {...opened} />
  );
}

function OpenedName({ row, found, run, description, frame }: Opened) {
  const { organism, ask } = run;
  const { dates } = useReleaseDates();
  const asks = row.kind !== "failed" && !row.organism;
  const asked = useRequest(asks ? `${run.id}:${row.id}` : null, (signal) => {
    const group = copyGroups(run.list.identifiers).find((g) => g.includes(row.id)) ?? [];
    // Of more copies than are read at once, the one asked and the item they are copies of.
    const identifiers =
      group.length > 20 ? [...new Set([group[0] ?? row.id, row.id])] : [...new Set([...group, row.id])];
    return askedOf(BROWSER.ask, organism, { ...bodyOf(ask, identifiers, run.date), evidence: true }, signal);
  });
  const given = asked.state === "done" ? asked.answer.data.results.find((r) => r.query_id === row.id) : undefined;
  const life = useMemo(() => (given ? lifeOfAnswer(given) : null), [given]);
  const drawn = useMemo(() => life?.lanes.map((lane) => lane.gene) ?? [], [life]);
  const result = useMemo(() => given && inDrawnOrder(given, drawn), [given, drawn]);
  // The genes of a tie stand in one order: in the words, on the drawing's lanes and here.
  const placeOf = ({ gene }: Choice) => result?.answer_genes.indexOf(gene.gene) ?? 0;
  const all = choicesOf(row);
  const choices = row.best.length > 1 ? all.sort((a, b) => placeOf(a) - placeOf(b) || byName(a.gene, b.gene)) : all;
  const setting = {
    organism: commonName(organism) ?? organismName(organism),
    database: ask.database,
    inference: ask.inference,
    latest: description.snapshot_release,
    dates,
  };
  const opening = useOpening(life, description, row.id);
  const posts = useMemo(() => (life ? postsOf(life) : []), [life]);
  const live = !usePrinting();
  const legend = useMemo(
    () => (life ? legendOfLives([{ life, opened: opening.opened }], description, { live }) : []),
    [life, opening.opened, description, live],
  );
  const lines: ReturnType<typeof linesOfRow> = result
    ? linesOfRow(row, result, dates, coveredBy(description))
    : row.cautions.map((caution) => ({ ...caution, text: [caution.text] }));
  const elsewhere = elsewhereWords(stretchesIn(found, row, run.chosen).whose, row.id);
  const others = result ? releasesOfOtherMeanings(result) : [];
  // A copy ("TBCE-1") is one only beside its original in a list, so the way on is the original's.
  const original = copiedBy(row) ?? numberedAs(row);
  const hrefAt = (from: typeof ask.from) =>
    convertHref(organism, {
      identifier: original ?? shownDate(row.id),
      fromRelease: from,
      toRelease: ask.to,
      finalDatabase: ask.database,
      fromDatabase: ask.source,
      inference: ask.inference,
    });
  return (
    <div className="list-opened">
      {row.organism ? (
        <OtherOrganism
          id={{ organism: row.organism, feature: featureOf(row.id) }}
          identifier={row.id}
          className="list-opened__became"
        />
      ) : null}
      {result ? (
        <p className="list-opened__became">
          <SaidText said={sentenceOf(row, result, setting)} organism={organism} />
        </p>
      ) : asks && asked.state !== "failed" ? (
        <p className="list-opened__became muted">Reading its history…</p>
      ) : null}
      {asked.state === "failed" ? <NotRead what="Its history" error={asked.error} onRetry={asked.retry} /> : null}
      {result ? <How row={row} result={result} setting={setting} organism={organism} /> : null}
      {result && row.kind === "lost" && !row.organism ? (
        <Advice result={result} organism={organism} setting={setting} />
      ) : null}
      <Cautions lines={lines} organism={organism} />
      {others.length ? (
        <p className="list-opened__then">
          {others.map((release) => (
            <Link key={release} to={hrefAt(release)}>
              Read it at release {release}
            </Link>
          ))}
        </p>
      ) : null}
      {/* With what the answer says of each, never before it: the words that arrive would move a button under the press. */}
      {choices.length && (!asks || asked.state === "done" || asked.state === "failed") ? (
        <Choices row={row} run={run} choices={choices} result={result} />
      ) : null}
      <MoreIdsOfRow row={row} run={run} />
      {/* The lines over the drawing say it where they tell of the other genes. */}
      {elsewhere && !lines.some((line) => line.first) ? <p className="list-opened__how">{elsewhere}</p> : null}
      {life ? (
        <Plate
          claim={lifeTitle(life)}
          legend={legend}
          controls={<OpenedSteps opening={opening} organism={description.organism} />}
        >
          <ReleaseRule
            graph={description}
            posts={posts}
            left={() => frame.gutter}
            right={(width) => width - frame.scale.x1}
            through={false}
          >
            {({ gutter, scale }) => (
              <LifeDrawing
                life={life}
                description={description}
                width={scale.x1}
                on={{ gutter, scale }}
                opening={opening}
              />
            )}
          </ReleaseRule>
        </Plate>
      ) : null}
      {asks ? (
        <p className="list-opened__whole">
          <Link to={opening.at(hrefAt(ask.from))}>
            {original ? `The whole answer of ${original}, with its evidence` : "The whole answer, with its evidence"}
          </Link>
          {ask.database ? <span className="muted"> as {databaseLabel(ask.database)}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

/** The gene ID that a gene's number at its name authority was read as; null for any other identifier. */
const numberedAs = (row: Answered): string | null => (isAuthorityNumber(row.id) ? row.as : null);

/** What became of the name, in one sentence. */
function sentenceOf(row: Answered, result: ConversionResult, setting: Parameters<typeof becameOf>[1]): Said {
  const gene = numberedAs(row);
  if (gene === null) return becameOf(result, setting);
  return numberSaid(row.id, row.best.map((one) => one.name ?? one.gene).join(" and "), gene);
}

/** How the answer came, and how sure it is, where there is something to say of either. */
function How({
  row,
  result,
  setting,
  organism,
}: {
  row: Answered;
  result: ConversionResult;
  setting: Parameters<typeof howOf>[1];
  organism: string;
}) {
  const how = howOf(result, setting);
  const sure = sureOf(result, setting);
  const said = [how, row.cautions.some((c) => c.code === "contested") ? null : sure];
  return said.some(Boolean) ? (
    <p className="list-opened__how">
      {said.map((words, i) =>
        words ? (
          <span key={i}>
            <SaidText said={words} organism={organism} />{" "}
          </span>
        ) : null,
      )}
    </p>
  ) : null;
}

/** What to know before using an answer. */
function Cautions({ lines, organism }: { lines: ReturnType<typeof linesOfRow>; organism: string }) {
  if (!lines.length) return null;
  return (
    <ul className="list-opened__cautions">
      {lines.map(({ code, lead, text }) => (
        <li key={code}>
          <strong>{lead}.</strong> <SaidText said={text} organism={organism} />
        </li>
      ))}
    </ul>
  );
}

/** The IDs of the row's gene in the databases that were added to the list. */
function MoreIdsOfRow({ row, run }: { row: Answered; run: ListRun }) {
  const [gene, ...others] = genesOf(row, run.chosen);
  if (!gene || others.length || !run.more.length) return null;
  return (
    <p className="list-opened__how">
      {run.more.map(({ database, ids }, i) => (
        <span key={database}>
          {i ? " · " : ""}
          {databaseLabel(database)} <bdi className="mono">{(ids.get(gene.gene) ?? []).join(", ") || "none"}</bdi>
        </span>
      ))}
    </p>
  );
}

/** The choices shown at once, of a gene with more IDs than these; the genes of a tie are few, and all of them stand. */
const IDS_SHOWN = 8;

/** What a row leaves open, each with the press that takes it: the genes of a tie or of a date, or the several IDs of one
 *  gene, which need no name beside each. */
function Choices({
  row,
  run,
  choices,
  result,
}: {
  row: Answered;
  run: ListRun;
  choices: readonly Choice[];
  result: ConversionResult | undefined;
}) {
  const { organism, chosen } = run;
  const [opened, setOpened] = useState(false);
  const own = chosenOf(row, chosen);
  const database = otherDatabase(run);
  const ofOneGene = row.best.length === 1 && choices.every(({ gene }) => gene.gene === row.best[0]?.gene);
  const rivals = new Map(row.certainty?.rivals.map(({ gene, claims }) => [gene.gene, claims]));
  const shown = ofOneGene && !opened ? choices.slice(0, IDS_SHOWN) : choices;
  const use = (key: string, called: string, taken: boolean) => (
    <Button
      aria-label={taken ? `Undo the choice of ${called}` : `Use this one, ${called}`}
      onClick={() => {
        choose(organism, [[row.id, taken ? null : key]]);
      }}
    >
      {taken ? "Undo" : "Use this one"}
    </Button>
  );
  return (
    <div
      className="list-opened__choices"
      role="group"
      aria-label={ofOneGene && database ? `The ${databaseIdWords(database)}s of ${row.id}` : `The genes of ${row.id}`}
    >
      {ofOneGene ? (
        <ul className="list-opened__ids">
          {shown.map(({ key }) => {
            const taken = own?.ids[0] === key;
            return (
              <li key={key} className="list-opened__one" data-taken={taken || undefined}>
                <bdi className="mono">{key}</bdi>
                {use(key, key, taken)}
              </li>
            );
          })}
        </ul>
      ) : (
        shown.map(({ key, gene, as }) => {
          const taken = own?.gene === gene.gene;
          const claims = rivals.get(gene.gene);
          const why = claims
            ? claimWords(claims, run.to)
            : row.best.length === 1
              ? "the answer"
              : result
                ? reasonOf(result, gene.gene)
                : null;
          const then = row.best.length || claims ? null : `if ${row.id} was ${as ?? "used as its synonym"}`;
          const there =
            database === null ? null : gene.ids.length > 3 ? plural(gene.ids.length, "ID") : gene.ids.join(", ");
          return (
            <p key={key} className="list-opened__choice" data-taken={taken || undefined}>
              <strong>{gene.name ?? as ?? (gene.official === null ? "Name not known" : "No official symbol")}</strong>
              <Link to={geneHref(organism, withoutVersion(gene.gene))} className="mono">
                {gene.gene}
              </Link>
              <span className="list-opened__why">
                {[database && there !== null ? there || `no ${databaseIdWords(database)}` : null, why ?? then]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {use(key, gene.name ?? gene.gene, taken)}
            </p>
          );
        })
      )}
      {choices.length > shown.length ? (
        <Button
          onClick={() => {
            setOpened(true);
          }}
        >
          Show all {choices.length}
        </Button>
      ) : null}
      <p className="list-opened__kept">
        {own
          ? "Your choice is in every copy and file of this list, marked as yours."
          : `${ofOneGene ? "An ID" : "A gene"} you choose goes into every copy and file of this list.`}
      </p>
    </div>
  );
}

function Advice({
  result,
  organism,
  setting,
}: {
  result: ConversionResult;
  organism: string;
  setting: Parameters<typeof becameOf>[1];
}) {
  const said = adviceOf(result, setting);
  return said ? (
    <p className="list-opened__how">
      <SaidText said={said} organism={organism} />
    </p>
  ) : null;
}

/** A sentence of the answer's words, its gene IDs opening their genes. */
function SaidText({ said, organism }: { said: Said; organism: string }) {
  return said.map((word, i) => {
    if (typeof word === "string") return <span key={i}>{word}</span>;
    if ("id" in word)
      return withoutVersion(word.id).startsWith("ENS") && /G\d{11}$/.test(withoutVersion(word.id)) ? (
        <Link key={i} to={geneHref(organism, withoutVersion(word.id))} className="mono">
          {word.id}
        </Link>
      ) : (
        <bdi key={i} className="mono">
          {word.id}
        </bdi>
      );
    return <strong key={i}>{"symbol" in word ? word.symbol : word.asked}</strong>;
  });
}
