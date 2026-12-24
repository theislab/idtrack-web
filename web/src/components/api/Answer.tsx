// An answer of the API as text: one that came (its status, its time, its size, and its body as sent), one that was
// recorded, and one cut to a few of its fields. JSON is indented with every value's text kept (lib/jsonView.ts); a
// table is drawn as a table.
import type { Exchange } from "../../api/client";
import type { Shown } from "../../lib/api/cut";
import { readTsv } from "../../lib/api/tsv";
import type { Sent } from "../../lib/api/useSend";
import { indentJson } from "../../lib/jsonView";
import { limitWords } from "../../lib/docs/words";
import { groupedInteger } from "../../lib/numbers";
import { parseServerTiming } from "../../lib/serverTiming";
import { CopyButton, Mono, TableFrame } from "../ui";
import { Code } from "./CodeSample";

/** Above this size the text is drawn without its kinds, to stay quick. */
const TOKENS_MAX = 300_000;

function JsonText({ raw }: { raw: string }) {
  const tokens = indentJson(raw);
  if (!tokens) return raw;
  if (raw.length > TOKENS_MAX) return tokens.map((t) => t.text).join("");
  return tokens.map((t, i) =>
    t.kind === "space" ? (
      t.text
    ) : (
      <span key={i} className={`json-${t.kind}`}>
        {t.text}
      </span>
    ),
  );
}

/** The most rows of a table drawn. */
const TABLE_ROWS = 100;

function Table({ columns, rows, what }: { columns: readonly string[]; rows: readonly string[][]; what: string }) {
  return (
    <TableFrame label={what} className="answer-table">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, TABLE_ROWS).map((row, r) => (
            <tr key={r}>
              {columns.map((c, i) => (
                <td key={c}>{row[i]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** A tab-separated text as a table, what made it above it. */
function TsvTable({ raw, what }: { raw: string; what: string }) {
  const { made, columns, rows } = readTsv(raw);
  return (
    <>
      {made.length ? <pre className="answer-made">{made.join("\n")}</pre> : null}
      <Table columns={columns} rows={rows} what={what} />
      {rows.length > TABLE_ROWS ? (
        <p className="answer-note">
          The first {TABLE_ROWS} of {groupedInteger(rows.length)} rows. Copy gives them all.
        </p>
      ) : null}
    </>
  );
}

/** The body of an answer by its kind. */
export function AnswerBody({ type, raw, what }: { type: string; raw: string; what: string }) {
  if (type.startsWith("text/tab-separated-values")) return <TsvTable raw={raw} what={what} />;
  return (
    <pre className="answer-body" role="group" tabIndex={0} aria-label={what}>
      {type.startsWith("application/json") ? <JsonText raw={raw} /> : raw}
    </pre>
  );
}

/** A recorded answer cut to what its text speaks of. */
export function CutAnswer({ shown }: { shown: Shown }) {
  if (shown.kind === "table") {
    return (
      <>
        <Table columns={shown.columns} rows={shown.rows} what="The answer" />
        <p className="answer-note">
          {shown.columns.length} of its {shown.of} columns.
        </p>
      </>
    );
  }
  return (
    <pre className="answer-body" role="group" tabIndex={0} aria-label="The answer">
      <Code code={shown.text} language="json" />
    </pre>
  );
}

function Came({ exchange }: { exchange: Exchange }) {
  const { status, statusText, contentType, raw, bytes, retryAfter, requestId } = exchange;
  const ms = parseServerTiming(exchange.serverTiming).find((m) => m.name === "app")?.dur;
  return (
    <>
      <div className="answer-head">
        <p>
          <strong>
            {status} {statusText}
          </strong>
          {ms ? ` · ${groupedInteger(Math.ceil(Number(ms)))} ms on the server` : ""} · {limitWords("bytes", bytes)}
          {retryAfter ? ` · Retry-After: ${retryAfter}` : ""}
        </p>
        <CopyButton text={raw} what="the answer as sent" />
      </div>
      <AnswerBody type={contentType ?? ""} raw={raw} what="The answer" />
      {status >= 500 && requestId ? (
        <p className="answer-note">
          Request ID <Mono>{requestId}</Mono>
        </p>
      ) : null}
    </>
  );
}

/** What came of a request a press sent; until then `before`. */
export function AnswerOf({ sent, children }: { sent: Sent; children: React.ReactNode }) {
  if (sent.state === "answered") return <Came exchange={sent.exchange} />;
  if (sent.state === "failed")
    return (
      <p className="answer-failed" role="alert">
        No answer. {sent.message}
      </p>
    );
  return children;
}
