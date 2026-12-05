// Convert many identifiers at once: paste or upload a list, read the answer as a figure (what came back, then the
// results one row per identifier), export it exactly as the api returned it.
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type Ref,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { api, ApiError } from "../api/client";
import type { BatchRequest, ConversionResult, GraphDescription } from "../api/types";
import { BatchDating } from "../components/BatchDating";
import { ReleaseHint, ReleaseInput } from "../components/ReleaseField";
import { stopAtYear } from "../lib/stopAtYear";
import type { ReleaseDates } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { BatchResults, type BatchAnswer } from "../components/BatchResults";
import { ErrorPanel } from "../components/ErrorPanel";
import { SettingsLine } from "../components/SettingsLine";
import { Button, Field, Link, Mono, Select, Skeleton, Switch } from "../components/ui";
import { announce } from "../lib/announce";
import {
  BATCH_CONVERT_DRAFT,
  BATCH_TEXT_DRAFT,
  decodeFile,
  linesWithControls,
  normalizeLines,
  parseTable,
  SEPARATOR_WORDS,
  type TableChoice,
} from "../lib/batchList";
import { exampleKind, exampleSets, exampleWords, listPlaceholder, type ExampleSet } from "../lib/batchExamples";
import { rangeArgument, rangeOfArgument, type ListDating } from "../lib/batchDating";
import { rangeArgumentText, sameRange } from "../lib/batchTable";
import { rangeText } from "../lib/values";
import { planParts } from "../lib/batchParts";
import {
  cancelBatch,
  markSeen,
  retryBatch,
  startBatch,
  useBatchRun,
  useOtherRuns,
  type PartsProgress,
} from "../lib/batchRun";
import { useShowcase } from "../lib/showcase";
import { databaseLabel, sortDatabases } from "../lib/databases";
import { limitationAt, LIMITATION_OF } from "../lib/evidence";
import { isRecord, isText, readDraft, writeDraft } from "../lib/drafts";
import { revealArea, useFocusMove } from "../lib/focus";
import { groupedInteger } from "../lib/numbers";
import { batchSentence } from "../lib/outcomes";
import { organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { settingPieces, type SettingFacts } from "../lib/settingWords";
import { refusedArguments } from "../lib/refusals";
import { useRequest } from "../lib/useRequest";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import { href, navigate, useLocation } from "../lib/router";
import "../styles/tables.css";
import { Menu } from "../components/v2/Menu";
import { ForeignAuthorityNote } from "../components/ForeignAuthorityNote";

/** A list longer than this many characters is read only once typing pauses (a few hundred ms), and kept for the
 *  session then too: reading a list of tens of thousands of lines at every key would hold the page. */
const LARGE_TEXT = 60_000;
/** An insertion of more lines than this at once (a dictated or dropped list) is put in by the page: the browser's own
 *  editing of a text area takes seconds over a thousand lines inserted as typed text. */
const LARGE_INSERT_LINES = 200;
/** The most lines of a list this page converts (in requests of the server's bound, one after another). */
const LIST_MAX = 50_000;

/** The page's head: the same in every state, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function BatchHead() {
  return (
    <header className="page-head">
      <h1>Convert a list</h1>
      <p className="lede">Paste gene ids or symbols, and get each one&rsquo;s gene at the release you choose.</p>
    </header>
  );
}

export function BatchPage() {
  const { current } = useOrganisms();
  if (!current) return null;
  return <BatchForOrganism key={current.organism} description={current} />;
}

/** The setting of a batch on one graph, kept per organism (releases and databases belong to a graph). */
interface Settings {
  fromRelease: string;
  toRelease: string;
  toDatabase: string;
  fromDatabase: string;
  inference: boolean;
}
const NO_SETTINGS: Settings = {
  fromRelease: "",
  toRelease: "",
  toDatabase: "",
  fromDatabase: "",
  inference: true,
};

/** The setting's parameters in the address, by the Convert page's names: `from`, `to`, `db`, `from_db`, and
 *  `inference=false` where IDTrack's inferences are not read; a value left empty is left out. */
function addressOf(settings: Settings): Record<string, string | null> {
  return {
    from: settings.fromRelease.trim() || null,
    to: settings.toRelease.trim() || null,
    db: settings.toDatabase || null,
    from_db: settings.fromDatabase || null,
    inference: settings.inference ? null : "false",
  };
}

/** The setting the address names, or null where it names none of it. */
function settingsOf(search: URLSearchParams): Settings | null {
  const names = ["from", "to", "db", "from_db", "inference"];
  if (!names.some((n) => search.has(n))) return null;
  return {
    fromRelease: search.get("from") ?? "",
    toRelease: search.get("to") ?? "",
    toDatabase: search.get("db") ?? "",
    fromDatabase: search.get("from_db") ?? "",
    inference: search.get("inference") !== "false",
  };
}

const isSettings = (value: unknown): value is Settings =>
  isRecord(value) &&
  ["fromRelease", "toRelease", "toDatabase", "fromDatabase"].every((k) => typeof value[k] === "string") &&
  typeof value["inference"] === "boolean";

/** The text as typed, and the text read: the same text a render later (typing never waits on reading), or for a
 *  very long text once typing pauses. */
function useSettledText(text: string): string {
  const deferred = useDeferredValue(text);
  const [settled, setSettled] = useState(text);
  const large = text.length > LARGE_TEXT;
  useEffect(() => {
    if (!large) return;
    const timer = window.setTimeout(() => {
      setSettled(text);
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text, large]);
  return large ? settled : deferred;
}

/** What the page asks of the list field: set its text (an example, a file), read it as typed now, keep it for the
 *  session at once, focus it. */
interface ListHandle {
  set: (value: string) => void;
  value: () => string;
  keep: () => void;
  focus: () => void;
}

/** The list as typed: its own state, so that a keystroke draws the field alone and never the page around it (a list
 *  of tens of thousands of lines, a thousand results below); the page reads it a render later, or for a very long text
 *  once typing pauses (`onSettled`), and kept for the session as it is typed (a very long one once typing pauses, and
 *  when the page goes). */
const ListText = memo(function ListText({
  id,
  describedBy,
  invalid,
  placeholder,
  onSettled,
  onEdit,
  ref,
}: {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  placeholder: string;
  onSettled: (text: string) => void;
  /** Told of an edit, where the page has a problem to clear. */
  onEdit: (() => void) | undefined;
  ref: Ref<ListHandle>;
}) {
  const [text, setTextState] = useState(() => readDraft(BATCH_TEXT_DRAFT, isText) ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  const pendingDraft = useRef<string | null>(null);
  const keepText = useCallback(() => {
    if (pendingDraft.current === null) return;
    writeDraft(BATCH_TEXT_DRAFT, pendingDraft.current === "" ? undefined : pendingDraft.current);
    pendingDraft.current = null;
  }, []);
  useEffect(() => keepText, [keepText]);
  const setText = useCallback(
    (value: string) => {
      setTextState(value);
      pendingDraft.current = value;
      if (value.length <= LARGE_TEXT) keepText();
    },
    [keepText],
  );
  useEffect(() => {
    if (text.length <= LARGE_TEXT) return;
    const timer = window.setTimeout(keepText, 400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text, keepText]);
  const settled = useSettledText(text);
  useEffect(() => {
    onSettled(settled);
  }, [settled, onSettled]);
  useImperativeHandle(
    ref,
    () => ({
      set: setText,
      value: () => field.current?.value ?? text,
      keep: keepText,
      focus: () => field.current?.focus(),
    }),
    [setText, keepText, text],
  );
  // A large insertion as typed text (dictation, a drop, an automated fill) is put in by the page, at the selection.
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (caret.current === null || !element) return;
    element.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });
  const edited = useRef(onEdit);
  useEffect(() => {
    edited.current = onEdit;
  });
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    const insert = (event: InputEvent) => {
      if (!["insertText", "insertReplacementText", "insertFromDrop"].includes(event.inputType)) return;
      const data = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
      let lines = 0;
      for (let i = data.indexOf("\n"); i >= 0 && lines <= LARGE_INSERT_LINES; i = data.indexOf("\n", i + 1)) lines++;
      if (lines <= LARGE_INSERT_LINES) return;
      event.preventDefault();
      const value = element.value;
      const next = value.slice(0, element.selectionStart) + data + value.slice(element.selectionEnd);
      caret.current = element.selectionStart + data.length;
      setTextState(next);
      pendingDraft.current = next;
      edited.current?.();
    };
    element.addEventListener("beforeinput", insert);
    return () => {
      element.removeEventListener("beforeinput", insert);
    };
  }, []);
  return (
    <textarea
      id={id}
      ref={field}
      className="input input--mono textarea batch-form__textarea"
      rows={8}
      value={text}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      aria-describedby={describedBy}
      aria-invalid={invalid}
      aria-required="true"
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        edited.current?.();
      }}
    />
  );
});

