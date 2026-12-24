// What the page read of a text, said at once under the field: how many identifiers, from which column, and what was left
// out or taken away. Where the text does not say which column holds them, or whether its numbers are identifiers, the
// page asks here, in one press.
import { useId, useMemo, useState } from "react";
import { LIST_MAX, type PageReading } from "../../lib/list/file";
import { withoutNoGenes } from "../../lib/list/noGenes";
import type { ListChoice, ListReading } from "../../lib/list/read";
import { datesRead, datesReadWords, nounOf, readingWords, shortened } from "../../lib/list/words";
import { groupedInteger } from "../../lib/numbers";
import { useOrganisms } from "../../lib/organisms";
import { byOrganism, convertsWords, othersWords, spoken } from "../../lib/otherOrganism";
import { href } from "../../lib/router";
import { Button, Link, Select } from "../ui";

/** The dates named at once, of a list that has more. */
const DATES_SHOWN = 40;

export function WhatWasRead({
  id,
  organism,
  read,
  choice,
  onChoice,
  countable,
  counts = null,
  page = "/batch",
}: {
  id: string;
  organism: string;
  read: PageReading;
  choice: ListChoice;
  onChoice: (choice: ListChoice) => void;
  /** Of a list that can have counts: the columns that could hold them, and the one that does (null: none). */
  countable?: readonly number[];
  counts?: number | null;
  /** The page it stands on, which is offered with the data of another organism. */
  page?: "/batch" | "/join";
}) {
  const { reading, total, waiting } = read;
  const noun = nounOf(reading.identifiers);
  const dates = useMemo(() => datesRead(reading), [reading]);
  const [shown, setShown] = useState(false);
  // Those that stand for no gene are counted beside the others.
  const count = total - (reading.identifiers.length - withoutNoGenes(reading.identifiers).length);
  return (
    <div className="list-read" id={id} role="status" aria-busy={waiting}>
      {waiting ? (
        <p>Reading…</p>
      ) : reading.question ? (
        <Question reading={reading} choice={choice} onChoice={onChoice} />
      ) : total ? (
        <p>
          <strong>
            {groupedInteger(count)} {count === 1 ? noun.one : noun.many}
          </strong>
          {readingWords(reading).map((part) => (
            <span key={part} className="list-read__part">
              {part}
            </span>
          ))}
          {reading.unwrapped.map(({ cell, identifier }) => (
            <span key={cell} className="list-read__part">
              <bdi className="mono">{shortened(cell)}</bdi> is read as <bdi className="mono">{identifier}</bdi>
            </span>
          ))}
          {dates.length ? (
            <span className="list-read__part">
              <button
                type="button"
                className="list-read__more"
                aria-expanded={shown}
                onClick={() => {
                  setShown(!shown);
                }}
              >
                {datesReadWords(dates.length)}
              </button>
            </span>
          ) : null}
          {total > LIST_MAX ? (
            <>
              {" "}
              <span className="field__error">
                This page converts {groupedInteger(LIST_MAX)} at most. The API and the package take a list of any
                length.
              </span>
            </>
          ) : null}
        </p>
      ) : null}
      {shown && !waiting && !reading.question && dates.length ? (
        <p className="list-read__dates">
          {dates.slice(0, DATES_SHOWN).map(({ date, row }) => (
            <span key={date}>
              <bdi className="mono">{date}</bdi> in row {groupedInteger(row)}
            </span>
          ))}
          {dates.length > DATES_SHOWN ? <span>and {groupedInteger(dates.length - DATES_SHOWN)} more</span> : null}
        </p>
      ) : null}
      {!waiting && !reading.question ? (
        <AnotherOrganism identifiers={reading.identifiers} organism={organism} page={page} />
      ) : null}
      {!waiting && total && !reading.question ? (
        <div className="list-read__others">
          <Other reading={reading} choice={choice} onChoice={onChoice} />
          {countable?.length ? (
            <CountsColumn reading={reading} countable={countable} counts={counts} choice={choice} onChoice={onChoice} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Ensembl IDs of another organism are said to be that before anything is converted; where they are most of the list,
 *  with the way to that organism's data, where the list stands as it was given. */
function AnotherOrganism({
  identifiers,
  organism,
  page,
}: {
  identifiers: readonly string[];
  organism: string;
  page: "/batch" | "/join";
}) {
  const held = useOrganisms().organisms.map((o) => o.organism);
  const by = useMemo(() => byOrganism(identifiers, organism), [identifiers, organism]);
  const [other] = by.others;
  if (!other) return null;
  return (
    <p className="list-read__organism">
      {othersWords(by, identifiers.length)}{" "}
      {!held.includes(other.organism) ? (
        convertsWords(held)
      ) : other.count * 2 > identifiers.length ? (
        <Link to={href(page, { organism: other.organism })}>Convert the list in {spoken(other.organism)} data</Link>
      ) : null}
    </p>
  );
}

/** A column by its number and title, with its first value: "3, Gene Symbol: TNFSF10". */
const nameOf = ({ header, columns }: ListReading, column: number) => {
  const [first] = columns.find(({ index }) => index === column)?.examples ?? [];
  return `${[String(column + 1), header?.[column]].filter(Boolean).join(", ")}${first === undefined ? "" : `: ${shortened(first)}`}`;
};

/** Another column or gene set than the one read. */
function Other({
  reading,
  choice,
  onChoice,
}: {
  reading: ListReading;
  choice: ListChoice;
  onChoice: (c: ListChoice) => void;
}) {
  const id = useId();
  const { shape, columns, column, sets, set } = reading;
  if (shape === "sets" && sets.length > 1)
    return (
      <span className="list-read__other">
        <label htmlFor={id}>Gene set</label>
        <Select
          id={id}
          value={set === null ? "all" : String(set)}
          onChange={(event) => {
            const one = event.target.value;
            onChoice(one === "all" ? {} : { set: Number(one) });
          }}
        >
          <option value="all">All {groupedInteger(sets.length)}</option>
          {sets.map((one, i) => (
            <option key={i} value={i}>
              {one.name}
            </option>
          ))}
        </Select>
      </span>
    );
  if ((shape !== "table" || columns.length < 2) && choice.shape !== "lines") return null;
  return (
    <span className="list-read__other">
      <label htmlFor={id}>Column</label>
      <Select
        id={id}
        value={choice.shape === "lines" ? "lines" : String(column ?? 0)}
        onChange={(event) => {
          onChoice(
            event.target.value === "lines"
              ? { shape: "lines" }
              : { column: Number(event.target.value), ...("counts" in choice ? { counts: choice.counts } : {}) },
          );
        }}
      >
        {choice.shape === "lines" ? <option value="0">Columns again</option> : null}
        {choice.shape === "lines"
          ? null
          : columns.map((one) => (
              <option key={one.index} value={one.index}>
                {nameOf(reading, one.index)}
              </option>
            ))}
        <option value="lines">None: each line is one identifier</option>
      </Select>
    </span>
  );
}

/** The column of a list's counts, which only its reader can tell for certain, or that it has none. */
function CountsColumn({
  reading,
  countable,
  counts,
  choice,
  onChoice,
}: {
  reading: ListReading;
  countable: readonly number[];
  counts: number | null;
  choice: ListChoice;
  onChoice: (choice: ListChoice) => void;
}) {
  const id = useId();
  return (
    <span className="list-read__other">
      <label htmlFor={id}>Counts</label>
      <Select
        id={id}
        value={counts === null ? "none" : String(counts)}
        onChange={(event) => {
          onChoice({ ...choice, counts: event.target.value === "none" ? null : Number(event.target.value) });
        }}
      >
        <option value="none">None</option>
        {countable.map((index) => (
          <option key={index} value={index}>
            {nameOf(reading, index)}
          </option>
        ))}
      </Select>
    </span>
  );
}

function Question({
  reading,
  choice,
  onChoice,
}: {
  reading: ListReading;
  choice: ListChoice;
  onChoice: (choice: ListChoice) => void;
}) {
  const { question, columns } = reading;
  if (question?.kind === "numbers")
    return (
      <>
        <p>
          These are only numbers. If they are gene IDs of NCBI, read them as such. The numbers of OMIM or HGNC would
          lead to other genes here.
        </p>
        <Button
          onClick={() => {
            onChoice({ ...choice, numbers: true });
          }}
        >
          They are identifiers
        </Button>
      </>
    );
  if (question?.kind !== "column") return null;
  return (
    <>
      <p>
        {question.none === undefined
          ? ""
          : `No release has a value of column ${[String(question.none + 1), reading.header?.[question.none]].filter(Boolean).join(", ")}. `}
        Which column holds the identifiers?
      </p>
      <div className="list-read__columns">
        {question.columns.map((index) => (
          <Button
            key={index}
            className="list-read__column"
            onClick={() => {
              onChoice({ ...choice, column: index });
            }}
          >
            <span className="list-read__title">{reading.header?.[index] ?? `Column ${String(index + 1)}`}</span>
            <bdi className="mono list-read__sample">{columns.find((c) => c.index === index)?.examples.join(", ")}</bdi>
          </Button>
        ))}
      </div>
    </>
  );
}
