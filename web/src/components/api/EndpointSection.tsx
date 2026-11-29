// One endpoint of the API, read from the OpenAPI document: folded to one row (its method and path, its summary and its
// counts) that opens to tabs: About (its description's first two lines, the rest on demand, then its required
// parameters, each a line with the rest of its text on demand, its optional ones folded under their count, and its
// body), Try it (the request in four languages and a console that sends it), Response (its answers folded to one line,
// each status with its codes and the headers it carries, and the fields of its success open with the tab or, for a
// table, its columns) and Examples (the example request of this server and the recorded answer: one request where the
// document's recorded request answers here). The tab shown is the page's (it is written into the address).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { isAbort, send, type Exchange } from "../../api/client";
import { announce } from "../../lib/announce";
import { acceptOf, requestUrl, sameRequest, type RequestSpec } from "../../lib/apiExamples";
import { rawValueAt } from "../../lib/jsonView";
import {
  fieldsOf,
  firstSentence,
  schemaDescription,
  isEndpointTab,
  type Endpoint,
  type EndpointTab,
  type Header,
  type Media,
  type OpenApiDocument,
  type Parameter,
} from "../../lib/openapi";
import { organismName } from "../../lib/organismNames";
import { usePhone } from "../../lib/usePhone";
import { Button, Mono, Prose } from "../ui";
import { HoverCard, Hint } from "../v2/HoverCard";
import { Tabs } from "../v2/Tabs";
import { AnswerSample, type Sample } from "./AnswerSample";
import { CodeTabs } from "./CodeTabs";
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

/** A disclosure whose content is made on its first opening (the fields of a large schema are many); `initial`: open
 *  from the start (the fields of an answer, with the Response tab). */