/** The setting in the words of the folded line. */
const factsOf = (settings: Settings, description: GraphDescription, dates: ReleaseDates): SettingFacts => ({
  from: settings.fromRelease,
  to: settings.toRelease,
  snapshot: description.snapshot_release,
  releases: description.releases,
  dates,
  finalDatabase: settings.toDatabase || null,
  fromDatabase: settings.fromDatabase || null,
  inference: settings.inference,
  many: true,
});

/** A value of the setting the api refused, and its words: a way on is the conversion without it. */
interface Way {
  field: keyof Omit<Settings, "inference">;
  label: string;
}

/** The values of the setting the api is asked; a refused one can be left out (a way on after a refusal). */
const SETTING_OF_ARGUMENT: Record<string, Way> = {
  from_release: { field: "fromRelease", label: "the from release" },
  to_release: { field: "toRelease", label: "the to release" },
  to_database: { field: "toDatabase", label: "the target database" },
  from_database: { field: "fromDatabase", label: "the source database" },
};

/** A release field's text that is no whole number (an empty one is none asked), and what the form says of it. The
 *  release read at may also be a range of releases (`74-75`) or `infer` (the list dated by IDTrack and read at its
 *  range). */
const notWhole = (value: string) => value.trim() !== "" && !/^\d+$/.test(value.trim());
const NOT_WHOLE = "A release is a whole number.";
const notFrom = (value: string) => value.trim() !== "" && value.trim() !== "infer" && rangeOfArgument(value) === null;
const NOT_FROM = "From release is a release (67), a range of releases (74-75) or infer.";

/** The release read at as `from_release` takes it: a release as a number, a range as `first-last`, `infer` as it is,
 *  none where the field is empty. */
function fromArgument(value: string): number | string | null {
  const text = value.trim();
  if (!text) return null;
  if (text === "infer") return text;
  const range = rangeOfArgument(text);
  return range ? rangeArgument(range) : text;
}

/** The ways on from a failed batch: each value of the setting its refusal names that the setting holds. */
function waysOf(run: ReturnType<typeof useBatchRun>["run"], settings: Settings): Way[] {
  if (run.state !== "failed") return [];
  return refusedArguments(run.error).flatMap((argument) => {
    const way = SETTING_OF_ARGUMENT[argument];
    return way && settings[way.field] !== "" ? [way] : [];
  });
}

/** The problem the form says and whether its setting is open, from the setting it arrives with: a release that is no
 *  whole number is said at once (the address can name one), its field open; a year opens its field too, where its line
 *  offers the year's releases. The setting folds under one line that says it; it opens where one of its values is
 *  refused. */
function useArrivalSetting(settings: Settings) {
  const releases = [settings.fromRelease, settings.toRelease];
  const [problem, setProblem] = useState<string | null>(() => refusedRelease(settings.fromRelease, settings.toRelease));
  const [settingOpen, setSettingOpen] = useState(
    () =>
      refusedRelease(settings.fromRelease, settings.toRelease) !== null ||
      releases.some((v) => /^\d{4}$/.test(v.trim())),
  );
  const openSetting = () => {
    setSettingOpen(true);
  };
  // Stable, so that the list's field (memo) is not drawn again for it.
  const clearProblem = useCallback(() => {
    setProblem(null);
  }, []);
  return { problem, setProblem, clearProblem, settingOpen, setSettingOpen, openSetting };
}

/** The answer drawn: the run's, else the last one, kept: a failure never takes it away (it stays under the error box;
 *  its own head says the setting it was asked with). */
function useKeptAnswer(answer: BatchAnswer | null, id: number): { id: number; answer: BatchAnswer } | null {
  const [kept, setKept] = useState<{ id: number; answer: BatchAnswer } | null>(null);
  if (answer && kept?.answer !== answer) setKept({ id, answer });
  return answer ? { id, answer } : kept;
}

/** What the form refuses before anything is sent, in words, and whether the refusal is the setting's (it opens). */
function refusalOf(
  now: ReturnType<typeof parseTable>,
  limits: { batch_max: number } | null,
  releases: readonly string[],
): { problem: string; setting: boolean } | null {
  if (!now.identifiers.length) return { problem: "Paste or upload at least one identifier.", setting: false };
  if (now.identifiers.length > LIST_MAX)
    return { problem: tooLongWords(now.identifiers.length, limits), setting: false };
  const lines = linesWithControls(now.identifiers);
  if (lines.length) {
    const shownLines = lines
      .slice(0, 10)
      .map((k) => now.rows[k - 1]?.line ?? k)
      .join(", ");
    return {
      problem: `${groupedInteger(lines.length)} line${lines.length === 1 ? " holds" : "s hold"} a control character, which the API refuses for the whole batch: line${lines.length === 1 ? "" : "s"} ${shownLines}${lines.length > 10 ? " …" : ""} of the list. Remove ${lines.length === 1 ? "it" : "them"} and convert again.`,
      setting: false,
    };
  }
  if (limits) {
    const different = [...new Set(now.identifiers)];
    if (different.length > limits.batch_max) {
      const planned = planParts(different, limits.batch_max);
      if (planned.tooLarge) return { problem: groupWords(planned.tooLarge, limits.batch_max), setting: false };
    }
  }
  const [from = "", to = ""] = releases;
  const release = refusedRelease(from, to);
  if (release) return { problem: release, setting: true };
  return null;
}

