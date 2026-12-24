// A file for a list's field (A list, and each of several): chosen from the button or dropped (lib/list/useFileDrop.ts), opened by
// what its bytes are (lib/list/open.ts), and given to the page as text; or refused in one sentence, which leaves the
// list that stands there as it is.
import { useRef, useState, type ChangeEvent } from "react";
import { takeFile, type FileTaken } from "../lib/list/useFileDrop";
import { Button } from "./ui";

export function ListFileButton({
  id,
  label = "A file of identifiers",
  buttonName,
  ...taken
}: FileTaken & {
  /** The file input's id (one per list on a page). */
  id: string;
  /** The file input's accessible name. */
  label?: string;
  /** The button's accessible name where its words alone do not say which list it fills. */
  buttonName?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const chosen = (event: ChangeEvent<HTMLInputElement>) => {
    const [file, ...more] = event.target.files ?? [];
    event.target.value = "";
    if (!file) return;
    if (more.length) {
      taken.onFiles?.([file, ...more]);
      return;
    }
    setOpening(true);
    void takeFile(file, taken).finally(() => {
      setOpening(false);
    });
  };
  return (
    <div>
      <input
        ref={input}
        type="file"
        multiple={taken.onFiles !== undefined}
        className="visually-hidden"
        id={id}
        aria-label={label}
        onChange={chosen}
        tabIndex={-1}
      />
      <Button
        className="list-file__button"
        aria-label={buttonName}
        aria-disabled={opening}
        onClick={() => {
          if (!opening) input.current?.click();
        }}
      >
        {opening ? "Opening…" : "Open a file…"}
      </Button>
    </div>
  );
}
