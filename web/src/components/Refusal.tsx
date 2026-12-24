// What the api refused, in words. A visitor who has used up a share of the server has done nothing wrong: that is a wait,
// said as a list says it (batch/ListProgress.tsx), with what uses the share where this page knows it.
import type { ReactNode } from "react";
import type { ApiError } from "../api/client";
import { databaseLabel, sortDatabases } from "../lib/databases";
import { listsOnTheirWay } from "../lib/list/onItsWay";
import { nextAskOf, SHARES } from "../lib/recovery";
import { useVocabulary } from "../lib/vocabularyContext";
import { Mono, Prose } from "./ui";
import { Fold } from "./v2/fold";
import { AskedAgain } from "./Waits";

/** The api's arguments in the words of the page's form. */
const ARGUMENT_WORDS: Record<string, string> = {
  to_database: "the target database at this release",
  from_database: "the source database",
  from_release: "the release read at",
  inference: "whether IDTrack’s inferences are allowed",
  to_release: "the target release",
  organism: "the organism",
};

/** Refusals said for the page's form, where the API's message speaks of a request. */
const FORM_WORDS: Partial<Record<string, string>> = {
  missing_value:
    "A table writes a missing value like this. If it is an identifier of yours, choose its source database under More settings.",
};

/** A refusal said with the server as its subject, whatever the number of what it refused ("The server refused the
 *  names"): `context` names what was asked ("The names", "The list of organisms"). */
function refused(context: string): string {
  return `The server refused ${context.charAt(0).toLowerCase()}${context.slice(1)}`;
}

function allowedText(allowed: (string | number)[]): string {
  const numbers = allowed.filter((v): v is number => typeof v === "number");
  if (numbers.length === allowed.length && allowed.length > 6) {
    const sorted = [...numbers].sort((a, b) => a - b);
    const contiguous = sorted.every((v, i) => i === 0 || v === (sorted[i - 1] ?? v) + 1);
    if (contiguous) return `${sorted[0] ?? ""} to ${sorted[sorted.length - 1] ?? ""} (${sorted.length} values)`;
  }
  return allowed.map(String).join(", ");
}

/** What uses the share of a visitor whose lists are on their way on this page. */
const listsUse = (lists: number) => `Your ${lists === 1 ? "list is" : "lists are"} using your share of the server`;

/** The wait of a visitor for their own share of the server: no failure, and said quietly. */
function OwnShare({
  error,
  said,
  whole,
  left,
  again,
}: {
  error: ApiError;
  /** What of the share is used up. */
  said: string;
  /** It is all that the page has to say, and so its title. */
  whole: boolean;
  /** The seconds left of the wait. */
  left: number;
  /** The button that asks again, where nothing asks by itself. */
  again: ReactNode;
}) {
  const next = nextAskOf(error);
  const lists = listsOnTheirWay();
  const Said = whole ? "h1" : "p";
  return (
    <div className="notice" role="status">
      <Said className={whole ? "notice__title" : "notice__prose"}>
        {lists ? `${listsUse(lists)}; this ` : `${said} This `}
        <span aria-live="off">
          {next ? (
            <>
              is <AskedAgain waiting={next} />.
            </>
          ) : (
            `can be asked again ${left > 0 ? `in ${left} s` : "now"}.`
          )}
        </span>
      </Said>
      <Fold summary="The API’s message">
        <Prose text={error.body.message} />
        <Meta error={error} />
      </Fold>
      {next ? null : again}
    </div>
  );
}

const Meta = ({ error: { body, status } }: { error: ApiError }) => (
  <p className="notice__meta">
    <span className="code-quiet">{body.code}</span> · status {status} · request <Mono>{body.request_id}</Mono>
  </p>
);

/** What the api refused, in the vocabulary's few plain words, with what is accepted or how long to wait. */
export default function Refusal({
  error,
  context,
  Heading,
  left,
  saidAbove,
  actionRow,
}: {
  error: ApiError;
  context: string | undefined;
  Heading: "h1" | "h2" | "h3";
  /** The seconds left of its wait. */
  left: number;
  /** What is accepted stands on the page already. */
  saidAbove: boolean;
  /** The ways on, with the button that asks again where that can help. */
  actionRow: (retryable: boolean) => ReactNode;
}) {
  const body = error.body;
  // The code's meaning is the api's own table (`/vocabulary`); the message says what went wrong with this request.
  // Its title is the vocabulary's few plain words for people; whether to try again, the vocabulary's `retryable`.
  const term = useVocabulary().errors.get(body.code);
  const meaning = term?.title ?? null;
  const retryable =
    term?.retryable ??
    ["rate_limited", "server_busy", "internal_error", "request_budget_exceeded", "request_timeout"].includes(body.code);
  if (body.allowance)
    return (
      <OwnShare
        error={error}
        said={SHARES[body.allowance]}
        whole={Heading === "h1"}
        left={left}
        again={actionRow(retryable)}
      />
    );
  const listed = body.allowed?.length ? body.allowed : null;
  const own = FORM_WORDS[body.code];
  // A refusal for the server's load, in the words of its own queue: what a visitor needs of it is the wait.
  const waits = meaning !== null && Boolean(error.retryAfter);
  const next = nextAskOf(error);
  const databases = body.argument === "to_database" || body.argument === "from_database";
  // A problem of `details` that the message already says is not said twice.
  const details = (body.details ?? []).filter((detail) => !body.message.includes(detail.message));
  return (
    <div className="notice notice--danger" role="alert">
      <Heading className="notice__title">
        {meaning ? <Prose text={meaning} /> : context ? `${refused(context)}.` : "The API refused the request."}
      </Heading>
      {listed && !saidAbove ? (
        // The accepted values in the page's words.
        <p className="notice__allowed">
          Accepted for {ARGUMENT_WORDS[body.argument ?? ""] ?? <Mono>{body.argument}</Mono>}:{" "}
          {databases ? (
            sortDatabases(listed.map(String)).map(databaseLabel).join(", ")
          ) : (
            <Mono>{allowedText(listed)}</Mono>
          )}
        </p>
      ) : null}
      {error.retryAfter ? (
        <p className="notice__prose">
          {waits && context ? `${refused(context)}. ` : ""}
          <span aria-live="off">
            {next ? (
              <>
                It is <AskedAgain waiting={next} />.
              </>
            ) : left > 0 ? (
              `It can be asked again in ${left} s.`
            ) : (
              "It can be asked again now."
            )}
          </span>
        </p>
      ) : null}
      {own ? <p className="notice__prose">{own}</p> : null}
      <p className="notice__prose">
        {listed || waits || own ? (
          // What it means for the page stands here already; how the api says it, on request.
          <Fold summary="The API’s message">
            <Prose text={body.message} />
          </Fold>
        ) : (
          <>
            {/* What was refused is named before the api's words, whatever its code: every statement says what failed. */}
            {context && meaning ? `${refused(context)}: ` : ""}
            <Prose text={body.message} />
          </>
        )}
      </p>
      {details.length ? (
        <ul className="notice__details">
          {details.map((detail, i) => (
            <li key={i}>
              <Mono>{detail.location.join(".")}</Mono>: {detail.message}
            </li>
          ))}
        </ul>
      ) : null}
      <Meta error={error} />
      {actionRow(retryable)}
    </div>
  );
}
