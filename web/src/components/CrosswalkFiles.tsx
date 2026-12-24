// The releases converted already (`GET /organisms/{organism}/crosswalks`), in an organism's Data and files: first the
// whole releases, a line each, because every gene ID of a release is what a reader comes for; then one row that a press
// opens, with every file of the graph's release, those between neighbouring releases among them, its size and SHA-256
// whole, the list as `SHA256SUMS` to copy, and the two commands that check a copy. Where the graph has none, or the
// server offers no download, nothing.
import type { CrosswalkFileVersion, GraphVersion } from "../api/types";
import { crosswalkView } from "../lib/crosswalkFiles";
import { docsPage } from "../lib/links";
import { byteSize, groupedInteger } from "../lib/numbers";
import { longMonthYear, dateOf } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { useCrosswalks } from "../lib/useCrosswalks";
import { ErrorPanel } from "./ErrorPanel";
import { CopyButton, Mono, OutLink, TableFrame } from "./ui";
import { Expandable } from "./v2/Expandable";

export function CrosswalkFiles({ graph }: { graph: GraphVersion }) {
  const listed = useCrosswalks(graph);
  if (listed.state === "failed")
    return <ErrorPanel error={listed.error} onRetry={listed.retry} context="The list of converted releases" />;
  return listed.state === "done" ? <Crosswalks files={listed.answer.data.files} /> : null;
}

/** The files of a graph's list. */
export function Crosswalks({ files }: { files: readonly CrosswalkFileVersion[] }) {
  const { dates } = useReleaseDates();
  const view = crosswalkView(files);
  if (!view) return null;
  return (
    <>
      {view.whole.length ? (
        <div className="whole-releases">
          <h3>Whole releases, converted</h3>
          <p>
            Every gene ID a release listed, and what became of it. IDTrack’s documentation describes{" "}
            <OutLink href={docsPage("crosswalks.html")}>the columns</OutLink>.
          </p>
          <TableFrame label="Whole releases, converted">
            <table className="table whole-releases__table">
              <thead>
                <tr>
                  <th scope="col">Release</th>
                  <th scope="col">Converted to</th>
                  <th scope="col" className="num">
                    Gene IDs
                  </th>
                  <th scope="col">Files</th>
                </tr>
              </thead>
              <tbody>
                {view.whole.map(({ from, to, rows, files: own }) => {
                  const date = dateOf(dates, from);
                  return (
                    <tr key={`${String(from)}-${String(to)}`}>
                      <th scope="row">
                        <Mono>{from}</Mono>
                        {date ? <span className="whole-releases__date"> {longMonthYear(date)}</span> : null}
                      </th>
                      <td>
                        <Mono>{to}</Mono>
                      </td>
                      <td className="num">
                        <Mono>{groupedInteger(rows)}</Mono>
                      </td>
                      <td className="whole-releases__files">
                        {own.map((file) => (
                          <a key={file.file} href={file.download} download={file.file}>
                            {FORMATS[file.format] ?? file.format}, {byteSize(file.bytes)}
                          </a>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableFrame>
        </div>
      ) : null}
      <Expandable summary="Every file, with its checksum" meta={view.meta}>
        <div className="build-panel__part crosswalk-files">
          <p>
            The files of two neighbouring releases contain the gene IDs that the later one no longer lists. Each file
            was checked against its size and SHA-256 when this data was published.
          </p>
          <TableFrame label="Every file of converted releases">
            <table className="table table--cards crosswalk-files__table">
              <thead>
                <tr>
                  <th scope="col">Releases</th>
                  <th scope="col">Format</th>
                  <th scope="col" className="num">
                    Rows
                  </th>
                  <th scope="col" className="num">
                    Size
                  </th>
                  <th scope="col">SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.file}>
                    <th scope="row">
                      <Mono>{r.pair}</Mono>
                      {r.every ? <span className="tag crosswalk-files__every">every gene ID</span> : null}
                      <a className="sub" href={r.download} download={r.file}>
                        <Mono>{r.file}</Mono>
                      </a>
                    </th>
                    <td data-label="Format">
                      <Mono>{r.format}</Mono>
                    </td>
                    <td data-label="Rows" className="num">
                      <Mono>{groupedInteger(r.rows)}</Mono>
                    </td>
                    <td data-label="Size" className="num">
                      <Mono>{byteSize(r.bytes)}</Mono>
                    </td>
                    <td data-label="SHA-256" className="crosswalk-files__sha">
                      <Mono>{r.sha256}</Mono>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
          <p>
            Check a copy: the list saved as <Mono>SHA256SUMS</Mono>{" "}
            <CopyButton text={view.sums} what="the list as SHA256SUMS" /> beside the files downloaded, the first command
            checks each of them there; the second gives one file’s SHA-256, to compare with its row.
          </p>
          <pre className="raw" aria-label="The commands that check the files">
            {view.commands}
          </pre>
          <CopyButton text={view.commands} what="the commands that check the files" />
        </div>
      </Expandable>
    </>
  );
}

/** The formats' names as people write them. */
const FORMATS: Record<string, string> = { tsv: "TSV", parquet: "Parquet" };
