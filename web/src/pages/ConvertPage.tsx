// Convert one identifier: the form, and the answer with its candidates, its path and why the best won.
import {
  createContext,
  Suspense,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { api, API_BASE, queryString } from "../api/client";
import type { ConversionResult, GraphDescription } from "../api/types";
import { exitMoves, useExit } from "../components/v2/useExit";
import { ConvertEmpty } from "../components/ConvertEmpty";
import { ConvertExamples } from "../components/ConvertExamples";
import { CaseTour } from "../components/home/CaseTour";
import { useCaseTour } from "../lib/home/caseTour";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ErrorPanel } from "../components/ErrorPanel";
import { ResultSkeleton } from "../components/ResultSkeleton";
import { PathFrameHolder } from "../components/PathFrame";
import { SettingsLine } from "../components/SettingsLine";
import { settingPieces } from "../lib/settingWords";
import { Button, Field, Select, Switch, TextInput } from "../components/ui";
import {
  conversionQuery,
  badSwitch,
  convertHref,
  fromReleaseOf,
  INFER,
  plainConversion,
  rangeOf,
  readParameters,
  releaseOf,
  type ConvertParameters,
} from "../lib/convertParameters";
import { assemblyBands } from "../components/figure/releases";
import { databaseLabel, sortDatabases } from "../lib/databases";
import { commonName, organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { announce } from "../lib/announce";
import { refusedArguments } from "../lib/refusals";
import { BATCH_CONVERT_DRAFT, BATCH_TEXT_DRAFT } from "../lib/batchList";
import { draftOver, isRecord, keepDraftOver, readDraft, writeDraft } from "../lib/drafts";
import { revealArea, useFocusMove } from "../lib/focus";
import { ResultView } from "../lib/resultPart";
import { groupedInteger } from "../lib/numbers";
import { conversionSentence, conversionTitle } from "../lib/outcomes";
import { href, navigate, reachedInApp, useLocation } from "../lib/router";
import { setTitleDetail } from "../lib/title";
import { useRequest, type RequestState } from "../lib/useRequest";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import { examplesOf, placeholderOf, type Example } from "../lib/home/examples";
import { useShowcase } from "../lib/showcase";
import { ReleaseHint, ReleaseInput } from "../components/ReleaseField";
import { stopAtYear } from "../lib/stopAtYear";
import { typedYear } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import "../styles/convert.css";

const isRelease = (text: string) => text.trim() === "" || /^\d+$/.test(text.trim());

/** Whether a "from" field's text can be asked: empty, a release, a range of releases (`74-75`) or `infer`. */
const isFrom = (text: string) => {
  const compact = text.replace(/\s+/g, "");
  return isRelease(text) || compact === INFER || rangeOf(compact) !== null;
};

function ReleaseField({
  label,
  hint,
  value,
  onChange,
  description,
  placeholder,
  from = false,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  description: GraphDescription;
  placeholder: string;
  /** The field where the identifier is read: a range of releases and `infer` are answers too. */
  from?: boolean;
}) {
  const invalid = !(from ? isFrom(value) : isRelease(value));
  return (
    <Field
      label={label}
      hint={
        <ReleaseHint value={value} releases={description.releases}>
          {hint}
        </ReleaseHint>
      }
      error={
        invalid
          ? from
            ? "A release is a whole number; a range is two of them (74-75); or infer."
            : "A release is a whole number."
          : null
      }
    >
      {({ id, describedBy }) => (
        <ReleaseInput
          id={id}
          className="input--mono input--release"
          value={value}
          releases={description.releases}
          placeholder={placeholder}
          describedBy={describedBy}
          aria-invalid={invalid}
          onChange={onChange}
        />
      )}
    </Field>
  );
}

export function ConvertPage() {
  const { current } = useOrganisms();
  const location = useLocation();
  const parameters = readParameters(location.search);
  // Before a conversion the page is the hero (components/ConvertEmpty.tsx), whose head paints before the organisms are
  // known; once a conversion is asked, the page is its answer under the form in one row, with no page intro: the
  // answer is the first screen's subject.
  const idle = !parameters.identifier;
  return (
    <div className={`page page--convert${idle ? " page--hero" : " page--answer"}`}>
      {/* The answer's one drawing frame, kept from the first commit through the wait to the drawing (PathFrame.tsx). */}
      <PathFrameHolder>
        {idle && !current ? <ConvertEmpty form={null} /> : null}
        {!idle && !current ? <AnswerFrame /> : null}
        {current ? (
          <ConvertForOrganism
            key={current.organism}
            description={current}
            parameters={parameters}
            linkedGraph={location.search.get("graph")}
            wrongSwitch={badSwitch(location.search)}
          />
        ) : null}
      </PathFrameHolder>
    </div>
  );
}

/** An answer's page before the server's graphs are known, as its frame draws it without script (src/prerender.tsx):
 *  the title, and the verdict's skeleton in the answer's place, its query a bar (the frame is drawn before any address
 *  is read), so that the answer's first frame finds its place held. */
function AnswerFrame() {
  return (
    <>
      <ConvertTitle />
      <section className="result-area" aria-busy="true" aria-label="The conversion">
        <ResultSkeleton description={null} />
      </section>
    </>
  );
}

/** The page's title over an answer, for a screen reader and the document's outline: the section's tabs above say
 *  where the page is, and the answer below is the screen's subject. */
function ConvertTitle() {
  return <h1 className="visually-hidden">Convert</h1>;
}

/** The fields of the address that the api is asked; their refused value can be left out (a way on after a refusal). */
const FIELD_OF_ARGUMENT: Record<string, { field: keyof ConvertParameters; label: string }> = {
  from_release: { field: "fromRelease", label: "the from release" },
  to_release: { field: "toRelease", label: "the to release" },
  to_database: { field: "finalDatabase", label: "the target database" },
  from_database: { field: "fromDatabase", label: "the source database" },
};

function ConvertForOrganism({
  description,
  parameters,
  linkedGraph,
  wrongSwitch,
}: {
  description: GraphDescription;
  parameters: ConvertParameters;
  /** The graph's short digest a copied link carries (`graph=`), or null. */
  linkedGraph: string | null;
  /** A switch of the address that is neither true nor false (said, and nothing asked), or null. */
  wrongSwitch: ReturnType<typeof badSwitch>;
}) {
  const organism = description.organism;
  // A release in the address that is a year (IDTrack's table dates it, the graph holds no such release) is never sent:
  // the form stands open with the year's releases under its field (components/ReleaseField.tsx), and while the table
  // is read, a four-digit number that is no release of the graph waits for it.
  const vocabulary = useVocabulary();
  const yearAsked = useYearInAddress(description, [parameters.fromRelease, parameters.toRelease]);
  // A release in the address that is no whole number (for the release read: nor a range of releases nor `infer`) is
  // said at once, in the graph's terms, and nothing is asked.
  const notRelease =
    typeof parameters.fromRelease === "string" &&
    parameters.fromRelease !== INFER &&
    rangeOf(parameters.fromRelease) === null
      ? ({ field: "fromRelease", value: parameters.fromRelease, label: "the from release" } as const)
      : typeof parameters.toRelease === "string"
        ? ({ field: "toRelease", value: parameters.toRelease, label: "the to release" } as const)
        : null;
  const query = notRelease || yearAsked || wrongSwitch ? null : conversionQuery(parameters);
  const key = query ? `${organism}|${JSON.stringify(query)}` : null;
  // A conversion the person cancelled while it was on its way: asked no more until Convert is pressed again.
  const [cancelled, setCancelled] = useState<string | null>(null);
  const isCancelled = key !== null && key === cancelled;
  // A conversion is done once its answer and the answer's view have both arrived (the view's code is fetched beside
  // the conversion), so that the answer's first drawing never waits on its code: it is drawn as its data arrive.
  const result = useRequest(isCancelled ? null : key, async (signal, fresh) => {
    if (!query) throw new Error("No identifier to convert.");
    const [answer] = await Promise.all([api.convert(organism, query, { signal, fresh }), ResultView.preload()]);
    return answer;
  });
  const area = useRef<HTMLElement>(null);
  // A conversion asked after the page opened (the form, an example, a link of the page, Back), or the one a press
  // elsewhere in the app opened the page for (a journey, the History field, the palette), is brought into view and its
  // answer focused when it comes; the conversion of an address loaded as it is is left where it is.
  const follow = useRef(false);
  const moveFocus = useFocusMove();
  const firstKey = useRef(reachedInApp() ? null : key);
  useEffect(() => {
    if (key === null || key === firstKey.current) return;
    firstKey.current = null;
    follow.current = true;
    revealArea(area.current);
    if (query) announce(`Converting ${query.identifier}…`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the conversion counts, not its parameters' identity
  }, [key]);
  const settled = result.state === "done" || result.state === "failed";
  useEffect(() => {
    if (!settled || !follow.current) return;
    follow.current = false;
    if (result.state === "done") announce(conversionSentence(result.answer.data, vocabulary));
    moveFocus(() => area.current, '[data-result] h2, [role="alert"] .notice__title');
  }, [settled, result, moveFocus, vocabulary]);
  useEffect(() => {
    if (result.state !== "done") return;
    // The title is plain text: an identifier's format characters (a mark of direction, a zero-width space) are left out
    // of it, so that they reorder nothing of the window's title.
    setTitleDetail(conversionTitle(result.answer.data, vocabulary).replace(/\p{Cf}/gu, ""));
    return () => {
      setTitleDetail(null);
    };
  }, [result, vocabulary]);

  const go = (next: ConvertParameters, options: { transition?: boolean } = {}) => {
    setCancelled(null);
    const target = convertHref(organism, next);
    if (target !== window.location.pathname + window.location.search) {
      navigate(target, options);
      return;
    }
    // The same conversion again: while it is on its way, a second press asks nothing more; once answered, it is asked
    // of the api again (on purpose: the person pressed Convert).
    if (result.state === "loading") return;
    follow.current = true;
    revealArea(area.current);
    result.retry();
  };
  // Over an answer the form is folded into the verdict's query (the settings it was asked with, and Edit); Edit unfolds
  // it above the verdict until the next conversion is asked.
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const editing = editingKey !== null && editingKey === key;
  const formId = useId();
  // The answer is drawn once the showcase's queries are known (is it a case?), so that its top line never arrives
  // under a drawn verdict.
  const tour = useCaseTour(organism, parameters);
  const refused = result.state === "failed" ? refusedArguments(result.error) : [];
  const ways = refused
    .map((argument) => ({ argument, field: FIELD_OF_ARGUMENT[argument] }))
    .filter((w): w is { argument: string; field: { field: keyof ConvertParameters; label: string } } =>
      Boolean(w.field && parameters[w.field.field] !== null),
    );

  const reveal = notRelease !== null || yearAsked || refused.some((a) => FIELD_OF_ARGUMENT[a] !== undefined);
  // The form stands open where there is no verdict to fold it into (a refusal, a cancelled conversion), and while edited.
  const answered = result.state === "done" || result.state === "loading";
  const folds = answered && !reveal && !isCancelled;
  const { frame, showForm } = useFormOverAnswer({
    folds,
    editing,
    shownAnswer: result.state === "done",
    open: () => {
      if (editing) selectIdentifier(formId);
      else setEditingKey(key);
    },
  });
  // The settings' line is the same element while the conversion is (Edit reads its state from the context below), so
  // that opening or closing the form draws the form alone, not the answer again.
  const asking = JSON.stringify(parameters);
  const asked = useMemo(
    () => <AskedLine parameters={parameters} />,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the settings counts, not their object's identity
    [asking],
  );
  const edit = useMemo(() => <EditButton formId={formId} />, [formId]);
  const editState = useMemo(
    () => ({
      editing,
      toggle: () => {
        setEditingKey(editing ? null : key);
      },
    }),
    [editing, key],
  );
  const place = tour.place;
  const placeKey = place ? `${place.organism}|${place.at}|${place.cases.map((c) => c.kind).join(",")}` : null;
  const tourLine = useMemo(
    () => (place ? <CaseTour place={place} /> : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the place counts, not its object's identity
    [placeKey],
  );
  // Between two cases of the tour, the answer of the last case stays, dimmed, until the next one is drawn in its place.
  const shown = useShownAnswer(result, {
    key,
    query,
    finalDatabase: parameters.finalDatabase,
    asked,
    tourCase: tour.place !== null && tour.settled,
  });
  useHeldHeight(area, shown.stale);
  const cancel = () => {
    setCancelled(key);
    announce(`The conversion of ${parameters.identifier} was cancelled.`);
  };
  const staleTour = waitingTour(
    [shown.stale, result.state === "loading"],
    key,
    parameters.identifier,
    cancel,
    tourLine,
  );
  // Before a conversion, the hero with the form in it; then the form in one row over the answer (also over a refusal of
  // the address or a cancelled conversion, which send nothing).
  if (result.state === "idle" && !notRelease && !yearAsked && !wrongSwitch && !isCancelled)
    return (
      <ConvertEmpty
        form={<ConvertForm description={description} parameters={parameters} onSubmit={go} variant="hero" />}
      />
    );
  return (
    <EditContext value={editState}>
      <ConvertTitle />
      {/* One form for the answer's life: it follows the address (a link, Back), and a submit keeps its focus. Over an
          answer, Edit unfolds it and it folds again after each conversion. */}
      {showForm ? (
        <EditFrame
          state={
            !folds ? null : frame.waiting ? "waiting" : frame.opening ? "opening" : frame.closing ? "closing" : null
          }
        >
          <ConvertForm
            id={formId}
            description={description}
            parameters={parameters}
            onSubmit={go}
            reveal={reveal}
            answered={folds}
            focusOnOpen={editing}
          />
        </EditFrame>
      ) : null}

      <section
        className="result-area"
        aria-busy={result.state === "loading"}
        aria-label={`The conversion of ${parameters.identifier || "an identifier"}`}
        ref={area}
      >
        {notRelease ? (
          <div className="notice notice--danger" role="alert">
            <h2 className="notice__title">Not a release: {notRelease.value}</h2>
            <p>
              A release is a whole number; the <em>{organismName(organism)}</em> graph holds releases{" "}
              <span className="mono">{description.releases[0]}</span> to{" "}
              <span className="mono">{description.releases[description.releases.length - 1]}</span>. Nothing was asked
              of the API.
            </p>
            <div className="notice__actions">
              <Button
                onClick={() => {
                  go({ ...parameters, [notRelease.field]: null });
                }}
              >
                Convert without {notRelease.label}
              </Button>
            </div>
          </div>
        ) : null}
        {wrongSwitch && !notRelease ? (
          <div className="notice notice--danger" role="alert">
            <h2 className="notice__title">
              Not a value of {wrongSwitch.name}: {wrongSwitch.value}
            </h2>
            <p>
              <span className="mono">{wrongSwitch.name}</span> takes <span className="mono">true</span> or{" "}
              <span className="mono">false</span>. Nothing was asked of the API.
            </p>
            <div className="notice__actions">
              <Button
                onClick={() => {
                  go(parameters);
                }}
              >
                Convert with {wrongSwitch.fallback}
              </Button>
            </div>
          </div>
        ) : null}
        {isCancelled ? (
          <div className="notice" role="status">
            <p>
              The conversion of{" "}
              <span className="mono">
                <bdi>{parameters.identifier}</bdi>
              </span>{" "}
              was cancelled; nothing more is asked of the API.
            </p>
            <div className="notice__actions">
              <Button
                onClick={() => {
                  setCancelled(null);
                }}
              >
                Convert it again
              </Button>
            </div>
          </div>
        ) : null}
        {result.state === "loading" && !shown.stale ? (
          <ResultSkeleton
            description={description}
            identifier={parameters.identifier}
            asked={asked}
            edit={edit}
            status={(bar) => (
              <WaitingLine key={key} identifier={parameters.identifier} onCancel={cancel} before={bar} />
            )}
          />
        ) : null}
        {result.state === "failed" ? (
          <ErrorPanel
            error={result.error}
            onRetry={result.retry}
            context="The conversion"
            actions={ways.map((w) => (
              <Button
                key={w.argument}
                onClick={() => {
                  go({ ...parameters, [w.field.field]: null });
                }}
              >
                Convert without {w.field.label}
              </Button>
            ))}
          />
        ) : null}
        {result.state === "done" && query && !tour.settled ? (
          <ResultSkeleton description={description} identifier={parameters.identifier} asked={asked} edit={edit} />
        ) : null}
        {shown.answer && (shown.stale || (query && tour.settled)) ? (
          <ShownAnswerView
            shown={shown.answer}
            stale={shown.stale}
            asked={asked}
            edit={edit}
            tour={staleTour}
            description={description}
            linkedGraph={linkedGraph}
            skeleton={
              <ResultSkeleton description={description} identifier={parameters.identifier} asked={asked} edit={edit} />
            }
          />
        ) : null}
      </section>
    </EditContext>
  );
}

/** Whether a release of the address is a year (IDTrack's table dates it and the graph holds no such release), or may be
 *  one while the table is read (four digits the graph holds no release of): such a value is not sent. */
function useYearInAddress(description: GraphDescription, values: readonly (number | string | null)[]): boolean {
  const { state, dates } = useReleaseDates();
  return values.some((value) => {
    if (typeof value !== "number") return false;
    if (state === "loading") return value >= 1000 && value <= 9999 && !description.releases.includes(value);
    return typedYear(dates, description.releases, String(value)) !== null;
  });
}

/** How long the answer's place keeps the last case's height once the next case is drawn (its path drawn in stages). */
const HOLD_MS = 900;

/** While the last case's answer stands dimmed and for a moment after the next is drawn, the answer's place keeps its
 *  height, so that the page under it does not jump while the next answer's parts arrive. */
function useHeldHeight(area: RefObject<HTMLElement | null>, holding: boolean) {
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    if (holding) {
      element.style.setProperty("min-height", `${element.getBoundingClientRect().height}px`);
      return;
    }
    if (!element.style.getPropertyValue("min-height")) return;
    const timer = window.setTimeout(() => {
      element.style.removeProperty("min-height");
    }, HOLD_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [area, holding]);
}

/** Whether the form over an answer is open, and the way to open or close it: read by Edit, under the query. */
const EditContext = createContext<{ editing: boolean; toggle: () => void }>({
  editing: false,
  toggle: () => undefined,
});

/** How long Edit's unfolding takes (tokens.css `--dur-3`). */
const UNFOLD_MS = 320;

/** The form over an answer, as Edit unfolds it: drawn while open and while it folds (`closing`, `EXIT_MS`). Its
 *  unfolding waits (folded) for the first frame after the form is drawn, so that the work of drawing it never eats the
 *  motion, then runs for `UNFOLD_MS` (`opening`). Under reduced motion it neither unfolds nor folds: it is there, or
 *  not. */
function useEditFrame(editing: boolean): { shown: boolean; closing: boolean; waiting: boolean; opening: boolean } {
  const { shown, closing } = useExit(editing);
  const [phase, setPhase] = useState<"still" | "waiting" | "opening">("still");
  const [was, setWas] = useState(editing);
  if (was !== editing) {
    setWas(editing);
    setPhase(editing && exitMoves() ? "waiting" : "still");
  }
  useEffect(() => {
    if (phase === "still") return;
    let frame = 0;
    let timer = 0;
    if (phase === "waiting")
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          setPhase("opening");
        });
      });
    else
      timer = window.setTimeout(() => {
        setPhase("still");
      }, UNFOLD_MS);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [phase]);
  return { shown, closing, waiting: phase === "waiting", opening: phase === "opening" };
}

