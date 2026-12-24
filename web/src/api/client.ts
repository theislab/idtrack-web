// The one place the frontend talks to the api. Every answer is read as the api sent it: the parsed JSON for the
// views, and the raw text beside it, so that what is exported or shown "as sent" is the api's own bytes. Every JSON
// answer is checked against the shape the api's document gives it before a page reads it (./shape.ts), so that an
// answer of another form is a stated fault, never a page that breaks. Answers that are pure functions of the graph and
// the arguments (everything but /health, /status and the batch) are asked once per page session and shared: two views
// that need one answer make one request, and a view seen again is drawn from the answer already held.
import { firstOf } from "../lib/signals";
import { RESPONSES } from "./shapes";
import { shapeProblem, type Shape } from "./shape";
import type {
  BatchRequest,
  BatchResponse,
  ChangesResponse,
  ConversionResult,
  ConvertQuery,
  CrosswalksResponse,
  EvidenceCheckQuery,
  EvidenceCheckResponse,
  ErrorBody,
  DatabasesResponse,
  EachDatabaseResponse,
  FinalDatabasesResponse,
  GeneLife,
  HealthResponse,
  HistoryResponse,
  JoinRequest,
  JoinResponse,
  LayersResponse,
  LineagesResponse,
  LimitsResponse,
  DatingRequest,
  GenesRequest,
  GenesResponse,
  DatingResponse,
  StatusResponse,
  GenesAroundResponse,
  GenesNamedResponse,
  NamesNearResponse,
  OrganismsResponse,
  ReleasesResponse,
  VersionResponse,
  VocabularyResponse,
} from "./types";

/** Where the api is: the same origin as the page (the api serves the built frontend, or Vite forwards /api). */
export const API_BASE = "/api/v1";

/** The longest the server takes before it begins to answer, in ms: a search's wait for its turn and the time of one
 *  request, as `/limits` gives them (these, until it is read). */
let longest = 35_000;
/** What a question and its answer take on the way beside that: a slow line's round trips, and the bytes a ms of the
 *  slowest line that a long question is given the time to go up on. */
const ON_THE_WAY_MS = 5000;
const SLOWEST_UP = 8;
/** An answer on its way whose next bytes do not come for so long has lost its connection. */
const BYTES_WITHIN_MS = 20_000;
/** How long a request that a press sent as it is written (`send`) is waited for. */
const SENT_WITHIN_MS = 120_000;

export interface Answer<T> {
  data: T;
  /** The body as the api sent it. */
  raw: string;
  requestId: string | null;
  /** The answer's `Server-Timing` header as sent (the server's own times, in ms; lib/serverTiming.ts reads it), or
   *  null when the answer has none. */
  serverTiming: string | null;
  /** What the visitor has left of the server, as sent (its `RateLimit` header; lib/list/allowance.ts reads it). */
  rateLimit?: string | null;
  /** The graph that answered (`Idtrack-Graph-Digest`, its content digest), where the answer names one. */
  graphDigest?: string | null;
}

/** The api answered with an error (`{"error": {...}}`). */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ErrorBody;
  /** The seconds the api asks to wait before asking again (`Retry-After`), or null. */
  readonly retryAfter: number | null;
  /** When the refusal arrived (`Date.now()`), from which the wait of `retryAfter` is counted. */
  readonly receivedAt: number;
  constructor(status: number, body: ErrorBody, retryAfter: number | null) {
    super(body.message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
    this.retryAfter = retryAfter;
    this.receivedAt = Date.now();
  }
}

/** No answer from the api: the browser offline, the network, a connection that died without a word, the server down, or a
 *  proxy answering for it (a gateway's 502, 503 or 504, whose status and `Retry-After` are kept). */
export class UnreachableError extends Error {
  /** The status of what answered in the api's place (a gateway), or null where nothing answered. */
  readonly status: number | null;
  /** The browser said it was offline when the request failed (`navigator.onLine`). */
  readonly offline: boolean;
  /** The seconds the gateway asks to wait before asking again (`Retry-After`), or null. */
  readonly retryAfter: number | null;
  /** Nothing was heard of the request for longer than the server takes, and it was given up (`listening`). */
  readonly silent: boolean;
  /** When the failure came (`Date.now()`), from which a wait is counted. */
  readonly receivedAt: number;
  constructor(
    message: string,
    status: number | null = null,
    offline = false,
    retryAfter: number | null = null,
    silent = false,
  ) {
    super(message);
    this.name = "UnreachableError";
    this.silent = silent;
    this.status = status;
    this.offline = offline;
    this.retryAfter = retryAfter;
    this.receivedAt = Date.now();
  }
}

