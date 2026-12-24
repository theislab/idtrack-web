// Convert one identifier: the form, and in its place, once asked, how it was asked in one line (Edit unfolds the form
// there again) over the answer (components/answer/AnswerView.tsx).
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { api, API_BASE, queryString, type AnyRequestError } from "../api/client";
import type { GraphDescription } from "../api/types";
import { AnswerWaiting } from "../components/answer/AnswerWaiting";
import { AskedLine } from "../components/answer/AskedLine";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ErrorPanel } from "../components/ErrorPanel";
import { AskForm } from "../components/form/AskForm";
import { ConvertToWaiting, Dot, MoreSettings, ReadingRow, Sentence } from "../components/form/ReadingRow";
import { WrittenAtWaiting } from "../components/form/ReleasePicker";
import { useGraphReleases } from "../components/form/useGraphReleases";
import { Ways, WaysHead } from "../components/shell/Ways";
import { Button, Link, Mono } from "../components/ui";
import { Unfold } from "../components/v2/fold";
import { ConvertExample } from "../components/ways/ConvertExample";
import { unknownWords } from "../lib/addressWords";
import { AnswerView } from "../lib/answerPart";
import {
  answerHref,
  conversionQuery,
  badSwitch,
  convertHref,
  fromReleaseOf,
  INFER,
  rangeOf,
  readParameters,
  shortDigest,
  withTarget,
  type ConvertParameters,
} from "../lib/convertParameters";
import { databaseLabel } from "../lib/databases";
import { useOrganisms } from "../lib/organisms";
import { pageNamed } from "../lib/pages";
import { announce } from "../lib/announce";
import { refusedArguments } from "../lib/refusals";
import { BY_ITS_DATE } from "../lib/list/setting";
import {
  fieldsOf,
  keepAsked,
  keepFields,
  keepIdentifier,
  questionOf,
  typedFields,
  typedIdentifier,
  type Fields,
} from "../lib/typedQuestion";
import { OPEN, withSteps } from "../lib/life/steps";
import { revealArea, useFocusKept, useFocusMove } from "../lib/focus";
import { readRecent } from "../lib/recent";
import { href, navigate, reachedInApp, useLocation } from "../lib/router";
import { useRequest } from "../lib/useRequest";
import { useExamples } from "../lib/examples";
import { readPeriod } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { askedFrom, readWritten, writtenWords, type GraphReleases } from "../lib/writtenAt";
import "../styles/convert.css";

/** The page's head before a conversion, drawn into the page the server sends too (src/prerender.tsx). */
export function ConvertHead() {
  return <WaysHead page="convert" />;
}

export function ConvertPage() {
  const { current } = useOrganisms();
  const location = useLocation();
  const parameters = readParameters(location.search);
  // Before a conversion the page is its form, which is painted and asks before the organisms are known; once a
  // conversion is asked, the page is its answer.
  const idle = !parameters.identifier;
  return (
    <div className={`page page--convert${idle ? "" : " page--answer"}`}>
      {idle && !current ? (
        <>
          <ConvertHead />
          <ConvertFormWaiting />
        </>
      ) : null}
      {/* Before the server's graphs are known, as the page's frame draws it without script (src/prerender.tsx): in the
            frame the identifier is the place where the server writes the one asked for. */}
      {!idle && !current ? (
        <>
          <Ways page="convert" />
          <section className="result-area" aria-busy="true" aria-label="The conversion">
            <AnswerWaiting description={null} parameters={parameters} asked={<div className="asked" />} />
          </section>
        </>
      ) : null}
      {current ? (
        <ConvertForOrganism
          key={current.organism}
          description={current}
          parameters={parameters}
          linkedGraph={location.search.get("graph")}
          wrongSwitch={badSwitch(location.search)}
        />
      ) : null}
    </div>
  );
}

/** The form over an answer: it stands where the question itself has to change, and unfolds where Edit is pressed. */
function FormOver({
  open,
  editing,
  onLeave,
  ...form
}: {
  open: boolean;
  editing: boolean;
  description: GraphDescription;
  parameters: ConvertParameters;
  onSubmit: (parameters: ConvertParameters) => void;
  onLeave: () => void;
}) {
  if (open && !editing) return <ConvertForm {...form} />;
  return (
    <Unfold open={editing}>
      <ConvertForm {...form} answered={editing} onLeave={onLeave} />
    </Unfold>
  );
}