/** The form over an answer: folded into the verdict, unfolded by Edit or "/" (elsewhere, as over a refusal, it
 *  stands open). */
function useFormOverAnswer({
  folds,
  editing,
  shownAnswer,
  open,
}: {
  folds: boolean;
  editing: boolean;
  shownAnswer: boolean;
  open: () => void;
}) {
  const frame = useEditFrame(editing);
  useSlashToEdit(folds && shownAnswer, open);
  return { frame, showForm: folds ? frame.shown : true };
}

/** Focus the identifier's field of the form and select its text (a new identifier replaces it as it is typed). */
function selectIdentifier(formId: string) {
  const input = document.getElementById(formId)?.querySelector<HTMLInputElement>(".field--identifier input");
  input?.focus();
  input?.select();
}

/** "/" over an answer opens Edit with the identifier selected, unless a field, a menu or a dialog has the keys. */
function useSlashToEdit(enabled: boolean, open: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable], [role='menu']"))
        return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      open();
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
    };
  }, [enabled, open]);
}

type DoneAnswer = Extract<RequestState<ConversionResult>, { state: "done" }>["answer"];

/** An answer as the page draws it, with what it was asked with. */
interface ShownAnswer {
  key: string;
  answer: DoneAnswer;
  query: Record<string, string | number | boolean | null>;
  finalDatabase: string | null;
  /** Its settings' line, as drawn when it was the page's answer. */
  asked: ReactNode;
  /** It took the place of the dimmed answer of the last case (its values come in). */
  arrived: boolean;
}