/** The seconds of a `Retry-After` header given in seconds, or null (none, a date, or not a positive number). */
function retryAfterOf(response: Response): number | null {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/** The browser says it has no network (`navigator.onLine` is false). */
export function browserOffline(): boolean {
  return typeof navigator !== "undefined" && !navigator.onLine;
}

/** An answer that is not what the api's document promises (a fault, never expected). */
export class UnexpectedAnswerError extends Error {
  readonly status: number;
  /** The request whose answer it was (`x-request-id`), when the api named it. */
  readonly requestId: string | null;
  constructor(message: string, status: number, requestId: string | null = null) {
    super(message);
    this.name = "UnexpectedAnswerError";
    this.status = status;
    this.requestId = requestId;
  }
}

export type AnyRequestError = ApiError | UnreachableError | UnexpectedAnswerError;

export function isRequestError(error: unknown): error is AnyRequestError {
  return error instanceof ApiError || error instanceof UnreachableError || error instanceof UnexpectedAnswerError;
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** The error of a request that nobody waits for any more. */
const whyAborted = (signal: AbortSignal | undefined): Error =>
  signal?.reason instanceof Error ? signal.reason : new DOMException("Aborted", "AbortError");

type QueryValue = string | number | boolean | null | undefined;

/** The query of `genes-named`, as the page sends it and as the lanes' signature line writes it: letter case folded
 *  only where it is asked (the api's default is as written), the release only where one is asked. */
export function genesNamedQuery(name: string, foldCase: boolean, release: number | null): Record<string, QueryValue> {
  return { name, fold_case: foldCase ? true : null, release };
}

/** The query string: values that are `null`, `undefined` or `""` are left out (the api's defaults hold then). */
export function queryString(query: Record<string, QueryValue>): string {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === "") continue;
    parameters.set(key, String(value));
  }
  const text = parameters.toString();
  return text ? `?${text}` : "";
}

function isErrorBody(value: unknown): value is { error: ErrorBody } {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = value.error;
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

interface RequestOptions {
  method?: "GET" | "POST";
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal | undefined;
  /** `json` (default) parses the body; `text` keeps it as text (a TSV). */
  expect?: "json" | "text";
  /** The shape the parsed answer must have (default: the document's shape of the endpoint, `endpoint`). */
  shape?: Shape;
  /** The endpoint as the document names it (`GET /organisms/{organism}`), whose shape the answer is checked against. */
  endpoint?: string;
  /** Another address that serves the same answer (`askApart`). */
  at?: string;
  /** `no-cache`: the browser asks the api again (revalidating its copy by its ETag) rather than answer from its cache. */
  cache?: RequestCache;
}

/** The fault of an answer whose form is not the endpoint's (null: it has the form). */
function answerProblem(data: unknown, options: RequestOptions): string | null {
  const shape = options.shape ?? (options.endpoint ? RESPONSES[options.endpoint] : undefined);
  if (!shape) return null;
  const problem = shapeProblem(data, shape);
  return problem === null
    ? null
    : `The answer of ${options.endpoint ?? "the API"} is not of the form its document gives: ${problem}.`;
}

/** After a silence the requests go on another connection than the one that died, which a browser may take for alive for
 *  minutes: it keeps the connections that carry credentials apart from those that do not. The API reads none. */
let apart = false;

/** Listens for a request on its way, since a connection can die without a word to the browser (a tunnel, a change of
 *  network): it is given up, by its signal, once nothing was heard of it for longer than the server takes to answer
 *  (`first`, then BYTES_WITHIN_MS for each part of the answer), and as soon as the browser says that its network is back,
 *  because what was sent before it went is lost with its connection. */
function listening(first: number) {
  const controller = new AbortController();
  const lost = () => {
    if (!controller.signal.aborted) apart = !apart;
    controller.abort();
  };
  let timer = setTimeout(lost, first);
  if (typeof window !== "undefined") window.addEventListener("online", lost);
  return {
    signal: controller.signal,
    heard: () => {
      clearTimeout(timer);
      timer = setTimeout(lost, BYTES_WITHIN_MS);
    },
    end: () => {
      clearTimeout(timer);
      if (typeof window !== "undefined") window.removeEventListener("online", lost);
    },
  };
}

/** The text of an answer; `heard` at every part of it that comes. */
async function textOf(response: Response, heard: () => void): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    heard();
    text += decoder.decode(value, { stream: true });
  }
}

