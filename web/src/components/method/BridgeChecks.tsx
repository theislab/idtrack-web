// Stage c's check on a real answer: every bridge the search considered (`path.bridges`), allowed or refused by its
// rules, with where the two genes lie relative to each other (a place relation) and, for each id they shared, the rule
// that allowed or refused it, by their codes in words; their meanings (the api's vocabulary) are the terms of the
// panel. The bridges the answer's best path takes stand first, each marked with the id it passes through, so the list
// confirms what the drawing draws; then the others in the api's order: the first few, by a stated cut, and every one in
// the answer itself, one link away (nothing opens further here).
import type { ConversionResult } from "../../api/types";
import { pathBridges } from "../../lib/method/stageFigure";
import { spaced } from "../../lib/vocabulary";
import { Link, Mono } from "../ui";

const SHOWN = 5;

type Bridge = NonNullable<ConversionResult["path"]>["bridges"][number];

function Check({ b, through }: { b: Bridge; through: string | null }) {
  return (
    <li className={b.taken ? "bridge-checks__taken" : "bridge-checks__refused"}>
      <p className="bridge-checks__pair">
        <Mono>{b.source}</Mono> <span aria-hidden="true">→</span>
        <span className="visually-hidden"> to </span> <Mono>{b.target}</Mono>{" "}
        <strong className="bridge-checks__verdict">{b.taken ? "allowed" : "refused"}</strong>
        {through !== null ? (
          <span className="bridge-checks__on">
            {" "}
            · on the answer&apos;s path, through <Mono>{through}</Mono>
          </span>
        ) : null}
      </p>
      <p className="bridge-checks__places">
        places: <span className="mono">{spaced(b.places)}</span>
        {b.through.map(([id, rule]) => (
          <span key={`${id}-${rule}`}>
            {" "}
            · through <Mono>{id}</Mono>, rule <span className="mono">{spaced(rule)}</span>
          </span>
        ))}
      </p>
    </li>
  );
}

export function BridgeChecks({ result, href }: { result: ConversionResult; href: string | null }) {
  const bridges = result.path?.bridges ?? [];
  if (!bridges.length) return null;
  const key = (b: Bridge) => `${b.source}>${b.target}`;
  // The bridges of the best path, by the two genes each joins, with the id it passes through.
  const onPath = new Map(pathBridges(result).map((p) => [`${p.source}>${p.target}`, p.through]));
  const ordered = [...bridges.filter((b) => onPath.has(key(b))), ...bridges.filter((b) => !onPath.has(key(b)))];
  const shown = ordered.slice(0, SHOWN);
  return (
    <div className="bridge-checks">
      <h3 className="label">
        {shown.length < bridges.length
          ? `The first ${String(shown.length)} of the ${String(bridges.length)} bridges the search considered`
          : `The bridges the search considered (${String(bridges.length)})`}
      </h3>
      <ul>
        {shown.map((b) => (
          <Check key={key(b)} b={b} through={onPath.get(key(b)) ?? null} />
        ))}
      </ul>
      <p className="small muted">
        Allowed or refused by the rules of the ids the two genes shared; the place relations and the rules are defined
        in this act&apos;s terms.
        {shown.length < bridges.length && href ? (
          <>
            {" "}
            Every one: <Link to={href}>open this answer</Link>.
          </>
        ) : null}
      </p>
    </div>
  );
}
