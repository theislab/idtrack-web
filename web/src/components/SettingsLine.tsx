// The settings folded in one line of quiet words, the same on every page of Convert (one identifier, a list, Names): an
// optional label above, the line's words (lib/settingWords.ts: on Convert and A list the target and what is not a
// default, on Names the release asked at and what is not a default), a chevron, or the word of what a press does
// ("Change"). A press opens the fields the line says.
import type { ReactNode, Ref } from "react";
import type { SettingPiece } from "../lib/settingWords";
import "../styles/settings-line.css";

function SettingWords({ pieces }: { pieces: readonly SettingPiece[] }) {
  return (
    <>
      {pieces.map((piece, i) => (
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
  pieces,
  label = "Settings",
  lead,
  action,
  expanded,
  controls,
  onPress,
  className,
  ref,
  name,
}: {
  /** The line's words (lib/settingWords.ts: `settingPieces`, `namePieces`). */
  pieces: readonly SettingPiece[];
  /** What the press does, said to a screen reader after the line's words. */
  name?: string;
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
        <SettingWords pieces={pieces} />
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
