// The form of a join before the organisms are known (JoinForm.tsx is the form itself), as that of one list is drawn
// (components/batch/ListFormWaiting.tsx): both fields at their places, taking what is written into them.
import { SIDES, type Side } from "../../lib/join/pairs";
import { FieldWaiting, FileWaiting } from "../batch/ListFormWaiting";
import { ConvertToWaiting, Sentence } from "../form/ReadingRow";
import { WrittenAtWaiting } from "../form/ReleasePicker";
import { Button } from "../ui";
import { BankHead } from "./BridgeFrame";
import { HOW_ID } from "./formParts";
import { FIELD } from "./useJoinLists";

/** What the fields take. */
export function JoinHint({ words }: { words?: string | null }) {
  return (
    <p className="list-form__hint" id={HOW_ID} role="status">
      {words ??
        "One name a line in each, a column of a table, or files: several dropped at once fill the lists in order. A column of counts is read too, for two lists. Only identifiers and counts are sent to this server, which does not save them."}
    </p>
  );
}

function SideWaiting({ side }: { side: Side }) {
  const id = `join-waiting-${side}`;
  return (
    <div className="join-side" data-side={side}>
      <BankHead
        letter={side.toUpperCase()}
        // The line of what will be read of it.
        size={<span aria-hidden="true">&nbsp;</span>}
        date=""
        field={id}
      >
        <div className="join-side__written">
          <WrittenAtWaiting many />
        </div>
      </BankHead>
      <div className="join-side__open">
        <FileWaiting />
      </div>
      <div className="join-side__field">
        <FieldWaiting id={id} name={FIELD[side]} list={FIELD[side]} describedBy={HOW_ID} />
      </div>
    </div>
  );
}

export function JoinFormWaiting() {
  return (
    <form className="list-form list-form--waiting join-form" aria-label="Lists to join">
      <div className="list-form__said">
        <JoinHint />
      </div>
      <div className="list-plate join-plate">
        {SIDES.map((side) => (
          <SideWaiting key={side} side={side} />
        ))}
      </div>
      <div className="list-form__go">
        <div className="reading-row">
          <Sentence label="What comes back">
            <ConvertToWaiting word="Convert both to" />
          </Sentence>
        </div>
        <div className="list-form__do">
          <Button variant="primary" className="button--large form-go" disabled>
            Join the lists
          </Button>
        </div>
      </div>
    </form>
  );
}
