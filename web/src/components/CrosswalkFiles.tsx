// The crosswalk files of the release made from this graph (`crosswalks` of `/version`): one row of the Build tab under
// the graph's download that a press opens, its end the number of files and their size. Open: what a crosswalk is for,
// in IDTrack's first sentence of its page (quoted, generated: `crosswalks` of `src/generated/idtrack_docs.json`), the
// files as a table (the pair of releases, "every gene id" where the file holds every one, the format, rows, size and
// SHA-256 whole, each name a link to the file), the list as `SHA256SUMS` to copy, and the two commands that check a
// copy. Where the graph has none, or the server offers no download, nothing.
import type { GraphVersion } from "../api/types";
import docs from "../generated/idtrack_docs.json";
import { crosswalkView } from "../lib/crosswalkFiles";
import { docsPage } from "../lib/links";
import { byteSize, groupedInteger } from "../lib/numbers";
import { CopyButton, Mono, TableFrame } from "./ui";
import { Expandable } from "./v2/Expandable";

export function CrosswalkFiles({ graph }: { graph: GraphVersion }) {
  const view = crosswalkView(graph.crosswalks);
  if (!view) return null;
  return (
    <Expandable summary="Crosswalk files" meta={view.meta}>
      <div className="build-panel__part crosswalk-files">
        <p>
          <q>{docs.crosswalks.text}</q> (IDTrack,{" "}
          <a href={docsPage("crosswalks.html")}>
            {docs.crosswalks.title}
            <span aria-hidden="true"> ↗</span>
          </a>
          ). The release&apos;s crosswalks of this graph, as IDTrack&apos;s manifest of them lists them, each file
          checked against its size and SHA-256 when the graph was published:
        </p>
        <TableFrame label="The crosswalk files of this graph">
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
                    {r.every ? <span className="tag crosswalk-files__every">every gene id</span> : null}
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
                    <Mono title={`${groupedInteger(r.bytes)} bytes`}>{byteSize(r.bytes)}</Mono>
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
          checks each of them there; the second gives one file&apos;s SHA-256, to compare with its row.
        </p>
        <pre className="raw" aria-label="The commands that check the crosswalk files">
          {view.commands}
        </pre>
        <CopyButton text={view.commands} what="the commands that check the crosswalk files" />
      </div>
    </Expandable>
  );
}
