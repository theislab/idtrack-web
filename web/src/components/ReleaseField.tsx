// What a release field says of the months of Ensembl's releases (DESIGN.md, "Release dates"), and the one rule of a
// year in it, the same in every release field of the site (Convert, A list, Names): the chosen release's date as one
// line of the field's hint card; the date after each number of the field's list of releases; and, for a value that is
// no release of the graph but a year IDTrack's table dates (typed, or sent in an address), one quiet line under the
// field that offers the year's releases the graph holds, each a press that sets the field. A year is never sent: a
// form's press stops at the field (`stopAtYear`), and nothing is chosen for the visitor. Without the dates, the field
// is as it was.
import { useEffect, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { announce } from "../lib/announce";
import {
  dateOf,
  monthYear,
  releaseRun,
  typedYear,
  withDate,
  type ReleaseDates,
  type TypedYear,
} from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { TextInput } from "./ui";
import { Menu } from "./v2/Menu";
import "../styles/release-date.css";

/** A field's hint, with the date of the release it holds as a line of its own ("Release 67: May 2012") where the
 *  field holds a release of the graph that the api dates. */
export function ReleaseHint({
  value,
  releases,
  children,
}: {
  value: string;
  releases: readonly number[];
  children: ReactNode;
}) {
  const { dates } = useReleaseDates();
  const text = value.trim();
  const release = /^\d+$/.test(text) ? Number(text) : null;
  const date = release !== null && releases.includes(release) ? dateOf(dates, release) : null;
  return (
    <>
      {children}
      {date && release !== null ? (
        <span className="release-hint">
          Release {release}: {monthYear(date)}
        </span>
      ) : null}
    </>
  );
}

/** The list of a release field's choices: each release of the graph with its date after it (`67 · May 2012`). */
function ReleaseOptions({ id, releases }: { id: string; releases: readonly number[] }) {
  const { dates } = useReleaseDates();
  return (
    <datalist id={id}>
      {releases.map((r) => (
        <option key={r} value={r} label={withDate(dates, r)} />
      ))}
    </datalist>
  );
}

/** A release field's input: the field's text, its list of releases with their dates, and, where it holds a year, the
 *  year's line under it (`YearLine`), which its description then names; the input is marked `data-year` so that a
 *  form's press stops at it (`stopAtYear`). */
export function ReleaseInput({
  value,
  releases,
  onChange,
  describedBy,
  ...input
}: {
  value: string;
  releases: readonly number[];
  onChange: (value: string) => void;
  describedBy: string | undefined;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "list" | "aria-describedby">) {
  const { dates } = useReleaseDates();
  const listId = useId();
  const lineId = useId();
  const year = typedYear(dates, releases, value);
  return (
    <>
      <TextInput
        {...input}
        inputMode="numeric"
        value={value}
        list={listId}
        data-year={year ? String(year.year) : undefined}
        aria-describedby={[describedBy, year ? lineId : null].filter(Boolean).join(" ") || undefined}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
      <ReleaseOptions id={listId} releases={releases} />
      {year ? <YearLine id={lineId} year={year} dates={dates} onChoose={(r) => onChange(String(r))} /> : null}
    </>
  );
}

/** What IDTrack's table says of a year in a release field, in one sentence, and the releases of it the graph holds (the
 *  choices of the line's menu). */
function yearWords(year: TypedYear, dates: ReleaseDates): { sentence: string; choices: number[] } {
  const y = String(year.year);
  const { held, published, first } = year;
  if (held.length === published.length)
    return { sentence: `${y} is a year: releases ${releaseRun(held)}.`, choices: held };
  if (held.length)
    return {
      sentence: `${y} is a year: Ensembl published ${releaseRun(published)}; this graph holds ${releaseRun(held)}.`,
      choices: held,
    };
  const begins = dateOf(dates, first);
  if (published.every((r) => r < first))
    return {
      sentence: `${y} is a year. This graph begins at ${String(first)}${begins ? `, ${monthYear(begins)}` : ""}.`,
      choices: [],
    };
  return {
    sentence: `${y} is a year. This graph holds none of Ensembl\u2019s ${y} releases, ${releaseRun(published)}.`,
    choices: [],
  };
}

/** Under a release field that holds a year: one quiet sentence of what IDTrack's table says of it ("2012 is a year:
 *  releases 66 to 69."; "2009 is a year: Ensembl published 53 to 56; this graph holds 56."; "2007 is a year. This graph
 *  begins at 56, Sep 2009.") and, where the graph holds releases of it, a menu of them ("Choose a release ▾", each
 *  release with its month), a choice setting the field. The sentence is the field's description, said to a screen
 *  reader once as it appears. */
function YearLine({
  id,
  year,
  dates,
  onChoose,
}: {
  id: string;
  year: TypedYear;
  dates: ReleaseDates;
  onChoose: (release: number) => void;
}) {
  const { sentence, choices } = yearWords(year, dates);
  useEffect(() => {
    announce(sentence);
  }, [sentence]);
  return (
    <p className="release-year">
      <span id={id}>{sentence}</span>
      {choices.length ? (
        <>
          {" "}
          <Menu
            className="release-year__menu"
            trigger="Choose a release"
            label={`Choose a release of ${String(year.year)}`}
          >
            {(close) => (
              <ul className="release-year__list" aria-label={`The releases of ${String(year.year)}`}>
                {choices.map((r) => (
                  <li key={r}>
                    <button
                      type="button"
                      className="release-year__release"
                      onClick={() => {
                        close();
                        onChoose(r);
                      }}
                    >
                      {withDate(dates, r)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Menu>
        </>
      ) : null}
    </p>
  );
}
