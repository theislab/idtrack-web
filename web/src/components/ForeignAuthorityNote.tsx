// The quiet line under a choice of database that is another organism's name authority (lib/foreignAuthority.ts), written
// out, since it is a reason for few answers: whose names they are, and that they are no way to that organism. The same
// line wherever such a database is chosen: a conversion's target, the names beside each gene.
import { databaseLabel } from "../lib/databases";
import { useForeignAuthority } from "../lib/foreignAuthority";
import { commonName, organismName } from "../lib/organismNames";

const named = (organism: string) => commonName(organism) ?? organismName(organism);

export function ForeignAuthorityNote({ organism, database }: { organism: string; database: string | null }) {
  const foreign = useForeignAuthority(organism, database);
  if (!foreign || !database) return null;
  return (
    <p className="foreign-note">
      {databaseLabel(database)} names {foreign.of.map(named).join(" and ")} genes. Ensembl writes such a name on some{" "}
      {named(organism)} genes too, so an identifier may have no answer in it. IDTrack never converts between species.
    </p>
  );
}
