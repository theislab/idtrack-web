// The form of a join: of two lists the plate of their join before the join (FormPlate.tsx; DESIGN.md, "Several lists"), of
// more a grid of them (FormGrid.tsx); what is said over them, and under them what all are converted to with the way to
// join them. Two empty fields show the example with its answer, in pencil.
import { useEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import type { GraphDescription } from "../../api/types";
import { joined as saidJoined } from "../../lib/answer/said";
import { INFER } from "../../lib/convertParameters";
import { besidesOf, comparedOf } from "../../lib/join/beside";
import { useExamples } from "../../lib/examples";
import { useFocusMove } from "../../lib/focus";
import {
  datesWaiting,
  equalPlaces,
  equalPlacesWords,
  joinBody,
  joinFrom,
  NO_JOIN_SETTINGS,
  refusalOf,
  type AskedJoin,
} from "../../lib/join/form";
import { LISTS_MOST } from "../../lib/join/many";
import { fromOf, type GivenList } from "../../lib/join/more";
import { rangeOfArgument } from "../../lib/list/date";
import { openFile } from "../../lib/list/file";
import { NO_LIST, sourceOfFile, type ListSource } from "../../lib/list/source";
import { takenOf } from "../../lib/list/taken";
import { useFileDrop } from "../../lib/list/useFileDrop";
import { nounOf } from "../../lib/list/words";
import { useRecordedPair } from "../../lib/recordedAnswers";
import { waitsForWords, type Waiting } from "../../lib/recovery";
import { useEscape } from "../../lib/useEscape";
import { InPencil } from "../batch/InPencil";
import { ForeignAuthorityNote } from "../ForeignAuthorityNote";
import { ConvertTo, Sentence } from "../form/ReadingRow";
import { useGraphReleases } from "../form/useGraphReleases";
import { Button } from "../ui";
import { FormGrid } from "./FormGrid";
import { FormPlate } from "./FormPlate";
import { focusOfList, pencilOf } from "./formParts";
import { JoinHint } from "./JoinFormWaiting";
import type { ListTold } from "./ListOfForm";
import { filled, saidAt, useJoinLists, withPlace, without, type Given } from "./useJoinLists";
import "../../styles/list.css";
import "../../styles/join.css";

type Problems = readonly (string | null)[];
const NONE: Problems = [];

/** The date a list is read by, where it is its own. */
const dateOf = ({ said, dating }: Given) => (said.written === INFER && dating.state === "found" ? dating.date : null);

/** A list after the first two, as the join takes it. */
function furtherOf(given: Given): GivenList {
  const { source, list, said } = given;
  const date = dateOf(given);
  const from = joinFrom(said.written);
  return {
    own: list.own,
    list: takenOf(list.reading, source.name),
    from: from === INFER ? fromOf(rangeOfArgument(date?.readAt)) : from,
    date,
    chosen: said.chosen,
  };
}

export function JoinForm({
  description,
  joining,
  progress,
  press,
  onJoin,
  onChange,
  onBack,
}: {
  description: GraphDescription;
  joining: boolean;
  /** How far the join is, beside the button that asked for it, where the reader is looking. */
  progress: ReactNode;
  /** Its lists came with an address, and are joined as soon as they are read. */
  press: boolean;
  onJoin: (asked: AskedJoin, more: GivenList[]) => void;
  /** What would be joined has changed: a list, or what is asked of all. */
  onChange: () => void;
  /** Leads back to the answer that stands (null: there is none). */
  onBack: (() => void) | null;
}) {
  const { organism } = description;
  const graph = useGraphReleases(description);
  const { pair, placeholders } = useExamples(description);
  /** What a press of the button found missing of each list, and what files could not be laid into the form. */
  const [problems, setProblems] = useState<Problems>(NONE);
  const [notLaid, setNotLaid] = useState<readonly string[]>([]);
  // Pressed while a text is still read or its date still sought.
  const [pressed, setPressed] = useState(press);
  const { settings, set, given, hold, change } = useJoinLists(description, graph, onChange);
  const form = useRef<HTMLFormElement>(null);
  const moveFocus = useFocusMove();
  const fresh = () => {
    setProblems(NONE);
    setNotLaid([]);
    setPressed(false);
  };
  const lay = (sources: readonly ListSource[], refused: readonly string[] = []) => {
    fresh();
    let left: ListSource[] = [];
    change((held) => {
      const next = filled(held, sources);
      ({ left } = next);
      return next.form;
    });
    const names = left.map(({ name }) => name ?? "a list");
    setNotLaid([
      ...refused,
      ...(names.length
        ? [
            `A join takes up to eight lists, so ${saidJoined(names)} ${names.length === 1 ? "was" : "were"} left out. Leave out another list to make room.`,
          ]
        : []),
    ]);
  };
  const told: ListTold = {
    onSource: (at, source, said) => {
      fresh();
      hold(at, source, said);
    },
    onWritten: (at, written) => {
      change((held) => saidAt(held, at, { written }));
    },
    onProblem: (at, problem) => {
      setProblems(given.map((_, i) => (i === at ? problem : (problems[i] ?? null))));
    },
    onFiles: (files) => {
      void Promise.all(files.map(openFile)).then((opened) => {
        lay(
          opened.flatMap((one) => ("file" in one ? [sourceOfFile(one.file)] : [])),
          opened.flatMap((one) => ("problem" in one ? [one.problem] : [])),
        );
      });
    },
  };
  // A file dropped beside the fields goes to the first empty one.
  const { drop } = useFileDrop({
    onFile: (file) => {
      lay([sourceOfFile(file)]);
    },
    onFiles: told.onFiles,
    onProblem: (problem) => {
      setNotLaid([problem]);
    },
  });
  const takeExample = () => {
    if (!pair) return;
    fresh();
    const written = [pair.from_release_a, pair.from_release_b].map(String);
    change(() => ({
      sources: [pair.a, pair.b].map((names) => ({ ...NO_LIST, text: names.join("\n") })),
      settings: { ...NO_JOIN_SETTINGS, lists: written.map((at) => ({ written: at, chosen: {} })) },
    }));
    // The button that gave them goes with the example: the focus goes on to what is done with them.
    form.current?.querySelector<HTMLElement>(".form-go")?.focus();
  };

  const waiting = given.some(({ read }) => read.waiting);
  const finding = given.some(({ said, dating }) => said.written === INFER && dating.state === "finding");
  const ready = !waiting && !finding;
  const join = () => {
    setPressed(false);
    if (joining) return;
    const refused = given.map(({ list, read }, at) => refusalOf(at, list, read.total));
    setProblems(refused);
    const first = refused.findIndex((problem) => problem !== null);
    // A release kept from another visit that the data does not hold: its choice says so and takes the focus.
    const amiss = form.current?.querySelector<HTMLElement>(first >= 0 ? focusOfList(first) : "[data-invalid]");
    const [a, b, ...more] = given;
    if (first >= 0 || amiss || !a || !b) {
      amiss?.focus();
      return;
    }
    onJoin(
      {
        request: joinBody(a.list, b.list, settings),
        dates: { a: dateOf(a), b: dateOf(b) },
        own: { a: a.list.own, b: b.list.own },
        besides: besidesOf(a.list.reading, b.list.reading),
        chosen: { a: a.said.chosen, b: b.said.chosen },
      },
      more.map(furtherOf),
    );
  };
  useEffect(() => {
    if (pressed && ready) join();
  });
  useEscape(onBack);

  const [a, b] = given;
  const two = a && b && given.length === 2 ? ([a, b] as const) : null;
  const empty = two?.every(({ source }) => source.text === "") ?? false;
  const { recorded } = useRecordedPair(empty ? description : null);
  const { dates } = graph;
  const pencil = useMemo(
    () => (empty && recorded && pair ? pencilOf(recorded, description, dates) : null),
    [empty, recorded, pair, description, dates],
  );
  return (
    <form
      ref={form}
      id="join-form"
      className="list-form join-form"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        if (ready) join();
        else setPressed(true);
      }}
      noValidate
      aria-label="Lists to join"
      {...drop}
    >
      <div className="list-form__said">
        {two ? <Said given={two} /> : <JoinHint />}
        {empty && pair ? (
          <InPencil take="Use these lists" onTake={takeExample}>
            {pair.text}
          </InPencil>
        ) : null}
        {[...problems, ...notLaid].map((problem) =>
          problem ? (
            <p key={problem} className="field__error" role="alert">
              {problem}
            </p>
          ) : null,
        )}
      </div>
      {two ? (
        <FormPlate
          description={description}
          graph={graph}
          given={two}
          pencil={pencil}
          least={(pair?.a.length ?? 0) + 1}
          placeholders={placeholders.list}
          problems={problems}
          told={told}
        />
      ) : (
        <FormGrid
          organism={organism}
          graph={graph}
          given={given}
          problems={problems}
          told={told}
          onLeave={(at) => {
            fresh();
            change((held) => without(held, at));
            moveFocus(() => form.current, focusOfList(Math.min(at, Math.max(1, given.length - 2))));
          }}
        />
      )}
      <div className="list-form__go">
        <div className="reading-row">
          <Sentence label="What comes back">
            <ConvertTo
              description={description}
              graph={graph}
              to={settings.toRelease}
              database={settings.toDatabase}
              onTo={(toRelease) => {
                set({ toRelease });
              }}
              onDatabase={(toDatabase) => {
                set({ toDatabase });
              }}
              word={two ? "Convert both to" : "Convert all to"}
            />
          </Sentence>
          <ForeignAuthorityNote organism={organism} database={settings.toDatabase || null} />
        </div>
        <div className="list-form__do">
          {progress}
          {onBack ? (
            <>
              <Button
                onClick={() => {
                  fresh();
                  change(() => ({ sources: [NO_LIST, NO_LIST], settings: NO_JOIN_SETTINGS }));
                  moveFocus(() => form.current, focusOfList(0));
                }}
              >
                New lists
              </Button>
              <Button onClick={onBack}>Back to the result</Button>
            </>
          ) : null}
          {given.length < LISTS_MOST && !joining && !pressed ? (
            <Button
              onClick={() => {
                setNotLaid([]);
                change(withPlace);
                moveFocus(() => form.current, focusOfList(given.length));
              }}
            >
              Add a list
            </Button>
          ) : null}
          <Button type="submit" variant="primary" className="button--large form-go" aria-disabled={joining || pressed}>
            {goWords(
              joining,
              pressed,
              waiting,
              datesWaiting(given.map((one) => ({ ...one, written: one.said.written }))),
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}

function goWords(joining: boolean, pressed: boolean, waiting: boolean, dates: Waiting | null): string {
  if (joining) return "Joining…";
  if (!pressed) return "Join the lists";
  if (waiting) return "Reading the lists…";
  return dates ? waitsForWords(dates) : "Finding their dates…";
}

/** How two lists are given, until both are: then what a join by equal names pairs of them. */
function Said({ given: [a, b] }: { given: readonly [Given, Given] }) {
  const [own, others] = [a.list.reading, b.list.reading];
  const words = useMemo(() => {
    if (!own.identifiers.length || !others.identifiers.length) return null;
    const compared = comparedOf(own, others);
    return compared
      ? equalPlacesWords(equalPlaces(compared.a, compared.b).length, nounOf([...compared.a, ...compared.b]))
      : equalPlacesWords(null, nounOf([]));
  }, [own, others]);
  return <JoinHint words={a.read.waiting || b.read.waiting ? null : words} />;
}
