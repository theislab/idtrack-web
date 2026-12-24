// One list of the form of a join (DESIGN.md, "Several lists"): its letter with what was read of it, when it was written,
// the ways to give it, a file or a list converted earlier, and its field. Two stand at the ends of their plate
// (FormPlate.tsx), more in a grid (FormGrid.tsx).
import { INFER } from "../../lib/convertParameters";
import type { ListSaid } from "../../lib/join/form";
import { letterOf } from "../../lib/join/many";
import { rangeArgument, yearsWords } from "../../lib/list/date";
import { keptRun, useKeptLists } from "../../lib/list/keep";
import { keptWords } from "../../lib/list/keptWords";
import { sourceOfTaken } from "../../lib/list/ofNames";
import { sourceOfFile, type ListSource } from "../../lib/list/source";
import { useFileDrop } from "../../lib/list/useFileDrop";
import type { GraphReleases } from "../../lib/writtenAt";
import { ListField } from "../batch/ListField";
import { WhatWasRead } from "../batch/WhatWasRead";
import { WrittenAt } from "../form/ReleasePicker";
import { ListFileButton } from "../ListFile";
import { Button } from "../ui";
import { Menu } from "../v2/Menu";
import { MenuChoice } from "../v2/MenuChoice";
import { BankHead } from "./BridgeFrame";
import { HOW_ID, type PencilHead } from "./formParts";
import { SettleDates } from "./SettleDates";
import { fieldOf, type Given } from "./useJoinLists";

/** What a list of the form tells of a press or a drop on it. */
export interface ListTold {
  onSource: (at: number, source: ListSource, said?: ListSaid) => void;
  onWritten: (at: number, written: string) => void;
  onProblem: (at: number, problem: string) => void;
  /** Several files, chosen or dropped at once: they fill the lists in order. */
  onFiles: (files: readonly File[]) => void;
}

export function ListOfForm({
  at,
  given: { source, read, list, said, bank },
  example = null,
  organism,
  graph,
  placeholder,
  problem,
  height,
  told,
  onLeave,
}: {
  /** Its place among the lists (from 0). */
  at: number;
  given: Given;
  /** What stands over the example's list, while that is in pencil. */
  example?: PencilHead | null;
  organism: string;
  graph: GraphReleases;
  placeholder: string;
  problem: string | null;
  height: number;
  told: ListTold;
  /** Takes the list out of the form, where there are more than two. Counts are then not read: only a join of two has a use
   *  for them. */
  onLeave?: () => void;
}) {
  const letter = letterOf(at);
  const files = {
    onFile: (file: Parameters<typeof sourceOfFile>[0]) => {
      told.onSource(at, sourceOfFile(file));
    },
    onFiles: told.onFiles,
    onProblem: (problem: string) => {
      told.onProblem(at, problem);
    },
  };
  const { over, drop } = useFileDrop(files);
  const id = `join-list-${letter.toLowerCase()}`;
  const { written } = said;
  const readAt = example ? "" : bank.date.read;
  const fits = !example && written === INFER && bank.bank.by === "fits" ? bank.bank.range : null;
  return (
    <div className="join-side" data-side={letter.toLowerCase()} data-over={over || undefined} {...drop}>
      <BankHead
        letter={letter}
        size={
          example ? (
            <span>
              <span className="visually-hidden">Example: </span>
              {example.size}
            </span>
          ) : (
            <WhatWasRead
              id={`${id}-read`}
              organism={organism}
              read={read}
              choice={source.choice}
              onChoice={(choice) => {
                told.onSource(at, { ...source, choice });
              }}
              {...(onLeave ? {} : { countable: list.countable, counts: list.countsColumn })}
              page="/join"
            />
          )
        }
        date={(example ?? bank.date).words}
        field={source.card ? undefined : id}
      >
        <div className="join-side__written">
          <WrittenAt
            graph={graph}
            value={written}
            word="Written at"
            label={`List ${letter} written at`}
            many
            about="two-lists-dates"
            onChange={(next) => {
              told.onWritten(at, next);
            }}
            example={example?.written}
          />
          {readAt ? <span className="bridge-head__read">{readAt}</span> : null}
          {fits ? (
            <Button
              onClick={() => {
                told.onWritten(at, String(rangeArgument(fits)));
              }}
            >
              Read it at {yearsWords(fits, graph.dates)}
            </Button>
          ) : null}
        </div>
        {bank.hint ? <p className="join-side__hint">{bank.hint}</p> : null}
        <SettleDates at={at} identifiers={list.identifiers} organism={organism} />
      </BankHead>
      <div className="join-side__open">
        {source.text === "" ? (
          <EarlierList
            letter={letter}
            organism={organism}
            graph={graph}
            onList={(source, said) => {
              told.onSource(at, source, said);
            }}
          />
        ) : null}
        {onLeave && source.text !== "" ? null : (
          <ListFileButton
            id={`join-file-${letter.toLowerCase()}`}
            label={`A file of identifiers for list ${letter}`}
            buttonName={`Open a file… for list ${letter}`}
            {...files}
          />
        )}
        {onLeave && !source.card ? (
          <Button aria-label={`Leave out list ${letter}`} onClick={onLeave}>
            Leave out
          </Button>
        ) : null}
      </div>
      <div className="join-side__field">
        <ListField
          id={id}
          name={fieldOf(at)}
          ref={null}
          source={source}
          onSource={(next) => {
            // A file removed takes its place along, where two lists stay without it.
            if (onLeave && source.card && next.text === "") onLeave();
            else told.onSource(at, next);
          }}
          problem={problem}
          first={list.identifiers.slice(0, 3)}
          placeholder={placeholder}
          wrap={list.reading.shape === "words"}
          height={height}
          describedBy={example ? HOW_ID : `${id}-read`}
        />
      </div>
    </div>
  );
}

/** The most earlier lists offered here: the others stand on the page of lists. */
const OFFERED = 8;

/** The lists that this browser converted before, the last one first: one of them comes with its table, its date and the
 *  genes chosen in its ties. */
function EarlierList({
  letter,
  organism,
  graph: { dates },
  onList,
}: {
  letter: string;
  organism: string;
  graph: GraphReleases;
  onList: (source: ListSource, said: ListSaid) => void;
}) {
  const kept = useKeptLists().filter((one) => one.done && one.organism === organism);
  if (!kept.length) return null;
  return (
    <Menu trigger="An earlier list" label={`An earlier list for list ${letter}`} className="list-menu">
      {(close) =>
        kept.slice(0, OFFERED).map((one) => (
          <MenuChoice
            key={one.id}
            label={one.name ?? one.first.join(", ")}
            note={keptWords(one, dates)}
            onPress={() => {
              close();
              void keptRun(one.id).then((run) => {
                if (!run) return;
                const { from } = run.ask;
                onList(sourceOfTaken(run.list), {
                  written: run.date ? INFER : String(from ?? ""),
                  chosen: run.chosen,
                });
              });
            }}
          />
        ))
      }
    </Menu>
  );
}
