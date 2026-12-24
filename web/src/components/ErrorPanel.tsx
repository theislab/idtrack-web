// Every failure of a request, in words: what went wrong, what to change, and the api's own message and request id. A
// refusal that names its wait (`Retry-After`) counts it down on its button; a statement is a heading, so that it is
// found and read as one. The alert is spoken once: what counts down in it, or changes as the question is asked again by
// itself, is a part of it that is not spoken anew (`aria-live="off"`).
import { Suspense, type ReactNode } from "react";
import { ApiError, UnexpectedAnswerError, UnreachableError, type AnyRequestError } from "../api/client";
import { nextAskOf } from "../lib/recovery";
import { useSecondsTo } from "../lib/waits";
import { Refusal } from "./refusalPart";
import { Button, Mono } from "./ui";
import { AskedAgain } from "./Waits";

/** The seconds left of a refusal's wait, counted down (0: it may be asked again). */
const useWaitLeft = (error: AnyRequestError): number =>
  useSecondsTo(error instanceof ApiError && error.retryAfter ? error.receivedAt + error.retryAfter * 1000 : null);

export function ErrorPanel({
  error,
  onRetry,
  context,
  level = 2,
  saidAbove = false,
  actions,
}: {
  error: AnyRequestError;
  onRetry?: () => void;
  /** What was being done, for the title: "The conversion", "The organisms". */
  context?: string;
  /** The level of the statement's heading in the page's outline (1 where the statement is the whole page). */
  level?: 1 | 2 | 3;
  /** The page's form says already what is accepted, beside the choice that was refused. */
  saidAbove?: boolean;
  /** Ways on that the page offers for this failure (ask without a refused value, for example). */
  actions?: ReactNode;
}) {
  const left = useWaitLeft(error);
  const next = nextAskOf(error);
  const Heading = level === 1 ? "h1" : level === 3 ? "h3" : "h2";
  const retryButton = (label = "Try again") =>
    onRetry ? (
      <Button onClick={onRetry} disabled={left > 0}>
        {left > 0 ? `${label} in ${left} s` : label}
      </Button>
    ) : null;
  const actionRow = (retry: ReactNode) =>
    retry || actions ? (
      <div className="notice__actions" aria-live="off">
        {retry}
        {retry && actions ? " " : null}
        {actions}
      </div>
    ) : null;
  if (error instanceof UnreachableError) {
    return (
      <div className="notice notice--danger" role="alert">
        <Heading className="notice__title">
          {error.offline ? "This browser is offline" : "The server does not answer"}
        </Heading>
        <p>
          {context ? `${context} could not be asked. ` : ""}
          {error.offline
            ? ""
            : error.status !== null
              ? "It is most often starting again, and loads its graphs first. "
              : "Check your connection; if it works, the server may be starting, or down. "}
          {next ? (
            <span aria-live="off">
              It is <AskedAgain waiting={next} />.
            </span>
          ) : (
            "Try again when it is back."
          )}
        </p>
        {actionRow(retryButton())}
      </div>
    );
  }
  if (error instanceof ApiError)
    return (
      <Suspense fallback={null}>
        <Refusal
          error={error}
          context={context}
          Heading={Heading}
          left={left}
          saidAbove={saidAbove}
          actionRow={(retryable) => actionRow(retryable ? retryButton() : null)}
        />
      </Suspense>
    );
  return (
    <div className="notice notice--danger" role="alert">
      <Heading className="notice__title">An answer the page cannot read</Heading>
      <p className="notice__prose">
        {context ? `${context}: ` : ""}
        {error.message} This is a fault: the API answered something its document does not describe. Try again; if it
        persists, report it
        {error instanceof UnexpectedAnswerError && error.requestId ? (
          <>
            {" "}
            with the request <Mono>{error.requestId}</Mono>
          </>
        ) : null}
        .
      </p>
      {actionRow(retryButton())}
    </div>
  );
}