/** The answer the page draws: the current one once it is there; while the next case of the tour is on its way, the
 *  last answer, dimmed (`stale`), so that the verdict and the path keep their place until the next is drawn. */
function useShownAnswer(
  result: RequestState<ConversionResult>,
  now: Omit<ShownAnswer, "answer" | "arrived" | "query" | "key"> & {
    key: string | null;
    query: ShownAnswer["query"] | null;
    tourCase: boolean;
  },
): { answer: ShownAnswer | null; stale: boolean } {
  const [last, setLast] = useState<ShownAnswer | null>(null);
  if (result.state === "done" && now.key !== null && now.query && last?.key !== now.key) {
    const record: ShownAnswer = {
      key: now.key,
      answer: result.answer,
      query: now.query,
      finalDatabase: now.finalDatabase,
      asked: now.asked,
      arrived: last !== null && now.tourCase,
    };
    setLast(record);
    return { answer: record, stale: false };
  }
  if (result.state === "done") return { answer: last, stale: false };
  if (result.state === "loading" && now.tourCase && last !== null) return { answer: last, stale: true };
  return { answer: null, stale: false };
}

/** The frame of the form: over an answer it unfolds and folds (answer.css, "Edit's form over an answer"). */
function EditFrame({ state, children }: { state: "waiting" | "opening" | "closing" | null; children: ReactNode }) {
  return (
    <div className={`convert-edit${state ? ` convert-edit--${state}` : ""}`}>
      <div className="convert-edit__clip">{children}</div>
    </div>
  );
}

