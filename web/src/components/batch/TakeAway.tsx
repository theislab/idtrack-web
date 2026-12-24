// What a list's result gives away: a column to paste beside the person's own table, a lookup for R or Python, an address
// that holds the list, and a file with its record. Each holds the genes chosen in the ties. How to cite it stands under
// the plate (components/Signature.tsx).
import { api } from "../../api/client";
import type { GraphDescription } from "../../api/types";
import { wholeReleasesWords } from "../../lib/crosswalkFiles";
import { settingOfRun } from "../../lib/list/ask";
import {
  answersJson,
  answersText,
  columnText,
  fileName,
  lookupText,
  sheetsOf,
  type Takeaway,
} from "../../lib/list/export";
import { geneSetGmt, geneSetOf, geneSetWords, setName } from "../../lib/list/geneSet";
import { isTable, ownExtension, ownText } from "../../lib/list/ownTable";
import type { ListRun } from "../../lib/list/run";
import { packList } from "../../lib/list/share";
import { writeWorkbook } from "../../lib/list/workbookWrite";
import { databaseLabel } from "../../lib/databases";
import { groupedInteger } from "../../lib/numbers";
import { useOrganisms } from "../../lib/organisms";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { href } from "../../lib/router";
import { saveBlob, saveText } from "../../lib/save";
import { useCrosswalks } from "../../lib/useCrosswalks";
import { Link } from "../ui";
import { AddIds } from "./AddIds";
import { InfoPanel } from "../v2/InfoPanel";
import { Menu } from "../v2/Menu";
import { CopyChoice, MenuChoice } from "../v2/MenuChoice";
import { AddressChoice } from "./AddressChoice";

const TYPES: Partial<Record<string, string>> = {
  tsv: "text/tab-separated-values",
  csv: "text/csv",
  json: "application/json",
};

export function TakeAway({ run, description }: { run: ListRun; description: GraphDescription }) {
  const { dates } = useReleaseDates();
  const partly = run.state !== "done";
  const soFar = `${groupedInteger(run.answered)} of ${groupedInteger(run.different)}`;
  /** Everything a file says of itself; the version of IDTrack is asked once, on the press. */
  const taken = async (): Promise<Takeaway> => ({
    run,
    description,
    version: await api.version().then(
      (answer) => answer.data,
      () => null,
    ),
    dates,
    site: window.location.origin,
  });
  const save = (name: string, write: (what: Takeaway) => Promise<Blob> | string, close: () => void) => {
    void taken().then(async (what) => {
      const made = await write(what);
      if (typeof made === "string") saveText(made, name, TYPES[name.slice(name.lastIndexOf(".") + 1)] ?? "text/plain");
      else saveBlob(made, name);
      close();
    });
  };
  const own = isTable(run) ? "Your table" : "Your list";
  const text = ownExtension(run);
  return (
    <>
      <Menu trigger="Copy" className="list-menu">
        {(close) => (
          <>
            {partly ? null : <Columns run={run} close={close} />}
            <CopyChoice close={close} label="For R" note="a named vector" text={() => lookupText(run, "r")} />
            <CopyChoice close={close} label="For Python" note="a dict" text={() => lookupText(run, "python")} />
            <AddressChoice
              of="one"
              path="/batch"
              organism={run.organism}
              pack={() => {
                const { organism, list, chosen } = run;
                const { name, identifiers } = list;
                return packList({ organism, name, identifiers, setting: settingOfRun(run), chosen });
              }}
              close={close}
            />
            {partly ? (
              <p className="list-menu__note">
                The columns to paste beside your table come once all are answered: {soFar} so far.
              </p>
            ) : null}
          </>
        )}
      </Menu>
      <Menu trigger="Download" className="list-menu">
        {(close) => (
          <>
            <MenuChoice
              label={`${own}, Excel`}
              note="every answer on a second sheet"
              onPress={() => {
                save(fileName(run, "xlsx"), (what) => writeWorkbook(sheetsOf(what)), close);
              }}
            />
            <MenuChoice
              label={`${own}, ${text.toUpperCase()}`}
              note="for programs"
              onPress={() => {
                save(fileName(run, text), () => ownText(run), close);
              }}
            />
            <MenuChoice
              label="Every answer, TSV"
              note="with version and settings at the top"
              onPress={() => {
                save(fileName(run, "tsv", "answers"), answersText, close);
              }}
            />
            <MenuChoice
              label="Every answer, JSON"
              note="for programs"
              onPress={() => {
                save(fileName(run, "json", "answers"), answersJson, close);
              }}
            />
            {partly ? null : (
              <MenuChoice
                label="Gene set, GMT"
                note={`each gene once, as ${setName(run)}`}
                onPress={() => {
                  save(fileName(run, "gmt"), () => geneSetGmt(run), close);
                }}
              />
            )}
            {partly ? (
              <p className="list-menu__note">Contains the answers so far, {soFar}, and has “partial” in its name.</p>
            ) : null}
            <WholeReleases organism={run.organism} />
          </>
        )}
      </Menu>
      {partly ? null : <AddIds run={run} description={description} />}
      <InfoPanel about="files" name="Copies and files" />
    </>
  );
}

/** The columns to paste beside the person's own table. An empty line of one says that there is no gene, so they are
 *  offered once every line is answered. */
function Columns({ run, close }: { run: ListRun; close: () => void }) {
  const set = geneSetOf(run);
  const versioned = [...run.answers.values()].some((row) =>
    row.best.some((g) => g.ids.some((id) => /^ENS.*\.\d+$/.test(id))),
  );
  return (
    <>
      <CopyChoice
        close={close}
        label="Gene names"
        note="one a line, in your order"
        text={() => columnText(run, "names")}
      />
      <CopyChoice close={close} label="IDs" note="one a line, in your order" text={() => columnText(run, "ids")} />
      {versioned ? (
        <CopyChoice close={close} label="IDs without versions" text={() => columnText(run, "plain_ids")} />
      ) : null}
      {run.more.map((more) => (
        <CopyChoice
          key={more.database}
          close={close}
          label={databaseLabel(more.database)}
          text={() => columnText(run, more)}
        />
      ))}
      <CopyChoice close={close} label="Names and IDs" note="two columns" text={() => columnText(run, "both")} />
      {set.genes.length ? (
        <CopyChoice close={close} label="Gene set" note={geneSetWords(set)} text={() => set.genes.join("\n")} />
      ) : null}
    </>
  );
}

/** Where the site gives every gene ID of a release already converted, a list of all of them need not be sent. Most files
 *  of a graph hold only the IDs that ended between two releases, so those that hold all are counted. */
function WholeReleases({ organism }: { organism: string }) {
  const graph = useOrganisms().version?.graphs.find((one) => one.organism === organism);
  const listed = useCrosswalks(graph);
  const words = listed.state === "done" ? wholeReleasesWords(listed.answer.data.files) : null;
  return words ? (
    <p className="list-menu__note">
      {words}, in files <Link to={`${href(`/organisms/${organism}`)}#files`}>on the page of the data</Link>.
    </p>
  ) : null;
}
