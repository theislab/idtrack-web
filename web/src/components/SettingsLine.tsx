// The settings folded in one line of quiet words, the same on every page of Convert (one identifier, a list, the head
// of a list's answer): an optional label above, every setting in force in A list's words, or (`brief`) the target and
// what is not a default (lib/settingWords.ts), a chevron, or the word of what a press does ("Change"). A press opens
// the fields the line says.
import type { ReactNode, Ref } from "react";
import { settingPieces, type SettingFacts } from "../lib/settingWords";
import "../styles/settings-line.css";

function SettingWords({ facts, brief }: { facts: SettingFacts; brief: boolean }) {
  return (
    <>
      {settingPieces(facts, brief).map((piece, i) => (
        <span key={i} className="settings-line__piece">
          {i ? " · " : ""}
          {piece.map((part, k) =>
            part.release ? (
              <span key={k} className="mono">
                {part.text}
              </span>
            ) : (
              <span key={k}>{part.text}</span>
            ),
          )}
        </span>
      ))}
    </>
  );
}

export function SettingsLine({
  facts,
  label = "Settings",
  lead,
  action,
  expanded,
  controls,
  onPress,
  className,
  ref,
  brief = false,
  name,
}: {
  facts: SettingFacts;
  /** What the press does, said to a screen reader after the line's words. */
  name?: string;
  /** Say the target and only what is not a default (the whole is in the opened settings). */
  brief?: boolean;
  /** The quiet label above the words (none in an answer's head). */
  label?: string | null;
  /** What the line says before the setting (the organism, where the form chooses it). */
  lead?: ReactNode;
  /** The word of the press at the line's end ("Change"); without one, a chevron says the line opens. */
  action?: string;
  expanded: boolean;
  /** The id of what the line opens. */
  controls: string;
  onPress: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
  /** The target and what differs from a default only (the rest in the fields the line opens). */
  brief?: boolean;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={`settings-line${action ? " settings-line--action" : ""}${className ? ` ${className}` : ""}`}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onPress}
    >
      {label ? <span className="settings-line__label">{label}</span> : null}
      <span className="settings-line__value">
        {lead ? <>{lead} · </> : null}
        <SettingWords facts={facts} brief={brief} />
        {action ? (
          <>
            {" "}
            <span className="settings-line__action">{action}</span>
            {name ? <span className="visually-hidden">: {name}</span> : null}
          </>
        ) : null}
      </span>
    </button>
  );
}