/** The answer drawn: the current one, or the last case's, dimmed, while the next case is on its way (its own settings'
 *  line then, and the tour of the case asked); an answer that took a dimmed one's place has its values come in. */
function ShownAnswerView({
  shown,
  stale,
  asked,
  edit,
  tour,
  description,
  linkedGraph,
  skeleton,
}: {
  shown: ShownAnswer;
  stale: boolean;
  asked: ReactNode;
  edit: ReactNode;
  tour: ReactNode;
  description: GraphDescription;
  linkedGraph: string | null;
  skeleton: ReactNode;
}) {
  const organism = description.organism;
  return (
    <ErrorBoundary part="The answer" resetKey={shown.key}>
      <Suspense fallback={skeleton}>
        <div
          key={shown.key}
          data-result={stale ? undefined : ""}
          data-stale={stale ? "" : undefined}
          className={stale ? "result-stale" : shown.arrived ? "result-arrived" : undefined}
        >
          <GraphNotice linked={linkedGraph} description={description} />
          <ResultView
            asked={stale ? shown.asked : asked}
            edit={edit}
            tour={tour}
            stale={stale}
            result={shown.answer.data}
            raw={shown.answer.raw}
            description={description}
            requestedDatabase={shown.finalDatabase}
            apiUrl={`${API_BASE}/organisms/${encodeURIComponent(organism)}/convert${queryString({ ...shown.query })}`}
            serverTiming={shown.answer.serverTiming}
            requestId={shown.answer.requestId}
            query={shown.query}
          />
        </div>
      </Suspense>
    </ErrorBoundary>
  );
}

