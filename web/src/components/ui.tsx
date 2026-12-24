// The page's own small components: no UI kit, one look.
import { useDone } from "../lib/useDone";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { copyText } from "../lib/clipboard";
import { follow } from "../lib/follow";
import { spoken } from "../lib/prose";
import { typeset } from "../lib/typeset";
import { Line } from "./Line";
import { Caret } from "./v2/Menu";

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" }) {
  return <button type="button" className={`button button--${variant} ${className}`} {...props} />;
}

/** A link inside the app: navigates without reloading; a modified click opens a new tab as usual. An address with a
 *  fragment (`/privacy#browser`) leads to that place: on another page the route's focus brings it into view once
 *  it is drawn (App.tsx); on the same page it is brought into view at once. Any other link starts at the page's top. */
export function Link({
  to,
  children,
  className,
  current,
  label,
  describedBy,
  transition = false,
  onFollow,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  current?: boolean;
  /** The link's accessible name, when its content is not text (a logo). */
  label?: string;
  /** The element whose words describe it. */
  describedBy?: string | undefined;
  /** Another state of the same page that arrives in a view transition, as another page does (lib/router.ts). */
  transition?: boolean;
  /** What the press leaves for the page it opens. */
  onFollow?: () => void;
}) {
  return (
    <a
      href={to}
      className={className}
      aria-label={label}
      aria-describedby={describedBy}
      aria-current={current ? "page" : undefined}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        onFollow?.();
        follow(to, { transition });
      }}
    >
      {children}
    </a>
  );
}

/** A link that leaves the site: it ends in ↗, which stays at its last word and is told to a screen reader in words. */
export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href}>
      {children}
      {"\u00a0"}
      <span role="img" aria-label="(another site)">
        ↗
      </span>
    </a>
  );
}

/** A field of text: it takes exactly what is typed (an identifier, a name, a release), so a phone neither capitalizes
 *  nor corrects it, and its Enter key says it sends the form. */
export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type="text"
      autoComplete="off"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="go"
      {...props}
      className={`input ${props.className ?? ""}`}
    />
  );
}

/** A choice among a few words (a longer list is a Picker's), drawn by the browser in the box of every choice. */
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="select">
      <select {...props} className="select__control" />
      <Caret />
    </span>
  );
}

/** An identifier, release or score: set in the monospaced face, never broken by the browser's hyphenation. */
export function Mono({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return <span className={`mono ${strong ? "mono--strong" : ""}`}>{children}</span>;
}

export function CopyButton({
  text,
  label = "Copy",
  what,
  onCopied,
}: {
  /** The text copied, or a function that writes it when the button is pressed (a long text is not kept in the page). */
  text: string | (() => string);
  label?: string;
  what: string;
  /** Called once the text is copied (a menu closes a moment after its copy). */
  onCopied?: () => void;
}) {
  const { state, run } = useDone();
  return (
    <Button
      className="copy"
      aria-label={`${label} ${what}`}
      onClick={() => {
        run(async () => {
          await copyText(typeof text === "function" ? text() : text);
          onCopied?.();
        });
      }}
    >
      {/* The button keeps its idle width: the copied face is drawn over it (a check, and the word where the label is
          as long), and the two cross-fade; a failure is said in the idle face's place. */}
      <span className="copy__faces" aria-hidden="true">
        <span className="copy__face" data-shown={state !== "done"}>
          {state === "failed" ? "Copy failed" : label}
        </span>
        <span className="copy__face copy__face--over" data-shown={state === "done"}>
          <svg viewBox="0 0 16 16" width="12" height="12" focusable="false">
            <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {label.length >= "Copied".length + 2 ? "Copied" : null}
        </span>
      </span>
      <span className="visually-hidden" aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Copy failed" : ""}
      </span>
    </Button>
  );
}

/** A text of idtrack or the api: its code spans set in the monospaced face. For reading, `null`, `true` and `false`
 *  in code are written as words ("none", "yes", "no"); `literal` keeps every code span as written (the api's reference,
 *  where a value is the one the contract takes and returns). */
export function Prose({ text, literal = false }: { text: string; literal?: boolean }) {
  const parts = typeset(literal ? text : spoken(text)).split("`");
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <code key={i} className="mono">
            {part}
          </code>
        ) : (
          <span key={i}>
            <Line text={part} />
          </span>
        ),
      )}
    </>
  );
}

/** A table that may be wider than the page: it scrolls sideways inside its frame, with a visible cue on the side
 *  that holds more, and a line that says so; every value stays whole (nothing in a cell is cut). */
export function TableFrame({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const element = frame.current;
    if (!element) return;
    const left = element.scrollLeft > 1;
    const right = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, []);
  // Measured where layout is already done: in the observer's callback (which also reports at once when it starts
  // observing) and in a frame after a scroll, never in the middle of a commit.
  const frameRequest = useRef(0);
  const onScroll = useCallback(() => {
    if (!frameRequest.current)
      frameRequest.current = window.requestAnimationFrame(() => {
        frameRequest.current = 0;
        measure();
      });
  }, [measure]);
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const table = element.firstElementChild;
    if (table) observer.observe(table);
    return () => {
      observer.disconnect();
      if (frameRequest.current) window.cancelAnimationFrame(frameRequest.current);
      frameRequest.current = 0;
    };
  }, [measure]);
  return (
    <div className={`table-frame-outer ${className}`}>
      {more.left || more.right ? (
        <p className="table-frame__cue" aria-hidden="true">
          {more.right ? "More columns to the right: scroll sideways →" : "← More columns to the left"}
        </p>
      ) : null}
      <div className={`table-frame ${more.left ? "table-frame--left" : ""} ${more.right ? "table-frame--right" : ""}`}>
        <div className="table-wrap" role="region" aria-label={label} tabIndex={0} ref={frame} onScroll={onScroll}>
          {children}
        </div>
      </div>
    </div>
  );
}
