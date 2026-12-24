// The small mark beside an ID that copies it: two sheets, a check for a moment once it is copied.
import { useDone } from "../../lib/useDone";

export function CopyMark({
  text,
  what = text,
}: {
  text: string;
  /** What is copied, where the text is long ("all 25"). */
  what?: string;
}) {
  const { state, run } = useDone();
  return (
    <button
      type="button"
      className="copy-mark"
      data-state={state}
      aria-label={`Copy ${what}`}
      onClick={() => {
        run(() => navigator.clipboard.writeText(text));
      }}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        {state === "done" ? (
          <path d="M3 8.5l3.2 3L13 4.5" />
        ) : state === "failed" ? (
          <path d="M4 4l8 8M12 4l-8 8" />
        ) : (
          <>
            <path d="M5.75 5.75h7.5v7.5h-7.5z" />
            <path d="M3.75 10.25h-1v-7.5h7.5v1" />
          </>
        )}
      </svg>
      <span className="visually-hidden" aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Copy failed" : ""}
      </span>
    </button>
  );
}
