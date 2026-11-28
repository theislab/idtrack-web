// The settings folded in one line of quiet words, the same on every page of Convert (one identifier, a list, the head
// of a list's answer): an optional label above, every setting in force in A list's words (lib/settingWords.ts), a
// chevron, or the word of what a press does ("Change"). A press opens the fields the line says.
import type { ReactNode, Ref } from "react";
import { settingPieces, type SettingFacts } from "../lib/settingWords";
import "../styles/settings-line.css";

function SettingWords(facts: SettingFacts) {
  return (
    <>
      {settingPieces(facts).map((piece, i) => (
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
}: {
  facts: SettingFacts;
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
        <SettingWords {...facts} />
        {action ? (
          <>
            {" "}
            <span className="settings-line__action">{action}</span>
          </>
        ) : null}
      </span>
    </button>
  );
}