/** The settings a conversion was asked with that its verdict does not show otherwise (the releases are on its thread,
 *  the database asked over its answer): only those away from their defaults are written (the defaults are in the form
 *  Edit opens); a screen reader hears every setting here. */
function AskedLine({ parameters }: { parameters: ConvertParameters }) {
  const release = (value: ConvertParameters["fromRelease"]) => (value === null ? null : String(value));
  const from = release(parameters.fromRelease);
  const to = release(parameters.toRelease);
  const changed = [
    parameters.fromDatabase !== null ? `read in ${databaseLabel(parameters.fromDatabase)}` : null,
    parameters.inference ? null : "no inference",
    parameters.explain ? null : "no path asked",
  ].filter((w): w is string => w !== null);
  return (
    <p className="answer__asked">
      <span className="visually-hidden">
        Asked: read at{" "}
        {from === null
          ? "the release asked where the identifier is there, else its latest"
          : from === INFER
            ? "the releases IDTrack infers"
            : from}
        , to {to ?? "the graph's last release"}, in {databaseLabel(parameters.finalDatabase ?? "ensembl_gene")}, read in{" "}
        {parameters.fromDatabase === null ? "any database" : databaseLabel(parameters.fromDatabase)},{" "}
        {parameters.inference ? "inference allowed" : "no inference"}
        {parameters.explain ? "" : ", no path asked"}
        {changed.length ? ". " : "."}
      </span>
      {changed.length ? <span className="answer__asked-words">{changed.join(" · ")}</span> : null}
    </p>
  );
}

/** Edit: the first of the verdict's quiet actions; it unfolds the form above the verdict ("/" too, shown after its
 *  word from 1280 px). */
function EditButton({ formId }: { formId: string }) {
  const { editing, toggle: onEdit } = use(EditContext);
  return (
    <button
      type="button"
      className="button button--secondary answer__edit"
      aria-expanded={editing}
      aria-controls={editing ? formId : undefined}
      aria-keyshortcuts="/"
      onClick={onEdit}
    >
      <span className="answer__edit-word">{editing ? "Close" : "Edit"}</span>
      <span className="visually-hidden"> the conversion</span>
      <kbd className="answer__kbd" aria-hidden="true">
        /
      </kbd>
    </button>
  );
}

/** How long a conversion is on its way before its line says so. */
const WAIT_SAID_MS = 2000;

/** A conversion on its way: after a moment, one quiet line in the verdict's status row that it takes longer than
 *  usual, with a way to stop it; no number counts (the masthead's wait is the sign that it runs). Until then the row
 *  shows what it held (`before`: the skeleton's status bar, or over the last case the case tour), so the line takes a
 *  room held from the start of the wait and moves nothing; it comes in by opacity. */
/** Over the last case's answer, dimmed while the next is on its way (`stale` and `loading`), the tour's row says a long
 *  wait in its place; else the tour's row itself. */
function waitingTour(
  [stale, loading]: [boolean, boolean],
  key: string | null,
  identifier: string,
  onCancel: () => void,
  tour: ReactNode,
): ReactNode {
  if (!stale || !loading) return tour;
  return (
    <WaitingLine
      key={key}
      identifier={identifier}
      onCancel={onCancel}
      before={tour}
      className="answer__waiting--tour"
    />
  );
}

/** @internal exported for its test */
export function WaitingLine({
  identifier,
  onCancel,
  before,
  className = "",
}: {
  identifier: string;
  onCancel: () => void;
  before: ReactNode;
  className?: string;
}) {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSaid(true);
    }, WAIT_SAID_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div className={`answer__waiting ${className}`}>
      {said ? (
        <p className="answer__waiting-line" role="status">
          Converting{" "}
          <span className="mono">
            <bdi>{identifier}</bdi>
          </span>{" "}
          takes longer than usual.{" "}
          <Button className="answer__waiting-cancel" onClick={onCancel}>
            Cancel
          </Button>
        </p>
      ) : (
        before
      )}
    </div>
  );
}

