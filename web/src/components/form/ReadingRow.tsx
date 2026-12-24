// The row under every form of Convert (web/DESIGN.md, "One of each control"): how the identifier is read and what comes
// back, as one sentence whose words are its choices: "Written at [not known] · convert to [release 116] as [Ensembl gene
// ID]". A quiet line under it says how an identifier is read where the choice leaves it open. What few conversions need
// (the source database, the inferred links) folds under *More settings*, whose line says what of it is not the default.
import { useId, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import { moreWords } from "../../lib/settingWords";
import { lastRelease, readingWords, releaseWords, type GraphReleases } from "../../lib/writtenAt";
import { ForeignAuthorityNote } from "../ForeignAuthorityNote";
import { Switch } from "./fields";
import { useFold } from "../v2/fold";
import { InfoPanel } from "../v2/InfoPanel";
import { DatabasePicker } from "./DatabasePicker";
import { ChoiceWaiting, OneRelease, WrittenAt } from "./ReleasePicker";
import { useTargetDatabases } from "./useGraphReleases";

/** A sentence of choices: its parts wrap whole, a dot between two of them. */
export function Sentence({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sentence" role="group" aria-label={label}>
      {children}
    </div>
  );
}

export function Dot() {
  return (
    <span className="sentence__dot" aria-hidden="true">
      ·
    </span>
  );
}

/** "convert to [release 116] as [Ensembl gene ID]": the target of every conversion. */
export function ConvertTo({
  description,
  graph,
  to,
  database,
  onTo,
  onDatabase,
  word = "convert to",
}: {
  description: GraphDescription;
  graph: GraphReleases;
  to: string;
  database: string;
  onTo: (value: string) => void;
  onDatabase: (value: string) => void;
  /** The words before the release ("Convert to" where the sentence begins with them). */
  word?: string;
}) {
  const id = useId();
  const databases = useTargetDatabases(description, to);
  return (
    <>
      <OneRelease
        graph={graph}
        value={to}
        onChange={onTo}
        word={word}
        label="Convert to"
        empty={lastRelease(graph)}
        none={releaseWords(String(graph.last), graph)}
        listed
      />
      <span className="sentence__part">
        <span className="sentence__word">as</span>
        <DatabasePicker
          id={id}
          label="What you get back"
          value={database}
          onChange={onDatabase}
          databases={databases}
          defaultTo="ensembl_gene"
          aside={database && !databases.includes(database) ? "none at this release" : null}
        />
        <InfoPanel about="target-database" name="What you get back" under={id} />
      </span>
    </>
  );
}

/** The same, while the organism is on its way. */
export function ConvertToWaiting({ word = "convert to" }: { word?: string }) {
  return (
    <>
      <ChoiceWaiting word={word} shown="the last release" />
      <ChoiceWaiting word="as" shown="Ensembl gene ID" />
    </>
  );
}

export interface Reading {
  /** Where the identifiers were written: a release, a range (`74-75`), `infer`, or empty (not known). */
  written: string;
  to: string;
  database: string;
}

export function ReadingRow({
  description,
  graph,
  reading,
  onChange,
  many = false,
  onFind,
}: {
  description: GraphDescription;
  graph: GraphReleases;
  reading: Reading;
  onChange: (name: keyof Reading, value: string) => void;
  /** A list, not one identifier. */
  many?: boolean;
  /** Date the list from its identifiers (a list's form). */
  onFind?: () => void;
}) {
  const words = readingWords(reading.written, reading.to, graph, many);
  return (
    <div className="reading-row">
      <Sentence label="How it is read and what comes back">
        <WrittenAt
          graph={graph}
          value={reading.written}
          many={many}
          onChange={(value) => {
            onChange("written", value);
          }}
          {...(onFind ? { onFind } : {})}
        />
        <Dot />
        <ConvertTo
          description={description}
          graph={graph}
          to={reading.to}
          database={reading.database}
          onTo={(value) => {
            onChange("to", value);
          }}
          onDatabase={(value) => {
            onChange("database", value);
          }}
        />
      </Sentence>
      {words ? <p className="reading-row__words">{words}</p> : null}
      <ForeignAuthorityNote organism={description.organism} database={reading.database || null} />
    </div>
  );
}

export function MoreSettings({
  databases,
  source,
  inference,
  onSource,
  onInference,
  flat = false,
}: {
  /** The databases an identifier can come from. */
  databases: readonly string[];
  source: string;
  inference: boolean;
  onSource: (value: string) => void;
  onInference: (value: boolean) => void;
  /** The form was opened by a press: its settings stand open (nothing that a press opened folds again). */
  flat?: boolean;
}) {
  const id = useId();
  const words = moreWords(source, inference);
  const fold = useFold(
    <>
      More settings
      {words.length ? <span className="more-settings__words">{words.join(" · ")}</span> : null}
    </>,
  );
  const fields = (
    <span className="more-settings__fields" role="group" aria-label="More settings">
      <span className="sentence__part">
        <span className="sentence__word" id={`${id}-source-label`}>
          Source database
        </span>
        <DatabasePicker
          id={`${id}-source`}
          label="Source database"
          labelledBy={`${id}-source-label`}
          value={source}
          onChange={onSource}
          databases={databases}
          empty={{ value: "", label: "Any database", detail: "looks in all of them" }}
        />
        <InfoPanel about="source-database" name="Source database" under={`${id}-source`} />
      </span>
      <InferredLinks on={inference} onChange={onInference} />
    </span>
  );
  if (flat) return <div className="more-settings">{fields}</div>;
  return (
    <div className="more-settings">
      {fold.toggle}
      {fold.rest(fields)}
    </div>
  );
}

/** The one switch of IDTrack's inferences, under one name wherever they are allowed or not. */
export function InferredLinks({ on, onChange }: { on: boolean; onChange: (value: boolean) => void }) {
  return <Switch checked={on} onChange={onChange} label="Inferred links" info="inferred-links" />;
}
