// The form of a list, which is the plate of its answer before the answer (DESIGN.md, "The list"): the field stands where
// the names will stand, the lives of what is pasted come beside its lines as soon as the list is dated, and the press
// brings the names of today. The list is dated as it stands there, so the press converts at once; a press before the date
// is found waits for it. An empty field shows an example, in pencil.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import type { GraphDescription } from "../../api/types";
import { coveredBy } from "../../lib/answer/record";
import { INFER } from "../../lib/convertParameters";
import { useExamples, type ExampleList } from "../../lib/examples";
import { evenly, foundOf, rangeOfArgument, spansOf, type Found, type ListDate } from "../../lib/list/date";
import { LIST_MAX } from "../../lib/list/file";
import { answeredOf } from "../../lib/list/outcome";
import { byDate, namesOf, type PlateName } from "../../lib/list/plate";
import { fieldLines, placesWithControls, type ListReading } from "../../lib/list/read";
import type { ListAsk, ListTaken } from "../../lib/list/run";
import { askOf, targetOf } from "../../lib/list/ask";
import { isAsked, type ListSetting } from "../../lib/list/setting";
import { leaving } from "../../lib/router";
import { NO_LIST, sourceOfFile, takeUpSent, wasSent, type ListSource } from "../../lib/list/source";
import { takenOf } from "../../lib/list/taken";
import { useFileDrop } from "../../lib/list/useFileDrop";
import { useDatedList } from "../../lib/list/useDatedList";
import type { Dating } from "../../lib/list/useListDate";
import { nounOf } from "../../lib/list/words";
import { withoutNoGenes } from "../../lib/list/noGenes";
import { groupedInteger } from "../../lib/numbers";
import { byOrganism } from "../../lib/otherOrganism";
import { useRecordedList, type RecordedList } from "../../lib/recordedAnswers";
import { waitsForWords } from "../../lib/recovery";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useEscape } from "../../lib/useEscape";
import { useLimits } from "../../lib/vocabularyContext";
import type { ReleaseRange } from "../../lib/values";
import type { GraphReleases } from "../../lib/writtenAt";
import { ExampleNotes } from "../ExampleNotes";
import { ListFileButton } from "../ListFile";
import { MoreSettings, ReadingRow, type Reading } from "../form/ReadingRow";
import { Button } from "../ui";
import { DateLine } from "./DateLine";
import { FormRows, type FormRow } from "./FormRows";
import { InPencil } from "./InPencil";
import { ListField } from "./ListField";
import { ListHint } from "./ListFormWaiting";
import { ListPlate } from "./ListPlate";
import { DRAWN, LEAST, LONG_FROM, PAD, ROW } from "./measures";
import { WhatWasRead } from "./WhatWasRead";

function problemOf(reading: ListReading, total: number): string | null {
  if (reading.question) return "Say first which of its columns or numbers are the identifiers.";
  if (!total) return "Paste a list first, or open a file.";
  if (total > LIST_MAX)
    return `This page converts ${groupedInteger(LIST_MAX)} identifiers at most. Take a part of the list.`;
  const places = placesWithControls(reading.identifiers);
  if (!places.length) return null;
  const lines = places.slice(0, 5).map((place) => reading.rows[place]?.line ?? place + 1);
  return `${places.length === 1 ? "An identifier has" : `${groupedInteger(places.length)} identifiers have`} a character that cannot be read: line${lines.length === 1 ? "" : "s"} ${lines.join(", ")}${places.length > lines.length ? " …" : ""}.`;
}

/** The names as the answer's rows stand. */
const inOrder = (names: readonly PlateName[], releases: readonly number[]) =>
  byDate(names, { first: releases[0] ?? 0, last: releases.at(-1) ?? 0 });

/** The lines of a field whose list is not drawn a line a name. */
const FIELD = 16;
/** The room of the card that a file stands as, px. */
const CARD = 230;

