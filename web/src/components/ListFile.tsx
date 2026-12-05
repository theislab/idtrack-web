// Upload a file of identifiers into a list's field (A list's one list, and each of the two lists joined): the file read
// by its encoding, its first line a header where it reads as one, said in words.
import { useRef, type ChangeEvent } from "react";
import { decodeFile, normalizeLines, parseTable } from "../lib/batchList";
import { groupedInteger } from "../lib/numbers";
import { Button } from "./ui";

/** Upload a file of identifiers: read by its encoding, its first line a header where it reads as one, said in words. */
export function ListFileButton({
  id,
  label = "A file of identifiers",
  buttonName,
  onNote,
  onText,
}: {
  /** The file input's id (one per list on a page). */
  id: string;
  /** The file input's accessible name. */
  label?: string;
  /** The button's accessible name where its word alone does not say which list it fills. */
  buttonName?: string;
  onNote: (note: string) => void;
  onText: (content: string) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    if (file.size > 4 * 1024 * 1024) {
      onNote(
        `${file.name} is ${groupedInteger(file.size)} bytes; a list of identifiers is far smaller. Choose a text file with one identifier per line.`,
      );
      return;
    }
    file.arrayBuffer().then(
      (buffer) => {
        const decoded = decodeFile(buffer);
        if (!decoded.ok) {
          onNote(`${file.name} ${decoded.problem}`);
          return;
        }
        const content = normalizeLines(decoded.text);
        onText(content);
        const read = parseTable(content);
        const n = read.identifiers.length;
        const garbled =
          decoded.encoding === "windows-1252" ? read.identifiers.filter((id) => /[^\x20-\x7e]/.test(id)).length : 0;
        const encoding =
          decoded.encoding === "windows-1252"
            ? garbled
              ? ` It is not UTF-8, so it was read as Windows-1252, and ${groupedInteger(garbled)} identifier${garbled === 1 ? " holds" : "s hold"} letters outside plain ASCII: if they look garbled, the file is in another encoding. Save it as UTF-8 and upload it again.`
              : " It is not UTF-8, so it was read as Windows-1252."
            : decoded.encoding === "UTF-8"
              ? ""
              : ` It was read as ${decoded.encoding}, as its first bytes say.`;
        const header = read.header ? ` Its first line was taken as the header (${read.header.join(", ")}).` : "";
        onNote(`Read ${file.name}: ${groupedInteger(n)} identifier${n === 1 ? "" : "s"}.${header}${encoding}`);
      },
      () => {
        onNote(`${file.name} could not be read.`);
      },
    );
  };
  return (
    <div className="batch-form__file">
      <input
        ref={fileInput}
        type="file"
        accept=".txt,.tsv,.csv,text/plain,text/csv,text/tab-separated-values"
        className="visually-hidden"
        id={id}
        aria-label={label}
        onChange={onFile}
        tabIndex={-1}
      />
      <Button className="batch-form__upload" aria-label={buttonName} onClick={() => fileInput.current?.click()}>
        Upload a file…
      </Button>
    </div>
  );
}
