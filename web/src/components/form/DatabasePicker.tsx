// The choice of a database (web/DESIGN.md, "One of each control"), the same wherever one is chosen: the most used first,
// each with what an identifier of it is (lib/databaseMenu.ts), a field over the list that finds the others.
import type { ReactNode } from "react";
import { databaseGroups } from "../../lib/databaseMenu";
import { databaseLabel } from "../../lib/databases";
import { filterGroups, type PickOption } from "../../lib/pick";
import { Picker } from "../v2/Picker";

export function DatabasePicker({
  id,
  label,
  labelledBy,
  value,
  onChange,
  databases,
  empty,
  defaultTo,
  aside,
}: {
  id: string;
  label: string;
  labelledBy?: string;
  value: string;
  onChange: (value: string) => void;
  databases: readonly string[];
  /** The choice of none ("Any database"); a target has a default database instead (`defaultTo`), whose value is the
   *  empty one. */
  empty?: PickOption;
  defaultTo?: string;
  /** What the button says after the name (a database the release asked does not have). */
  aside?: ReactNode;
}) {
  const all = databaseGroups(databases, { ...(empty ? { empty } : {}), ...(defaultTo ? { defaultTo } : {}) });
  return (
    <Picker
      id={id}
      label={label}
      labelledBy={labelledBy}
      value={value === defaultTo ? "" : value}
      shown={
        <>
          {value ? databaseLabel(value) : defaultTo ? databaseLabel(defaultTo) : empty?.label}
          {aside ? <span className="picker__aside">{aside}</span> : null}
        </>
      }
      field={{ label: "Find a database", placeholder: "Find a database" }}
      groups={(typed) => filterGroups(all, typed)}
      none={() => "No database here has that name."}
      onChoose={onChange}
    />
  );
}