interface Pencil {
  example: ExampleList;
  /** Every name, by its date, and those that are drawn. */
  names: PlateName[];
  rows: FormRow[];
  range: ReleaseRange | null;
}

/** The example as its recorded answer has it: every name, and those drawn, taken evenly from their order. */
function pencilOf(example: ExampleList, { dating, results }: RecordedList, graph: GraphDescription): Pencil {
  const names = inOrder(namesOf(example.identifiers, foundOf(dating)), graph.releases);
  const answers = new Map(results.map((result) => [result.query_id, answeredOf(result, coveredBy(graph))]));
  const drawn = new Set(
    evenly(
      names.map(({ id }) => id),
      DRAWN,
    ),
  );
  const rows = names
    .filter(({ id }) => drawn.has(id))
    .map((name, line): FormRow => ({ name, line, ...answerOf(answers.get(name.id)) }));
  return { example, names, rows, range: dating.dating.range };
}
const answerOf = (answer: FormRow["answer"]) => (answer ? { answer } : {});

/** The rows beside the field, where each name stands on a line of its own; null for a list drawn as a silhouette. */
function rowsOf(reading: ListReading, card: boolean, found: Found | null): FormRow[] | null {
  const lines = card ? null : fieldLines(reading, LONG_FROM);
  return (
    lines &&
    reading.identifiers.map((id, place) => ({
      name: { id, place, times: 1, found: found?.get(id) ?? null },
      line: lines[place] ?? place,
    }))
  );
}

