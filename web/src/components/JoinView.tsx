// The batch page's second view: two lists joined through identifier history (IDTrack's `API.join`, `POST …/join`).
// Two list fields (A and B), each with its own optional column of counts, file and release read at (`infer`, IDTrack's
// default); one target release and database for both. The answer is IDTrack's report as the api sends it: each list's
// reading, the features (and counts) of each class, the ways of joining compared, the rows, the methods sentence, and
// the report's JSON, TSV and page as the api's own bytes. Every word for a code of IDTrack is its title.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { api, type Answer } from "../api/client";
import type { GraphDescription, JoinRequest, JoinResponse } from "../api/types";
import docs from "../generated/idtrack_docs.json";
import { citationOf } from "../lib/answerProvenance";
import { convertHref } from "../lib/convertParameters";
import { databaseLabel, sortDatabases } from "../lib/databases";
import { isRecord, isText, readDraft, writeDraft } from "../lib/drafts";
import { useFocusMove } from "../lib/focus";
import {
  classLines,
  countText,
  countsWords,
  filterJoinRows,
  joinBody,
  joinFileName,
  joinPieces,
  joinRows,
  LISTS_KEY,
  listReading,
  methodLines,
  NO_JOIN_FILTER,
  NO_JOIN_SETTINGS,
  notJoinFrom,
  outcomeCodes,
  overJoinBound,
  readJoinList,
  reportClassMeaning,
  reportClassTitle,
  SIDE_LABEL,
  SIDES,
  type ClassLine,
  type JoinFilter,
  type JoinList,
  type JoinSettings,
  type ListsView,
  type MethodLine,
  type Side,
} from "../lib/join";
import { groupedInteger } from "../lib/numbers";
import { organismName } from "../lib/organismNames";
import { refusedArguments } from "../lib/refusals";
import { useReleaseDates } from "../lib/releaseDatesContext";
import { navigate, useLocation } from "../lib/router";
import { saveText } from "../lib/save";
import { stopAtYear } from "../lib/stopAtYear";
import { useAction, useRequest, type RequestState } from "../lib/useRequest";
import { prose } from "../lib/values";
import { capitalized, titleOf } from "../lib/vocabulary";
import { useLimits, useVocabulary } from "../lib/vocabularyContext";
import { CiteReference } from "./CiteReference";
import { DatabaseGroups } from "./DatabaseGroups";
import { ErrorPanel } from "./ErrorPanel";
import { ListFileButton } from "./ListFile";
import { ReleaseHint, ReleaseInput } from "./ReleaseField";
import { SettingsLine } from "./SettingsLine";
import { Absent, Button, CopyButton, Field, Link, Mono, Select, TableFrame } from "./ui";
import { Drawer } from "./v2/Drawer";
import { HoverCard } from "./v2/HoverCard";
import { Segmented } from "./v2/Segmented";
import "../styles/join.css";

/** The choice of the page's view, where its form starts: one list converted, or two lists joined. The view is kept in
 *  the address (`lists=two`; one list leaves the key out), so that it can be linked to and comes back with Back. */
export function ListsChoice({ view }: { view: ListsView }) {
  const location = useLocation();
  return (
    <Segmented
      className="lists-choice"
      label="Lists"
      value={view}
      options={[
        { value: "one", label: "One list" },
        { value: "two", label: "Two lists" },
      ]}
      onChange={(next) => {
        const search = new URLSearchParams(location.search);
        if (next === "two") search.set(LISTS_KEY, "two");
        else search.delete(LISTS_KEY);
        const text = search.toString();
        navigate(`${window.location.pathname}${text ? `?${text}` : ""}`);
      }}
    />
  );
}

const TEXT_DRAFT: Record<Side, string> = { a: "batch.join.a", b: "batch.join.b" };

const isJoinSettings = (value: unknown): value is JoinSettings =>
  isRecord(value) && ["fromA", "fromB", "toRelease", "toDatabase"].every((k) => typeof value[k] === "string");

/** The last join of each organism this session, so that it is still drawn when the view comes back. */
const kept = new Map<string, { request: JoinRequest; answer: Answer<JoinResponse> }>();

/** The rows drawn at first, and all of them a press later (a stated cut: the first rows in the report's order). */
const ROWS_SHOWN = 200;