/** What the form says of the releases of the setting, where it refuses one: the release read at that is no release,
 *  range or `infer`; the target that is no whole number. */
function refusedRelease(from: string, to: string): string | null {
  if (notFrom(from)) return NOT_FROM;
  if (notWhole(to)) return NOT_WHOLE;
  return null;
}

/** A list longer than the page converts, in words, with where to convert it. */
function tooLongWords(lines: number, limits: { batch_max: number } | null): string {
  return `The list has ${groupedInteger(lines)} lines; this page converts at most ${groupedInteger(LIST_MAX)}. For a longer list, use IDTrack's convert_many in Python, which takes a list of any length, or the API in requests of at most ${groupedInteger(limits?.batch_max ?? 1000)}, each name with its copies (API page).`;
}

/** A group of copies larger than one request, in words. */
function groupWords(group: readonly string[], bound: number): string {
  return `${group.slice(0, 3).join(", ")}${group.length > 3 ? ", …" : ""}: these ${groupedInteger(group.length)} identifiers are read as copies of one another (an item with -1, .2 or _3 appended is read as another item's copy, within one request only), so they go into one request, and this server takes at most ${groupedInteger(bound)} per request. Shorten that group, or convert it with IDTrack's convert_many in Python.`;
}

/** The parts a list is asked in, where its different identifiers are more than one request takes. */
function usePartsPlan(identifiers: readonly string[], bound: number | null) {
  return useMemo(() => {
    if (bound === null) return null;
    const different = [...new Set(identifiers)];
    return different.length > bound ? planParts(different, bound) : null;
  }, [identifiers, bound]);
}

