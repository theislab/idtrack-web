// The ways on from an identifier of an answer, offered once, in the one menu of the verdict's actions row: convert it
// from the release it holds at, open it in Convert to choose another database, follow its gene's history, its names,
// the graph's history at that release, Ensembl's own record of a gene's history. Each says only what a link does;
// nothing asks the api by itself.
import type { ReactNode } from "react";
import { ENSEMBL_GENE, ensemblHistoryHref } from "../lib/answerLinks";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { databaseLabel } from "../lib/databases";
import { href } from "../lib/router";
import type { IdContext } from "./Identifier";
import { Link } from "./ui";

const ENSEMBL_ID = /^ENS[A-Z]*[GTP]\d{11}(\.\d+)?$/;

/** An item's quiet second line (what the item does, exactly), read with its title as one name. */
function note(children: ReactNode): ReactNode {
  return (
    <>
      {" "}
      <span className="answer__more-note">{children}</span>
    </>
  );
}

/** The ways on from an identifier of an answer, each a link (`key`, the link): convert it to the database and release
 *  asked (not for an answer itself, which would give itself), open it in Convert at its release to choose another
 *  database, follow an Ensembl gene's history from the graph's first release, its names, the graph's history there,
 *  Ensembl's id history. */
export function idWays({
  id,
  release,
  context,
  answer = false,
}: {
  id: string;
  /** The release at which the id holds where it is shown (null: not known). */
  release: number | null;
  context: IdContext;
  /** The id is an answer of this conversion. */
  answer?: boolean;
}): { key: string; node: ReactNode }[] {
  const { organism, toRelease, finalDatabase } = context;
  const gene = ENSEMBL_GENE.test(id) && /\.\d+$/.test(id);
  const ensembl = ENSEMBL_ID.test(id);
  const history = ensemblHistoryHref(organism, id);
  const asked = databaseLabel(finalDatabase ?? "ensembl_gene");
  const at = release ?? toRelease;
  const items: { key: string; node: ReactNode }[] = [];
  if (!answer)
    items.push({
      key: "convert",
      node: (
        <Link
          className="answer__more-item"
          to={convertHref(organism, { ...plainConversion(id), fromRelease: release, toRelease, finalDatabase })}
        >
          Convert it
          {note(
            <>
              {release !== null ? `from release ${release} ` : ""}to {asked} at {toRelease}
            </>,
          )}
        </Link>
      ),
    });
  items.push({
    key: "database",
    node: (
      <Link
        className="answer__more-item"
        to={convertHref(organism, { ...plainConversion(id), fromRelease: at, toRelease: at })}
      >
        Open it in Convert{note(<>at release {at}, to choose another database</>)}
      </Link>
    ),
  });
  const first = context.firstRelease ?? null;
  if (gene && first !== null && first < at)
    items.push({
      key: "follow",
      node: (
        <Link
          className="answer__more-item"
          to={convertHref(organism, {
            ...plainConversion(id.replace(/\.\d+$/, "")),
            fromRelease: first,
            toRelease: at,
          })}
        >
          Follow it from release {first}
          {note(<>its gene&apos;s history to release {at}</>)}
        </Link>
      ),
    });
  if (gene)
    items.push(
      {
        key: "names",
        node: (
          <Link className="answer__more-item" to={href("/names", { organism, gene: id, release: at })}>
            Its names{note(<>at release {at}</>)}
          </Link>
        ),
      },
      {
        key: "history",
        node: (
          <Link
            className="answer__more-item"
            to={`${href(`/organisms/${organism}`, { tab: "history", id: id.replace(/\.\d+$/, ""), release: at })}#history`}
          >
            In the graph&apos;s history{note(<>at release {at}</>)}
          </Link>
        ),
      },
    );
  else if (!ensembl)
    items.push({
      key: "named",
      node: (
        <Link className="answer__more-item" to={href("/names", { organism, name: id })}>
          The genes this name names{note(<>by release</>)}
        </Link>
      ),
    });
  if (history)
    items.push({
      key: "ensembl",
      node: (
        <a className="answer__more-item" href={history} target="_blank" rel="noreferrer">
          <span>
            Ensembl&apos;s id history<span aria-hidden="true"> ↗</span>
          </span>
          {note(<>of the gene, on Ensembl&apos;s site, in a new tab</>)}
        </a>
      ),
    });
  return items;
}