const NOT_FROM = "A list is read at a release (67), a range of releases (74-75), infer, or, empty, where each holds.";
const NOT_WHOLE = "A release is a whole number.";

/** The settings each refusal of the api names, opened where it is refused. */
const SETTING_ARGUMENTS = new Set(["from_release_a", "from_release_b", "to_release", "to_database"]);

export function JoinView({ description }: { description: GraphDescription }) {
  const organism = description.organism;
  const limits = useLimits();
  const bound = limits?.join_max ?? null;
  const { dates } = useReleaseDates();
  const [texts, setTexts] = useState<Record<Side, string>>(() => ({
    a: readDraft(TEXT_DRAFT.a, isText) ?? "",
    b: readDraft(TEXT_DRAFT.b, isText) ?? "",
  }));
  const typedA = useDeferredValue(texts.a);
  const typedB = useDeferredValue(texts.b);
  const listA = useMemo(() => readJoinList(typedA), [typedA]);
  const listB = useMemo(() => readJoinList(typedB), [typedB]);
  const lists: Record<Side, JoinList> = { a: listA, b: listB };
  const [notes, setNotes] = useState<Record<Side, string | null>>({ a: null, b: null });
  const [problems, setProblems] = useState<Record<Side, string | null>>({ a: null, b: null });
  const [settingProblem, setSettingProblem] = useState<string | null>(null);
  const settingsKey = `batch.join.settings.${organism}`;
  const [settings, setSettingsState] = useState<JoinSettings>(
    () => readDraft(settingsKey, isJoinSettings) ?? NO_JOIN_SETTINGS,
  );
  const [settingOpen, setSettingOpen] = useState(false);
  const setSetting = (name: keyof JoinSettings) => (value: string) => {
    const next = { ...settings, [name]: value };
    setSettingsState(next);
    writeDraft(settingsKey, next);
    setSettingProblem(null);
  };
  const setText = (side: Side, value: string) => {
    setTexts((t) => ({ ...t, [side]: value }));
    writeDraft(TEXT_DRAFT[side], value === "" ? undefined : value);
    setProblems((p) => (p[side] ? { ...p, [side]: null } : p));
  };

  const last = kept.get(organism);
  const [asked, setAsked] = useState<JoinRequest | null>(last?.request ?? null);
  const join = useAction(
    (signal, body: JoinRequest) => api.join(organism, body, signal),
    (last ? { state: "done", answer: last.answer } : { state: "idle" }) as RequestState<JoinResponse>,
  );
  const area = useRef<HTMLElement>(null);
  const moveFocus = useFocusMove();
  const followed = useRef(false);
  useEffect(() => {
    if (join.state === "done" && asked) kept.set(organism, { request: asked, answer: join.answer });
    if (!followed.current || (join.state !== "done" && join.state !== "failed")) return;
    followed.current = false;
    moveFocus(() => area.current, '#join-summary, [role="alert"] .notice__title');
  }, [join, asked, organism, moveFocus]);
  // A refusal of a value of the setting opens the setting, once for each refusal.
  const failure = join.state === "failed" ? join.error : null;
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    if (failure && refusedArguments(failure).some((a) => SETTING_ARGUMENTS.has(a))) setSettingOpen(true);
  }

  const submit = () => {
    if (join.state === "loading") return;
    const now = { a: readJoinList(texts.a), b: readJoinList(texts.b) };
    const refused: Record<Side, string | null> = { a: null, b: null };
    for (const side of SIDES) {
      const n = now[side].identifiers.length;
      if (!n) refused[side] = `Paste or upload at least one identifier in list ${SIDE_LABEL[side]}.`;
      else if (bound !== null && n > bound) {
        const to = settings.toRelease.trim();
        refused[side] = overJoinBound(
          side,
          n,
          bound,
          organism,
          /^\d+$/.test(to) ? Number(to) : description.snapshot_release,
        );
      }
    }
    setProblems(refused);
    const firstRefused = SIDES.find((s) => refused[s]);
    if (firstRefused) {
      document.querySelector<HTMLElement>(`[data-join-list="${firstRefused}"]`)?.focus();
      return;
    }
    const settingRefused =
      notJoinFrom(settings.fromA) || notJoinFrom(settings.fromB)
        ? NOT_FROM
        : settings.toRelease.trim() && !/^\d+$/.test(settings.toRelease.trim())
          ? NOT_WHOLE
          : null;
    if (settingRefused) {
      setSettingProblem(settingRefused);
      setSettingOpen(true);
      return;
    }
    if (stopAtYear(document.getElementById("join-form"), () => setSettingOpen(true))) return;
    const body = joinBody(now.a, now.b, settings);
    setAsked(body);
    followed.current = true;
    void join.start(body);
  };

  const finals = useRequest(
    `${organism}:${/^\d+$/.test(settings.toRelease.trim()) ? settings.toRelease : "snapshot"}`,
    (signal, fresh) =>
      api.finalDatabases(organism, /^\d+$/.test(settings.toRelease.trim()) ? Number(settings.toRelease) : null, {
        signal,
        fresh,
      }),
  );
  const finalOptions =
    finals.state === "done"
      ? sortDatabases(finals.answer.data.final_databases)
      : sortDatabases(description.final_databases);
  const synonyms = new Set(description.synonym_databases);
  const graph = { snapshot: description.snapshot_release, releases: description.releases, dates };

  return (
    <>
      <form
        id="join-form"
        className="batch-form join-form"
        onSubmit={(event: SyntheticEvent) => {
          event.preventDefault();
          submit();
        }}
        noValidate
        aria-label="Two lists joined"
      >
        <ListsChoice view="two" />
        <div className="join-form__lists">
          {SIDES.map((side) => (
            <JoinListField
              key={side}
              side={side}
              text={texts[side]}
              list={lists[side]}
              bound={bound}
              problem={problems[side]}
              note={notes[side]}
              onText={(value) => {
                setText(side, value);
              }}
              onNote={(note) => {
                setNotes((n) => ({ ...n, [side]: note }));
              }}
            />
          ))}
        </div>
        <div className="batch-form__setting">
          <SettingsLine
            pieces={joinPieces(settings, graph)}
            expanded={settingOpen}
            controls="join-setting"
            onPress={() => {
              setSettingOpen((open) => !open);
            }}
          />
          <div id="join-setting" className="batch-form__settings" hidden={!settingOpen}>
            {settingProblem ? (
              <p className="field__error" role="alert">
                {settingProblem}
              </p>
            ) : null}
            <div className="batch-form__pair">
              {SIDES.map((side) => {
                const name = side === "a" ? "fromA" : "fromB";
                return (
                  <Field
                    key={side}
                    label={`List ${SIDE_LABEL[side]} from release`}
                    hint={
                      <ReleaseHint value={settings[name]} releases={description.releases}>
                        Where the list&rsquo;s identifiers are read: infer (IDTrack dates the list by its identifiers
                        and reads it at that range), a release, a range (<Mono>74-75</Mono>), or, empty, each where it
                        holds.
                      </ReleaseHint>
                    }
                  >
                    {({ id, describedBy }) => (
                      <ReleaseInput
                        id={id}
                        className="input--mono"
                        value={settings[name]}
                        releases={description.releases}
                        placeholder="where each holds"
                        describedBy={describedBy}
                        onChange={setSetting(name)}
                      />
                    )}
                  </Field>
                );
              })}
            </div>
            <div className="batch-form__pair">
              <Field
                label="To release"
                hint={
                  <ReleaseHint value={settings.toRelease} releases={description.releases}>
                    Both lists are carried to it. Empty: the graph&apos;s last, {description.snapshot_release}.
                  </ReleaseHint>
                }
              >
                {({ id, describedBy }) => (
                  <ReleaseInput
                    id={id}
                    data-release="to"
                    className="input--mono"
                    value={settings.toRelease}
                    releases={description.releases}
                    placeholder={String(description.snapshot_release)}
                    describedBy={describedBy}
                    onChange={setSetting("toRelease")}
                  />
                )}
              </Field>
              <Field
                label="Target database"
                hint="The database of the answers of both lists (the default: the Ensembl gene, with its version)."
              >
                {({ id, describedBy }) => (
                  <Select
                    id={id}
                    value={settings.toDatabase}
                    aria-describedby={describedBy}
                    onChange={(e) => {
                      setSetting("toDatabase")(e.target.value);
                    }}
                  >
                    <option value="">Ensembl gene (with version)</option>
                    <DatabaseGroups databases={finalOptions.filter((d) => d !== "ensembl_gene")} synonyms={synonyms} />
                  </Select>
                )}
              </Field>
            </div>
          </div>
        </div>
        <div className="batch-form__actions">
          <Button type="submit" variant="primary" disabled={join.state === "loading"}>
            {join.state === "loading" ? "Joining…" : "Join the lists"}
          </Button>
        </div>
      </form>

      <section className="result-area" aria-busy={join.state === "loading"} aria-label="The join" ref={area}>
        {join.state === "loading" && asked ? (
          <p className="batch-loading" role="status">
            Joining <Mono>{groupedInteger(asked.a.length)}</Mono> and <Mono>{groupedInteger(asked.b.length)}</Mono>{" "}
            identifiers…
          </p>
        ) : null}
        {join.state === "failed" ? (
          <ErrorPanel
            error={join.error}
            context="The join"
            {...(asked
              ? {
                  onRetry: () => {
                    followed.current = true;
                    void join.start(asked);
                  },
                }
              : {})}
          />
        ) : null}
        {join.state === "done" && asked ? (
          <JoinResults key={join.answer.requestId ?? ""} organism={organism} request={asked} answer={join.answer} />
        ) : null}
      </section>
    </>
  );
}

