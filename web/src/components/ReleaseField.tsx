// What a release field says of the months of Ensembl's releases (DESIGN.md, "Release dates"), the same in every field
// of the site (Convert, A list, Names): the chosen release's date as one line of the field's hint card; the date after
// each number of the field's list of releases; and, for a number typed that is no release of the graph but a year in
// which Ensembl published releases of it, those releases offered under the field, each a press that sets the field.
// Nothing is chosen or sent from a typed year by itself. Without the dates, the field is as it was.
import { useEffect, type ReactNode } from "react";
import { announce } from "../lib/announce";
import { dateOf, monthYear, typedYear, withDate } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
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
export function ReleaseOptions({ id, releases }: { id: string; releases: readonly number[] }) {
  const { dates } = useReleaseDates();
  return (
    <datalist id={id}>
      {releases.map((r) => (
        <option key={r} value={r} label={withDate(dates, r)} />
      ))}
    </datalist>
  );
}

/** Under a release field: the releases of a typed year ("Ensembl published 66, 67, 68 and 69 in 2012"), each a press
 *  that sets the field; nothing at all where the field holds no such year (the field's layout is then as it was).
 *  Said to a screen reader once as it appears. */
export function YearOffer({
  value,
  releases,
  onChoose,
}: {
  value: string;
  releases: readonly number[];
  onChoose: (release: number) => void;
}) {
  const { dates } = useReleaseDates();
  const offer = typedYear(dates, releases, value);
  const said = offer ? `Ensembl published ${listed(offer.releases)} in ${String(offer.year)}` : null;
  useEffect(() => {
    if (said) announce(said);
  }, [said]);
  if (!offer) return null;
  return (
    <p className="release-year">
      Ensembl published{" "}
      {offer.releases.map((r, i) => (
        <span key={r}>
          {i === 0 ? "" : i === offer.releases.length - 1 ? " and " : ", "}
          <button
            type="button"
            className="release-year__release"
            aria-label={`Release ${String(r)}`}
            onClick={() => {
              onChoose(r);
            }}
          >
            {r}
          </button>
        </span>
      ))}{" "}
      in {offer.year}
    </p>
  );
}

/** Numbers in words: "66, 67, 68 and 69". */
function listed(numbers: readonly number[]): string {
  const all = numbers.map(String);
  return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1] ?? ""}`;
}
