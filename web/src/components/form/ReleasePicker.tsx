// The choices of a release (web/DESIGN.md, "One of each control"), the same in every form: where an identifier was
// written (a release, a range, a year or a month, or not known: `WrittenAt`), and one release of the graph (the target;
// the release a name is asked at: `OneRelease`). The month of Ensembl's release stands beside its number wherever a
// release is chosen or shown.
import { useId } from "react";
import type { PickOption } from "../../lib/pick";
import {
  heldWords,
  oneReleaseGroups,
  readWritten,
  releaseWords,
  writtenGroups,
  writtenNone,
  writtenWords,
  type GraphReleases,
} from "../../lib/writtenAt";
import { INFER } from "../../lib/convertParameters";
import type { InfoKey } from "../../lib/docs/info";
import { InfoPanel } from "../v2/InfoPanel";
import { Caret } from "../v2/Menu";
import { Picker } from "../v2/Picker";

function Shown({ words, date }: { words: string; date?: string | undefined }) {
  return (
    <>
      {words}
      {date ? <span className="picker__aside">{date}</span> : null}
    </>
  );
}

/** Why a text of the address is no release here. It stands from the page's arrival and describes its choice, so it is
 *  no alert: a list only offers what can be chosen. */
function Refused({ id, text, graph }: { id: string; text: string; graph: GraphReleases }) {
  return (
    <p className="field__error" id={id}>
      {text} is no release of this data. {heldWords(graph)}
    </p>
  );
}

/** Written at: the word, its choice and its (i). `many`: a list, whose date can be found from its identifiers: the
 *  choice sets `infer`, or, where the page dates the list itself (one asked in several requests would be dated request
 *  by request), calls `onFind`. `example`: where the example of an empty form was written, which the choice shows in
 *  pencil, as the form shows the rest of it, until a release is chosen. */
export function WrittenAt({
  graph,
  value,
  onChange,
  word = "Written at",
  label = word,
  many = false,
  about = many ? "list-date" : "source-release",
  onFind,
  example,
}: {
  graph: GraphReleases;
  value: string;
  onChange: (value: string) => void;
  /** The word before it, and the choice's name where that word alone does not say which list's it is. */
  word?: string;
  label?: string;
  many?: boolean;
  /** Its (i)'s text. */
  about?: InfoKey;
  onFind?: () => void;
  example?: string | undefined;
}) {
  const id = useId();
  const written = readWritten(value, graph);
  const pencil = example !== undefined && written.kind === "found";
  const refused = written.kind === "none";
  return (
    <span className="sentence__part">
      <span className="sentence__word" id={label === word ? `${id}-label` : undefined}>
        {word}
      </span>
      <Picker
        id={id}
        {...(label === word ? { labelledBy: `${id}-label` } : {})}
        label={label}
        value={value.trim()}
        shown={
          <>
            {pencil ? <span className="visually-hidden">Example: </span> : null}
            <Shown {...writtenWords(pencil ? example : value, graph)} />
          </>
        }
        quiet={pencil || written.kind === "unknown"}
        invalid={refused}
        describedBy={refused ? `${id}-refused` : undefined}
        field={{ label: "A release, a range, a year or a month", placeholder: "75, 74-75, 2014 or May 2014" }}
        groups={(typed) =>
          writtenGroups(typed, graph, {
            read: many ? "each name as it means today" : "as it means today",
            find: many,
          })
        }
        none={(typed) => writtenNone(typed, graph)}
        onChoose={(chosen) => {
          if (chosen === INFER && onFind) onFind();
          else onChange(chosen);
        }}
      />
      <InfoPanel about={about} name={label} under={id} />
      {refused ? <Refused id={`${id}-refused`} text={written.text} graph={graph} /> : null}
    </span>
  );
}

/** A choice, while the graph it chooses from is on its way: its box at its place, which nothing presses yet. */
export function ChoiceWaiting({ word, shown }: { word: string; shown: string }) {
  return (
    <span className="sentence__part" aria-hidden="true">
      <span className="sentence__word">{word}</span>
      <span className="menu__trigger picker__button picker__button--quiet">
        <span className="picker__value">{shown}</span>
        <Caret />
      </span>
      <span className="info" />
    </span>
  );
}

/** Written at, while the releases of the graph are on their way. */
export function WrittenAtWaiting({ many = false }: { many?: boolean }) {
  return <ChoiceWaiting word="Written at" shown={many ? "found from the list" : "not known"} />;
}

/** One release of the graph, or none (`empty`, the choice that sets nothing, as the button then says it: `none`). */
export function OneRelease({
  graph,
  value,
  onChange,
  word,
  label,
  empty,
  none,
  listed = false,
}: {
  graph: GraphReleases;
  value: string;
  onChange: (value: string) => void;
  /** The word before it in the sentence, and the choice's name. */
  word: string;
  label: string;
  empty: PickOption;
  none: { words: string; date?: string | undefined };
  /** The choice of none is the graph's last release, which then stands in the list once. */
  listed?: boolean;
}) {
  const id = useId();
  const set = value.trim() !== "";
  const refused = set && readWritten(value, graph).kind !== "release";
  return (
    <span className="sentence__part">
      <span className="sentence__word">{word}</span>
      <Picker
        id={id}
        label={label}
        value={listed && value.trim() === String(graph.last) ? "" : value.trim()}
        shown={<Shown {...(set ? releaseWords(value, graph) : none)} />}
        invalid={refused}
        describedBy={refused ? `${id}-refused` : undefined}
        field={{ label: "A release, a year or a month", placeholder: "75, 2014 or May 2014" }}
        groups={(typed) => oneReleaseGroups(typed, graph, empty, listed ? graph.last : undefined)}
        none={() => heldWords(graph)}
        onChoose={onChange}
      />
      {refused ? <Refused id={`${id}-refused`} text={value.trim()} graph={graph} /> : null}
    </span>
  );
}