/** One list's field: its text, how many identifiers it holds and its column of counts, a file, and its problem. */
function JoinListField({
  side,
  text,
  list,
  bound,
  problem,
  note,
  onText,
  onNote,
}: {
  side: Side;
  text: string;
  list: JoinList;
  bound: number | null;
  problem: string | null;
  note: string | null;
  onText: (value: string) => void;
  onNote: (note: string) => void;
}) {
  const label = SIDE_LABEL[side];
  const n = list.identifiers.length;
  const counts = countsWords(list);
  return (
    <div className="join-form__list">
      <Field
        label={`List ${label}`}
        error={problem}
        hint={`One identifier per line, or a table pasted from a spreadsheet; a column of numbers beside the identifiers is read as their counts.${bound === null ? "" : ` At most ${groupedInteger(bound)} identifiers.`}`}
      >
        {({ id, describedBy }) => (
          <textarea
            id={id}
            data-join-list={side}
            className="input input--mono textarea batch-form__textarea"
            rows={8}
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-describedby={describedBy}
            aria-invalid={Boolean(problem)}
            aria-required="true"
            placeholder={side === "a" ? "TP53\t120\nBRCA1\t35" : "TP53\nBRCA1"}
            onChange={(e) => {
              onText(e.target.value);
            }}
          />
        )}
      </Field>
      <div className="join-form__under">
        <span className="batch-form__count">
          {n ? (
            <>
              <Mono>{groupedInteger(n)}</Mono> {n === 1 ? "identifier" : "identifiers"}
              {counts ? ` · ${counts}` : ""}
            </>
          ) : null}
        </span>
        <ListFileButton
          id={`join-file-${side}`}
          label={`A file of identifiers for list ${label}`}
          buttonName={`Upload a file… to list ${label}`}
          onNote={onNote}
          onText={onText}
        />
      </div>
      <p className="batch-form__file-note" role="status">
        {note}
      </p>
    </div>
  );
}