/** Why a request came to nothing: the connection's fault, never the question's. */
function lostRequest(silent: boolean, status: number | null = null): UnreachableError {
  if (browserOffline()) return new UnreachableError("The browser is offline.", null, true);
  if (silent) return new UnreachableError("No answer came from the API.", status, false, null, true);
  return new UnreachableError(
    status === null ? "The API cannot be reached." : "The connection to the API broke while it answered.",
    status,
  );
}

/** The answer of a request the page itself sent before its code came (index.html), taken over once: whoever asks the
 *  same address first gets it, and gives it up with its own signal. One that came to nothing is asked again. */
function takeEarly(url: string, init: RequestInit): Promise<Response> | null {
  const early = typeof window === "undefined" ? undefined : window.idtrackEarly?.[url];
  if (!early || init.method !== "GET" || init.cache) return null;
  delete window.idtrackEarly?.[url];
  const { signal } = init;
  const stop = () => early.stop.abort(signal?.reason);
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  return early.response.catch((error: unknown) => {
    if (signal?.aborted) throw error;
    return fetch(url, init);
  });
}

/** The endpoints that search, as the server counts them (`SEARCH_PATH`, api/idtrack_web_api/guard.py). */
const SEARCHES = /^\/organisms\/[^/]+\/(convert|dating|genes|join|names)/;
/** The searches of a page's further parts, which give way to those of what is read first: the last is asked last. */
const LATER = ["/each-database", "/evidence-check"];

/** The searches of the page stand in one line, because the server takes few of one visitor at once and refuses the next
 *  (`rate_concurrent_searches`): two are on their way at most, fewer where the server says so. */
let places = 2;
const onTheirWay = new Set<object>();
const line: { later: number; go: () => void }[] = [];

function letGo(): void {
  while (onTheirWay.size < places && line.length)
    line
      .sort((a, b) => a.later - b.later)
      .shift()
      ?.go();
}

/** Ask in turn. A search of a further part lets those asked in the same moment stand in the line before it; one that
 *  nobody waits for any more leaves it, or gives its place up. */
function inTurn<T>(path: string, signal: AbortSignal | undefined, run: () => Promise<T>): Promise<T> {
  const later = LATER.findIndex((end) => path.endsWith(end)) + 1;
  return new Promise((resolve, reject) => {
    const mine = {
      later,
      go: () => {
        onTheirWay.add(mine);
        run().then(resolve, reject).finally(leave);
      },
    };
    const leave = () => {
      onTheirWay.delete(mine);
      if (line.includes(mine)) line.splice(line.indexOf(mine), 1);
      letGo();
    };
    signal?.addEventListener("abort", () => {
      reject(whyAborted(signal));
      leave();
    });
    const stand = () => {
      if (signal?.aborted) {
        reject(whyAborted(signal));
        return;
      }
      line.push(mine);
      letGo();
    };
    if (later) setTimeout(stand);
    else stand();
  });
}

const request = (path: string, options: RequestOptions = {}): Promise<Answer<unknown>> =>
  SEARCHES.test(path) ? inTurn(path, options.signal, () => ask(path, options)) : ask(path, options);

