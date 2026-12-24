// The genes of an answer in every other database a conversion can end in, at the answer's own release: an index in
// columns, each database over its IDs, a press copies one. A database leads to its own conversion, which lists them all.
// A tie of a few genes has a column for each, so that every ID says whose it is. Asked when the section nears the
// window, since it is as many conversions as there are databases.
import { api } from "../../api/client";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { AUTHORITIES } from "../../lib/answer/forms";
import { joined } from "../../lib/answer/said";
import { symbolOf } from "../../lib/answer/words";
import { convertHref, type ConvertParameters } from "../../lib/convertParameters";
import { byUse } from "../../lib/databaseMenu";
import { databaseLabel, sortDatabases } from "../../lib/databases";
import { withoutId } from "../../lib/noTarget";
import { groupedInteger } from "../../lib/numbers";
import { stableId } from "../../lib/path/steps";
import { useNear } from "../../lib/useNear";
import { useRequest } from "../../lib/useRequest";
import { Button, Link, Mono, OutLink, TableFrame } from "../ui";
import { Expandable } from "../v2/Expandable";
import { InfoPanel } from "../v2/InfoPanel";
import { CopyMark } from "./CopyMark";
import { Section } from "./Section";

/** The IDs of one database shown; its conversion holds them all. */
const IDS_SHOWN = 2;
/** The characters of an ID that a column of the index holds at its narrowest, with the press that copies it. */
const ID_FITS = 18;
/** The genes of a tie that have a column each. */
const GENES_BESIDE = 4;

function Ids({ ids, all }: { ids: readonly string[]; all: string }) {
  const shown = ids.length <= IDS_SHOWN + 1 ? ids : ids.slice(0, IDS_SHOWN);
  return (
    <>
      {shown.map((id) => (
        <span key={id} className="databases__id">
          <span className="mono">{id}</span>
          <CopyMark text={id} />
        </span>
      ))}
      {ids.length > shown.length ? <Link to={all}>all {groupedInteger(ids.length)}</Link> : null}
    </>
  );
}

interface Held {
  database: string;
  /** The IDs of each gene of the answer. */
  of: Map<string, string[]>;
}

/** The genes' numbers at the organism's name authority ("HGNC:11998"), which the api gives beside the answer: no
 *  conversion ends in them, so their head leads to the authority's record of the gene. */
function authorityOf({ authority_ids: ids, answer_genes: genes }: ConversionResult): (Held & { page: string }) | null {
  const [first] = Object.values(ids);
  if (!first) return null;
  const page = AUTHORITIES[first.database]?.(first.id.replace(/^.*:/, ""));
  return page
    ? { database: first.database, of: new Map(genes.map((gene) => [gene, ids[gene] ? [ids[gene].id] : []])), page }
    : null;
}

/** The databases in their order, the authority's numbers after its symbols. */
function withAuthority(rows: readonly Held[], authority: Held | null): Held[] {
  if (!authority) return [...rows];
  const after = rows.findIndex((row) => databaseLabel(row.database).startsWith(authority.database)) + 1;
  return [...rows.slice(0, after), authority, ...rows.slice(after)];
}

function Databases({
  result,
  description,
  parameters,
}: {
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
}) {
  const organism = description.organism;
  // Each database reads the identifier as the answer did.
  const asked = {
    identifier: result.query_id,
    from_release: parameters.fromRelease,
    to_release: result.to_release,
    from_database: parameters.fromDatabase,
    inference: parameters.inference,
  };
  // The answer has come and its line is being drawn: the masthead's light would say that one still waits for it.
  const answer = useRequest(
    `each-database:${organism}:${JSON.stringify(asked)}`,
    (signal, fresh) => api.eachDatabase(organism, asked, { signal, fresh }),
    { aside: true },
  );
  if (answer.state === "failed")
    return (
      <p>
        The other databases could not be asked just now. <Button onClick={answer.retry}>Ask again</Button>
      </p>
    );
  if (answer.state !== "done")
    return (
      <div className="databases databases--waiting" aria-busy="true">
        <p className="databases__wait">Asking each database…</p>
      </div>
    );
  // The answer's own database stands in the plate.
  const own = withoutId(result) ? null : (parameters.finalDatabase ?? "ensembl_gene");
  const held = new Map<string, Held>();
  const none: string[] = [];
  const failed: string[] = [];
  for (const { database, result: r } of answer.answer.data.conversions) {
    if (database === own) continue;
    if (r.status === "error") {
      failed.push(database);
      continue;
    }
    const of = new Map<string, string[]>();
    if (!withoutId(r))
      for (const { best, gene, target } of r.candidates) {
        if (!best) continue;
        const ids = of.get(gene) ?? [];
        if (!ids.includes(target)) of.set(gene, [...ids, target]);
      }
    if (of.size) held.set(database, { database, of });
    else none.push(database);
  }
  const authority = authorityOf(result);
  const rows = withAuthority(
    byUse(sortDatabases([...held.keys()])).flatMap((database) => held.get(database) ?? []),
    authority,
  );
  const to = (database: string) =>
    convertHref(organism, {
      ...parameters,
      toRelease: result.to_release,
      finalDatabase: database === "ensembl_gene" ? null : database,
    });
  const genes = result.answer_genes;
  const head = (database: string) =>
    authority?.database === database ? (
      <OutLink href={authority.page}>{database} ID</OutLink>
    ) : (
      <Link to={to(database)}>{databaseLabel(database)}</Link>
    );
  return (
    <>
      {genes.length > 1 && genes.length <= GENES_BESIDE ? (
        <TableFrame label="The genes in other databases">
          <table className="databases-table">
            <thead>
              <tr>
                <td />
                {genes.map((gene) => (
                  <th key={gene} scope="col">
                    <Mono>{symbolOf(result, gene) ?? stableId(gene)}</Mono>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ database, of }) => (
                <tr key={database}>
                  <th scope="row">{head(database)}</th>
                  {genes.map((gene) => (
                    <td key={gene}>
                      <Ids ids={of.get(gene) ?? []} all={to(database)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
      ) : (
        <dl className="databases">
          {rows.map(({ database, of }) => {
            const ids = [...new Set(genes.flatMap((gene) => of.get(gene) ?? []))];
            return (
              <div key={database} className={ids.some((id) => id.length > ID_FITS) ? "databases__long" : undefined}>
                <dt>{head(database)}</dt>
                <dd>
                  <Ids ids={ids} all={to(database)} />
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {failed.length ? (
        <p>
          {joined(sortDatabases(failed).map(databaseLabel))} could not be asked just now.{" "}
          <Button onClick={answer.retry}>Ask again</Button>
        </p>
      ) : null}
      {none.length ? (
        <Expandable
          summary={`No ID in ${groupedInteger(none.length)} ${none.length === 1 ? "database" : "databases"}`}
          className="databases__none"
        >
          <p>{sortDatabases(none).map(databaseLabel).join(", ")}</p>
        </Expandable>
      ) : null}
    </>
  );
}

export function OtherDatabases(props: {
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
}) {
  const { near, ref } = useNear("databases");
  return (
    <Section
      ref={ref}
      id="databases"
      title="In other databases"
      info={<InfoPanel about="in-other-databases" name="In other databases" />}
    >
      {near ? <Databases {...props} /> : <div className="databases databases--waiting" />}
    </Section>
  );
}
