// The one form that asks of one identifier (the home, Convert, a gene or a name): its field with the page's main button
// beside it, and under them how it is read. Asked empty it says what it takes, and the field takes the focus; a column
// pasted into it is a list, and is offered to the page of lists right under the field, with the releases and the
// databases chosen here.
import { useId, useState, type ReactNode, type Ref, type SyntheticEvent } from "react";
import { formHref, type ListSetting } from "../../lib/list/setting";
import { giveList, linesOf, NO_LIST } from "../../lib/list/source";
import { groupedInteger } from "../../lib/numbers";
import { navigate, useLocation } from "../../lib/router";
import { Button, TextInput } from "../ui";
import { Field } from "./fields";

export function AskForm({
  form,
  name,
  label,
  takes,
  className = "",
  action,
  field,
  value,
  onValue,
  placeholder,
  empty,
  verb,
  quiet = false,
  beside,
  organism,
  list,
  onAsk,
  children,
}: {
  form?: Ref<HTMLFormElement>;
  /** What the form is, to a reader who does not see it. */
  name: string;
  /** The field's label. */
  label: string;
  /** The kinds of identifier it takes, over it. */
  takes?: string;
  className?: string;
  /** Its address before the page's code runs: the form then asks by itself, its field sent as `field`, and with it the
   *  organism of the page's address, whose query a browser drops as it sends the form. */
  action?: string;
  field?: string;
  value: string;
  onValue: (value: string) => void;
  placeholder: string | undefined;
  /** What an empty press is told. */
  empty: string;
  /** The word of the button. */
  verb: string;
  /** The button is not the page's main action now (an answer stands, and nothing was changed). */
  quiet?: boolean;
  /** Another button after it. */
  beside?: ReactNode;
  /** The organism in view (null: not known yet). */
  organism: string | null;
  /** How a pasted list is read: as is chosen here. */
  list: ListSetting;
  /** Asked, with the text of the field without the spaces round it. */
  onAsk: (text: string) => void;
  /** How it is read. */
  children?: ReactNode;
}) {
  const takesId = useId();
  const named = useLocation().search.get("organism");
  const [missing, setMissing] = useState(false);
  const [pasted, setPasted] = useState<readonly string[] | null>(null);
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const at = event.currentTarget;
    const asked = value.trim();
    setMissing(!asked);
    // A release that the data does not hold: its choice says so, and nothing is asked.
    const wrong = at.querySelector<HTMLElement>(asked ? "[data-invalid]" : ".ask__pair input");
    if (wrong) wrong.focus();
    else {
      setPasted(null);
      onAsk(asked);
    }
  };
  return (
    <form ref={form} className={`ask ${className}`} action={action} onSubmit={submit} noValidate aria-label={name}>
      {action && named ? <input type="hidden" name="organism" value={named} /> : null}
      <Field label={label} holds={takes ? <span id={takesId}>{takes}</span> : null} error={missing ? empty : null}>
        {({ id, describedBy }) => (
          <span className="ask__pair">
            <TextInput
              id={id}
              name={field}
              className="input--mono input--large"
              value={value}
              placeholder={placeholder}
              maxLength={256}
              aria-required="true"
              aria-invalid={missing}
              aria-describedby={[takes ? takesId : null, describedBy].filter(Boolean).join(" ") || undefined}
              onChange={(event) => {
                onValue(event.target.value);
                setMissing(false);
                setPasted(null);
              }}
              onPaste={(event) => {
                const lines = linesOf(event.clipboardData.getData("text"));
                if (lines.length < 2) return;
                event.preventDefault();
                setMissing(false);
                setPasted(lines);
              }}
            />
            <Button type="submit" variant={quiet ? "secondary" : "primary"} className="button--large ask__go">
              {verb}
            </Button>
            {beside}
          </span>
        )}
      </Field>
      {pasted ? (
        <div className="ask__pasted" role="status">
          <p>You pasted {groupedInteger(pasted.length)} lines, and this field takes one.</p>
          <Button
            onClick={() => {
              giveList({ ...NO_LIST, text: pasted.join("\n") });
              navigate(organism === null ? "/batch" : formHref(organism, list));
            }}
          >
            Convert the {groupedInteger(pasted.length)} as a list{readAt(list)}
          </Button>
        </div>
      ) : null}
      {children}
    </form>
  );
}

/** The release a list is read at, where one was chosen (", written at 84"). */
const readAt = ({ written }: ListSetting) =>
  /^\d+(-\d+)?$/.test(written) ? `, written at ${written.replace("-", "–")}` : "";
