// Never a white page: a part of the page that fails (its code did not arrive, or it met an error while drawing) is
// replaced by a plain statement of what failed and a way on, in its own place; the rest of the page stays. A boundary
// starts again when its `resetKey` changes (another address). A part whose code did not arrive is fetched again by
// itself when the server answers again (the load monitor's next answer of `/status`) or the connection returns, and
// at once on Try again; the page is reloaded only when the site was updated since it was opened (lib/chunks.ts), never
// for a failure that passes, so the visitor stays where they are.
import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkError, refetchStylesheets, reloadIfUpdated } from "../lib/chunks";
import { retryFailedParts } from "../lib/lazyPart";
import { loadStore } from "../lib/loadStore";
import { Button } from "./ui";

/** An error's message, for a statement. */
function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "an error without a message";
}

/** A boundary's statement, for a part that draws it in its own frame (`statement`). */
export interface Statement {
  title: string;
  text: string;
  retry: () => void;
}

interface Props {
  children: ReactNode;
  /** What this part is, for the statement: "This page", "The answer", "The load monitor". */
  part: string;
  /** Another value starts the boundary again (the address of the page, the key of an answer). */
  resetKey?: string | undefined;
  /** `inline`: a one-line statement for a small part (a control of the masthead). */
  size?: "block" | "inline";
  /** The level of the statement's heading where it is a block. */
  level?: 2 | 3;
  /** The part is a whole page: its statement sits in the page's frame. */
  framed?: boolean;
  /** Whether the statement offers Try again (false: a part that is asked again by itself only, the home's picture). */
  control?: boolean;
  /** The part draws the statement in its own frame (a dialog's shell) instead of the boundary's. */
  statement?: (statement: Statement) => ReactNode;
}

interface State {
  error: unknown;
  key: string | undefined;
  offline: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, key: undefined, offline: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error ?? new Error("An unknown error."), offline: !navigator.onLine };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.key) return { key: props.resetKey, error: null };
    return null;
  }

  /** The way back of a part whose code did not arrive: the next answer of the server, the connection's return. */
  private waiting: (() => void) | null = null;

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    // Code that did not arrive after the site was updated since the page was opened (its parts renamed): one reload
    // fetches the current site (what was typed is kept). Any other failure to fetch code is stated here.
    if (isChunkError(error)) {
      if (navigator.onLine) void reloadIfUpdated();
      return;
    }
    // A fault of the page: the browser's console keeps where it happened, for a report.
    // eslint-disable-next-line no-console -- the one place a fault of the page is written down
    console.error(error, info.componentStack);
  }

  override componentDidUpdate(_props: Props, previous: State): void {
    if (this.state.error && !previous.error && isChunkError(this.state.error)) {
      this.stopWaiting();
      const stop = loadStore.onAnswer(this.retry);
      window.addEventListener("online", this.retry);
      this.waiting = () => {
        stop();
        window.removeEventListener("online", this.retry);
      };
    }
  }

  override componentWillUnmount(): void {
    this.stopWaiting();
  }

  private stopWaiting(): void {
    this.waiting?.();
    this.waiting = null;
  }

  retry = (): void => {
    this.stopWaiting();
    retryFailedParts();
    void refetchStylesheets().then(() => {
      this.setState({ error: null, offline: false });
    });
  };

  override render(): ReactNode {
    const { error, offline } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkError(error);
    const { part, size = "block", level = 2, control = true } = this.props;
    const tryAgain = control ? (
      <button type="button" className="boundary-inline__retry" onClick={this.retry}>
        Try again
      </button>
    ) : null;
    if (size === "inline" && !this.props.statement) {
      return (
        <span className="boundary-inline" role="alert">
          {chunk
            ? offline
              ? `${part} is not loaded: the browser is offline; it loads when the connection returns.`
              : `${part} could not be loaded; it is fetched again when the server answers.`
            : `${part} failed.`}
          {tryAgain ? " " : null}
          {tryAgain}
        </span>
      );
    }
    const title = chunk
      ? offline
        ? `${part} is not loaded: the browser is offline`
        : `${part} could not be loaded`
      : `${part} failed while it was drawn`;
    const text = chunk
      ? offline
        ? "Its code is fetched when it is first needed, and the browser has no connection now. It loads by itself when the connection returns; what you typed is kept."
        : "Its code did not arrive. It is fetched again when the server answers; what you typed is kept."
      : `It met an error: ${errorText(error)}. This is a fault of the page, not of your request. Try again or reload the page; if it persists, report it with the page's address.`;
    if (this.props.statement) return this.props.statement({ title, text, retry: this.retry });
    // A whole page's statement is the page's heading; a part's sits below the page's.
    const Heading = this.props.framed ? "h1" : level === 3 ? "h3" : "h2";
    const statement = (
      <div className="notice notice--danger boundary" role="alert">
        <Heading className="notice__title">{title}</Heading>
        <p>{text}</p>
        <div className="notice__actions">
          <Button onClick={this.retry}>Try again</Button>{" "}
          <Button
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload the page
          </Button>
        </div>
      </div>
    );
    return this.props.framed ? <div className="page">{statement}</div> : statement;
  }
}
