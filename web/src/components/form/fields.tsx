// The parts of a form that carry an (i) (web/DESIGN.md, "One of each control"): a labelled field and a switch.
import { useId, type ReactNode } from "react";
import type { InfoKey } from "../../lib/docs/info";
import { InfoPanel } from "../v2/InfoPanel";

interface FieldProps {
  label: string;
  /** What to give it, in one line under the field ("One per line, or a pasted table"). */
  help?: ReactNode;
  /** The explanation behind an (i) after the label (src/docs/info.md). */
  info?: InfoKey;
  error?: string | null;
  /** At the right end of the label's line: what the field holds now (a list's count) or can hold. */
  holds?: ReactNode;
  /** At the right end of the line under the field: another way to fill it (a file). */
  fill?: ReactNode;
  children: (props: { id: string; describedBy: string | undefined }) => ReactNode;
  className?: string;
}

/** A labelled control. What to give it stands under it, always, and is the control's description; an explanation, where
 *  it needs one, is a press away on the (i) after its label; an error is said under the control. */
export function Field({ label, help, info, error, holds, fill, children, className = "" }: FieldProps) {
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, helpId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`field ${error ? "field--error" : ""} ${className}`}>
      <span className="field__head">
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
        {info ? <InfoPanel about={info} name={label} under={id} /> : null}
        {holds ? <span className="field__holds">{holds}</span> : null}
      </span>
      {children({ id, describedBy })}
      {error ? (
        <p className="field__error" id={errorId}>
          {error}
        </p>
      ) : null}
      {help ? (
        <div className="field__foot">
          <p className="field__help" id={helpId}>
            {help}
          </p>
          {fill}
        </div>
      ) : null}
    </div>
  );
}

/** One setting that is on or off, said as what is true while it is on. */
export function Switch({
  checked,
  onChange,
  label,
  info,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  /** What is on when it is on, with an example where the words need one ("Ignore letter case (Ins = INS)"). */
  label: string;
  /** The explanation behind an (i) after it (src/docs/info.md). */
  info?: InfoKey;
}) {
  const id = useId();
  return (
    <span className="switch">
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="switch__input"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      <label htmlFor={id} id={`${id}-label`} className="switch__label">
        <span className="switch__track" aria-hidden="true">
          <span className="switch__thumb" />
        </span>
        {label}
      </label>
      {info ? <InfoPanel about={info} name={label} under={`${id}-label`} /> : null}
    </span>
  );
}
