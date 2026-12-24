// The one field of the page of lists: names typed or pasted, a file opened from its button or dropped on the plate. A
// file, or a paste too long to be edited in a field, stands as a card with its name, its sheets and the way to take it
// away. Each line of the field is a row of the plate, so it is as tall as its lines while these are rows, and the page
// scrolls; a longer list has the height of its silhouette.
import { useRef, type ClipboardEvent, type CSSProperties, type Ref } from "react";
import { encodingWords, type OpenedFile } from "../../lib/list/file";
import { CARD_FROM, NO_LIST, sourceOfFile, type ListSource } from "../../lib/list/source";
import { byteSize } from "../../lib/numbers";
import { Button, Select } from "../ui";

export function ListField({
  id,
  name,
  source,
  onSource,
  problem,
  first,
  placeholder,
  wrap,
  height,
  describedBy,
  ref,
}: {
  id: string;
  /** The same as that of the field that stood here before the page's code came (ListFormWaiting.tsx). */
  name: string;
  source: ListSource;
  onSource: (source: ListSource) => void;
  problem: string | null;
  /** The first names read, by which a card's list is known. */
  first: readonly string[];
  placeholder: string;
  /** Its names stand on one line, which is shown in several. */
  wrap: boolean;
  /** The height of the plate's rows, px. */
  height: number;
  describedBy: string;
  ref: Ref<HTMLTextAreaElement>;
}) {
  const field = useRef<HTMLDivElement>(null);
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData("text/plain");
    if (text.length <= CARD_FROM) return;
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    event.preventDefault();
    onSource({ ...NO_LIST, text: value.slice(0, selectionStart) + text + value.slice(selectionEnd), card: true });
  };
  const { file } = source;
  return (
    <div className="list-field" ref={field}>
      {source.card ? (
        <div className="list-card">
          <p className="list-card__name">{source.name ?? "Pasted text"}</p>
          <p className="list-card__first">
            {byteSize(file ? file.size : new Blob([source.text]).size)}
            {first.length ? (
              <>
                {" · "}
                <bdi className="mono">{first.join(", ")}</bdi> …
              </>
            ) : null}
          </p>
          {file && file.sheets.length > 1 ? (
            <label className="list-card__sheet">
              Sheet {file.sheet + 1} of {file.sheets.length}{" "}
              <Select
                value={String(file.sheet)}
                onChange={(event) => {
                  onSource(sourceOfFile({ ...file, sheet: Number(event.target.value) }));
                }}
              >
                {file.sheets.map((sheet, i) => (
                  <option key={sheet.name} value={i}>
                    {sheet.name}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          {file ? <Encoding file={file} first={first} /> : null}
          <Button
            onClick={() => {
              onSource(NO_LIST);
              window.requestAnimationFrame(() => field.current?.querySelector("textarea")?.focus());
            }}
          >
            Remove
          </Button>
        </div>
      ) : (
        <textarea
          id={id}
          name={name}
          ref={ref}
          className="input input--mono list-field__text"
          style={{ "--list-field": `${String(height)}px` } as CSSProperties}
          value={source.text}
          wrap={wrap ? "soft" : "off"}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-describedby={describedBy}
          aria-invalid={problem !== null}
          aria-required="true"
          placeholder={placeholder}
          onPaste={onPaste}
          onChange={(event) => {
            const text = event.target.value;
            onSource({ ...source, text, name: null, card: text.length > CARD_FROM });
          }}
        />
      )}
    </div>
  );
}

function Encoding({ file, first }: { file: OpenedFile; first: readonly string[] }) {
  const words = encodingWords(file.encoding, first);
  return words ? <p className="list-card__note">{words}</p> : null;
}
