// A release number with the month Ensembl published it (DESIGN.md, "Release dates"): the number is the datum, its date
// one gesture away in a hover card on the number (`card`: pointing, focus or a press opens it, Escape closes it), or
// written after it as quiet text (`quiet`: `67 · May 2012`). Without a date (while the dates load, where they could
// not be read, for a release the api does not date) the number alone, in the same place and the same box: nothing
// stands in for a date, and nothing moves when one arrives.
import { HoverCard } from "./v2/HoverCard";
import { dateOf, monthYear } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import "../styles/release-date.css";

export function ReleaseDate({
  release,
  variant = "card",
  className = "",
}: {
  release: number;
  /** `card`: the date in a hover card on the number; `quiet`: the date written after the number, as secondary text. */
  variant?: "card" | "quiet";
  className?: string;
}) {
  const { dates } = useReleaseDates();
  const date = dateOf(dates, release);
  const number = String(release);
  const classes = `release-date ${className}`.trim();
  if (date === null) return <span className={classes}>{number}</span>;
  const words = monthYear(date);
  if (variant === "quiet")
    return (
      <span className={classes}>
        {number}
        <span className="release-date__quiet"> · {words}</span>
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
