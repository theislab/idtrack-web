// One endpoint of the API, read from the OpenAPI document: folded to one row (its method and path, its summary and its
// counts), a fold that opens to one flat reference, its parts headed one under another and nothing in them folded
// again (no disclosure inside a disclosure): About (its description, its parameters as one table, its body's fields),
// Try it (the request in the page's language and a console that sends it), Response (each status with its codes and
// the headers it carries, then its success's schema named and linked to the page's Schemas, where every schema is
// written once, or a table's columns) and the recorded answer of its example request.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { isAbort, send, type Exchange } from "../../api/client";
import { announce } from "../../lib/announce";
import { acceptOf, requestUrl, sameRequest, type RequestSpec } from "../../lib/apiExamples";
import { rawValueAt } from "../../lib/jsonView";
import {
  fieldsOf,
  firstSentence,
  schemaAnchor,
  schemaDescription,
  type Endpoint,
  type Header,
  type Media,
  type OpenApiDocument,
  type Parameter,
} from "../../lib/openapi";
import { organismName } from "../../lib/organismNames";
import { Button, Mono, Prose } from "../ui";
import { FoldChevron } from "../v2/fold";
import { Hint } from "../v2/HoverCard";
import { RequestCode } from "./CodeTabs";
import { ExchangeView, JsonText, TsvTable } from "./Exchange";

/** The releases of the graph the page's examples ask, to say where a release argument's accepted values lie. */
export interface ReleaseRange {
  organism: string;
  first: number;
  last: number;
}

