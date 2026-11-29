// The settings folded in one line, the same on every page of Convert (one identifier, a list, Names): a fold (the
// chevron first, the label, then the line's words in the quiet ink: lib/settingWords.ts: on Convert and A list the
// target and what is not a default, on Names the release asked at and what is not a default), whose press opens the
// fields the line says; or, in an answer's head, the line's words as plain text and a button that opens the form
// ("Change", a hairline box).
import type { ReactNode, Ref } from "react";
import type { SettingPiece } from "../lib/settingWords";
import { FoldChevron } from "./v2/fold";
import "../styles/settings-line.css";

/** A setting in words, as the line writes it (also on its own, where no press goes with it). */
export function SettingWords({ pieces }: { pieces: readonly SettingPiece[] }) {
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
  /** What the press does, said to a screen reader after the button's word. */
  name?: string;
  /** The label of the fold (none in an answer's head). */
  label?: string | null;
  /** What the line says before the setting (the organism, where the form chooses it). */
  lead?: ReactNode;
  /** A button's word after the line ("Change"): the words are then plain text and the button opens the form; without
   *  one, the whole line is a fold (its chevron first). */
  action?: string;
  expanded: boolean;
  /** The id of what the line opens. */
  controls: string;
  onPress: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const words = (
    <span className="settings-line__value">
      {lead ? <>{lead} · </> : null}
      <SettingWords pieces={pieces} />
    </span>
  );
  if (action)
    return (
      <span className={`settings-line settings-line--action${className ? ` ${className}` : ""}`}>
        {words}{" "}
        <button
          ref={ref}
          type="button"
          className="button button--secondary settings-line__action"
          aria-expanded={expanded}
          aria-controls={controls}
          onClick={onPress}
        >
          {action}
          {name ? <span className="visually-hidden">: {name}</span> : null}
        </button>
      </span>
    );
  return (
    <button
      ref={ref}
      type="button"
      className={`settings-line settings-line--fold${className ? ` ${className}` : ""}`}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onPress}
    >
      <FoldChevron />
      {label ? <span className="settings-line__label">{label}</span> : null}
      {words}
    </button>
  );
}