/** The fields of the address that the api is asked; their refused value can be left out (a way on after a refusal). */
const FIELD_OF_ARGUMENT: Record<string, { field: keyof ConvertParameters; label: string }> = {
  from_release: { field: "fromRelease", label: "the release it was written at" },
  to_release: { field: "toRelease", label: "the target release" },
  to_database: { field: "finalDatabase", label: "the target database" },
  from_database: { field: "fromDatabase", label: "the source database" },
};

/** The refused fields of a failed conversion that the address names: each a way to ask again without it. */
function waysWithout(error: AnyRequestError, parameters: ConvertParameters) {
  return refusedArguments(error).flatMap((argument) => {
    const way = FIELD_OF_ARGUMENT[argument];
    return way && parameters[way.field] !== null ? [way] : [];
  });
}

/** A release of the address that is none: a value that is no whole number (for the release read: nor a range of
 *  releases nor `infer`), or null. It is said at once, in the graph's terms, and nothing is asked. */
function notReleaseOf(parameters: ConvertParameters) {
  const { fromRelease, toRelease } = parameters;
  if (typeof fromRelease === "string" && fromRelease !== INFER && rangeOf(fromRelease) === null)
    return { field: "fromRelease", value: fromRelease, label: FIELD_OF_ARGUMENT["from_release"]?.label } as const;
  if (typeof toRelease === "string")
    return { field: "toRelease", value: toRelease, label: FIELD_OF_ARGUMENT["to_release"]?.label } as const;
  return null;
}

/** Whether the address names a release that the graph does not hold. The api is asked all the same, and its refusal says
 *  what is accepted; but the form that will be needed stands open from the first, and nothing moves when that comes. */
function namesNoReleaseHeld({ fromRelease, toRelease }: ConvertParameters, graph: GraphReleases): boolean {
  return [fromRelease, toRelease].some((r) => r !== null && readWritten(String(r), graph).kind === "none");
}

/** The address with its target release and its graph written out, at once: reloaded, kept or sent, it asks the same
 *  question of the same data, and what is typed over it is kept with it. What is opened in the drawing stays open, and what
 *  the page does not know of its address stays said. */
function useWholeAddress(address: string | null): void {
  useEffect(() => {
    if (address === null) return;
    const search = new URLSearchParams(window.location.search);
    const unknown = unknownWords(search, pageNamed("convert")?.reads ?? []).flatMap((word) =>
      search.getAll(word).map((value) => [word, value]),
    );
    const said = unknown.length ? `&${new URLSearchParams(unknown).toString()}` : "";
    navigate(withSteps(address, search.get(OPEN)) + said + window.location.hash, { replace: true });
  }, [address]);
}

/** What a conversion comes to: the answer's sentence, or the statement of its failure. */
const SAID = '[data-result] h1, [role="alert"] .notice__title';

/** A conversion asked after the page opened (the form, an example, a link of the page, Back), or the one a press elsewhere
 *  in the app opened the page for (a journey, the History field, the palette), is brought into view and its sentence
 *  focused when it comes (a screen reader then reads it); the conversion of an address loaded as it is is left where it
 *  is. Returned: follow the conversion in hand, asked once more. */
