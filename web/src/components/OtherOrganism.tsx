// An identifier the graph does not hold that is an Ensembl ID of another organism: what it is, and the way on. Where
// the server holds that organism's graph the way is a link there; where it does not, what this site converts.
import idtrack from "../generated/idtrack.json" with { type: "json" };
import { convertHref, plainConversion } from "../lib/convertParameters";
import { organismName, commonName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { convertsWords, idKind, spoken, type OtherOrganismId } from "../lib/otherOrganism";
import { Link } from "./ui";

/** What this site converts, and that the Python package converts the organism too, where it does. */
export function NotConverted({ organism, held }: { organism: string; held: readonly string[] }) {
  return (
    <>
      {convertsWords(held)}
      {held.length && idtrack.organisms.some((o) => o.organism === organism) ? (
        <>
          {" "}
          The <Link to="/docs#python">Python package</Link> converts {spoken(organism)}.
        </>
      ) : null}
    </>
  );
}

export function OtherOrganism({
  id,
  identifier,
  className,
}: {
  id: OtherOrganismId;
  identifier: string;
  className: string;
}) {
  const held = useOrganisms().organisms.map((o) => o.organism);
  return (
    <p className={className}>
      This is a {idKind(id.organism, id.feature)}.
      {held.includes(id.organism) ? (
        <>
          {" "}
          <Link to={convertHref(id.organism, plainConversion(identifier))}>
            Convert it in {commonName(id.organism) ?? organismName(id.organism)} data →
          </Link>
        </>
      ) : (
        <>
          {" "}
          <NotConverted organism={id.organism} held={held} />
        </>
      )}
    </p>
  );
}