async function ask(path: string, options: RequestOptions): Promise<Answer<unknown>> {
  const url = options.at ?? API_BASE + path + queryString(options.query ?? {});
  const init: RequestInit = { method: options.method ?? "GET", headers: { Accept: "application/json" } };
  if (options.cache) init.cache = options.cache;
  if (apart) init.credentials = "omit";
  let sent = 0;
  if (options.body !== undefined) {
    const body = JSON.stringify(options.body);
    sent = body.length;
    init.body = body;
    init.headers = { Accept: "application/json", "Content-Type": "application/json" };
  }
  const line = listening(longest + ON_THE_WAY_MS + sent / SLOWEST_UP);
  init.signal = options.signal ? firstOf(options.signal, line.signal) : line.signal;
  let response: Response | null = null;
  let raw: string;
  try {
    response = await (takeEarly(url, init) ?? fetch(url, init));
    line.heard();
    raw = await textOf(response, line.heard);
  } catch (error) {
    if (options.signal?.aborted) throw error; // the caller cancelled: not an error to show
    throw lostRequest(line.signal.aborted, response?.status);
  } finally {
    line.end();
  }
  const requestId = response.headers.get("x-request-id");
  const of = {
    raw,
    requestId,
    serverTiming: response.headers.get("server-timing"),
    rateLimit: response.headers.get("ratelimit"),
    graphDigest: response.headers.get("idtrack-graph-digest"),
  };
  const isJson = (response.headers.get("content-type") ?? "").startsWith("application/json");
  if (!response.ok) {
    let parsed: unknown = null;
    if (isJson) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    // A gateway's status without the id every answer of the api carries: a proxy answered because the api did not (in the
    // api's own form, where it is the site's: deploy/Caddyfile), its status and wait kept.
    const inItsPlace = [502, 503, 504].includes(response.status) && !requestId;
    if (isErrorBody(parsed) && !inItsPlace) throw new ApiError(response.status, parsed.error, retryAfterOf(response));
    if ([502, 503, 504].includes(response.status) || !requestId) {
      throw new UnreachableError(
        `The server in front of the API answered ${response.status}.`,
        response.status,
        false,
        retryAfterOf(response),
      );
    }
    throw new UnexpectedAnswerError(`The API answered ${response.status} without an error body.`, response.status);
  }
  if (options.expect === "text") return { data: raw, ...of };
  if (!isJson) {
    throw new UnexpectedAnswerError("The API answered with something that is not JSON.", response.status, requestId);
  }
  let data: unknown;
  try {
    data = JSON.parse(raw) as unknown;
  } catch {
    throw new UnexpectedAnswerError("The API’s answer is not valid JSON.", response.status, requestId);
  }
  const problem = answerProblem(data, options);
  if (problem !== null) throw new UnexpectedAnswerError(problem, response.status, requestId);
  readBounds(path, data);
  return { data, ...of };
}

/** How long the server takes at most, and how many searches of a visitor at once, is its own to say (`/limits`). */
function readBounds(path: string, data: unknown): void {
  if (path !== "/limits") return;
  const { queue_seconds, request_seconds, rate_concurrent_searches: most } = data as LimitsResponse;
  longest = (queue_seconds + request_seconds) * 1000;
  places = Math.min(2, most || 2);
}

// The answers held for the page session: each by its address, shared by every view that asks while it is on its way
// and kept once it came (the oldest let go beyond MAX_HELD answers or MAX_HELD_BYTES of text). A request is cancelled
// only when every view that waited for it has gone.
interface Held {
  promise: Promise<Answer<unknown>>;
  controller: AbortController;
  waiting: number;
  settled: boolean;
  bytes: number;
  /** An answer the server wrote into the page or served beside it, readable at once (`preloaded`). */
  preloaded?: Answer<unknown>;
}

const held = new Map<string, Held>();
const MAX_HELD = 64;
const MAX_HELD_BYTES = 24 * 1024 * 1024;

function letGoOfOldest(): void {
  let bytes = 0;
  for (const entry of held.values()) bytes += entry.bytes;
  for (const [key, entry] of held) {
    if (held.size <= MAX_HELD && bytes <= MAX_HELD_BYTES) break;
    if (!entry.settled) continue;
    held.delete(key);
    bytes -= entry.bytes;
  }
}

/** The id of the block of answers the server writes into the page it sends (`/organisms`, `/version`, `/releases`,
 *  `/limits`: a JSON object of each address and the answer's text as the api sends it; `/vocabulary`: where it is served
 *  under a name of its content, `{"at": "/assets/vocabulary-….json"}`, which the page has already asked: `takeEarly`). */
export const PRELOAD_ID = "idtrack-preload";

/** The longest the first drawing waits for an answer served beside the page (ms): on a line that slow the page is drawn
 *  without it, and it takes its place when it comes. */
const APART_WAIT_MS = 3000;

let apartReady: Promise<unknown> = Promise.resolve();

/** Settles when every answer served beside the page has come (or failed, or took APART_WAIT_MS): the app is first drawn
 *  then (main.tsx), so that no label stands as a bare code first. */
export function firstAnswersReady(): Promise<unknown> {
  return apartReady;
}

/** Ask for an answer where the page says it is served; where that address is gone (a page of an earlier server), or
 *  answers anything else than the endpoint's form, ask the endpoint. */
