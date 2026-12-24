// More columns for a converted list: the IDs of its genes in another database, chosen in one menu, without converting the
// list again. Each column stands in every file and among the copies, and a line says of each how many genes have an ID
// there; a press shows its IDs in the table, another takes the column away again.
import { useMemo } from "react";
import type { GraphDescription } from "../../api/types";
import { databaseGroups } from "../../lib/databaseMenu";
import { databaseLabel } from "../../lib/databases";
import { genesOf } from "../../lib/list/outcome";
import { addIds, dropIds, showIds, type ListRun, type MoreIds } from "../../lib/list/run";
import { addedWords } from "../../lib/list/words";
import { groupedInteger } from "../../lib/numbers";
import { filterGroups } from "../../lib/pick";
import { useTargetDatabases } from "../form/useGraphReleases";
import { Picker } from "../v2/Picker";
import { NotRead } from "./NotRead";

export function AddIds({ run, description }: { run: ListRun; description: GraphDescription }) {
  const databases = useTargetDatabases(description, run.ask.to === null ? "" : String(run.ask.to));
  const held = new Set(["ensembl_gene", run.ask.database, ...run.more.map(({ database }) => database)]);
  const groups = databaseGroups(
    databases.filter((database) => !held.has(database)),
    {},
  );
  return (
    <Picker
      id="list-add-ids"
      label="Add a column of IDs"
      value=""
      shown="Add a column"
      field={{ label: "Find a database", placeholder: "Find a database" }}
      groups={(typed) => filterGroups(groups, typed)}
      none={() => "No database here has that name."}
      onChoose={(database) => {
        void addIds(run.organism, database);
      }}
    />
  );
}

/** The columns that were added, each a press that shows its IDs in the table, and the one on its way. */
export function AddedIds({ run }: { run: ListRun }) {
  const { organism, more, adding, shown, ask } = run;
  const own = databaseLabel(ask.database ?? "ensembl_gene");
  if (!more.length && !adding) return null;
  return (
    <div className="list-added" role="group" aria-label="IDs in the table">
      <span className="list-added__label">IDs shown</span>
      {more.length ? (
        <button
          type="button"
          className="chip"
          aria-pressed={shown === null}
          onClick={() => {
            showIds(organism, null);
          }}
        >
          <strong>{own}</strong>
        </button>
      ) : null}
      {more.map((one) => (
        <Added key={one.database} run={run} more={one} />
      ))}
      {adding ? (
        adding.error ? (
          <NotRead
            what={`The column ${databaseLabel(adding.database)}`}
            error={adding.error}
            onRetry={() => {
              void addIds(organism, adding.database);
            }}
          />
        ) : (
          <span role="status">
            {databaseLabel(adding.database)}: {groupedInteger(adding.done)} of {groupedInteger(adding.of)} genes read…
          </span>
        )
      ) : null}
    </div>
  );
}

function Added({ run, more }: { run: ListRun; more: MoreIds }) {
  const { answers, answered, chosen, organism } = run;
  const label = databaseLabel(more.database);
  const words = useMemo(
    () => {
      const genes = new Set([...answers.values()].flatMap((row) => genesOf(row, chosen).map(({ gene }) => gene)));
      return addedWords(more, genes);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the answers are added in place; `answered` counts them
    [more, answers, answered, chosen],
  );
  return (
    <span className="list-added__one">
      <button
        type="button"
        className="chip"
        aria-pressed={run.shown === more.database}
        onClick={() => {
          showIds(organism, more.database);
        }}
      >
        <strong>{label}</strong> {words}
      </button>
      <button
        type="button"
        className="chip"
        aria-label={`Remove the column ${label}`}
        onClick={() => {
          dropIds(organism, more.database);
        }}
      >
        <span aria-hidden="true">×</span>
      </button>
    </span>
  );
}
