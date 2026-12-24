// The graph file to download, where the server publishes the graph files (`download` of `/version`,
// `IDTRACK_WEB_GRAPHS_URL`): one row of an organism's Data and files that a press opens: the file under the name IDTrack gives it,
// its size and SHA-256 (the bytes the server verified at start), the link, and the two commands that check a copy.
// Where the server offers no download, nothing.
import type { GraphVersion } from "../api/types";
import { byteSize, groupedInteger } from "../lib/numbers";
import { CopyButton, Mono } from "./ui";
import { Expandable } from "./v2/Expandable";

export function GraphDownload({ file }: { file: GraphVersion }) {
  if (!file.download) return null;
  const name = decodeURIComponent(new URL(file.download, "https://x/").pathname.split("/").pop() ?? "");
  const commands = `sha256sum ${name}\nidtrack verify ${name}`;
  return (
    <Expandable summary="Download the graph file" meta={byteSize(file.file.size)}>
      <div className="build-panel__part">
        <p>
          <a href={file.download} download={name}>
            <Mono>{name}</Mono>
          </a>
          , <Mono>{groupedInteger(file.file.size)}</Mono> bytes, SHA-256 <Mono>{file.file.sha256}</Mono>: the file this
          server verified at start.
        </p>
        <p>
          Check a copy: its SHA-256 is the one above, and IDTrack reads it, checks its record and recomputes its content
          digest.
        </p>
        <pre className="raw" aria-label="The commands that check the file">
          {commands}
        </pre>
        <CopyButton text={commands} what="the commands that check the file" />
      </div>
    </Expandable>
  );
}