async function askApart(path: string, at: string, signal: AbortSignal): Promise<Answer<unknown>> {
  const endpoint = `GET ${path}`;
  try {
    return await request(path, { endpoint, signal, at });
  } catch (error) {
    if (signal.aborted) throw error;
    return request(path, { endpoint, signal });
  }
}

/** Hold the answers the server wrote into the page, as if asked already, and ask for those it serves beside it: the
 *  first paint waits for no request of the api. An answer that is not of its endpoint's form is left to be asked as any
 *  other. */
export function holdPreloaded(
  root: Pick<Document, "getElementById"> | null = typeof document === "undefined" ? null : document,
): number {
  const text = root?.getElementById(PRELOAD_ID)?.textContent;
  if (!text) return 0;
  let texts: unknown;
  try {
    texts = JSON.parse(text);
  } catch {
    return 0;
  }
  if (typeof texts !== "object" || texts === null) return 0;
  let count = 0;
  const apart: Promise<unknown>[] = [];
  for (const [key, raw] of Object.entries(texts as Record<string, unknown>)) {
    if (!key.startsWith(API_BASE) || held.has(key)) continue;
    if (typeof raw === "object" && raw !== null && "at" in raw && typeof raw.at === "string") {
      const at = raw.at;
      apart.push(
        shared(key, (signal) => askApart(key.slice(API_BASE.length), at, signal), {}).then((answer) => {
          const entry = held.get(key);
          if (entry) entry.preloaded = answer;
        }),
      );
      continue;
    }
    if (typeof raw !== "string") continue;
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    if (answerProblem(data, { endpoint: `GET ${key.slice(API_BASE.length)}` }) !== null) continue;
    readBounds(key.slice(API_BASE.length), data);
    const answer: Answer<unknown> = { data, raw, requestId: null, serverTiming: null };
    held.set(key, {
      promise: Promise.resolve(answer),
      controller: new AbortController(),
      waiting: 0,
      settled: true,
      bytes: raw.length,
      preloaded: answer,
    });
    count += 1;
  }
  if (apart.length > 0)
    apartReady = Promise.race([
      Promise.allSettled(apart),
      new Promise((resolve) => setTimeout(resolve, APART_WAIT_MS)),
    ]);
  return count;
}

/** An answer the server wrote into the page or serves beside it (`path` under the api, `/version`), at once and without a request, so that a
 *  view's first drawing already holds it (a form its organism, the privacy page the server's settings); null where the
 *  page holds none. */
export function preloaded<T = unknown>(path: string): Answer<T> | null {
  return (held.get(API_BASE + path)?.preloaded as Answer<T> | undefined) ?? null;
}

holdPreloaded();

/** The generation of the answers held: a change of the server's graphs begins a new one, and every view's read
 *  (`useRequest`) is of one generation, so that a view still showing an earlier graph's answer asks again. */
let generation = 0;
const generationListeners = new Set<() => void>();

export function answersGeneration(): number {
  return generation;
}

export function onAnswersGeneration(listener: () => void): () => void {
  generationListeners.add(listener);
  return () => {
    generationListeners.delete(listener);
  };
}

/** Forget every answer held (when the server's graphs changed, so that nothing of the earlier graphs is shown) and
 *  begin a new generation; `keep` holds answers already asked of the new graphs (by address), so they are not asked
 *  twice. */
export function forgetAnswers(keep: Record<string, Answer<unknown>> = {}): void {
  for (const entry of held.values()) if (!entry.settled) entry.controller.abort();
  held.clear();
  for (const [key, answer] of Object.entries(keep))
    held.set(key, {
      promise: Promise.resolve(answer),
      controller: new AbortController(),
      waiting: 0,
      settled: true,
      bytes: answer.raw.length,
    });
  generation += 1;
  for (const listener of generationListeners) listener();
}

/** The number of answers held (for the tests).
 *  @internal */
export function heldAnswers(): number {
  return held.size;
}

interface ShareOptions {
  signal?: AbortSignal | undefined;
  /** Ask the api again even when its answer is held (a retry, or the person asked again on purpose). */
  fresh?: boolean | undefined;
}

/** A GET whose answer is shared and held: see above. `keep` says whether an answer is worth holding (a conversion
 *  that ended in an error of its own, a time budget for example, is asked again next time). */