function useFollowed(
  area: RefObject<HTMLElement | null>,
  key: string | null,
  state: "idle" | "loading" | "done" | "failed",
  identifier: string,
): () => void {
  const follow = useRef(false);
  const moveFocus = useFocusMove();
  const firstKey = useRef(reachedInApp() ? null : key);
  const start = () => {
    follow.current = true;
    revealArea(area.current);
  };
  useEffect(() => {
    if (key === null || key === firstKey.current) return;
    firstKey.current = null;
    start();
    announce(`Converting ${identifier}…`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the conversion counts, not its identifier
  }, [key]);
  useEffect(() => {
    if ((state !== "done" && state !== "failed") || !follow.current) return;
    follow.current = false;
    moveFocus(() => area.current, SAID);
  }, [key, state, area, moveFocus]);
  return start;
}

function ConvertForOrganism({
  description,
  parameters: written,
  linkedGraph,
  wrongSwitch,
}: {
  description: GraphDescription;
  parameters: ConvertParameters;
  /** The graph's short digest the address carries (`graph=`), or null. */
  linkedGraph: string | null;
  /** A switch of the address that is neither true nor false (said, and nothing asked), or null. */
  wrongSwitch: ReturnType<typeof badSwitch>;
}) {
  const organism = description.organism;
  const graph = useGraphReleases(description);
  // What is asked names its target release: the graph's last where the address names none.
  const asking = JSON.stringify(withTarget(written, description));
  const parameters = useMemo(() => JSON.parse(asking) as ConvertParameters, [asking]);
  // A year or a month in the address becomes the releases that were current in it, and the address then says them: what
  // is read is always written where the conversion is linked from.
  const dating = useDatedAddress(description, parameters);
  const notRelease = dating ? null : notReleaseOf(parameters);
  const query = notRelease || dating || wrongSwitch ? null : conversionQuery(parameters);
  const key = query ? `${organism}|${JSON.stringify(query)}` : null;
  useWholeAddress(query ? answerHref(parameters, description, linkedGraph ?? undefined) : null);
  // A conversion the person cancelled while it was on its way: asked no more until Convert is pressed again.
  const [cancelled, setCancelled] = useState<string | null>(null);
  const isCancelled = key !== null && key === cancelled;
  // A conversion is done once its answer and the answer's view have both arrived (the view's code is fetched beside
  // the conversion), so that the answer's first drawing never waits on its code: it is drawn as its data arrive.
  const result = useRequest(isCancelled ? null : key, async (signal, fresh) => {
    if (!query) throw new Error("No identifier to convert.");
    const [answer] = await Promise.all([api.convert(organism, query, { signal, fresh }), AnswerView.preload()]);
    return answer;
  });
  const page = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLElement>(null);
  const follow = useFollowed(area, key, result.state, parameters.identifier);
  const kept = useFocusKept(area, SAID, result.state);
  const moveFocus = useFocusMove();

  // Edit unfolds the form in the place of the line that says how the answer was asked, until the next conversion is
  // asked or the edit is left.
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const editing = editingKey !== null && editingKey === key;
  const leaveEdit = () => {
    setEditingKey(null);
    moveFocus(() => page.current, ".asked .button");
  };
  const go = (next: ConvertParameters) => {
    setCancelled(null);
    setEditingKey(null);
    const target =
      typeof next.toRelease === "string"
        ? convertHref(organism, next)
        : answerHref(withTarget(next, description), description);
    if (target !== window.location.pathname + window.location.search) {
      navigate(target);
      return;
    }
    // The same conversion again: while it is on its way, a second press asks nothing more; once answered, it is asked
    // of the api again (on purpose: the person pressed Convert).
    if (result.state === "loading") return;
    follow();
    result.retry();
  };
  const ways = result.state === "failed" ? waysWithout(result.error, parameters) : [];

  // Before a conversion, the page's title over the form.
  if (!parameters.identifier && !notRelease && !wrongSwitch)
    return (
      <>
        <ConvertHead />
        <ConvertForm description={description} parameters={written} onSubmit={go} variant="hero" />
      </>
    );
  // The form stands open where the question itself has to change, and while it is edited.
  const open =
    editing ||
    notRelease !== null ||
    wrongSwitch !== null ||
    ways.length > 0 ||
    (!dating && namesNoReleaseHeld(parameters, graph));
  const asked = open ? null : (
    <AskedLine
      parameters={parameters}
      graph={graph}
      onEdit={() => {
        setEditingKey(key);
      }}
    />
  );
  return (
    <div className="answer-page" ref={page}>
      <Ways page="convert" />
      <FormOver open={open} editing={editing} {...{ description, parameters }} onSubmit={go} onLeave={leaveEdit} />
      <section
        className="result-area"
        aria-busy={result.state === "loading"}
        aria-label={`The conversion of ${parameters.identifier || "an identifier"}`}
        ref={area}
        {...kept}
      >
        {notRelease || wrongSwitch ? (
          <NotAsked parameters={parameters} notRelease={notRelease} wrongSwitch={wrongSwitch} go={go} />
        ) : null}
        {isCancelled ? (
          <Cancelled
            identifier={parameters.identifier}
            asked={asked}
            again={() => {
              setCancelled(null);
            }}
          />
        ) : null}
        {result.state === "loading" || dating ? (
          <AnswerWaiting
            key={key}
            description={description}
            parameters={parameters}
            asked={asked}
            onCancel={() => {
              setCancelled(key);
              announce(`The conversion of ${parameters.identifier} was cancelled.`);
            }}
          />
        ) : null}
        {result.state === "failed" ? (
          <Unanswered identifier={parameters.identifier} asked={asked}>
            <ErrorPanel
              error={result.error}
              onRetry={result.retry}
              context="The conversion"
              saidAbove={namesNoReleaseHeld(parameters, graph)}
              actions={ways.map(({ field, label }) => (
                <Button
                  key={field}
                  onClick={() => {
                    go({ ...parameters, [field]: null });
                  }}
                >
                  Convert without {label}
                </Button>
              ))}
            />
          </Unanswered>
        ) : null}
        {result.state === "done" && query ? (
          <ErrorBoundary part="The answer" resetKey={key ?? ""}>
            <Suspense fallback={<AnswerWaiting description={description} parameters={parameters} asked={asked} />}>
              <GraphNotice linked={linkedGraph} description={description} />
              <AnswerView
                key={key}
                result={result.answer.data}
                description={description}
                parameters={parameters}
                query={query}
                raw={result.answer.raw}
                apiUrl={`${API_BASE}/organisms/${encodeURIComponent(organism)}/convert${queryString(query)}`}
                requestId={result.answer.requestId}
                asked={asked}
                onAgain={() => {
                  follow();
                  result.retry();
                }}
              />
            </Suspense>
          </ErrorBoundary>
        ) : null}
      </section>
    </div>
  );
}

/** What was asked, over the statement of why it has no answer. */
function Unanswered({
  identifier,
  asked = null,
  children,
}: {
  identifier: string;
  /** How it was asked, over it; none where the form stands open. */
  asked?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="answer">
      <div className="answer__head">
        {asked}
        <h1 className="answer__said">{identifier ? <bdi>{identifier}</bdi> : "Convert an identifier"}</h1>
        {children}
      </div>
    </div>
  );
}

/** A conversion the person stopped: it is asked again on a press. */
function Cancelled({ identifier, asked, again }: { identifier: string; asked: ReactNode; again: () => void }) {
  return (
    <Unanswered identifier={identifier} asked={asked}>
      <div className="notice" role="status">
        <p>The conversion was cancelled. Nothing more is asked of the API.</p>
        <div className="notice__actions">
          <Button onClick={again}>Convert it again</Button>
        </div>
      </div>
    </Unanswered>
  );
}

/** An address with a value that is none: said in its own terms, with the way to ask without it; nothing was asked. */
function NotAsked({
  parameters,
  notRelease,
  wrongSwitch,
  go,
}: {
  parameters: ConvertParameters;
  notRelease: ReturnType<typeof notReleaseOf>;
  wrongSwitch: ReturnType<typeof badSwitch>;
  go: (next: ConvertParameters) => void;
}) {
  const said = notRelease
    ? {
        title: `Not a release: ${notRelease.value}`,
        text: "A release is a whole number.",
        next: { ...parameters, [notRelease.field]: null },
        way: `Convert without ${notRelease.label ?? "it"}`,
      }
    : wrongSwitch
      ? {
          title: `Not a value of ${wrongSwitch.name}: ${wrongSwitch.value}`,
          text: (
            <>
              <Mono>{wrongSwitch.name}</Mono> takes <Mono>true</Mono> or <Mono>false</Mono>.
            </>
          ),
          next: parameters,
          way: `Convert with ${wrongSwitch.fallback}`,
        }
      : null;
  if (!said) return null;
  return (
    <Unanswered identifier={parameters.identifier}>
      <div className="notice notice--danger" role="alert">
        <h2 className="notice__title">{said.title}</h2>
        <p>{said.text}</p>
        <div className="notice__actions">
          <Button
            onClick={() => {
              go(said.next);
            }}
          >
            {said.way}
          </Button>
        </div>
      </div>
    </Unanswered>
  );
}

/** Whether the address says when the identifier was written as a year or a month: the address is then replaced by one
 *  that names the releases current in it (true until it is; also while the table of dates is read). */
function useDatedAddress(description: GraphDescription, parameters: ConvertParameters): boolean {
  const graph = useGraphReleases(description);
  const { state } = useReleaseDates();
  const written = parameters.fromRelease === null ? "" : String(parameters.fromRelease);
  const asked = askedFrom(written, graph);
  const dated = asked !== written;
  const target = dated ? convertHref(description.organism, { ...parameters, fromRelease: fromReleaseOf(asked) }) : null;
  useEffect(() => {
    if (target) navigate(target + window.location.hash, { replace: true });
  }, [target]);
  return (
    dated || (state === "loading" && !description.releases.includes(Number(written)) && readPeriod(written) !== null)
  );
}

/** An address made on another graph than the server's: said above the answer, which is this graph's. */
function GraphNotice({ linked, description }: { linked: string | null; description: GraphDescription }) {
  const here = shortDigest(description);
  if (!linked || !here || linked.toLowerCase() === here) return null;
  return (
    <div className="notice notice--warn graph-notice" role="note">
      <h2 className="notice__title">This link was made on other data</h2>
      <p>
        It names the graph <Mono>{linked}</Mono>; this site now holds the graph <Mono>{here}</Mono>. The answer below is
        read from the one held here, and can differ from the one the link was copied from.
      </p>
    </div>
  );
}

/** The form's field of each choice of the row (components/form/ReadingRow.tsx). */
const FIELD_OF_READING = { written: "fromRelease", to: "toRelease", database: "finalDatabase" } as const;

/** The conversions this browser opened last in the organism in view, each a press away from its answer. */
function RecentLine({ organism }: { organism: string }) {
  const [recent] = useState(() => readRecent().filter((r) => r.organism === organism));
  if (!recent.length) return null;
  return (
    <p className="recent">
      <span className="recent__word">Recent</span>
      {recent.map((r) => (
        <Link
          key={`${r.identifier}|${r.from ?? ""}|${r.to ?? ""}|${r.db ?? ""}`}
          to={href("/convert", { organism, id: r.identifier, from: r.from, to: r.to, db: r.db })}
        >
          <Mono>{r.identifier}</Mono>
          {r.from ? <span className="recent__at"> at {r.from}</span> : null}
          {r.db ? <span className="recent__at"> as {databaseLabel(r.db)}</span> : null}
        </Link>
      ))}
    </p>
  );
}

const EMPTY = "Enter an identifier to convert.";

/** The form until the server's graphs are known, as the page's frame has it: it asks already, with the settings every
 *  conversion begins with. What is typed into it is the form's that takes its place. */
function ConvertFormWaiting() {
  const { search } = useLocation();
  const [identifier, setIdentifier] = useState(() => typedIdentifier());
  return (
    <AskForm
      name="Conversion"
      label="Identifier"
      className="convert-form convert-form--hero"
      action="/convert"
      field="id"
      value={identifier}
      onValue={(text) => {
        setIdentifier(text);
        keepIdentifier(text);
      }}
      placeholder={undefined}
      empty={EMPTY}
      verb="Convert"
      organism={null}
      list={BY_ITS_DATE}
      onAsk={(asked) => {
        navigate(href("/convert", { organism: search.get("organism"), id: asked }));
      }}
    >
      <div className="reading-row">
        <Sentence label="How it is read and what comes back">
          <WrittenAtWaiting />
          <Dot />
          <ConvertToWaiting />
        </Sentence>
      </div>
    </AskForm>
  );
}

function ConvertForm({
  description,
  parameters,
  onSubmit,
  variant = "compact",
  answered = false,
  onLeave,
}: {
  description: GraphDescription;
  parameters: ConvertParameters;
  onSubmit: (parameters: ConvertParameters) => void;
  /** On the page before a conversion, or over an answer (where nothing in it folds: a press opened it). */
  variant?: "hero" | "compact";
  /** An answer of the address stands below: Convert is quiet until the form is changed (the answer is the screen's
   *  one strong thing; a changed form is a new question). */
  answered?: boolean;
  /** Leave the form as it was (it was unfolded by Edit: the identifier takes the focus when it appears). */
  onLeave?: () => void;
}) {
  const organism = description.organism;
  const hero = variant === "hero";
  const graph = useGraphReleases(description);
  // What the address says, and what was typed over it and not sent: the identifier is kept across organisms (the
  // address keeps it too), the other fields belong to one graph (lib/typedQuestion.ts).
  const addressKey = JSON.stringify(parameters);
  const [synced, setSynced] = useState(addressKey);
  const [identifier, setIdentifierState] = useState(() => typedIdentifier(parameters));
  const [fields, setFieldsState] = useState(() => typedFields(organism, parameters));
  if (synced !== addressKey) {
    // The address changed (a submit, a link, Back): the form shows it, without being made anew (its focus stays).
    setSynced(addressKey);
    setIdentifierState(typedIdentifier(parameters));
    setFieldsState(typedFields(organism, parameters));
  }
  const setIdentifier = (text: string) => {
    setIdentifierState(text);
    keepIdentifier(text, parameters);
  };
  const setField = <K extends keyof Fields>(name: K, value: Fields[K]) => {
    const next = { ...fields, [name]: value };
    setFieldsState(next);
    keepFields(organism, next, parameters);
  };
  const { fromRelease, toRelease, finalDatabase, fromDatabase, inference } = fields;
  const formRef = useRef<HTMLFormElement>(null);
  // The answer's code is on its way as soon as a question is. Escape leaves an edit, unless it closes a choice of the row
  // first.
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const focused = () => {
      void AnswerView.preload();
    };
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !onLeave || form.querySelector('[aria-expanded="true"]')) return;
      event.preventDefault();
      onLeave();
    };
    form.addEventListener("focusin", focused);
    form.addEventListener("keydown", pressed);
    return () => {
      form.removeEventListener("focusin", focused);
      form.removeEventListener("keydown", pressed);
    };
  }, [onLeave]);
  const edits = onLeave !== undefined;
  useEffect(() => {
    if (!edits) return;
    const input = formRef.current?.querySelector<HTMLInputElement>(".ask__pair input");
    input?.focus();
    input?.select();
  }, [edits]);
  // The form says a new question once it differs from the address.
  const changed =
    identifier.trim() !== parameters.identifier || JSON.stringify(fields) !== JSON.stringify(fieldsOf(parameters));

  const ask = (text: string) => {
    const question = questionOf(text, fields);
    keepAsked(organism, question, parameters);
    onSubmit(question);
  };
  const { convert: shown, placeholders } = useExamples(description);
  return (
    <>
      <AskForm
        form={formRef}
        name="Conversion"
        label="Identifier"
        className={`convert-form convert-form--${variant}`}
        action="/convert"
        field="id"
        value={identifier}
        onValue={setIdentifier}
        placeholder={placeholders.identifier || undefined}
        empty={EMPTY}
        verb="Convert"
        quiet={answered && !changed}
        beside={
          onLeave ? (
            <Button className="button--large" onClick={onLeave}>
              Cancel
            </Button>
          ) : null
        }
        organism={organism}
        list={{
          written: fromRelease || BY_ITS_DATE.written,
          to: toRelease,
          database: finalDatabase,
          source: fromDatabase,
          inference,
        }}
        onAsk={ask}
      >
        <div className="convert-form__settings">
          <ReadingRow
            description={description}
            graph={graph}
            reading={{ written: fromRelease, to: toRelease, database: finalDatabase }}
            onChange={(name, value) => {
              setField(FIELD_OF_READING[name], value);
            }}
          />
          <MoreSettings
            databases={description.external_databases}
            source={fromDatabase}
            inference={inference}
            onSource={(value) => {
              setField("fromDatabase", value);
            }}
            onInference={(value) => {
              setField("inference", value);
            }}
            flat={!hero}
          />
        </div>
        {hero ? <RecentLine organism={organism} /> : null}
      </AskForm>
      {hero && shown ? (
        <ConvertExample
          shown={shown}
          description={description}
          written={{ written: readWritten(fromRelease, graph), words: writtenWords(fromRelease, graph).words }}
          onTurn={(release) => {
            setField("fromRelease", String(release));
          }}
        />
      ) : null}
    </>
  );
}