export function ListForm({
  description,
  graph,
  source,
  press = false,
  onSource,
  setting,
  onSetting,
  onConvert,
  onCancel,
  onNew,
}: {
  description: GraphDescription;
  graph: GraphReleases;
  source: ListSource;
  /** Convert at once what the form is filled with: an address holds it. */
  press?: boolean;
  onSource: (source: ListSource) => void;
  setting: ListSetting;
  onSetting: (setting: ListSetting) => void;
  /** `order`: the names by their date, as the answer's rows will stand. */
  onConvert: (list: ListTaken, ask: ListAsk, date: ListDate | null, order: string[]) => void;
  /** Back to the result as it stands, and to an empty form (a list being edited). */
  onCancel?: () => void;
  onNew?: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const limits = useLimits();
  const examples = useExamples(description);
  const { read, dating } = useDatedList(
    description.organism,
    source,
    {
      most: limits?.dating_max ?? 1000,
      to: targetOf(setting),
      last: description.snapshot_release,
    },
    ({ waiting, total }) => !waiting && total <= LIST_MAX,
  );
  const { reading, total, waiting } = read;
  // What stands for no gene comes back with the list, and nobody asks to convert it.
  const names = useMemo(() => withoutNoGenes(reading.identifiers), [reading]);
  const asked = total - (reading.identifiers.length - names.length);
  const byItsDate = setting.written === INFER;
  const [problem, setProblem] = useState<string | null>(null);
  // Pressed (or handed over by another page) while the text is still read or its date still sought.
  const [pressed, setPressed] = useState(() => press || wasSent());
  useEffect(takeUpSent, []);
  const ready = !waiting && (!byItsDate || dating.state !== "finding") && isAsked(setting, graph);
  const convert = () => {
    setPressed(false);
    const refused = problemOf(reading, total);
    if (refused) {
      setProblem(refused);
      field.current?.focus();
      return;
    }
    const told = dating.state === "found" ? dating : null;
    const date = byItsDate ? (told?.date ?? null) : null;
    const order = inOrder(namesOf(reading.identifiers, told?.found ?? null), description.releases);
    onConvert(
      takenOf(reading, source.name),
      askOf(setting, date),
      date,
      order.map((name) => name.id),
    );
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the press waited for what an effect of its own brings
    if (pressed && ready && !leaving()) convert();
  });
  useEscape(onCancel);
  const take = (next: ListSource) => {
    setProblem(null);
    setPressed(false);
    onSource(next);
  };
  const setReading = (name: keyof Reading, value: string) => {
    onSetting({ ...setting, [name]: value });
  };
  const empty = source.text === "";
  // The button that gives an example to an empty form goes as it is pressed: the focus goes on to Convert, once that says
  // how many names it takes.
  const filled = useRef(false);
  useEffect(() => {
    if (!filled.current || waiting || !total) return;
    filled.current = false;
    go.current?.focus();
  }, [waiting, total]);
  const fill = (key: string) => {
    const example = examples.lists.find((one) => one.key === key);
    if (!example) return;
    filled.current = empty;
    take({ ...NO_LIST, text: example.identifiers.join("\n"), name: example.label });
    onSetting({
      ...setting,
      written: String(example.from_release ?? ""),
      to: "",
      database: example.to_database ?? "",
    });
  };
  const files = {
    onFile: (file: Parameters<typeof sourceOfFile>[0]) => {
      take(sourceOfFile(file));
    },
    onProblem: setProblem,
  };
  const { over, drop } = useFileDrop(files);

  const recorded = useRecordedList(empty ? description : null);
  const [first] = examples.lists;
  const pencil = useMemo(
    () => (empty && recorded && first ? pencilOf(first, recorded, description) : null),
    [empty, recorded, first, description],
  );
  return (
    <form
      id="batch-form"
      className="list-form"
      aria-label="A list"
      noValidate
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        if (ready) convert();
        else setPressed(true);
      }}
    >
      <div className="list-form__said">
        {empty ? (
          <>
            <ListHint id={`${id}-read`} />
            {first ? (
              <InPencil
                take="Use this list"
                onTake={() => {
                  fill(first.key);
                }}
              >
                {groupedInteger(Math.min(DRAWN, first.identifiers.length))} of the{" "}
                {groupedInteger(first.identifiers.length)} names of a public dataset.
              </InPencil>
            ) : null}
          </>
        ) : (
          <>
            <WhatWasRead
              id={`${id}-read`}
              organism={description.organism}
              read={read}
              choice={source.choice}
              onChoice={(choice) => {
                take({ ...source, choice });
              }}
            />
            {byItsDate ? (
              <DateLine
                dating={dating}
                noun={nounOf(reading.identifiers)}
                to={targetOf(setting) ?? description.snapshot_release}
                last={description.snapshot_release}
                onReadAt={(written) => {
                  setReading("written", written);
                }}
              />
            ) : null}
          </>
        )}
        {problem ? (
          <p className="field__error" role="alert">
            {problem}
          </p>
        ) : null}
      </div>
      <div className="list-form__plate" data-over={over || undefined} {...drop}>
        <FormPlate
          description={description}
          source={source}
          reading={reading}
          setting={setting}
          dating={dating}
          pencil={pencil}
          corner={
            <>
              {source.card ? (
                <p className="field__label">Your list</p>
              ) : (
                <label className="field__label" htmlFor={id}>
                  Paste your list
                </label>
              )}
              <div className="list-form__open">
                {source.card ? null : <span>or</span>}
                <ListFileButton id="batch-file" {...files} />
              </div>
            </>
          }
          field={(height) => (
            <ListField
              id={id}
              name="list"
              ref={field}
              source={source}
              onSource={take}
              problem={problem}
              first={names.slice(0, 3)}
              placeholder={(pencil ? pencil.rows.map(({ name }) => name.id) : examples.placeholders.list).join("\n")}
              wrap={reading.shape === "words"}
              height={height}
              describedBy={`${id}-read`}
            />
          )}
        />
        {over ? (
          <p className="list-form__drop" aria-hidden="true">
            Drop the file to read it
          </p>
        ) : null}
      </div>
      <div className="list-form__go">
        <ReadingRow
          description={description}
          graph={graph}
          reading={{ written: setting.written, to: setting.to, database: setting.database }}
          many
          onChange={setReading}
        />
        <div className="list-form__do">
          {onNew ? <Button onClick={onNew}>New list</Button> : null}
          {onCancel ? <Button onClick={onCancel}>Cancel</Button> : null}
          <Button type="submit" variant="primary" className="button--large" aria-disabled={pressed} ref={go}>
            {pressed
              ? waiting
                ? "Reading the list…"
                : dating.state === "finding" && dating.waiting
                  ? waitsForWords(dating.waiting)
                  : "Finding its date…"
              : asked
                ? `Convert ${groupedInteger(asked)}`
                : "Convert"}
          </Button>
        </div>
      </div>
      <MoreSettings
        databases={description.external_databases}
        source={setting.source}
        inference={setting.inference}
        onSource={(value) => {
          onSetting({ ...setting, source: value });
        }}
        onInference={(inference) => {
          onSetting({ ...setting, inference });
        }}
      />
      {empty && !onCancel ? <ExampleNotes title="Examples" notes={examples.lists.slice(1)} onPick={fill} /> : null}
    </form>
  );
}