function shared(
  key: string,
  run: (signal: AbortSignal) => Promise<Answer<unknown>>,
  { signal, fresh }: ShareOptions,
  keep: (answer: Answer<unknown>) => boolean = () => true,
): Promise<Answer<unknown>> {
  let entry = held.get(key);
  if (entry && fresh) {
    if (!entry.settled && entry.waiting > 0) {
      // A request for it is on its way and others wait for it: asking again would only repeat it.
    } else {
      held.delete(key);
      entry = undefined;
    }
  }
  if (!entry) {
    const controller = new AbortController();
    const created: Held = { controller, waiting: 0, settled: false, bytes: 0, promise: Promise.resolve(null as never) };
    created.promise = run(controller.signal).then(
      (answer) => {
        created.settled = true;
        if (held.get(key) === created) {
          if (keep(answer)) {
            created.bytes = answer.raw.length;
            letGoOfOldest();
          } else held.delete(key);
        }
        return answer;
      },
      (error: unknown) => {
        if (held.get(key) === created) held.delete(key);
        throw error;
      },
    );
    // A request nobody waits for any more ends in an AbortError that no view reads.
    created.promise.catch(() => undefined);
    held.set(key, created);
    entry = created;
  } else {
    // The most recently used last, so that the oldest is let go first.
    held.delete(key);
    held.set(key, entry);
  }
  const current = entry;
  if (current.settled) return current.promise;
  current.waiting += 1;
  return new Promise<Answer<unknown>>((resolve, reject) => {
    let done = false;
    const leave = () => {
      if (done) return false;
      done = true;
      current.waiting -= 1;
      signal?.removeEventListener("abort", onAbort);
      return true;
    };
    function onAbort() {
      if (!leave()) return;
      if (current.waiting === 0 && !current.settled) {
        current.controller.abort();
        if (held.get(key) === current) held.delete(key);
      }
      reject(whyAborted(signal));
    }
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    current.promise.then(
      (answer) => {
        if (leave()) resolve(answer);
      },
      (error: unknown) => {
        if (leave()) reject(error instanceof Error || error instanceof DOMException ? error : new Error(String(error)));
      },
    );
  });
}

/** A GET of the api, checked against its endpoint's shape, shared and held. */
function get<T>(
  path: string,
  endpoint: string,
  share: ShareOptions,
  extra: { query?: Record<string, QueryValue>; shape?: Shape; keep?: (answer: Answer<T>) => boolean } = {},
): Promise<Answer<T>> {
  const key = API_BASE + path + queryString(extra.query ?? {});
  const options: RequestOptions = { endpoint };
  if (extra.query) options.query = extra.query;
  if (extra.shape) options.shape = extra.shape;
  // Asked again on purpose (a retry): past the browser's own cache too, so that a changed answer is seen.
  return shared(
    key,
    (signal) => request(path, { ...options, signal, ...(share.fresh ? { cache: "no-cache" as const } : {}) }),
    share,
    extra.keep as ((answer: Answer<unknown>) => boolean) | undefined,
  ) as Promise<Answer<T>>;
}

const organismPath = (organism: string) => `/organisms/${encodeURIComponent(organism)}`;

/** A conversion that ended in an error of its own (a time budget, for example), or that came without a part of what the
 *  api adds to it, is asked again, not held. */
const isWhole = ({ status, not_added: missing }: ConversionResult) => status !== "error" && !missing.length;

const share = (value: ShareOptions | undefined): ShareOptions => value ?? {};