/** The setting of a batch, kept in the address and for the organism's session. */
function useSettings(organism: string) {
  const settingsKey = `batch.settings.${organism}`;
  const location = useLocation();
  const [settings, setSettings] = useState<Settings>(
    () => settingsOf(location.search) ?? readDraft(settingsKey, isSettings) ?? NO_SETTINGS,
  );
  const keep = (next: Settings) => {
    writeDraft(settingsKey, next);
    const search = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(addressOf(next))) {
      if (value === null) search.delete(name);
      else search.set(name, value);
    }
    const text = search.toString();
    navigate(`${window.location.pathname}${text ? `?${text}` : ""}`, { replace: true });
  };
  useEffect(() => {
    // The address says the setting from the first render on (a draft of the session put back into it).
    keep(settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  const change = (next: Settings) => {
    setSettings(next);
    keep(next);
  };
  const setting =
    <K extends keyof Settings>(name: K) =>
    (value: Settings[K]) => {
      change({ ...settings, [name]: value });
    };
  return { settings, change, setting };
}

function BatchForOrganism({ description }: { description: GraphDescription }) {
  const organism = description.organism;
  const limits = useLimits();
  const bound = limits?.batch_max ?? null;
  const list = useRef<ListHandle>(null);
  // The list as the page reads it: the text a render after it is typed (ListText).
  const [typed, setTyped] = useState(() => readDraft(BATCH_TEXT_DRAFT, isText) ?? "");
  const [choice, setChoice] = useState<TableChoice>(() => readDraft("batch.table", isChoice) ?? {});
  const [fileNote, setFileNote] = useState<string | null>(null);
  // The text a file gave, while the field holds it: its reading is said with the choice of a header, one column too.
  const [fileText, setFileText] = useState<string | null>(null);
  const { settings, change, setting } = useSettings(organism);
  const { problem, setProblem, clearProblem, settingOpen, setSettingOpen, openSetting } = useArrivalSetting(settings);
  // The range read at as IDTrack's dating of the list gave it, while the form holds that range.
  const [dated, setDated] = useState<ListDating | null>(null);
  // The answers before the list was read at its dated range (the line under the answer says what changed).
  const [before, setBefore] = useState<ConversionResult[] | null>(null);
  // Once a list is converted, the form folds to one line (its answer is the screen's subject); a press opens it.
  const [formOpen, setFormOpen] = useState(false);
  const area = useRef<HTMLElement>(null);
  const folded = useRef<HTMLParagraphElement>(null);
  const setText = (value: string) => {
    list.current?.set(value);
    setTyped(value);
  };
  const choose = (next: TableChoice) => {
    setChoice(next);
    writeDraft("batch.table", next);
  };
  const setFromRelease = setting("fromRelease");
  const table = useMemo(() => parseTable(typed, choice), [typed, choice]);
  const identifiers = table.identifiers;
  const plan = usePartsPlan(identifiers, bound);
  const showcase = useShowcase(organism);
  const shown = showcase.state === "done" ? showcase.answer.data : null;
  const examples = useMemo(() => exampleSets(shown), [shown]);
  const placeholder = useMemo(() => listPlaceholder(shown), [shown]);

  // The organism's batch: held by lib/batchRun.ts, so that it goes on while another page is shown and is kept for the
  // session once, when its answer comes.
  const batch = useBatchRun(organism);
  const run = batch.run;
  const others = useOtherRuns(organism);
  const followedRef = useFollowedRun(organism, batch, area, folded);
  const runOptions = bound === null ? {} : { bound };

  const { dates } = useReleaseDates();
  /** Convert the list as typed now with the setting (`given`: a setting changed by the same press, not yet drawn). */
  const convert = (given: Settings = settings) => {
    if (run.state === "loading") return;
    // The list as typed now (the reading may be a render behind).
    const now = parseTable(list.current?.value() ?? typed, choice);
    const refused = refusalOf(now, limits, [given.fromRelease, given.toRelease]);
    if (refused) {
      setProblem(refused.problem);
      if (refused.setting) openSetting();
      else list.current?.focus();
      return;
    }
    // A year in a release field is never sent: the field says the year's releases (components/ReleaseField.tsx).
    if (stopAtYear(document.getElementById("batch-form"), openSetting)) return;
    setProblem(null);
    list.current?.keep();
    // Over the bound: each different identifier once (in parts where they are more than one request takes), its answer
    // drawn at each of its places.
    const different = [...new Set(now.identifiers)];
    const sendOnce = bound !== null && now.identifiers.length > bound;
    const place = new Map(different.map((id, i) => [id, i]));
    const { fromRelease, toRelease: to, toDatabase, fromDatabase, inference } = given;
    const body: Required<BatchRequest> = {
      identifiers: sendOnce ? different : now.identifiers,
      from_release: fromArgument(fromRelease),
      to_release: to.trim() ? Number(to.trim()) : null,
      to_database: toDatabase || null,
      from_database: fromDatabase || null,
      explain: true,
      inference,
      read_copies: true,
    };
    announce(`Converting ${groupedInteger(now.identifiers.length)} identifiers…`);
    setFormOpen(false);
    setBefore(null);
    followedRef.current = startBatch(
      organism,
      body,
      {
        separator: now.separator,
        header: now.header,
        column: now.column,
        rows: now.rows,
        dated: dated && sameRange(rangeOfArgument(fromRelease), dated.range) ? dated : null,
        places: sendOnce ? now.identifiers.map((id) => place.get(id) ?? 0) : null,
      },
      runOptions,
    );
    window.requestAnimationFrame(() => {
      revealArea(area.current);
    });
  };
  const takeExample = (set: ExampleSet) => {
    setText(set.identifiers.join("\n"));
    choose({});
    change({
      ...settings,
      fromRelease: set.from === null ? "" : String(set.from),
      toRelease: set.to === null ? "" : String(set.to),
      toDatabase: set.database ?? "",
    });
    setFileNote(
      `An example: ${groupedInteger(set.identifiers.length)} identifiers of the Convert page's first figure, with its settings (${exampleWords(set, description.snapshot_release)}).`,
    );
  };
  // The answer drawn below, the same object while the run is the same: typing in the form never draws the results again.
  const answer = useMemo(
    (): BatchAnswer | null =>
      run.state === "done"
        ? {
            results: expand(run.answer.data.results, batch.source?.places ?? null),
            count: batch.source?.places?.length ?? run.answer.data.count,
            request: run.request,
            raw: run.answer.raw,
            serverTiming: run.answer.serverTiming,
            requestId: run.answer.requestId,
            answeredAt: run.answeredAt || null,
            source: batch.source,
            pathsRefused: batch.pathsRefused,
            parts: batch.parts,
          }
        : null,
    [run, batch.source, batch.pathsRefused, batch.parts],
  );
  const drawn = useKeptAnswer(answer, batch.id);
  // A list handed over by the Convert page's paste offer (or another graph's answer) is converted on arrival, once.
  const arrival = useRef(readDraft(BATCH_CONVERT_DRAFT, isText) === "now");
  useEffect(() => {
    if (!arrival.current) return;
    arrival.current = false;
    writeDraft(BATCH_CONVERT_DRAFT, undefined);
    convert();
  });
  // The list read again from the line under its answer: at the range IDTrack's dating gives it (the form then holds
  // it), or each identifier at its own release again.
  const latest = useRef({ run, source: batch.source, answer, setFromRelease, runOptions });
  useEffect(() => {
    latest.current = { run, source: batch.source, answer, setFromRelease, runOptions };
  });
  const again = useCallback(
    (range: ListDating | null) => {
      const { run: last, source, answer: shownAnswer, setFromRelease: setFrom, runOptions: options } = latest.current;
      if (last.state !== "done") return;
      setFrom(range === null ? "" : rangeArgumentText(range.range));
      setDated(range);
      setBefore(range === null ? null : (shownAnswer?.results ?? null));
      announce(
        `Converting ${groupedInteger(last.request.identifiers.length)} identifiers ${range === null ? "each at its own release" : `at ${rangeText(range.range)}`}…`,
      );
      followedRef.current = startBatch(
        organism,
        { ...last.request, from_release: range === null ? null : rangeArgument(range.range), explain: true },
        source ? { ...source, dated: range } : null,
        options,
      );
      window.requestAnimationFrame(() => {
        revealArea(area.current);
      });
    },
    [organism, followedRef],
  );
  const listActions = useMemo(
    () => ({ onReadAt: (r: ListDating) => again(r), onReadEach: () => again(null), before }),
    [again, before],
  );
  // The form opened again, the focus in the list.
  const openForm = () => {
    setFormOpen(true);
    window.requestAnimationFrame(() => {
      list.current?.focus();
    });
  };
  // The answer's head says the list and its setting, and its Change opens the form with the setting unfolded and the
  // focus in the list.
  const changeSetting = useCallback(() => {
    setSettingOpen(true);
    openForm();
  }, [setSettingOpen]);
  const folds = run.state !== "idle" && run.state !== "cancelled" && !formOpen;

  return (
    <div className="page page--batch">
      <BatchHead />
      <form
        id="batch-form"
        className="batch-form"
        onSubmit={(event: SyntheticEvent) => {
          event.preventDefault();
          convert();
        }}
        noValidate
        aria-label="Batch conversion"
        hidden={folds}
      >
        <div className="batch-form__list">
          <ListField
            list={list}
            table={table}
            choice={choice}
            choose={choose}
            plan={plan}
            problem={problem}
            clearProblem={clearProblem}
            placeholder={placeholder}
            onSettled={setTyped}
            fileNote={fileNote}
            onFileNote={setFileNote}
            fromFile={fileText !== null && fileText === typed}
            onFileText={(content) => {
              setText(content);
              setFileText(content);
              choose({});
            }}
          />
          <ExampleSets
            examples={examples}
            waiting={showcase.state !== "done" && showcase.state !== "failed"}
            snapshot={description.snapshot_release}
            onTake={takeExample}
          />
        </div>
        <div className="batch-form__setting">
          <SettingsLine
            pieces={settingPieces(factsOf(settings, description, dates), true)}
            expanded={settingOpen}
            controls="batch-setting"
            onPress={() => {
              setSettingOpen((open) => !open);
            }}
          />
          <div id="batch-setting" className="batch-form__settings" hidden={!settingOpen}>
            <SettingFields
              description={description}
              settings={settings}
              setting={setting}
              identifiers={identifiers}
              onDated={(next) => {
                setFromRelease(rangeArgumentText(next.range));
                setDated(next);
              }}
            />
          </div>
        </div>
        <div className="batch-form__actions">
          <Button type="submit" variant="primary" disabled={run.state === "loading"}>
            {run.state === "loading"
              ? "Converting…"
              : `Convert ${identifiers.length ? groupedInteger(identifiers.length) : ""}`}
          </Button>
        </div>
      </form>

      {others.length ? <OtherRuns others={others} /> : null}

      <section className="result-area" aria-busy={run.state === "loading"} aria-label="The results" ref={area}>
        {/* While the list is converted the form is one line, at the top of the results' place; once answered, the
            answer's head stands there and says it (the count and the setting, with Change), never twice: nothing
            above the answer moves when it comes. */}
        {folds && run.state !== "done" ? (
          <FoldedList
            ref={folded}
            count={run.request.identifiers.length}
            lines={batch.source?.places?.length ?? null}
            onOpen={() => {
              openForm();
            }}
          />
        ) : null}
        {run.state === "idle" ? <EmptyBatch /> : null}
        {run.state === "loading" ? (
          <Converting
            count={run.request.identifiers.length}
            explain={run.request.explain}
            progress={run.progress}
            onCancel={() => {
              cancelBatch(organism);
              setFormOpen(true);
              announce("The conversion was cancelled.");
            }}
          />
        ) : null}
        {run.state === "cancelled" ? (
          <p className="batch-retry" role="status">
            The conversion was cancelled after <Mono>{groupedInteger(run.progress.answered)}</Mono> of its{" "}
            <Mono>{groupedInteger(run.progress.total)}</Mono> requests; nothing of it is kept.
          </p>
        ) : null}
        {run.state === "failed" ? (
          <Failed
            organism={organism}
            batch={batch}
            bound={bound}
            onAgain={() => {
              followedRef.current = batch.id + 1;
            }}
            ways={waysOf(run, settings)}
            onWithout={(field) => {
              const next = { ...settings, [field]: "" };
              change(next);
              convert(next);
            }}
          />
        ) : null}
        {(run.state === "done" || run.state === "failed") && drawn ? (
          <BatchResults
            key={drawn.id}
            description={description}
            answer={drawn.answer}
            list={listActions}
            onChangeSetting={changeSetting}
          />
        ) : null}
      </section>
    </div>
  );
}

/** A batch the person started on this page: when its answer (or its failure) comes, said in one sentence, the focus
 *  on the answer's heading, and the page scrolled so that the folded list's line stands just under the masthead, the
 *  answer's head under it (the one press back to the list in view, the answers first). */
function useFollowedRun(
  organism: string,
  batch: ReturnType<typeof useBatchRun>,
  area: RefObject<HTMLElement | null>,
  folded: RefObject<HTMLParagraphElement | null>,
) {
  const followedRef = useRef<number | null>(null);
  const moveFocus = useFocusMove();
  const vocabulary = useVocabulary();
  const run = batch.run;
  useEffect(() => {
    if (run.state === "done") markSeen(organism);
    if (followedRef.current !== batch.id || (run.state !== "done" && run.state !== "failed")) return;
    followedRef.current = null;
    if (run.state === "done") announce(batchSentence(run.answer.data.results, vocabulary));
    moveFocus(() => area.current, '#batch-summary, [role="alert"] .notice__title');
    window.requestAnimationFrame(() => {
      const line = folded.current ?? area.current;
      if (!line) return;
      const top = line.getBoundingClientRect().top;
      const under = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (Math.abs(top - under) > 8)
        line.scrollIntoView({
          block: "start",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
    });
  }, [batch.id, run, organism, moveFocus, area, folded, vocabulary]);
  return followedRef;
}

/** Once a list is converted, the form is this one line; a press opens it with the focus in the list. */
function FoldedList({
  count,
  lines,
  onOpen,
  ref,
}: {
  count: number;
  lines: number | null;
  onOpen: () => void;
  ref: Ref<HTMLParagraphElement>;
}) {
  return (
    <p className="batch-folded" ref={ref}>
      <span>
        The list: <Mono>{groupedInteger(count)}</Mono> {count === 1 ? "identifier" : "identifiers"}
        {lines !== null && lines !== count ? ` (${groupedInteger(lines)} lines)` : ""}.
      </span>{" "}
      <Button className="batch-folded__open" aria-expanded="false" aria-controls="batch-form" onClick={onOpen}>
        Change the list or the setting
      </Button>
    </p>
  );
}

/** The list's field: the text, its count against one request's bound, a file, how a table is read, and what the
 *  page will do with a list over the bound. */
function ListField({
  list,
  table,
  choice,
  choose,
  plan,
  problem,
  clearProblem,
  placeholder,
  onSettled,
  fileNote,
  onFileNote,
  onFileText,
  fromFile,
}: {
  list: RefObject<ListHandle | null>;
  table: ReturnType<typeof parseTable>;
  choice: TableChoice;
  choose: (next: TableChoice) => void;
  plan: ReturnType<typeof planParts> | null;
  problem: string | null;
  clearProblem: () => void;
  placeholder: string;
  onSettled: (text: string) => void;
  fileNote: string | null;
  onFileNote: (note: string | null) => void;
  onFileText: (content: string) => void;
  /** The field holds the text of a file as it was read. */
  fromFile: boolean;
}) {
  const limits = useLimits();
  const identifiers = table.identifiers;
  const distinct = useMemo(() => new Set(identifiers).size, [identifiers]);
  const tooLong = identifiers.length > LIST_MAX;
  const refused = tooLong || Boolean(plan?.tooLarge);
  return (
    <>
      <Field
        label="Identifiers"
        error={problem}
        hint={
          <>
            One per line, or a table pasted from a spreadsheet; a text, TSV or CSV file is read the same way.{" "}
            {limits ? (
              <>
                This server takes {groupedInteger(limits.batch_max)} a request; a longer list, up to{" "}
                {groupedInteger(LIST_MAX)} lines, is asked in requests of {groupedInteger(limits.batch_max)}.
              </>
            ) : null}
          </>
        }
      >
        {({ id, describedBy }) => (
          <ListText
            ref={list}
            id={id}
            describedBy={describedBy}
            invalid={Boolean(problem)}
            placeholder={placeholder}
            onSettled={onSettled}
            onEdit={problem ? clearProblem : undefined}
          />
        )}
      </Field>
      <div className="batch-form__under">
        <ListMeter
          count={identifiers.length}
          distinct={distinct}
          parts={plan?.parts?.length ?? null}
          refused={refused}
        />
        <FileButton onNote={onFileNote} onText={onFileText} />
      </div>
      <p className="batch-form__file-note" role="status">
        {fileNote}
      </p>
      {!problem && tooLong ? <p className="batch-form__over">{tooLongWords(identifiers.length, limits)}</p> : null}
      {!problem && !tooLong && plan?.tooLarge && limits ? (
        <p className="batch-form__over">{groupWords(plan.tooLarge, limits.batch_max)}</p>
      ) : null}
      {!tooLong && plan?.parts && limits ? (
        <p className="batch-form__once">
          Asked in <Mono>{groupedInteger(plan.parts.length)}</Mono> requests of up to{" "}
          <Mono>{groupedInteger(limits.batch_max)}</Mono>, each name with its copies; a row&rsquo;s path is asked when
          it opens.
        </p>
      ) : null}
      {!plan && limits && identifiers.length > limits.batch_max ? (
        <p className="batch-form__once">
          More identifiers than one request takes (<Mono>{groupedInteger(limits.batch_max)}</Mono>), but only{" "}
          <Mono>{groupedInteger(distinct)}</Mono> different ones: each is sent once, and its answer is drawn at every
          place of the list where it stands (the API answers a repeated identifier alike at each place).
        </p>
      ) : null}
      <TableChoiceNote table={table} choice={choice} choose={choose} fromFile={fromFile} />
    </>
  );
}

/** The list's count, the different ones, and the requests it takes (a thin gauge of one request's bound). */
function ListMeter({
  count,
  distinct,
  parts,
  refused,
}: {
  count: number;
  distinct: number;
  parts: number | null;
  refused: boolean;
}) {
  const limits = useLimits();
  return (
    <div className="batch-form__meter" aria-hidden={count === 0}>
      <span className={`batch-form__count ${refused ? "is-over" : ""}`}>
        <span className="mono">{groupedInteger(count)}</span>
        {limits && parts === null && !refused ? (
          <span className="muted"> / {groupedInteger(limits.batch_max)}</span>
        ) : null}{" "}
        {count === 1 ? "identifier" : "identifiers"}
        {count && distinct !== count ? (
          <span className="muted">
            {" "}
            · <span className="mono">{groupedInteger(distinct)}</span> distinct
          </span>
        ) : null}
        {parts !== null && !refused ? (
          <span className="muted">
            {" "}
            · <span className="mono">{groupedInteger(parts)}</span> requests
          </span>
        ) : null}
      </span>
      {limits ? (
        <span className="batch-form__gauge" aria-hidden="true">
          <span
            className={`batch-form__gauge-fill ${refused ? "is-over" : ""}`}
            style={{ width: `${Math.min(100, (distinct / limits.batch_max) * 100)}%` }}
          />
        </span>
      ) : null}
    </div>
  );
}

/** Upload a file of identifiers: read by its encoding, its first line a header where it reads as one, said in words. */
function FileButton({ onNote, onText }: { onNote: (note: string) => void; onText: (content: string) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    if (file.size > 4 * 1024 * 1024) {
      onNote(
        `${file.name} is ${groupedInteger(file.size)} bytes; a list of identifiers is far smaller. Choose a text file with one identifier per line.`,
      );
      return;
    }
    file.arrayBuffer().then(
      (buffer) => {
        const decoded = decodeFile(buffer);
        if (!decoded.ok) {
          onNote(`${file.name} ${decoded.problem}`);
          return;
        }
        const content = normalizeLines(decoded.text);
        onText(content);
        const read = parseTable(content);
        const n = read.identifiers.length;
        const garbled =
          decoded.encoding === "windows-1252" ? read.identifiers.filter((id) => /[^\x20-\x7e]/.test(id)).length : 0;
        const encoding =
          decoded.encoding === "windows-1252"
            ? garbled
              ? ` It is not UTF-8, so it was read as Windows-1252, and ${groupedInteger(garbled)} identifier${garbled === 1 ? " holds" : "s hold"} letters outside plain ASCII: if they look garbled, the file is in another encoding. Save it as UTF-8 and upload it again.`
              : " It is not UTF-8, so it was read as Windows-1252."
            : decoded.encoding === "UTF-8"
              ? ""
              : ` It was read as ${decoded.encoding}, as its first bytes say.`;
        const header = read.header ? ` Its first line was taken as the header (${read.header.join(", ")}).` : "";
        onNote(`Read ${file.name}: ${groupedInteger(n)} identifier${n === 1 ? "" : "s"}.${header}${encoding}`);
      },
      () => {
        onNote(`${file.name} could not be read.`);
      },
    );
  };
  return (
    <div className="batch-form__file">
      <input
        ref={fileInput}
        type="file"
        accept=".txt,.tsv,.csv,text/plain,text/csv,text/tab-separated-values"
        className="visually-hidden"
        id="batch-file"
        aria-label="A file of identifiers"
        onChange={onFile}
        tabIndex={-1}
      />
      <Button className="batch-form__upload" onClick={() => fileInput.current?.click()}>
        Upload a file…
      </Button>
    </div>
  );
}

/** How a pasted table or a file is read (a file of one column too): its separator, the column read, its first line
 *  (taken as the header, and why, or named, so that a header is seen before Convert), and the choices. */
function TableChoiceNote({
  table,
  choice,
  choose,
  fromFile,
}: {
  table: ReturnType<typeof parseTable>;
  choice: TableChoice;
  choose: (next: TableChoice) => void;
  fromFile: boolean;
}) {
  if (table.separator === null && !table.header && !fromFile) return null;
  const firstCell = table.header ? null : (table.rows[0]?.cells[table.column] ?? null);
  return (
    <div className="batch-form__table" role="group" aria-label="How the table is read">
      <p className="batch-form__table-note">
        {table.separator !== null ? (
          <>
            A {SEPARATOR_WORDS[table.separator]}-separated table of {table.columns} column
            {table.columns === 1 ? "" : "s"}: column <Mono>{table.column + 1}</Mono>
            {table.header?.[table.column] ? (
              <>
                {" "}
                (<Mono>{table.header[table.column]}</Mono>)
              </>
            ) : null}{" "}
            is read
          </>
        ) : (
          <>One identifier per line</>
        )}
        {table.header ? (
          <>
            ; its first line
            {table.separator === null && table.header[table.column] ? (
              <>
                {" "}
                (<Mono>{table.header[table.column]}</Mono>)
              </>
            ) : null}{" "}
            is taken as the header
            {choice.header === undefined || choice.header === null
              ? table.detected?.kind === "space"
                ? " (its cell holds a space, which no other line's does)"
                : ` (the other lines of column ${String((table.detected?.column ?? 0) + 1)} hold ${table.detected?.kind === "ensembl" ? "Ensembl ids" : "numbers"}, it does not)`
              : ""}
          </>
        ) : null}
        .
        {firstCell !== null ? (
          <>
            {" "}
            First line: <Mono>{firstCell}</Mono>.
          </>
        ) : null}
        {table.separator !== null ? " The table of one row per identifier keeps every column." : null}
        {table.skipped.length ? (
          <>
            {" "}
            {groupedInteger(table.skipped.length)} line{table.skipped.length === 1 ? " has" : "s have"} an empty cell
            there and {table.skipped.length === 1 ? "is" : "are"} left out.
          </>
        ) : null}
      </p>
      <div className="batch-form__table-controls">
        <Switch
          checked={table.header !== null}
          onChange={(value) => {
            choose({ ...choice, header: value });
          }}
          label="First line is a header"
        />
        {table.columns > 1 ? (
          <Field label="Column read" className="batch-form__column">
            {({ id }) => (
              <Select
                id={id}
                value={String(table.column)}
                onChange={(e) => {
                  choose({ ...choice, column: Number(e.target.value) });
                }}
              >
                {Array.from({ length: table.columns }, (_, c) => (
                  <option key={c} value={c}>
                    {`Column ${String(c + 1)}${table.header?.[c] ? `: ${table.header[c]}` : ""}`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
      </div>
    </div>
  );
}

/** The Convert page's example sets: words with hover cards on a wide screen; on a phone one control that opens them.
 *  The row holds its place while the sets are on their way (nothing below moves when they come). */
function ExampleSets({
  examples,
  waiting,
  snapshot,
  onTake,
}: {
  examples: readonly ExampleSet[];
  waiting: boolean;
  snapshot: number;
  onTake: (set: ExampleSet) => void;
}) {
  if (!examples.length && !waiting) return null;
  return (
    <div className="batch-examples">
      <div className="batch-examples__words" role="group" aria-labelledby="batch-examples-label">
        <span className="batch-examples__label" id="batch-examples-label">
          Try
        </span>
        <ul className="batch-examples__list">
          {examples.map((set, k) => (
            <li key={set.identifiers.join("|")}>
              <Button
                className="batch-examples__set"
                aria-describedby={`batch-example-${String(k)}`}
                onClick={() => {
                  onTake(set);
                }}
              >
                {exampleKind(set)}
              </Button>
              <span id={`batch-example-${String(k)}`} hidden>
                {`${set.identifiers.slice(0, 3).join(", ")}${set.identifiers.length > 3 ? ", …" : ""}; ${exampleWords(set, snapshot)}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="batch-examples__menu">
        <Menu
          className="batch-examples__sets"
          trigger="Try an example"
          label="Try an example: a set of the graph's own"
        >
          {(close) =>
            examples.length ? (
              <ul className="batch-examples__options">
                {examples.map((set) => (
                  <li key={set.identifiers.join("|")}>
                    <button
                      type="button"
                      className="batch-examples__option"
                      onClick={() => {
                        onTake(set);
                        close();
                      }}
                    >
                      <span className="batch-examples__kind">{exampleKind(set)}</span>
                      <span className="batch-examples__first mono">
                        {set.identifiers.slice(0, 3).join(", ")}
                        {set.identifiers.length > 3 ? ", …" : ""}
                      </span>
                      <span className="batch-examples__words-of">{exampleWords(set, snapshot)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="batch-examples__waiting">The examples are on their way…</p>
            )
          }
        </Menu>
      </div>
    </div>
  );
}

/** The setting's fields: the releases, when the list was written, the databases, IDTrack's inferences. */
function SettingFields({
  description,
  settings,
  setting,
  identifiers,
  onDated,
}: {
  description: GraphDescription;
  settings: Settings;
  setting: <K extends keyof Settings>(name: K) => (value: Settings[K]) => void;
  identifiers: readonly string[];
  onDated: (next: ListDating) => void;
}) {
  const organism = description.organism;
  const limits = useLimits();
  const { fromRelease, toRelease: to, toDatabase, fromDatabase, inference } = settings;
  const toNumber = /^\d+$/.test(to.trim()) ? Number(to.trim()) : null;
  const finals = useRequest(`${organism}:${toNumber ?? "snapshot"}`, (signal, fresh) =>
    api.finalDatabases(organism, toNumber, { signal, fresh }),
  );
  const finalOptions =
    finals.state === "done"
      ? sortDatabases(finals.answer.data.final_databases)
      : sortDatabases(description.final_databases);
  const synonyms = new Set(description.synonym_databases);
  const otherRelease = limitationAt(LIMITATION_OF.other_release);
  return (
    <>
      <div className="batch-form__pair">
        <Field
          label="From release"
          hint={
            <ReleaseHint value={fromRelease} releases={description.releases}>
              For a dataset, the Ensembl release of its annotation (of its GTF, for instance), or the range of releases
              it fits alike (<Mono>74-75</Mono>, as <em>Date the list</em> gives it). Empty: each identifier is read
              where it holds at the target release, else at its latest release, a symbol with its meaning there.
            </ReleaseHint>
          }
        >
          {({ id, describedBy }) => (
            <>
              <ReleaseInput
                id={id}
                className="input--mono"
                value={fromRelease}
                releases={description.releases}
                placeholder="where each holds"
                describedBy={describedBy}
                onChange={setting("fromRelease")}
              />
              {otherRelease ? (
                <a className="batch-form__limit" href={otherRelease.href} target="_blank" rel="noreferrer">
                  {otherRelease.title}
                  <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
                  <span aria-hidden="true"> ↗</span>
                </a>
              ) : null}
            </>
          )}
        </Field>
        <Field
          label="To release"
          hint={
            <ReleaseHint value={to} releases={description.releases}>
              Empty: the graph&apos;s last, {description.snapshot_release}.
            </ReleaseHint>
          }
        >
          {({ id, describedBy }) => (
            <ReleaseInput
              id={id}
              data-release="to"
              className="input--mono"
              value={to}
              releases={description.releases}
              placeholder={String(description.snapshot_release)}
              describedBy={describedBy}
              onChange={setting("toRelease")}
            />
          )}
        </Field>
      </div>
      <BatchDating
        description={description}
        identifiers={identifiers}
        bound={limits?.batch_max ?? 1000}
        current={fromRelease}
        onUse={onDated}
      />
      <div className="batch-form__pair">
        <Field
          label="Target database"
          hint="The database of the answers (the default: the Ensembl gene, with its version), among those of the target release. Every row also gives the Ensembl gene at that release."
        >
          {({ id, describedBy }) => (
            <>
              <Select
                id={id}
                value={toDatabase}
                aria-describedby={describedBy}
                onChange={(e) => {
                  setting("toDatabase")(e.target.value);
                }}
              >
                <option value="">Ensembl gene (with version)</option>
                <DatabaseGroups databases={finalOptions.filter((d) => d !== "ensembl_gene")} synonyms={synonyms} />
              </Select>
              <ForeignAuthorityNote organism={organism} database={toDatabase || null} />
            </>
          )}
        </Field>
        <Field
          label="Source database"
          hint="The database the identifiers are meant in. Empty: any. Ensembl lists some sources under two names (Vega gene and Vega_gene, for instance): each is a database of its own in Ensembl's tables."
        >
          {({ id, describedBy }) => (
            <Select
              id={id}
              value={fromDatabase}
              aria-describedby={describedBy}
              onChange={(e) => {
                setting("fromDatabase")(e.target.value);
              }}
            >
              <option value="">Any database</option>
              <DatabaseGroups databases={description.external_databases} synonyms={synonyms} />
            </Select>
          )}
        </Field>
      </div>
      <Switch
        checked={inference}
        onChange={setting("inference")}
        label="IDTrack's inferences"
        hint="Beside Ensembl's record: the identical place (which can decide), the records of other databases, the nearest place and the genes that only overlap (which decide nothing), and, where every kind of statement is silent, a link through an identifier two genes carried. Off: Ensembl's record alone."
      />
    </>
  );
}

/** A list in parts under way: the request it is at, a wait the server named, and Cancel; else the batch's one request. */
function Converting({
  count,
  explain,
  progress,
  onCancel,
}: {
  count: number;
  explain: boolean;
  progress: PartsProgress | null;
  onCancel: () => void;
}) {
  return (
    <div className="result--loading" aria-label="Converting the list">
      <p className="batch-loading">
        Converting <Mono>{groupedInteger(count)}</Mono> identifiers
        {progress
          ? ` in ${groupedInteger(progress.total)} requests, without the paths`
          : explain
            ? ", with every path"
            : ", without the paths (the server would not send them)"}
        …
      </p>
      {progress ? (
        <div className="batch-parts">
          <div
            className="batch-parts__bar"
            role="progressbar"
            aria-label="Requests answered"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.answered}
            aria-valuetext={`${String(progress.answered)} of ${String(progress.total)} requests answered`}
          >
            <span
              className="batch-parts__fill"
              style={{ width: `${((progress.answered / Math.max(1, progress.total)) * 100).toFixed(2)}%` }}
            />
          </div>
          <p className="batch-parts__words">
            Request <Mono>{groupedInteger(Math.min(progress.total, progress.answered + 1))}</Mono> of{" "}
            <Mono>{groupedInteger(progress.total)}</Mono>
            {progress.waitUntil !== null ? (
              <span role="status">
                {" "}
                · the server asked to wait until {timeOf(new Date(progress.waitUntil).toISOString())}; it is asked again
                then, once
              </span>
            ) : null}
            .{" "}
            <Button className="batch-parts__cancel" onClick={onCancel}>
              Cancel
            </Button>
          </p>
        </div>
      ) : null}
      <Skeleton width="100%" height={36} className="skeleton--row" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} width="100%" height={28} className="skeleton--row" />
      ))}
    </div>
  );
}

/** A batch refused or unanswered: the refusal, its one automatic ask, and for a list in parts where Try again goes on. */
function Failed({
  organism,
  batch,
  bound,
  onAgain,
  ways,
  onWithout,
}: {
  organism: string;
  batch: ReturnType<typeof useBatchRun>;
  bound: number | null;
  onAgain: () => void;
  /** The values of the setting the api refused, each a way on: the conversion without it. */
  ways: Way[];
  onWithout: (field: Way["field"]) => void;
}) {
  const run = batch.run;
  if (run.state !== "failed") return null;
  const timeRefusal =
    run.request.explain && run.error instanceof ApiError && run.error.body.code === "request_budget_exceeded";
  return (
    <>
      <ErrorPanel
        error={run.error}
        context="The batch"
        onRetry={() => {
          onAgain();
          retryBatch(organism, false, bound ?? undefined);
        }}
        actions={
          <>
            {ways.map((w) => (
              <Button
                key={w.field}
                onClick={() => {
                  onWithout(w.field);
                }}
              >
                Convert without {w.label}
              </Button>
            ))}
            {timeRefusal && batch.retry?.state !== "waiting" ? (
              <Button
                onClick={() => {
                  onAgain();
                  retryBatch(organism, true);
                }}
              >
                Ask without the paths
              </Button>
            ) : null}
          </>
        }
      />
      {run.progress ? (
        <p className="batch-retry" role="status">
          {run.progress.answered
            ? `Requests 1 to ${groupedInteger(run.progress.answered)} of ${groupedInteger(run.progress.total)} are answered and kept: Try again goes on from request ${groupedInteger(run.progress.answered + 1)}.`
            : `None of the ${groupedInteger(run.progress.total)} requests is answered yet: Try again starts from the first.`}
        </p>
      ) : batch.retry ? (
        <p className="batch-retry" role="status">
          {batch.retry.state === "waiting"
            ? "The batch is asked again by itself once, when the wait is over (while this tab is shown); after that, you decide."
            : `The batch was asked again by itself at ${timeOf(batch.retry.at)}, after the wait the API named, and refused again: nothing more is asked until you try again${timeRefusal ? ", with the paths or without them" : ""}.`}
        </p>
      ) : null}
    </>
  );
}

/** The batches of other organisms under way, or done and not yet seen. */
function OtherRuns({ others }: { others: ReturnType<typeof useOtherRuns> }) {
  return (
    <ul className="batch-elsewhere" aria-label="Batches of other organisms">
      {others.map(({ organism: other, run: r }) => (
        <li key={other}>
          {r.run.state === "loading" ? (
            <>
              A batch of <Mono>{groupedInteger(r.run.request.identifiers.length)}</Mono> identifiers of{" "}
              <i>{organismName(other)}</i> is being converted; it is kept for that organism.{" "}
            </>
          ) : (
            <>
              The batch of <i>{organismName(other)}</i> is done.{" "}
            </>
          )}
          <Link to={href("/batch", { organism: other })}>
            See it on the page of <i>{organismName(other)}</i>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The results at every place of the list, where each different identifier was sent once (`places`: for each place,
 *  the index of its identifier among those sent); else the results as they came. */
function expand(results: ConversionResult[], places: readonly number[] | null): ConversionResult[] {
  if (!places) return results;
  return places.flatMap((i) => {
    const result = results[i];
    return result ? [result] : [];
  });
}

/** A time of day as the browser's clock writes it, to the second (`17:02:11`). */
const timeOf = (iso: string) => new Date(iso).toTimeString().slice(0, 8);

const isChoice = (value: unknown): value is TableChoice =>
  isRecord(value) &&
  (value["header"] === undefined || value["header"] === null || typeof value["header"] === "boolean") &&
  (value["column"] === undefined || typeof value["column"] === "number");

/** The databases of a select: those that record names and synonyms (the graph's `synonym_databases`) first. */
function DatabaseGroups({ databases, synonyms }: { databases: readonly string[]; synonyms: ReadonlySet<string> }) {
  const names = databases.filter((d) => synonyms.has(d));
  const rest = databases.filter((d) => !synonyms.has(d));
  const options = (list: readonly string[]) =>
    list.map((d) => (
      <option key={d} value={d}>
        {databaseLabel(d)}
      </option>
    ));
  if (!names.length) return <>{options(rest)}</>;
  return (
    <>
      <optgroup label="Databases of names and their synonyms">{options(names)}</optgroup>
      <optgroup label="Other databases">{options(rest)}</optgroup>
    </>
  );
}

/** Before a list is converted: one quiet line where the answer will be. */
function EmptyBatch() {
  return (
    <div className="batch-empty">
      <p className="batch-empty__title">No list converted yet</p>
    </div>
  );
}