/** A count and its noun, singular for one: "1 field", "4 fields". */
function counted(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A schema's description, whole, a paragraph each (it stands where a press opened its part: nothing of it folds). */
export function SchemaAbout({ text }: { text: string }) {
  return (
    <div className="schema__about">
      {text.split("\n\n").map((paragraph, i) => (
        <p key={i}>
          <Prose literal text={paragraph} />
        </p>
      ))}
    </div>
  );
}

/** A field's type, each schema it names a link to that schema in the page's Schemas. */
function TypeText({ type, refs }: { type: string; refs: string[] }) {
  if (!refs.length) return <>{type}</>;
  const pattern = new RegExp(`\\b(${refs.map((r) => r.replace(/[^A-Za-z0-9_]/g, "")).join("|")})\\b`);
  return (
    <>
      {type.split(pattern).map((part, i) =>
        refs.includes(part) ? (
          <a key={i} href={`#${schemaAnchor(part)}`}>
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** The fields of one schema, flat: its name, type (the schemas it holds linked to the page's Schemas), whether it is
 *  optional, and the document's description whole. */
export function SchemaFields({ document, name }: { document: OpenApiDocument; name: string }) {
  return (
    <dl className="schema__fields">
      {fieldsOf(document, name).map((f) => (
        <div key={f.name} className="schema__row">
          <dt>
            <Mono strong>{f.name}</Mono>{" "}
            <span className="schema__type mono">
              <TypeText type={f.type} refs={f.refs} />
            </span>
            {f.required ? null : <span className="schema__optional">optional</span>}
          </dt>
          <dd>
            <Prose literal text={f.description} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A schema as a part of the reference: its name, its description whole and its fields. */
function SchemaPart({ document, name, title }: { document: OpenApiDocument; name: string; title: ReactNode }) {
  const about = schemaDescription(document, name);
  return (
    <div className="schema">
      <p className="schema__title">
        {title} <span className="schema__count">{counted(fieldsOf(document, name).length, "field")}</span>
      </p>
      {about ? <SchemaAbout text={about} /> : null}
      <SchemaFields document={document} name={name} />
    </div>
  );
}

/** An answer's schema named and linked to the page's Schemas, where its fields are written once: an endpoint does not
 *  write them again (an opened endpoint stays a reference of a few screens, also on a phone). */
function SchemaLink({ document, name }: { document: OpenApiDocument; name: string }) {
  return (
    <p className="schema__title">
      Fields of the answer:{" "}
      <a href={`#${schemaAnchor(name)}`}>
        <Mono strong>{name}</Mono>
      </a>{" "}
      <span className="schema__count">{counted(fieldsOf(document, name).length, "field")}, in Schemas</span>
    </p>
  );
}

/** The path with its parameters set apart, and the API's base (`/api/v1`) apart from the rest (a phone shows the
 *  rest only: the base address heads the page). */
function PathText({ path }: { path: string }) {
  const base = /^\/api\/v\d+/.exec(path)?.[0] ?? "";
  const parts = path.slice(base.length).split(/(\{[^}]+\})/);
  return (
    <>
      {base ? <span className="endpoint__base">{base}</span> : null}
      {parts.map((part, i) =>
        part.startsWith("{") ? (
          <span key={i} className="endpoint__param">
            {part}
          </span>
        ) : (
          <span key={i}>
            {part.split("/").map((segment, j) => (
              <span key={j}>
                {j ? (
                  <>
                    /<wbr />
                  </>
                ) : null}
                {segment}
              </span>
            ))}
          </span>
        ),
      )}
    </>
  );
}

function defaultText(value: unknown): string | null {
  if (value === undefined) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}

function isRelease(p: Parameter): boolean {
  return p.kind === "integer" && (p.name === "release" || p.name.endsWith("_release"));
}

/** A parameter's facts beyond its text: its default, and the values it takes (this server's releases for a release). */
function ParameterMeta({ p, releases }: { p: Parameter; releases: ReleaseRange | null }) {
  const d = defaultText(p.default);
  const graph = isRelease(p) && releases !== null;
  if (d === null && !p.bounds && !graph) return null;
  return (
    <span className="params__meta">
      {d !== null ? (
        <>
          Default <Mono>{d}</Mono>.
        </>
      ) : null}{" "}
      {graph ? (
        <>
          This server&apos;s <Mono>{releases.organism}</Mono> graph covers releases <Mono>{releases.first}</Mono> to{" "}
          <Mono>{releases.last}</Mono> (<Mono>GET /organisms/{releases.organism}</Mono>, <Mono>releases</Mono>).
        </>
      ) : p.bounds ? (
        <>Accepts {p.bounds}.</>
      ) : null}
    </span>
  );
}

/** The parameters as one table, the required first: name, type, where, and the whole text with its default and the
 *  values it takes. */
function Parameters({
  parameters,
  releases,
  what,
}: {
  parameters: Parameter[];
  releases: ReleaseRange | null;
  /** The endpoint's name (`GET /api/v1/…`), naming the table's region. */
  what: string;
}) {
  const ordered = [...parameters.filter((p) => p.required), ...parameters.filter((p) => !p.required)];
  return (
    <div className="table-wrap" role="region" aria-label={`${what}: its parameters`} tabIndex={0}>
      <table className="table table--compact table--cards params">
        <thead>
          <tr>
            <th scope="col">Parameter</th>
            <th scope="col">Type</th>
            <th scope="col">In</th>
            <th scope="col">What it is</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((p) => (
            <tr key={`${p.in}-${p.name}`}>
              <th scope="row" data-label="Parameter">
                <Mono strong>{p.name}</Mono>
                {p.required ? <span className="params__flag"> required</span> : null}
              </th>
              <td data-label="Type">
                <Mono>{p.type}</Mono>
              </td>
              <td data-label="In">{p.in}</td>
              <td data-label="What it is" className="cell-wrap">
                <span>
                  <Prose literal text={p.description} /> <ParameterMeta p={p} releases={releases} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const GROUP_WORDS: Record<string, string> = {
  result: "The result's columns, repeated on each of its rows",
  error: "The columns of an item's error (empty unless its status is error)",
  candidate: "The candidate's columns, one row per candidate (empty on the row of a result without candidates)",
};

/** A table answer: how each value is written (the document's text before its list of columns), and its columns by
 *  group, each with what it holds. */
function TableColumns({ media }: { media: Media }) {
  const rules = media.description.split(" The columns, in order")[0] ?? "";
  const groups = [...new Set(media.columns.map((c) => c.group))];
  return (
    <>
      <p className="schema__about">
        <Prose literal text={rules} />
      </p>
      <div className="table-wrap" role="region" aria-label="The table's columns" tabIndex={0}>
        <table className="table table--compact api-columns">
          <thead>
            <tr>
              <th scope="col">Column</th>
              <th scope="col">What it holds</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g}>
              <tr className="api-columns__group">
                <th scope="colgroup" colSpan={2}>
                  {GROUP_WORDS[g] ?? g}
                </th>
              </tr>
              {media.columns
                .filter((c) => c.group === g)
                .map((c) => (
                  <tr key={c.name}>
                    <th scope="row">
                      <Mono>{c.name}</Mono>
                    </th>
                    <td>
                      <Prose literal text={c.description} />
                    </td>
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
      </div>
    </>
  );
}

/** A console field's hint: the first sentence of its parameter's text, and its default where it has one. */
function fieldHint(p: Parameter): ReactNode {
  const { first } = firstSentence(p.description);
  const d = defaultText(p.default);
  if (!first && d === null) return null;
  return (
    <>
      <Prose literal text={first} />
      {d !== null ? (
        <>
          {" "}
          Default <Mono>{d}</Mono>.
        </>
      ) : null}
    </>
  );
}

function TryIt({
  endpoint,
  spec,
  setSpec,
  reset,
  origin,
  organisms,
}: {
  endpoint: Endpoint;
  spec: RequestSpec;
  setSpec: (s: RequestSpec) => void;
  reset: () => void;
  origin: string;
  organisms: string[];
}) {
  const id = useId();
  const [state, setState] = useState<
    | { state: "idle" }
    | { state: "loading"; url: string }
    | { state: "done"; exchange: Exchange; url: string; method: string }
    | { state: "failed"; message: string; url: string }
  >({ state: "idle" });
  const controller = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const answerHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // An answer came: focus moves to its heading, and one sentence says what came (not the whole answer).
    if (state.state === "done") {
      answerHeading.current?.focus();
      announce(`${endpoint.key}: answered ${state.exchange.status} ${state.exchange.statusText}.`);
    } else if (state.state === "failed") {
      answerHeading.current?.focus();
      announce(`${endpoint.key}: no answer.`);
    }
  }, [state, endpoint.key]);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  const url = requestUrl(origin, spec);
  const go = () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState({ state: "loading", url });
    send(spec.method, url, spec.body, current.signal, acceptOf(spec)).then(
      (exchange) => {
        if (!current.signal.aborted) setState({ state: "done", exchange, url, method: spec.method });
      },
      (error: unknown) => {
        if (current.signal.aborted || isAbort(error)) return;
        setState({ state: "failed", message: error instanceof Error ? error.message : String(error), url });
      },
    );
  };
  // A parameter given alone (`x-excludes` of the document) empties the others as it is set: the request the console
  // sends is always one the endpoint takes.
  const set = (name: string, value: string) => {
    const others = value ? (endpoint.parameters.find((p) => p.name === name)?.excludes ?? []) : [];
    const cleared = Object.fromEntries(others.map((other) => [other, ""]));
    setSpec({ ...spec, values: { ...spec.values, ...cleared, [name]: value } });
  };
  return (
    <form
      ref={form}
      className="tryit"
      aria-label={`Try ${endpoint.key}`}
      onSubmit={(event) => {
        event.preventDefault();
        go();
      }}
    >
      {endpoint.parameters.length || spec.body !== null ? (
        <div className="tryit__fields">
          {endpoint.parameters.map((p) => {
            const fieldId = `${id}-${p.name}`;
            const hintId = `${fieldId}-hint`;
            const value = spec.values[p.name] ?? "";
            const hint = fieldHint(p);
            return (
              <div key={p.name} className="tryit__field">
                <span className="tryit__head">
                  <label htmlFor={fieldId} className="tryit__label">
                    <Mono>{p.name}</Mono>
                    {p.required ? <span className="tryit__required"> required</span> : null}
                  </label>
                  {hint ? (
                    <Hint descriptionId={hintId} label={p.name}>
                      {hint}
                    </Hint>
                  ) : null}
                </span>
                {p.kind === "boolean" || p.kind === "enum" ? (
                  <span className="select">
                    <select
                      id={fieldId}
                      className="select__control tryit__control"
                      value={value}
                      aria-describedby={hint ? hintId : undefined}
                      onChange={(e) => {
                        set(p.name, e.target.value);
                      }}
                    >
                      <option value="">
                        {p.default === undefined ? "not sent" : `default (${defaultText(p.default) ?? ""})`}
                      </option>
                      {(p.kind === "boolean" ? ["true", "false"] : p.enumValues).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </span>
                ) : p.name === "organism" && organisms.length ? (
                  <span className="select">
                    <select
                      id={fieldId}
                      className="select__control tryit__control"
                      value={value}
                      aria-describedby={hint ? hintId : undefined}
                      onChange={(e) => {
                        set(p.name, e.target.value);
                      }}
                    >
                      {organisms.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </span>
                ) : (
                  <input
                    id={fieldId}
                    className="input input--mono tryit__control"
                    type="text"
                    inputMode={p.kind === "integer" ? "numeric" : undefined}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={value}
                    aria-describedby={hint ? hintId : undefined}
                    placeholder={p.required ? "" : "not sent"}
                    onChange={(e) => {
                      set(p.name, e.target.value);
                    }}
                  />
                )}
              </div>
            );
          })}
          {spec.body !== null ? (
            <div className="tryit__field tryit__field--wide">
              <label htmlFor={`${id}-body`} className="tryit__label">
                Body <span className="tryit__required">{endpoint.body?.contentType ?? "application/json"}</span>
              </label>
              <textarea
                id={`${id}-body`}
                className="input input--mono textarea tryit__body"
                rows={3}
                spellCheck={false}
                value={spec.body}
                onChange={(e) => {
                  setSpec({ ...spec, body: e.target.value });
                }}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <p className="tryit__none">This endpoint takes no parameter.</p>
      )}
      <div className="tryit__actions">
        <Button type="submit" disabled={state.state === "loading"}>
          {state.state === "loading" ? "Sending…" : `Send ${endpoint.method}`}
        </Button>
        <Button onClick={reset}>Reset to the example</Button>
      </div>
      <div className="tryit__answer" aria-busy={state.state === "loading"}>
        {state.state === "done" ? (
          <>
            {/* The status is the answer's first fact, below: the heading names the answer only. */}
            <h4 className="tryit__answer-title" ref={answerHeading} tabIndex={-1}>
              The answer
            </h4>
            <ExchangeView exchange={state.exchange} what={`The answer of ${state.method} ${endpoint.path}`} />
          </>
        ) : state.state === "failed" ? (
          <div className="notice notice--danger">
            <h4 className="notice__title" ref={answerHeading} tabIndex={-1}>
              No answer
            </h4>
            <p>{state.message}</p>
          </div>
        ) : null}
      </div>
    </form>
  );
}

/** A recorded answer of the document, as its text is written there (no number written again), in a block that
 *  scrolls. Where the example above is the request it was recorded for, it is that request's answer; else (this server
 *  does not hold that request's organism) it says which request it answers. */
function RecordedAnswer({
  raw,
  endpoint,
  media,
  request,
  origin,
}: {
  raw: string;
  endpoint: Endpoint;
  media: Media;
  /** The request the answer was recorded for, where it is not the example above; null: it is. */
  request: RequestSpec | null;
  origin: string;
}) {
  const method = endpoint.method.toLowerCase();
  const table = media.type.startsWith("text/tab-separated-values");
  const text = rawValueAt(raw, ["paths", endpoint.path, method, "responses", "200", "content", media.type, "example"]);
  if (text === null) return <p className="muted">The document holds no recorded answer here.</p>;
  return (
    <div className="endpoint__recorded">
      {request !== null ? (
        <p className="endpoint__recorded-request">
          Recorded for <Mono>{`${request.method} ${requestUrl(origin, request)}`}</Mono>
          {request.body !== null ? (
            <>
              {" "}
              with the body <Mono>{request.body}</Mono>
            </>
          ) : null}
          , an organism this server does not hold.
        </p>
      ) : null}
      {table ? (
        <TsvTable raw={JSON.parse(text) as string} what={`${endpoint.key}: a recorded table`} />
      ) : (
        <pre
          className="exchange__body exchange__body--indented endpoint__recorded-body"
          role="region"
          aria-label={`${endpoint.key}: a recorded answer`}
          tabIndex={0}
        >
          <JsonText raw={text} />
        </pre>
      )}
      {media.recordedFrom ? (
        <p className="exchange__note">
          Recorded: <Prose literal text={media.recordedFrom} />.
        </p>
      ) : null}
    </div>
  );
}

/** Header names in a line (their meanings are written once, under Conventions, Headers). */
function HeaderNames({ headers }: { headers: Header[] }) {
  return (
    <span className="api-headers">
      {headers.map((h, i) => (
        <span key={h.name} className="api-headers__item">
          {i ? ", " : ""}
          <Mono>{h.name}</Mono>
        </span>
      ))}
    </span>
  );
}

/** The headers every one of the answers carries (in the order of the first). */
function sharedBy(answers: { headers: Header[] }[]): Header[] {
  const [first, ...rest] = answers;
  if (!first) return [];
  return first.headers.filter((h) => rest.every((a) => a.headers.some((o) => o.name === h.name)));
}

/** The answers of an endpoint, flat: each status with its codes (links to Error codes) and the headers the document
 *  declares for it; those every refusal carries named once, under the list. */
export function Answers({ endpoint }: { endpoint: Endpoint }) {
  const answers = endpoint.answers;
  const failures = answers.filter((a) => Number(a.status) >= 400);
  // The schema every failure answers with, when they share one (the error envelope): named once, not on each row.
  const errorSchema =
    failures.length && failures.every((a) => a.schema && a.schema === failures[0]?.schema)
      ? (failures[0]?.schema ?? null)
      : null;
  const refusalHeaders = failures.length > 1 ? sharedBy(failures) : [];
  const own = (a: { status: string; headers: Header[] }) =>
    Number(a.status) >= 400 ? a.headers.filter((h) => !refusalHeaders.some((r) => r.name === h.name)) : a.headers;
  return (
    <div className="answers-list">
      <dl className="answers">
        {answers.map((a) => (
          <div key={a.status} className="answers__row">
            <dt>
              <Mono strong>{a.status}</Mono>
            </dt>
            <dd>
              {a.codes.length ? (
                <span className="answers__codes">
                  {a.codes.map((c, i) => (
                    <span key={c}>
                      {i ? ", " : ""}
                      <a href="#errors" className="answers__code">
                        <Mono>{c}</Mono>
                      </a>
                    </span>
                  ))}
                </span>
              ) : (
                <Prose literal text={a.description} />
              )}
              {a.schema && a.schema !== errorSchema ? (
                <>
                  {" "}
                  <Mono>{a.schema}</Mono>
                </>
              ) : null}
              {a.contentTypes.length > 1 ? (
                <span className="answers__types"> ({a.contentTypes.join(", ")})</span>
              ) : null}
              {own(a).length ? (
                <span className="answers__headers">
                  {Number(a.status) >= 400 ? "Also " : "Headers "}
                  <HeaderNames headers={own(a)} />
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {errorSchema ? (
        <p className="answers__note">
          Every status from 400 is answered with <Mono>{errorSchema}</Mono>, the error envelope (Conventions, Errors),
          its <Mono>code</Mono> one of those listed for the status (their meanings: Error codes, below).
        </p>
      ) : null}
      {refusalHeaders.length ? (
        <p className="answers__note">
          Every refusal carries the headers <HeaderNames headers={refusalHeaders} />.
        </p>
      ) : null}
      <p className="answers__note">
        What each header says: <a href="#conventions">Conventions, Headers</a>.
      </p>
    </div>
  );
}

/** The endpoint's counts, for its row: its parameters (and its body), and what it answers with. */
function countsOf(endpoint: Endpoint): string {
  const n = endpoint.parameters.length;
  const parameters = n ? counted(n, "parameter") : "no parameter";
  const body = endpoint.body ? " and a body" : "";
  const success = endpoint.answers.find((a) => a.status.startsWith("2"));
  const refusals = endpoint.answers.filter((a) => Number(a.status) >= 400).reduce((k, a) => k + a.codes.length, 0);
  return `${parameters}${body}${success?.schema ? ` · ${success.schema}` : ""}${refusals ? ` · ${counted(refusals, "refusal")}` : ""}`;
}

/** A part of the opened reference: its heading (a panel's title) and what it holds (a part of its row, not a region of
 *  its own: every opened endpoint has the same four). */
function Part({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <div className="endpoint__part" id={id}>
      <h4 className="endpoint__part-title">{title}</h4>
      {children}
    </div>
  );
}

/** An opened endpoint's reference, flat: About, Try it, Response, and the recorded answer of its example. */
function EndpointBody({
  document,
  endpoint,
  spec,
  setSpec,
  example,
  recorded,
  origin,
  organisms,
  releases,
  batchMax,
  raw,
  inView,
}: {
  document: OpenApiDocument;
  endpoint: Endpoint;
  spec: RequestSpec;
  setSpec: (spec: RequestSpec) => void;
  example: RequestSpec;
  recorded: RequestSpec | null;
  origin: string;
  organisms: string[];
  releases: ReleaseRange | null;
  batchMax: number | null;
  raw: string | null;
  inView: string | null;
}) {
  const success = endpoint.answers.find((a) => a.status.startsWith("2"));
  const media = raw !== null ? (success?.media.filter((m) => m.recorded) ?? []) : [];
  // The recorded answer is the example's own answer where the example is the request it was recorded for.
  const other = recorded !== null && sameRequest(recorded, example) ? null : recorded;
  // The graph the example asks (its organism in the path), if it asks one.
  const asks = example.pathNames.includes("organism") ? (example.values["organism"] ?? null) : null;
  return (
    <>
      <Part title="About">
        {endpoint.description ? (
          <p className="endpoint__description">
            <Prose literal text={endpoint.description} />
          </p>
        ) : null}
        {endpoint.parameters.length ? (
          <Parameters parameters={endpoint.parameters} releases={releases} what={endpoint.key} />
        ) : (
          <p className="params__meta">This endpoint takes no parameter.</p>
        )}
        {endpoint.body?.schema ? (
          <>
            <SchemaPart
              document={document}
              name={endpoint.body.schema}
              title={
                <>
                  Body: <Mono strong>{endpoint.body.schema}</Mono>{" "}
                  <span className="schema__count">{endpoint.body.contentType}</span>
                </>
              }
            />
            {batchMax !== null ? (
              <p className="params__meta">
                This server takes at most <Mono>{batchMax}</Mono> identifiers per request (<Mono>batch_max</Mono> of{" "}
                <Mono>GET /limits</Mono>).
              </p>
            ) : null}
          </>
        ) : null}
      </Part>
      <Part id={`${endpoint.anchor}-try`} title="Try it">
        <RequestCode origin={origin} spec={spec} what={`${endpoint.key}, the request`} />
        <TryIt
          endpoint={endpoint}
          spec={spec}
          setSpec={setSpec}
          reset={() => {
            setSpec(example);
          }}
          origin={origin}
          organisms={organisms}
        />
      </Part>
      <Part title="Response">
        <Answers endpoint={endpoint} />
        {success?.media.map((m) =>
          m.schema && document.components?.schemas?.[m.schema] ? (
            <SchemaLink key={m.type} document={document} name={m.schema} />
          ) : m.schema ? (
            <SchemaPart
              key={m.type}
              document={document}
              name={m.schema}
              title={
                <>
                  Fields of the answer: <Mono strong>{m.schema}</Mono>
                </>
              }
            />
          ) : m.columns.length ? (
            <div key={m.type} className="schema">
              <p className="schema__title">
                Columns of the table: <Mono strong>{m.type}</Mono>{" "}
                <span className="schema__count">{counted(m.columns.length, "column")}</span>
              </p>
              <TableColumns media={m} />
            </div>
          ) : null,
        )}
      </Part>
      {media.length && raw !== null ? (
        <Part title={other === null ? "The recorded answer of this request" : "A recorded answer"}>
          {asks && inView !== null && asks !== inView ? (
            <p className="endpoint__for">
              For <em>{organismName(asks)}</em>
              {other === null ? ", as the document records it" : ""}.
            </p>
          ) : null}
          {media.map((m) => (
            <RecordedAnswer key={m.type} raw={raw} endpoint={endpoint} media={m} request={other} origin={origin} />
          ))}
        </Part>
      ) : null}
    </>
  );
}

export function EndpointSection({
  document,
  endpoint,
  example,
  recorded,
  origin,
  organisms,
  open,
  onToggle,
  preset = null,
  releases = null,
  batchMax = null,
  raw = null,
  inView = null,
}: {
  document: OpenApiDocument;
  endpoint: Endpoint;
  /** The example request of this server. */
  example: RequestSpec;
  /** The request the document recorded its answer of (null: none recorded). */
  recorded: RequestSpec | null;
  origin: string;
  organisms: string[];
  /** Whether the row is open to its reference. */
  open: boolean;
  onToggle: () => void;
  /** A request set into the console from elsewhere on the page (each new one replaces what is typed there). */
  preset?: RequestSpec | null;
  /** The releases of the graph the examples ask (null: not known yet). */
  releases?: ReleaseRange | null;
  /** This server's `batch_max` (null: not known yet). */
  batchMax?: number | null;
  /** The document's text as sent (its recorded answers are read from it exactly). */
  raw?: string | null;
  /** The organism in view (the masthead's), to say for which graph an example is where it asks another. */
  inView?: string | null;
}) {
  // The console starts from the example (a new example is drawn as a new endpoint: the page keys it by its request).
  const [spec, setSpec] = useState(preset ?? example);
  const [presetShown, setPresetShown] = useState(preset);
  if (preset !== presetShown) {
    setPresetShown(preset);
    if (preset) setSpec(preset);
  }
  const titleId = useId();
  const bodyId = `${endpoint.anchor}-body`;
  return (
    <article className={`endpoint${open ? " endpoint--open" : ""}`} id={endpoint.anchor} aria-labelledby={titleId}>
      <div className="endpoint__row">
        <h3 id={titleId} className="endpoint__title">
          <button
            type="button"
            className="endpoint__toggle"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-describedby={`${bodyId}-summary`}
            onClick={onToggle}
          >
            <FoldChevron />
            <span className={`method method--${endpoint.method.toLowerCase()}`}>{endpoint.method}</span>{" "}
            <code className="endpoint__path">
              <PathText path={endpoint.path} />
            </code>
          </button>
        </h3>
        <span className="endpoint__counts">{countsOf(endpoint)}</span>
        <p className="endpoint__summary" id={`${bodyId}-summary`}>
          <Prose literal text={endpoint.summary} />
        </p>
      </div>
      {open ? (
        <div className="endpoint__body" id={bodyId}>
          <EndpointBody
            document={document}
            endpoint={endpoint}
            spec={spec}
            setSpec={setSpec}
            example={example}
            recorded={recorded}
            origin={origin}
            organisms={organisms}
            releases={releases}
            batchMax={batchMax}
            raw={raw}
            inView={inView}
          />
        </div>
      ) : null}
    </article>
  );
}
