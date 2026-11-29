// The quiet line under a choice of database that is another organism's name authority (lib/foreignAuthority.ts),
// written out (a reason the answers will be few, never only in a hint): whose authority it is, that IDTrack converts
// within one organism, and the link to that limitation. The same line wherever such a database is offered: a list's
// target database, the names beside each gene.
import { databaseLabel } from "../lib/databases";
import { useForeignAuthority } from "../lib/foreignAuthority";
import { organismName } from "../lib/organismNames";
import { href } from "../lib/router";
import { Link } from "./ui";

export function ForeignAuthorityNote({ organism, database }: { organism: string; database: string | null }) {
  const foreign = useForeignAuthority(organism, database);
  if (!foreign || !database) return null;
  const names = foreign.of.map(organismName);
  return (
    <p className="batch-form__foreign">
      Another organism&rsquo;s names: {databaseLabel(database)} names{" "}
      {names.map((name, i) => (
        <span key={name}>
          {i ? ", " : ""}
          <i>{name}</i>
        </span>
      ))}{" "}
      genes, and IDTrack converts within one organism: no orthology.{" "}
      <Link to={`${href("/method", { about: "limitations" })}#method-using`}>Within one organism</Link>
    </p>
  );
}