/** The answer of a join: its head, each list's reading, the classes, the ways of joining compared, the rows, the
 *  methods sentence, and the files. */
function JoinResults({
  organism,
  request,
  answer,
}: {
  organism: string;
  request: JoinRequest;
  answer: Answer<JoinResponse>;
}) {
  const vocabulary = useVocabulary();
  const report = answer.data.join;
  const summary = report.summary;
  const withCounts = summary.with_counts;
  const countsOf: Record<Side, boolean> = {
    a: Boolean(summary.sides["a"]?.counts),
    b: Boolean(summary.sides["b"]?.counts),
  };
  const classes = useMemo(() => classLines(summary, vocabulary), [summary, vocabulary]);
  const methods = useMemo(() => methodLines(summary, vocabulary), [summary, vocabulary]);
  const outcomes = outcomeCodes(methods, vocabulary);
  const rows = useMemo(() => joinRows(report), [report]);
  const [filter, setFilter] = useState<JoinFilter>(NO_JOIN_FILTER);
  const [all, setAll] = useState(false);
  const [downloads, setDownloads] = useState(false);
  const filtered = useMemo(() => filterJoinRows(rows, filter), [rows, filter]);
  const shown = all ? filtered : filtered.slice(0, ROWS_SHOWN);
  const database = summary.to_database;
  const databaseWords = database === null || database === "ensembl_gene" ? "Ensembl genes" : databaseLabel(database);
  return (
    <div className="join-results">
      <h2 className="join-results__head" id="join-summary" tabIndex={-1}>
        {groupedInteger(summary.sides["a"]?.features ?? 0)} and {groupedInteger(summary.sides["b"]?.features ?? 0)}{" "}
        features joined at release <Mono>{summary.to_release}</Mono>, as {databaseWords}, of{" "}
        <i>{organismName(organism)}</i>
      </h2>
      <ul className="join-results__readings">
        {SIDES.map((side) => {
          const reading = listReading(summary, side);
          if (!reading) return null;
          return (
            <li key={side}>
              List {SIDE_LABEL[side]}{" "}
              {reading.readAt ? (
                <>
                  read at <Mono>{reading.readAt}</Mono>
                </>
              ) : (
                "read where each identifier holds"
              )}
              {reading.dated && reading.dating ? `: ${prose(reading.dating)}.` : "."}
            </li>
          );
        })}
      </ul>
      <div className="join-results__actions">
        <Button
          aria-haspopup="dialog"
          onClick={() => {
            setDownloads(true);
          }}
        >
          Download and cite
        </Button>
      </div>

      <ClassesTable classes={classes} countsOf={countsOf} />
      <MethodsTable methods={methods} outcomes={outcomes} countsOf={countsOf} withCounts={withCounts} />

      <section className="join-results__part" aria-labelledby="join-rows">
        <h3 id="join-rows" className="join-results__title">
          Each feature
        </h3>
        <div className="join-results__filters">
          <Field label="Class">
            {({ id }) => (
              <Select
                id={id}
                value={filter.reportClass ?? ""}
                onChange={(e) => {
                  setFilter((f) => ({ ...f, reportClass: e.target.value || null }));
                }}
              >
                <option value="">Every class</option>
                {classes.map((line) => (
                  <option key={line.code} value={line.code}>
                    {capitalized(line.title)} ({groupedInteger(line.features.a + line.features.b)})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="List">
            {({ id }) => (
              <Select
                id={id}
                value={filter.side ?? ""}
                onChange={(e) => {
                  const value = e.target.value;
                  setFilter((f) => ({ ...f, side: value === "a" || value === "b" ? value : null }));
                }}
              >
                <option value="">Both lists</option>
                {SIDES.map((side) => (
                  <option key={side} value={side}>
                    List {SIDE_LABEL[side]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <TableFrame label="Each feature of the two lists" className="table-frame--cards join-results__frame">
          <table className="table join-table join-table--rows table--cards">
            <thead>
              <tr>
                <th scope="col">List</th>
                <th scope="col">Identifier</th>
                <th scope="col">Answer</th>
                <th scope="col">Class</th>
                <th scope="col">In the other list</th>
                <th scope="col">Rests on</th>
                {withCounts ? (
                  <th scope="col" className="num">
                    Counts
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.key}>
                  <td data-label="List">{SIDE_LABEL[row.side]}</td>
                  <td data-label="Identifier">
                    <Link
                      to={convertHref(organism, {
                        identifier: row.query,
                        fromRelease: row.readAt,
                        toRelease: summary.to_release,
                        finalDatabase: database === "ensembl_gene" ? null : database,
                        fromDatabase: null,
                        inference: true,
                        explain: true,
                      })}
                    >
                      <Mono>{row.query}</Mono>
                    </Link>
                  </td>
                  <td data-label="Answer">
                    {row.target ? (
                      <>
                        <Mono>{row.target}</Mono>
                        {row.symbol ? <span className="join-table__symbol"> {row.symbol}</span> : null}
                      </>
                    ) : (
                      <span className="join-table__status">
                        {capitalized(titleOf(vocabulary, "statuses", row.status))}
                      </span>
                    )}
                  </td>
                  <td data-label="Class">{capitalized(reportClassTitle(vocabulary, row.reportClass))}</td>
                  <td data-label="In the other list">
                    {row.partner.length ? <Mono>{row.partner.join(", ")}</Mono> : <Absent meaning="none" />}
                  </td>
                  <td data-label="Rests on" className="join-table__rests">
                    {row.restsOn ? <Mono>{row.restsOn}</Mono> : <Absent meaning="nothing" />}
                  </td>
                  {withCounts ? (
                    <td data-label="Counts" className="num">
                      {row.counts === null ? <Absent meaning="no count" /> : <Mono>{countText(row.counts)}</Mono>}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
        {filtered.length > shown.length ? (
          <p className="join-results__more">
            The first <Mono>{groupedInteger(shown.length)}</Mono> of <Mono>{groupedInteger(filtered.length)}</Mono>{" "}
            rows, in the report&rsquo;s order.{" "}
            <Button
              onClick={() => {
                setAll(true);
              }}
            >
              Show all {groupedInteger(filtered.length)}
            </Button>
          </p>
        ) : null}
      </section>

      <section className="cite join-results__cite" aria-labelledby="join-sentence">
        <h3 id="join-sentence" className="cite__title setting__label">
          For a methods section
        </h3>
        <blockquote className="cite__sentence">{report.methods_sentence}</blockquote>
        <p className="cite__actions">
          <CopyButton text={report.methods_sentence} label="Copy" what="the methods sentence" />
        </p>
      </section>

      <Drawer
        open={downloads}
        onClose={() => {
          setDownloads(false);
        }}
        title="Download and cite"
        subtitle="IDTrack's report of the join as the API sends it: its JSON, its table and its page."
        className="batch-downloads-drawer"
      >
        <JoinDownloads organism={organism} request={request} answer={answer} />
      </Drawer>
    </div>
  );
}

/** The summary's classes: the features (and counts) of each list in each class, each class by its title with its
 *  meaning on a hint. */
function ClassesTable({ classes, countsOf }: { classes: ClassLine[]; countsOf: Record<Side, boolean> }) {
  const vocabulary = useVocabulary();
  return (
    <section className="join-results__part" aria-labelledby="join-classes">
      <h3 id="join-classes" className="join-results__title">
        What history does to each list
      </h3>
      <TableFrame label="The features of each class" className="join-results__frame">
        <table className="table table--compact join-table join-table--classes">
          <thead>
            <tr>
              <th scope="col">Class</th>
              {SIDES.map((side) => (
                <th key={side} scope="col" className="num">
                  List {SIDE_LABEL[side]}
                  {countsOf[side] ? <span className="join-table__sub">features · counts</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {classes.map((line) => {
              const meaning = reportClassMeaning(vocabulary, line.code);
              return (
                <tr key={line.code}>
                  <th scope="row">
                    {meaning ? (
                      <HoverCard trigger={capitalized(line.title)}>{prose(meaning)}</HoverCard>
                    ) : (
                      capitalized(line.title)
                    )}
                  </th>
                  {SIDES.map((side) => (
                    <td key={side} className="num">
                      <Mono>{groupedInteger(line.features[side])}</Mono>
                      {countsOf[side] && line.counts[side] !== null ? (
                        <span className="join-table__counts">
                          {" · "}
                          <Mono>{countText(line.counts[side] ?? 0)}</Mono>
                        </span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
    </section>
  );
}

/** The ways of joining compared: per list, how many features (and counts) each way keeps, loses or joins to another
 *  gene; a way that does not apply to a list (no symbols, no gene ids) is said so. */
function MethodsTable({
  methods,
  outcomes,
  countsOf,
  withCounts,
}: {
  methods: MethodLine[];
  outcomes: string[];
  countsOf: Record<Side, boolean>;
  withCounts: boolean;
}) {
  const vocabulary = useVocabulary();
  return (
    <section className="join-results__part" aria-labelledby="join-methods">
      <h3 id="join-methods" className="join-results__title">
        The ways of joining compared
      </h3>
      <TableFrame label="What each way of joining does with the features of each list" className="join-results__frame">
        <table className="table table--compact join-table join-table--methods">
          <thead>
            <tr>
              <th scope="col">Way</th>
              {SIDES.flatMap((side) =>
                outcomes.map((outcome) => (
                  <th key={`${side}${outcome}`} scope="col" className="num">
                    {SIDE_LABEL[side]}: {titleOf(vocabulary, "methodOutcomes", outcome)}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {methods.map((line) => (
              <tr key={line.code}>
                <th scope="row">{capitalized(line.title)}</th>
                {SIDES.flatMap((side) =>
                  outcomes.map((outcome) => {
                    const counted = line.sides[side]?.[outcome];
                    return (
                      <td key={`${side}${outcome}`} className="num">
                        {line.sides[side] === null ? (
                          <Absent meaning={`${capitalized(line.title)} does not apply to list ${SIDE_LABEL[side]}`} />
                        ) : (
                          <>
                            <Mono>{groupedInteger(counted?.features ?? 0)}</Mono>
                            {countsOf[side] && counted?.counts !== undefined && counted.counts !== null ? (
                              <span className="join-table__counts">
                                {" · "}
                                <Mono>{countText(counted.counts)}</Mono>
                              </span>
                            ) : null}
                          </>
                        )}
                      </td>
                    );
                  }),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      {withCounts ? (
        <p className="join-results__note">Each cell: the features, then their counts, of a list with counts.</p>
      ) : null}
    </section>
  );
}

/** The report's files, each the api's own bytes: the answer's JSON as it came, and the TSV and the page asked when
 *  saved (the same request with `format`); then IDTrack's reference. */
function JoinDownloads({
  organism,
  request,
  answer,
}: {
  organism: string;
  request: JoinRequest;
  answer: Answer<JoinResponse>;
}) {
  const report = answer.data.join;
  const version = useRequest("version", (signal, fresh) => api.version({ signal, fresh }));
  const bibtex = citationOf(docs.citation.bibtex, version.state === "done" ? version.answer.data : null);
  const file = useAction((signal, format: "tsv" | "html") =>
    api.joinFile(organism, request, format, signal).then((got) => {
      saveText(
        got.data,
        joinFileName(organism, report, format),
        format === "tsv" ? "text/tab-separated-values;charset=utf-8" : "text/html;charset=utf-8",
      );
      return { ...got, data: format };
    }),
  );
  const asking = file.state === "loading";
  const files: { format: "json" | "tsv" | "html"; name: string; kind: string; about: string }[] = [
    {
      format: "json",
      name: "The API’s JSON",
      kind: "the answer, byte for byte",
      about: `IDTrack's report (its table, summary, top features per class and provenance) with the request's arguments; ${groupedInteger(answer.raw.length)} characters.`,
    },
    {
      format: "tsv",
      name: "IDTrack’s TSV",
      kind: "one row per feature",
      about: "The report's table as IDTrack writes it, its provenance in comment lines; asked when saved.",
    },
    {
      format: "html",
      name: "IDTrack’s page",
      kind: "the report to read",
      about: "The report as one page, as IDTrack writes it; asked when saved.",
    },
  ];
  return (
    <div className="batch-downloads">
      <ul className="files">
        {files.map((f) => (
          <li key={f.format} className="file">
            <div className="file__head">
              <span className="file__name">{f.name}</span>
              <span className="file__kind">{f.kind}</span>
            </div>
            <p className="file__facts">
              {f.about} <Mono>{joinFileName(organism, report, f.format)}</Mono>
            </p>
            <div className="file__actions">
              <Button
                disabled={f.format !== "json" && asking}
                aria-label={`Save ${f.name.replace("’", "'").replace(/^The /, "the ")}`}
                onClick={() => {
                  if (f.format === "json")
                    saveText(answer.raw, joinFileName(organism, report, "json"), "application/json");
                  else void file.start(f.format);
                }}
              >
                Save
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {file.state === "failed" ? <ErrorPanel error={file.error} context="The file" level={3} /> : null}
      <section className="cite">
        <h3 className="cite__title setting__label">IDTrack&rsquo;s reference</h3>
        <p className="cite__lead">
          As{" "}
          <a href={docs.citation.source} target="_blank" rel="noreferrer">
            its documentation gives it<span className="visually-hidden"> (opens in a new tab)</span>
            <span aria-hidden="true">&nbsp;↗</span>
          </a>
          , with the version that answered here.
        </p>
        <CiteReference bibtex={bibtex} level={4} />
      </section>
    </div>
  );
}