export const api = {
  health: (signal?: AbortSignal) =>
    request("/health", { signal, endpoint: "GET /health" }) as Promise<Answer<HealthResponse>>,
  status: (signal?: AbortSignal) =>
    request("/status", { signal, endpoint: "GET /status" }) as Promise<Answer<StatusResponse>>,
  version: (options?: ShareOptions) => get<VersionResponse>("/version", "GET /version", share(options)),
  vocabulary: (options?: ShareOptions) => get<VocabularyResponse>("/vocabulary", "GET /vocabulary", share(options)),
  /** The month Ensembl published each of its releases (IDTrack's table, the same for every graph). */
  releases: (options?: ShareOptions) => get<ReleasesResponse>("/releases", "GET /releases", share(options)),
  /** What v1 of the API promises, and its changes by day. */
  changes: (options?: ShareOptions) => get<ChangesResponse>("/changes", "GET /changes", share(options)),
  limits: (options?: ShareOptions) => get<LimitsResponse>("/limits", "GET /limits", share(options)),
  organisms: (options?: ShareOptions) => get<OrganismsResponse>("/organisms", "GET /organisms", share(options)),
  finalDatabases: (organism: string, toRelease: number | null, options?: ShareOptions) =>
    get<FinalDatabasesResponse>(
      `${organismPath(organism)}/final-databases`,
      "GET /organisms/{organism}/final-databases",
      share(options),
      { query: { to_release: toRelease } },
    ),
  databases: (organism: string, options?: ShareOptions) =>
    get<DatabasesResponse>(
      `${organismPath(organism)}/databases`,
      "GET /organisms/{organism}/databases",
      share(options),
    ),
  convert: (organism: string, query: ConvertQuery, options?: ShareOptions) =>
    get<ConversionResult>(`${organismPath(organism)}/convert`, "GET /organisms/{organism}/convert", share(options), {
      query: { ...query },
      keep: ({ data }) => isWhole(data),
    }),
  /** One identifier converted into every database the graph holds at the release asked (one search per database),
   *  without the evidence, which no reader of this answer draws. */
  eachDatabase: (
    organism: string,
    query: { identifier: string; from_release: number | string | null; to_release: number; inference: boolean },
    options?: ShareOptions,
  ) =>
    get<EachDatabaseResponse>(
      `${organismPath(organism)}/convert/each-database`,
      "GET /organisms/{organism}/convert/each-database",
      share(options),
      {
        query: { ...query, evidence: false },
        keep: ({ data }) => data.conversions.every(({ result }) => isWhole(result)),
      },
    ),
  /** One identifier's answer, as convert gives it, with its evidence checked again by IDTrack (`API.verify_evidence`). */
  evidenceCheck: (organism: string, query: EvidenceCheckQuery, options?: ShareOptions) =>
    get<EvidenceCheckResponse>(
      `${organismPath(organism)}/convert/evidence-check`,
      "GET /organisms/{organism}/convert/evidence-check",
      share(options),
      { query: { ...query } },
    ),
  /** Ensembl's gene id history in a graph, counted once by the server. */
  history: (organism: string, options?: ShareOptions) =>
    get<HistoryResponse>(`${organismPath(organism)}/history`, "GET /organisms/{organism}/history", share(options)),
  /** Every gene ID of a graph by the release that lists it first, and how many of them each release lists. */
  layers: (organism: string, options?: ShareOptions) =>
    get<LayersResponse>(`${organismPath(organism)}/layers`, "GET /organisms/{organism}/layers", share(options)),
  /** The crosswalk files of the release made from a graph. */
  crosswalks: (organism: string, options?: ShareOptions) =>
    get<CrosswalksResponse>(
      `${organismPath(organism)}/crosswalks`,
      "GET /organisms/{organism}/crosswalks",
      share(options),
    ),
  /** The lineages of a graph's gene ids (whole families, at most `limit` ids), read once by the server. Checked as an
   *  object only: its thousands of small arrays are read by the lineages' layout (lib/site/lineageLayout.ts), which places
   *  only what it can, and a check of every element took a long task on a slow phone. */
  lineages: (organism: string, limit: number, options?: ShareOptions) =>
    get<LineagesResponse>(`${organismPath(organism)}/lineages`, "GET /organisms/{organism}/lineages", share(options), {
      query: { limit },
      shape: "object",
    }),
  batch: (organism: string, body: BatchRequest, signal?: AbortSignal) =>
    request(`${organismPath(organism)}/convert/batch`, {
      method: "POST",
      query: { format: "json" },
      body,
      signal,
      endpoint: "POST /organisms/{organism}/convert/batch",
    }) as Promise<Answer<BatchResponse>>,
  /** The list's dating (IDTrack's `date_list`): the releases its identifiers fit alike, and whether that dates it. */
  dating: (organism: string, body: DatingRequest, signal?: AbortSignal) =>
    request(`${organismPath(organism)}/dating`, {
      method: "POST",
      body,
      signal,
      endpoint: "POST /organisms/{organism}/dating",
    }) as Promise<Answer<DatingResponse>>,
  /** The IDs of a list of genes in several databases (IDTrack's `API.gene_to_database`). */
  geneIds: (organism: string, body: GenesRequest, signal?: AbortSignal) =>
    request(`${organismPath(organism)}/convert/genes`, {
      method: "POST",
      body,
      signal,
      endpoint: "POST /organisms/{organism}/convert/genes",
    }) as Promise<Answer<GenesResponse>>,
  /** Two lists joined (IDTrack's `API.join`): its report as JSON. */
  join: (organism: string, body: JoinRequest, signal?: AbortSignal) =>
    request(`${organismPath(organism)}/join`, {
      method: "POST",
      body,
      signal,
      endpoint: "POST /organisms/{organism}/join",
    }) as Promise<Answer<JoinResponse>>,
  /** A join as IDTrack writes it to a file: its table (`JoinReport.to_tsv`) or its page (`JoinReport.to_html`). */
  joinFile: (organism: string, body: JoinRequest, format: "tsv" | "html", signal?: AbortSignal) =>
    request(`${organismPath(organism)}/join`, {
      method: "POST",
      query: { format },
      body,
      signal,
      expect: "text",
    }) as Promise<Answer<string>>,
  genesNamed: (organism: string, name: string, foldCase: boolean, release: number | null, options?: ShareOptions) =>
    get<GenesNamedResponse>(
      `${organismPath(organism)}/genes-named`,
      "GET /organisms/{organism}/genes-named",
      share(options),
      { query: genesNamedQuery(name, foldCase, release) },
    ),
  /** What lies around several genes at once: the life of each, its recorded links to other gene IDs, and the gene IDs
   *  that have had its symbols, and `name` where one is sent. */
  genesAround: (
    organism: string,
    { genes, name, identifier }: { genes: readonly string[]; name: string | null; identifier: string | null },
    options?: ShareOptions,
  ) =>
    get<GenesAroundResponse>(
      `${organismPath(organism)}/genes-around`,
      "GET /organisms/{organism}/genes-around",
      share(options),
      { query: { genes: genes.join(","), name, identifier } },
    ),
  /** The gene symbols one letter away from a text the graph does not hold. */
  namesNear: (organism: string, name: string, options?: ShareOptions) =>
    get<NamesNearResponse>(
      `${organismPath(organism)}/names-near`,
      "GET /organisms/{organism}/names-near",
      share(options),
      { query: { name } },
    ),
  /** A gene id's whole life over the graph's releases (IDTrack's `gene_page`): its versions, places, names and
   *  Ensembl's events within it, into it and from it. */
  genePage: (organism: string, gene: string, options?: ShareOptions) =>
    get<GeneLife>(
      `${organismPath(organism)}/genes/${encodeURIComponent(gene)}`,
      "GET /organisms/{organism}/genes/{gene}",
      share(options),
    ),
};

