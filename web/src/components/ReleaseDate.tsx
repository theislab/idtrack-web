// A release number with the month Ensembl published it (DESIGN.md, "Release dates"): the number is the datum, its date
// one gesture away in a hover card on the number (`card`: pointing, focus or a press opens it, Escape closes it), or
// written after it in a sentence as quiet text (`quiet`: `67 (May 2012)`). Without a date (while the dates load, where they could
// not be read, for a release the api does not date) the number alone, in the same place and the same box: nothing
// stands in for a date, and nothing moves when one arrives.
import { HoverCard } from "./v2/HoverCard";
import { dateOf, monthYear, spanOf } from "../lib/releaseDates";
import { useOrganisms } from "../lib/organisms";
import { useReleaseDates } from "../lib/releaseDatesContext";
import "../styles/release-date.css";

export function ReleaseDate({
  release,
  variant = "card",
  className = "",
}: {
  release: number;
  /** `card`: the date in a hover card on the number; `quiet`: the date written after the number in a sentence, as
   *  secondary text in parentheses; `aside`: the same after a comma, where the line holds no parenthesis
   *  (`64, Sep 2011`). */
  variant?: "card" | "quiet" | "aside";
  className?: string;
}) {
  const { dates } = useReleaseDates();
  const date = dateOf(dates, release);
  const number = String(release);
  const classes = `release-date ${className}`.trim();
  if (date === null) return <span className={classes}>{number}</span>;
  const words = monthYear(date);
  if (variant === "quiet" || variant === "aside")
    return (
      <span className={classes}>
        {number}
        <span className="release-date__quiet">{variant === "aside" ? `, ${words}` : ` (${words})`}</span>
      </span>
    );
  return (
    <HoverCard className={classes} triggerClassName="release-date__trigger" trigger={number}>
      <span className="release-date__card">
        Ensembl published release {number} in {words}.
      </span>
    </HoverCard>
  );
}

/** The months a run of releases spans, after its numbers as quiet text: ` (Dec 2007 – Sep 2025)`; nothing where its
 *  first or last release has no date. */
export function ReleaseSpan({ releases }: { releases: readonly number[] }) {
  const { dates } = useReleaseDates();
  const span = spanOf(dates, releases);
  return span ? <span className="release-date__quiet"> ({span})</span> : null;
}

/** What a release is, in one sentence, with the month Ensembl published the last release of the graph in view as its
 *  example where the api dates it (Method's definition of the term). */
export function ReleaseDefinition() {
  const { dates } = useReleaseDates();
  const release = useOrganisms().current?.snapshot_release ?? null;
  const date = release === null ? null : dateOf(dates, release);
  return (
    <>
      A <dfn>release</dfn> is one of Ensembl&apos;s numbered publications of its genomes, genes and their ids, the
      number every graph counts in; IDTrack states the month Ensembl published each
      {date && release !== null ? (
        <>
          {" "}
          (release <span className="mono">{release}</span>: {monthYear(date)})
        </>
      ) : null}
      .
    </>
  );
}