/** A link made on another graph than the server's: said above the answer, which is this graph's. */
function GraphNotice({ linked, description }: { linked: string | null; description: GraphDescription }) {
  const here = description.content_digest?.slice(0, 12) ?? null;
  if (!linked || !here || linked.toLowerCase() === here) return null;
  return (
    <div className="notice notice--warn graph-notice" role="note">
      <h2 className="notice__title">This link was made on another graph</h2>
      <p>
        The link names the graph <span className="mono">{linked}</span>; this server holds the{" "}
        <em>{organismName(description.organism)}</em> graph <span className="mono">{here}</span> (its content digest).
        The answer below is this graph&apos;s, and can differ from the one the link was copied from.
      </p>
    </div>
  );
}

/** The form's fields as text, from the address. */
function fieldsOf(parameters: ConvertParameters) {
  return {
    fromRelease: parameters.fromRelease === null ? "" : String(parameters.fromRelease),
    toRelease: parameters.toRelease === null ? "" : String(parameters.toRelease),
    finalDatabase: parameters.finalDatabase ?? "",
    fromDatabase: parameters.fromDatabase ?? "",
    inference: parameters.inference,
    explain: parameters.explain,
  };
}
type Fields = ReturnType<typeof fieldsOf>;

const isFieldsDraft = (value: unknown): value is { over: string; fields: Fields } => {
  if (!isRecord(value) || typeof value["over"] !== "string" || !isRecord(value["fields"])) return false;
  const f = value["fields"];
  return (
    ["fromRelease", "toRelease", "finalDatabase", "fromDatabase"].every((k) => typeof f[k] === "string") &&
    typeof f["inference"] === "boolean" &&
    typeof f["explain"] === "boolean"
  );
};