/** A request a press sent (`send`), answered whatever its status: what was sent and what came back, as sent. */
export interface Exchange {
  status: number;
  statusText: string;
  contentType: string | null;
  requestId: string | null;
  serverTiming: string | null;
  retryAfter: string | null;
  /** The body as the api sent it (decoded as UTF-8). */
  raw: string;
  /** The body's size in bytes, as received (after any decompression of the wire). */
  bytes: number;
  /** Milliseconds from sending to the last byte, measured by the browser. */
  elapsedMs: number;
}

/** Send one request exactly as given (the API's samples and the forms of its reference): any status is an answer; only
 *  no answer is an error. */
export async function send(
  method: string,
  url: string,
  body: { text: string; type: string } | null,
  signal?: AbortSignal,
): Promise<Exchange> {
  const timeout = AbortSignal.timeout(SENT_WITHIN_MS);
  const init: RequestInit = { method, signal: signal ? firstOf(signal, timeout) : timeout };
  if (body !== null) {
    init.body = body.text;
    init.headers = { "Content-Type": body.type };
  }
  const started = performance.now();
  let response: Response;
  let buffer: ArrayBuffer;
  try {
    response = await fetch(url, init);
    buffer = await response.arrayBuffer();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new UnreachableError(`The API did not answer within ${SENT_WITHIN_MS / 1000} seconds.`);
    throw new UnreachableError("The API cannot be reached.");
  }
  const elapsedMs = performance.now() - started;
  return {
    status: response.status,
    statusText: response.statusText,
    contentType: response.headers.get("content-type"),
    requestId: response.headers.get("x-request-id"),
    serverTiming: response.headers.get("server-timing"),
    retryAfter: response.headers.get("retry-after"),
    raw: new TextDecoder("utf-8").decode(buffer),
    bytes: buffer.byteLength,
    elapsedMs,
  };
}