function LazyDetails({
  summary,
  children,
  className,
  initial = false,
}: {
  summary: ReactNode;
  children: () => ReactNode;
  className: string;
  initial?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  const [opened, setOpened] = useState(initial);
  return (
    <details
      className={className}
      open={open}
      onToggle={(event) => {
        const now = event.currentTarget.open;
        if (now !== open) setOpen(now);
        if (now) setOpened(true);
      }}
    >
      <summary>{summary}</summary>
      {opened ? children() : null}
    </details>
  );
}

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A text that opens the rest of itself in place: "More" (a chevron word) opens it, its height moving from where it
 *  stood (200 ms), and "Less" folds it back (160 ms). */
function useFold(): {
  whole: boolean;
  block: RefObject<HTMLDivElement | null>;
  toggle: (label: string) => ReactNode;
} {
  const block = useRef<HTMLDivElement>(null);
  const [whole, setWhole] = useState(false);
  const before = useRef<number | null>(null);
  // The change of height moves from the height before to the height now.
  useLayoutEffect(() => {
    const element = block.current;
    const from = before.current;
    before.current = null;
    if (!element || from === null || reducedMotion() || typeof element.animate !== "function") return;
    const to = element.getBoundingClientRect().height;
    if (Math.abs(to - from) > 1)
      element.animate([{ height: `${String(from)}px` }, { height: `${String(to)}px` }], {
        duration: whole ? 200 : 160,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      });
  }, [whole]);
  const toggle = (label: string) => (
    <button
      type="button"
      className="caption-more__toggle endpoint__more"
      aria-expanded={whole}
      aria-label={`${whole ? "Less" : "More"} of ${label}`}
      onClick={() => {
        before.current = block.current?.getBoundingClientRect().height ?? null;
        setWhole(!whole);
      }}
    >
      {whole ? "Less" : "More"}
    </button>
  );
  return { whole, block, toggle };
}

/** An endpoint's description: its first two lines, and where there is more, "More" opens the rest in place. */
function Description({ text }: { text: string }) {
  const { whole, block, toggle } = useFold();
  const [more, setMore] = useState(false);
  // Whether the text is longer than its two lines, measured where it is drawn (and again as its width changes).
  useLayoutEffect(() => {
    const element = block.current?.firstElementChild;
    if (!(element instanceof HTMLElement) || whole) return;
    const measure = () => {
      setMore(element.scrollHeight > element.clientHeight + 1);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
    };
  }, [whole, text, block]);
  return (
    <div className="endpoint__about" ref={block}>
      <p className={`endpoint__description${whole ? " endpoint__description--whole" : ""}`}>
        <Prose literal text={text} />
      </p>
      {more || whole ? toggle("the description") : null}
    </div>
  );
}

/** A schema's description, whole, a paragraph each: it stands inside a part a press opened, so nothing of it is
 *  folded further (no disclosure inside a disclosure).
 *  @internal */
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

/** The parameters: the required ones listed, the optional ones folded under their count. */
function Parameters({ parameters, releases }: { parameters: Parameter[]; releases: ReleaseRange | null }) {
  const required = parameters.filter((p) => p.required);
  const optional = parameters.filter((p) => !p.required);
  return (
    <>
      {required.length ? <ParameterRows parameters={required} releases={releases} /> : null}
      {optional.length ? (
        <details className="params__optional">
          <summary>{counted(optional.length, "optional parameter")}</summary>
          <ParameterRows parameters={optional} releases={releases} />
        </details>
      ) : null}
    </>
  );
}

/** Each parameter on one line (name, type, required, where, the first sentence of its text); the rest on demand. */
function ParameterRows({ parameters, releases }: { parameters: Parameter[]; releases: ReleaseRange | null }) {
  return (
    <ul className="params">
      {parameters.map((p) => {
        const { first, rest } = firstSentence(p.description);
        const head = (
          <>
            <span className="params__head">
              <Mono strong>{p.name}</Mono>
              <span className="params__type">
                <Mono>{p.type}</Mono>
              </span>
              <span className={`params__flag ${p.required ? "params__flag--required" : ""}`}>
                {p.required ? "required" : "optional"}
              </span>
              <span className="params__in">in {p.in}</span>
            </span>
            <span className="params__first">
              <Prose literal text={first} />
            </span>
          </>
        );
        const more = rest !== "" || p.default !== undefined || p.bounds !== null || isRelease(p);
        return (
          <li key={`${p.in}-${p.name}`} className="params__row">
            {more ? (
              <details className="params__fold">
                <summary>{head}</summary>
                <p className="params__text">
                  {rest ? <Prose literal text={rest} /> : null} <ParameterMeta p={p} releases={releases} />
                </p>
              </details>
            ) : (
              <div className="params__plain">{head}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const NOTHING_SEEN: ReadonlySet<string> = new Set();

/** The fields of a schema, and below them, each named schema they hold (once), to the depth given. */
function SchemaFields({
  document,
  name,
  seen = NOTHING_SEEN,
  depth = 0,
}: {
  document: OpenApiDocument;
  name: string;
  seen?: ReadonlySet<string>;
  depth?: number;
}) {
  const fields = fieldsOf(document, name);
  const here = new Set(seen).add(name);
  const nested = [...new Set(fields.flatMap((f) => f.refs))].filter(
    (r) => !here.has(r) && fieldsOf(document, r).length,
  );
  const after = new Set([...here, ...nested]);
  return (
    <div className="schema">
      <dl className="schema__fields">
        {fields.map((f) => (
          <div key={f.name} className="schema__row">
            <dt>
              <Mono strong>{f.name}</Mono> <span className="schema__type mono">{f.type}</span>
              {f.required ? null : <span className="schema__optional">optional</span>}
            </dt>
            <dd>
              <Prose literal text={f.description} />
            </dd>
          </div>
        ))}
      </dl>
      {depth < 4
        ? nested.map((r) => (
            <LazyDetails
              key={r}
              className="schema__nested"
              summary={
                <>
                  <Mono strong>{r}</Mono>{" "}
                  <span className="schema__count">{counted(fieldsOf(document, r).length, "field")}</span>
                </>
              }
            >
              {() => (
                <>
                  {schemaDescription(document, r) ? <SchemaAbout text={schemaDescription(document, r)} /> : null}
                  <SchemaFields document={document} name={r} seen={after} depth={depth + 1} />
                </>
              )}
            </LazyDetails>
          ))
        : null}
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
        <Button type="submit" variant="primary" disabled={state.state === "loading"}>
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

/** A recorded answer of the document, as its text is written there (no number written again), read from the
 *  document's text only when it is opened. Where the example above is the request it was recorded for, it is that
 *  request's answer; else (this server does not hold that request's organism) it says which request it answers. */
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
  const read = () =>
    rawValueAt(raw, ["paths", endpoint.path, method, "responses", "200", "content", media.type, "example"]);
  const noun = table ? "table" : "answer";
  return (
    <LazyDetails
      className="schema__nested endpoint__recorded"
      summary={
        request === null ? (
          <>The recorded {noun} of this request</>
        ) : (
          <>
            A recorded {noun} <span className="schema__count">of another request</span>
          </>
        )
      }
    >
      {() => {
        const text = read();
        if (text === null) return <p className="muted">The document holds no recorded answer here.</p>;
        return (
          <>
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
          </>
        );
      }}
    </LazyDetails>
  );
}

/** Headers in a line, each its name with the document's description on a hover card. */
function HeaderNames({ headers }: { headers: Header[] }) {
  return (
    <span className="api-headers">
      {headers.map((h, i) => (
        <span key={h.name} className="api-headers__item">
          {i ? <span aria-hidden="true"> · </span> : null}
          <HoverCard
            className="api-header"
            triggerClassName="api-header__trigger"
            label={`${h.name}: the header`}
            trigger={<Mono>{h.name}</Mono>}
          >
            <p>
              <Mono strong>{h.name}</Mono>
            </p>
            <p>
              <Prose literal text={h.description || "The document does not describe it."} />
            </p>
          </HoverCard>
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

/** The answers of an endpoint folded to one line (its success and the statuses of its refusals); open, each status
 *  with its codes and the headers the document declares for it: those every refusal carries once, under the list,
 *  and each status's others under it. */
export function Answers({ endpoint }: { endpoint: Endpoint }) {
  const answers = endpoint.answers;
  const success = answers.find((a) => a.status.startsWith("2"));
  const failures = answers.filter((a) => Number(a.status) >= 400);
  // The schema every failure answers with, when they share one (the error envelope): named once, not on each row.
  const errorSchema =
    failures.length && failures.every((a) => a.schema && a.schema === failures[0]?.schema)
      ? (failures[0]?.schema ?? null)
      : null;
  const refusalHeaders = failures.length > 1 ? sharedBy(failures) : [];
  const own = (a: { status: string; headers: Header[] }) =>
    Number(a.status) >= 400 ? a.headers.filter((h) => !refusalHeaders.some((r) => r.name === h.name)) : a.headers;
  const codes = failures.reduce((n, a) => n + a.codes.length, 0);
  return (
    <details className="answers-fold">
      <summary>
        <span className="answers-fold__label">Answers</span>{" "}
        {success ? (
          <>
            <Mono strong>{success.status}</Mono> {success.media.map((m) => m.schema ?? m.type).join(" or ")}
          </>
        ) : null}
        {failures.length ? (
          <span className="answers-fold__refusals">
            {" "}
            · refusals <Mono>{failures.map((a) => a.status).join(" ")}</Mono> ({counted(codes, "code")})
          </span>
        ) : null}
      </summary>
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
    </details>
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

export function EndpointSection({
  document,
  endpoint,
  example,
  recorded,
  origin,
  organisms,
  open,
  onToggle,
  tab,
  onTab,
  preset = null,
  releases = null,
  batchMax = null,
  raw = null,
  sample = null,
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
  /** Whether the row is open to its tabs. */
  open: boolean;
  onToggle: () => void;
  /** The tab shown (the page's: it is kept in the address), and a choice of another. */
  tab: EndpointTab;
  onTab: (tab: EndpointTab) => void;
  /** A request set into the console from elsewhere on the page (each new one replaces what is typed there). */
  preset?: RequestSpec | null;
  /** The releases of the graph the examples ask (null: not known yet). */
  releases?: ReleaseRange | null;
  /** This server's `batch_max` (null: not known yet). */
  batchMax?: number | null;
  /** The document's text as sent (its recorded answers are read from it exactly). */
  raw?: string | null;
  /** An answer of this server shown in Response, as JSON or drawn (the convert endpoint's: the first request). */
  sample?: Sample | null;
  /** The organism in view (the masthead's), to say for which graph an example is where it asks another. */
  inView?: string | null;
}) {
  const phone = usePhone();
  // The graph the example asks (its organism in the path), if it asks one.
  const asks = example.pathNames.includes("organism") ? (example.values["organism"] ?? null) : null;
  // The console starts from the example (a new example is drawn as a new endpoint: the page keys it by its request).
  const [spec, setSpec] = useState(preset ?? example);
  const [presetShown, setPresetShown] = useState(preset);
  if (preset !== presetShown) {
    setPresetShown(preset);
    if (preset) setSpec(preset);
  }
  const success = endpoint.answers.find((a) => a.status.startsWith("2"));
  const titleId = useId();
  const bodyId = `${endpoint.anchor}-body`;
  const media = raw !== null ? (success?.media.filter((m) => m.recorded) ?? []) : [];
  // The recorded answer is the example's own answer where the example is the request it was recorded for.
  const other = recorded !== null && sameRequest(recorded, example) ? null : recorded;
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
            <span className="endpoint__chevron" aria-hidden="true" />
            <span className={`method method--${endpoint.method.toLowerCase()}`}>{endpoint.method}</span>{" "}
            <code className="endpoint__path">
              <PathText path={endpoint.path} />
            </code>
          </button>
        </h3>
        <span className="endpoint__counts">{countsOf(endpoint)}</span>
        <a className="endpoint__anchor" href={`#${endpoint.anchor}`} aria-label={`Link to ${endpoint.key}`}>
          #
        </a>
        <p className="endpoint__summary" id={`${bodyId}-summary`}>
          <Prose literal text={endpoint.summary} />
        </p>
      </div>
      {open ? (
        <div className="endpoint__body" id={bodyId}>
          <Tabs
            label={`${endpoint.key}, in detail`}
            className="endpoint__tabs"
            value={tab}
            onChange={(id) => {
              if (isEndpointTab(id)) onTab(id);
            }}
            items={[
              {
                id: "about",
                label: "About",
                panel: () => (
                  <div className="endpoint__spec">
                    {endpoint.description ? <Description text={endpoint.description} /> : null}
                    {endpoint.parameters.length ? (
                      <Parameters parameters={endpoint.parameters} releases={releases} />
                    ) : (
                      <p className="params__meta">This endpoint takes no parameter.</p>
                    )}
                    {endpoint.body?.schema ? (
                      <LazyDetails
                        className="schema__nested schema__nested--top"
                        summary={
                          <>
                            Body: <Mono strong>{endpoint.body.schema}</Mono>{" "}
                            <span className="schema__count">
                              {endpoint.body.contentType},{" "}
                              {counted(fieldsOf(document, endpoint.body.schema).length, "field")}
                            </span>
                          </>
                        }
                      >
                        {() => {
                          const name = endpoint.body?.schema ?? "";
                          return (
                            <>
                              {schemaDescription(document, name) ? (
                                <SchemaAbout text={schemaDescription(document, name)} />
                              ) : null}
                              {batchMax !== null ? (
                                <p className="params__meta">
                                  This server takes at most <Mono>{batchMax}</Mono> identifiers per request (
                                  <Mono>batch_max</Mono> of <Mono>GET /limits</Mono>).
                                </p>
                              ) : null}
                              <SchemaFields document={document} name={name} />
                            </>
                          );
                        }}
                      </LazyDetails>
                    ) : null}
                  </div>
                ),
              },
              {
                id: "try",
                label: "Try it",
                panel: () => (
                  <div className="endpoint__run endpoint__run--console">
                    <CodeTabs origin={origin} spec={spec} what={`${endpoint.key}, the request`} />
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
                  </div>
                ),
              },
              {
                id: "response",
                label: "Response",
                panel: () => (
                  <div className="endpoint__spec">
                    <Answers endpoint={endpoint} />
                    {success?.media.map((m) =>
                      m.schema ? (
                        <LazyDetails
                          key={m.type}
                          className="schema__nested schema__nested--top"
                          initial={!phone}
                          summary={
                            <>
                              Fields of the answer: <Mono strong>{m.schema}</Mono>{" "}
                              <span className="schema__count">
                                {counted(fieldsOf(document, m.schema).length, "field")}
                              </span>
                            </>
                          }
                        >
                          {() => {
                            const name = m.schema ?? "";
                            return (
                              <>
                                {schemaDescription(document, name) ? (
                                  <SchemaAbout text={schemaDescription(document, name)} />
                                ) : null}
                                <SchemaFields document={document} name={name} />
                              </>
                            );
                          }}
                        </LazyDetails>
                      ) : m.columns.length ? (
                        <LazyDetails
                          key={m.type}
                          className="schema__nested schema__nested--top"
                          summary={
                            <>
                              Columns of the table: <Mono strong>{m.type}</Mono>{" "}
                              <span className="schema__count">{counted(m.columns.length, "column")}</span>
                            </>
                          }
                        >
                          {() => <TableColumns media={m} />}
                        </LazyDetails>
                      ) : null,
                    )}
                    {sample ? <AnswerSample origin={origin} sample={sample} /> : null}
                  </div>
                ),
              },
              {
                id: "examples",
                label: "Examples",
                panel: () => (
                  <div className="endpoint__run">
                    {asks && inView !== null && asks !== inView ? (
                      <p className="endpoint__for">
                        For <em>{organismName(asks)}</em>
                        {other === null && recorded !== null ? ", as the document records it" : ""}.
                      </p>
                    ) : null}
                    <CodeTabs origin={origin} spec={example} what={`${endpoint.key}, an example of this server`} />
                    {media.map((m) =>
                      raw !== null ? (
                        <RecordedAnswer
                          key={m.type}
                          raw={raw}
                          endpoint={endpoint}
                          media={m}
                          request={other}
                          origin={origin}
                        />
                      ) : null,
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      ) : null}
    </article>
  );
}