/** The plate of what stands in the field, or of the example. */
function FormPlate({
  description,
  source,
  reading,
  setting,
  dating,
  pencil,
  corner,
  field,
}: {
  description: GraphDescription;
  source: ListSource;
  reading: ListReading;
  setting: ListSetting;
  dating: Dating;
  pencil: Pencil | null;
  corner: ReactNode;
  /** The field, as high as the plate's rows, px. */
  field: (height: number) => ReactNode;
}) {
  const { dates } = useReleaseDates();
  const { releases, snapshot_release: last } = description;
  const { identifiers } = reading;
  const told = dating.state === "found" ? dating : null;
  const found = told?.found ?? null;
  // What the data cannot hold has no life to draw: an ID of another organism keeps its line in the field and no more.
  const dated = useMemo(() => byOrganism(identifiers, description.organism).own, [identifiers, description.organism]);
  const own = useMemo(() => namesOf(dated, found), [dated, found]);
  const beside = useMemo(() => rowsOf(reading, source.card, found), [reading, source.card, found]);
  const rows = useMemo(() => {
    const held = dated === identifiers ? null : new Set(dated);
    return pencil?.rows ?? (held && beside ? beside.filter(({ name }) => held.has(name.id)) : beside);
  }, [pencil, beside, dated, identifiers]);
  // A silhouette stands in the order of the answer's rows; short lists stand beside their lines.
  const names = useMemo(() => pencil?.names ?? (rows ? own : inOrder(own, releases)), [pencil, rows, own, releases]);
  const noun = nounOf(pencil?.example.identifiers ?? identifiers);
  const lines = rows ? Math.max(LEAST, ((pencil?.rows ?? beside)?.at(-1)?.line ?? 0) + 2) : FIELD;
  const height = source.card ? CARD : lines * ROW + 2 * PAD;
  return (
    <ListPlate
      description={description}
      names={names}
      noun={noun}
      {...(pencil
        ? spansOf(pencil.range, null, dates, noun, last)
        : spansOf(readOf(setting, told?.date ?? null), told?.date ?? null, dates, noun, last))}
      heads={{ given: null, name: pencil ? "Name now" : null, id: pencil ? "Gene ID" : null }}
      corner={<div className="list-form__corner">{corner}</div>}
      field={field(height)}
      pencil={pencil !== null}
      long={rows === null}
      silhouetteWords={false}
      still
      least={height}
    >
      {(frame) => (rows ? <FormRows rows={rows} lines={lines} to={targetOf(setting) ?? last} frame={frame} /> : null)}
    </ListPlate>
  );
}

/** The releases a list will be read at; null where each name is read as today. */
function readOf({ written }: ListSetting, date: ListDate | null): ReleaseRange | null {
  if (written !== INFER) return rangeOfArgument(written);
  return rangeOfArgument(date?.readAt);
}
