// The form of a list before the organisms are known (ListForm.tsx is the form itself): as the build draws it into the page
// the server sends, so that a list can be pasted while the page's code is still on its way, and as the page draws it
// until its organism is there. The field stands where the form has it, so that the hand that types meets no change; what
// it holds by then is the form's (main.tsx types it again, lib/list/source.ts keeps it).
import { heldList, holdList, NO_LIST } from "../../lib/list/source";
import { ConvertToWaiting, Dot, Sentence } from "../form/ReadingRow";
import { WrittenAtWaiting } from "../form/ReleasePicker";
import { Button } from "../ui";

/** What the field takes. */
export function ListHint({ id }: { id: string }) {
  return (
    <p className="list-form__hint" id={id}>
      One name a line, a column of a table, or a file dropped here: text, CSV, TSV, GMT, Excel, gzip. A table comes back
      whole, with today’s name and ID beside each row. Only the identifiers are sent to this server, which does not save
      them.
    </p>
  );
}

/** A field of names (`list`: which, lib/list/source.ts), which already keeps what is written into it. */
export function FieldWaiting({
  id,
  name,
  list,
  describedBy,
}: {
  id: string;
  /** Its name, by which its text is found again in the form's own field. */
  name: string;
  list?: string;
  describedBy?: string;
}) {
  return (
    <textarea
      id={id}
      name={name}
      className="input input--mono list-field__text"
      defaultValue={heldList(list).text}
      wrap="off"
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      aria-describedby={describedBy}
      aria-required="true"
      onChange={(event) => {
        holdList({ ...NO_LIST, text: event.target.value }, list);
      }}
    />
  );
}

/** The way to a file, which needs the page's code. */
export function FileWaiting() {
  return (
    <Button className="list-file__button" disabled>
      Open a file…
    </Button>
  );
}

export function ListFormWaiting() {
  return (
    <form className="list-form list-form--waiting" aria-label="A list">
      <div className="list-form__said">
        <ListHint id="list-hint" />
      </div>
      <div className="list-form__plate">
        <div className="list-plate">
          <div className="list-plate__corner">
            <div className="list-form__corner">
              <label className="field__label" htmlFor="list-waiting">
                Paste your list
              </label>
              <div className="list-form__open">
                or <FileWaiting />
              </div>
            </div>
          </div>
          <div className="list-plate__field">
            <FieldWaiting id="list-waiting" name="list" describedBy="list-hint" />
          </div>
        </div>
      </div>
      <div className="list-form__go">
        <div className="reading-row">
          <Sentence label="How it is read and what comes back">
            <WrittenAtWaiting many />
            <Dot />
            <ConvertToWaiting />
          </Sentence>
        </div>
        <div className="list-form__do">
          <Button variant="primary" className="button--large" disabled>
            Convert
          </Button>
        </div>
      </div>
    </form>
  );
}