/** Lines of a pasted text (every common line ending), without empty ones. */
function pastedLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n|\u2028|\u0085/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function ConvertForm({
  id,
  description,
  parameters,
  onSubmit,
  variant = "compact",
  reveal = false,
  answered = false,
  focusOnOpen = false,
}: {
  id?: string;
  description: GraphDescription;
  parameters: ConvertParameters;
  /** `transition`: the press opens a thread (an example becomes its answer, in a view transition). */
  onSubmit: (parameters: ConvertParameters, options?: { transition?: boolean }) => void;
  /** In the hero (the releases and the database folded, the organism beside them) or over an answer. */
  variant?: "hero" | "compact";
  /** Open the folded settings: a value of them was refused (said below the form), so its field is shown. */
  reveal?: boolean;
  /** An answer of the address stands below: Convert is quiet until the form is changed (the answer is the screen's
   *  one strong thing; a changed form is a new question). */
  answered?: boolean;
  /** Focus the identifier when the form appears (it was unfolded by Edit). */
  focusOnOpen?: boolean;
}) {
  const organism = description.organism;
  const hero = variant === "hero";
  const { organisms, choose } = useOrganisms();
  const limits = useLimits();
  const { dates } = useReleaseDates();
  // What the address says, and what was typed over it and not sent: the identifier is kept across organisms (the
  // address keeps it too), the other fields belong to one graph (lib/drafts.ts).
  const addressKey = JSON.stringify(parameters);
  const fieldsKey = `convert.fields.${organism}`;
  const typedFields = (): Fields => {
    const kept = readDraft(fieldsKey, isFieldsDraft);
    return kept?.over === addressKey ? kept.fields : fieldsOf(parameters);
  };
  const [synced, setSynced] = useState(addressKey);
  const [identifier, setIdentifierState] = useState(() => draftOver("convert.identifier", parameters.identifier));
  const [fields, setFieldsState] = useState(typedFields);
  const [missing, setMissing] = useState(false);
  const [pasted, setPasted] = useState<string[] | null>(null);
  if (synced !== addressKey) {
    // The address changed (a submit, a link, Back): the form shows it, without being made anew (its focus stays).
    setSynced(addressKey);
    setIdentifierState(draftOver("convert.identifier", parameters.identifier));
    setFieldsState(typedFields());
    setMissing(false);
  }
  const setIdentifier = (text: string) => {
    setIdentifierState(text);
    keepDraftOver("convert.identifier", parameters.identifier, text);
  };
  const setField = <K extends keyof Fields>(name: K, value: Fields[K]) => {
    const next = { ...fields, [name]: value };
    setFieldsState(next);
    const same = JSON.stringify(next) === JSON.stringify(fieldsOf(parameters));
    writeDraft(fieldsKey, same ? undefined : { over: addressKey, fields: next });
  };
  const { fromRelease, toRelease, finalDatabase, fromDatabase, inference, explain } = fields;
  const setFromRelease = (v: string) => {
    setField("fromRelease", v);
  };
  const setToRelease = (v: string) => {
    setField("toRelease", v);
  };
  const setFinalDatabase = (v: string) => {
    setField("finalDatabase", v);
  };
  const setFromDatabase = (v: string) => {
    setField("fromDatabase", v);
  };
  const setInference = (v: boolean) => {
    setField("inference", v);
  };
  const setExplain = (v: boolean) => {
    setField("explain", v);
  };
  // In the hero every setting folds under one line that says them all, one press away from their fields (the releases,
  // the databases, the inference and the path); they open by themselves where a value of them is refused. Over an answer the
  // form is what Edit's press revealed: its settings stand open, flat (nothing in it opens again).
  const settingsId = useId();
  const [settingsOpen, setSettingsOpen] = useState(() => reveal || !hero);
  const [revealed, setRevealed] = useState(reveal);
  if (reveal !== revealed) {
    setRevealed(reveal);
    if (reveal) setSettingsOpen(true);
  }
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!focusOnOpen) return;
    const input = formRef.current?.querySelector<HTMLInputElement>(".field--identifier input");
    input?.focus();
    input?.select();
  }, [focusOnOpen]);
  // The form says a new question once it differs from the address.
  const changed =
    identifier.trim() !== parameters.identifier || JSON.stringify(fields) !== JSON.stringify(fieldsOf(parameters));

  const toNumber = /^\d+$/.test(toRelease.trim()) ? Number(toRelease.trim()) : null;
  const finals = useRequest(`${organism}:${toNumber ?? "snapshot"}`, (signal, fresh) =>
    api.finalDatabases(organism, toNumber, { signal, fresh }),
  );
  const finalOptions =
    finals.state === "done"
      ? sortDatabases(finals.answer.data.final_databases)
      : sortDatabases(description.final_databases);

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!identifier.trim()) {
      setMissing(true);
      return;
    }
    setMissing(false);
    setPasted(null);
    if (!isFrom(fromRelease) || !isRelease(toRelease)) return;
    if (
      stopAtYear(formRef.current, () => {
        setSettingsOpen(true);
      })
    )
      return;
    keepDraftOver("convert.identifier", identifier.trim(), identifier.trim());
    writeDraft(fieldsKey, undefined);
    onSubmit({
      identifier: identifier.trim(),
      fromRelease: fromReleaseOf(fromRelease),
      toRelease: releaseOf(toRelease),
      finalDatabase: finalDatabase === "" ? null : finalDatabase,
      fromDatabase: fromDatabase === "" ? null : fromDatabase,
      inference,
      explain,
    });
  };

  // An example keeps the target the settings name (a link to a database's conversions carries it).
  const exampleTarget = (e: Example): ConvertParameters => ({
    ...plainConversion(e.query.identifier),
    fromRelease: e.query.from ?? null,
    toRelease: toRelease.trim() ? releaseOf(toRelease) : (e.query.to ?? null),
    finalDatabase: finalDatabase || (e.query.db ?? null),
  });
  // The hero's examples: conversions of the graph's showcase that travel, each labelled by what its answer shows.
  const showcase = useShowcase(hero ? organism : null);
  const examples = examplesOf(showcase.state === "done" ? showcase.answer.data : null, organism);

  return (
    <form
      ref={formRef}
      id={id}
      className={`convert-form convert-form--${variant}${settingsOpen ? "" : " convert-form--folded"}`}
      onSubmit={submit}
      noValidate
      aria-label="Conversion"
    >
      <div className="convert-form__main">
        <Field
          label="Identifier"
          className="field--identifier"
          error={missing ? "Enter an identifier to convert." : null}
        >
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              className="input--mono input--large"
              value={identifier}
              placeholder={placeholderOf(examples)}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="go"
              aria-describedby={describedBy}
              aria-invalid={missing}
              aria-required="true"
              maxLength={256}
              onChange={(e) => {
                setIdentifier(e.target.value);
              }}
              onPaste={(e) => {
                // A pasted column of identifiers is not joined into one: the page offers the list to Batch.
                const lines = pastedLines(e.clipboardData.getData("text"));
                if (lines.length < 2) return;
                e.preventDefault();
                setPasted(lines);
              }}
            />
          )}
        </Field>
        <div
          id={settingsId}
          className={`convert-form__settings${settingsOpen ? "" : " is-collapsed"}`}
          role="group"
          aria-label={hero ? "Organism and settings" : "Settings"}
        >
          {hero && organisms.length > 1 ? (
            <Field label="Organism" className="field--organism">
              {({ id, describedBy }) => (
                <Select
                  id={id}
                  value={organism}
                  aria-describedby={describedBy}
                  onChange={(e) => {
                    choose(e.target.value);
                  }}
                >
                  {organisms.map((o) => (
                    <option key={o.organism} value={o.organism}>
                      {organismName(o.organism)}
                      {commonName(o.organism) ? ` (${commonName(o.organism)})` : ""}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          <ReleaseField
            label="From release"
            hint="Where the identifier is read: a release, a range (74-75) or infer, which dates it. Empty: the release asked where the identifier is there, else its latest."
            value={fromRelease}
            onChange={setFromRelease}
            description={description}
            placeholder="its own release"
            from
          />
          <ReleaseField
            label="To release"
            hint={`The release asked. Empty: ${description.snapshot_release}, the graph's last.`}
            value={toRelease}
            onChange={setToRelease}
            description={description}
            placeholder={String(description.snapshot_release)}
          />
          <Field
            label="Target database"
            className="field--database"
            hint="An Ensembl gene id (the default) or the gene's id in another database at the release asked."
          >
            {({ id, describedBy }) => (
              <Select
                id={id}
                value={finalDatabase}
                aria-describedby={describedBy}
                onChange={(e) => {
                  setFinalDatabase(e.target.value);
                }}
              >
                <option value="">Ensembl gene (with version)</option>
                {finalOptions
                  .filter((d) => d !== "ensembl_gene")
                  .map((d) => (
                    <option key={d} value={d}>
                      {databaseLabel(d)}
                    </option>
                  ))}
                {finalDatabase && !finalOptions.includes(finalDatabase) ? (
                  <option value={finalDatabase}>{databaseLabel(finalDatabase)} (not at this release)</option>
                ) : null}
              </Select>
            )}
          </Field>
          <Field
            label="Source database"
            className="field--source"
            hint="The database the identifier belongs to, when a name means different genes in different databases. Empty: any database."
          >
            {({ id, describedBy }) => (
              <Select
                id={id}
                value={fromDatabase}
                aria-describedby={describedBy}
                onChange={(e) => {
                  setFromDatabase(e.target.value);
                }}
              >
                <option value="">Any database</option>
                {description.external_databases.map((d) => (
                  <option key={d} value={d}>
                    {databaseLabel(d)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="convert-form__switches">
            <Switch
              checked={inference}
              onChange={setInference}
              label="Allow inference"
              hint="Where Ensembl's record ends before the target release, IDTrack's inferences: the gene at the identical place, or a gene that carried the same identifier. Off: Ensembl's record alone."
            />
            <Switch
              checked={explain}
              onChange={setExplain}
              label="Show the path"
              hint="Ask for every candidate's path (explain). Off: the answer and its evidence only, a smaller answer."
            />
          </div>
          <div className="convert-form__foot">
            <RangeNote description={description} fromRelease={fromRelease} toRelease={toRelease} />
          </div>
        </div>
        {hero ? (
          <SettingsLine
            className="convert-form__settings-toggle"
            pieces={settingPieces(
              {
                from: fromRelease,
                to: toRelease,
                snapshot: description.snapshot_release,
                releases: description.releases,
                dates,
                finalDatabase: finalDatabase || null,
                fromDatabase: fromDatabase || null,
                inference,
                many: false,
                paths: explain ? null : "none",
              },
              true,
            )}
            expanded={settingsOpen}
            controls={settingsId}
            onPress={() => {
              setSettingsOpen((o) => !o);
            }}
          />
        ) : null}
        <Button type="submit" variant={answered && !changed ? "secondary" : "primary"} className="convert-form__go">
          Convert
        </Button>
      </div>
      {hero ? (
        <ConvertExamples
          examples={examples}
          waiting={showcase.state === "loading" || showcase.state === "idle"}
          runWith={keptSetting(toRelease, finalDatabase)}
          description={description}
          hrefOf={(e) => convertHref(organism, exampleTarget(e))}
          onPick={(e) => {
            // A year in the target is no target (it is never sent).
            if (
              stopAtYear(formRef.current, () => {
                setSettingsOpen(true);
              })
            )
              return;
            onSubmit(exampleTarget(e), { transition: true });
          }}
        />
      ) : null}
      {pasted ? (
        <div className="notice convert-form__pasted" role="status">
          <p>
            You pasted {groupedInteger(pasted.length)} lines. This field converts one identifier; A list converts a list
            {limits ? ` of up to ${groupedInteger(limits.batch_max)}` : ""} with the same setting.
          </p>
          <div className="notice__actions">
            <Button
              variant="primary"
              onClick={() => {
                writeDraft(BATCH_TEXT_DRAFT, pasted.join("\n"));
                writeDraft(BATCH_CONVERT_DRAFT, "now");
                navigate(href("/batch", { organism }));
              }}
            >
              Convert the {groupedInteger(pasted.length)} as a list
            </Button>{" "}
            <Button
              onClick={() => {
                setIdentifier(pasted[0] ?? "");
                setPasted(null);
              }}
            >
              Use the first line only
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

/** What an example keeps of the form's settings when pressed (the target release and database they name), said in its
 *  card; null where they name neither. */
function keptSetting(toRelease: string, finalDatabase: string): string | null {
  const to = toRelease.trim();
  if (!to && !finalDatabase) return null;
  const said = [to ? `to release ${to}` : null, finalDatabase ? `into ${databaseLabel(finalDatabase)}` : null];
  return `Run ${said.filter(Boolean).join(" ")}, as the settings say.`;
}

/** The releases asked for, on the graph's assemblies (which assembly serves each release, from the graph's own
 *  description): what the conversion will cross, said before it is asked. */
function RangeNote({
  description,
  fromRelease,
  toRelease,
}: {
  description: GraphDescription;
  fromRelease: string;
  toRelease: string;
}) {
  const bands = assemblyBands(description);
  const release = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null);
  // A range is read at its releases: its first stands for it on the assemblies (a range lies within the releases).
  const range = rangeOf(fromRelease.replace(/\s+/g, ""));
  const inferred = fromRelease.replace(/\s+/g, "") === INFER;
  const from = range ? range.first : release(fromRelease);
  const to = release(toRelease) ?? description.snapshot_release;
  const bandOf = (r: number) => bands.find((b) => r >= b.first && r <= b.last) ?? null;
  const toBand = bandOf(to);
  const fromBand = from === null ? null : bandOf(from);
  if (!toBand || (from !== null && !fromBand)) return null;
  const crossed =
    fromBand && from !== null ? bands.filter((b) => b.last >= Math.min(from, to) && b.first <= Math.max(from, to)) : [];
  return (
    <p className="convert-form__range">
      {fromBand && from !== null ? (
        <>
          From {range ? "releases" : "release"}{" "}
          <span className="mono">{range ? `${String(range.first)}–${String(range.last)}` : from}</span> ({fromBand.name}
          ) to <span className="mono">{to}</span> ({toBand.name})
          {crossed.length > 1
            ? `: the releases between are served by ${crossed.length} assemblies, ${crossed.map((b) => b.name).join(", ")}.`
            : `: one assembly serves the releases between.`}
        </>
      ) : (
        <>
          To release <span className="mono">{to}</span> ({toBand.name});{" "}
          {inferred
            ? "IDTrack dates the identifier and reads it at the releases it fits."
            : "the identifier is read at the release asked where it is there, else at its latest."}
        </>
      )}
    </p>
  );
}
