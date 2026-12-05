// The databases of a select, those that record names and synonyms (the graph's `synonym_databases`) first: A list's
// setting, and the target of two lists joined.
import { databaseLabel } from "../lib/databases";

/** The databases of a select: those that record names and synonyms first. */
export function DatabaseGroups({
  databases,
  synonyms,
}: {
  databases: readonly string[];
  synonyms: ReadonlySet<string>;
}) {
  const names = databases.filter((d) => synonyms.has(d));
  const rest = databases.filter((d) => !synonyms.has(d));
  const options = (list: readonly string[]) =>
    list.map((d) => (
      <option key={d} value={d}>
        {databaseLabel(d)}
      </option>
    ));
  if (!names.length) return <>{options(rest)}</>;
  return (
    <>
      <optgroup label="Databases of names and their synonyms">{options(names)}</optgroup>
      <optgroup label="Other databases">{options(rest)}</optgroup>
    </>
  );
}
