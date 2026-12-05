// Names: the genes a name names, and the names of a gene, per database and release: two questions, one shown at a time
// (a segmented choice, kept in the address), each with what it answers a press away, each asked at every release or at
// one. Each answer is a table whose last column draws the releases at which each attachment holds on the graph's
// release axis (the assemblies serving them behind), with the exact releases written beside every lane. Once an answer
// is asked, the page's head is its title alone and the answer the screen's subject. A gene id without its version is
// answered as IDTrack answers it: the names of every version of it (at a release, of the version listed there).
import { useEffect, useId, useRef, useState, type RefObject, type SyntheticEvent } from "react";
import { api, genesNamedQuery, namesOfQuery, queryString } from "../api/client";
import type { GraphDescription } from "../api/types";
import { ErrorPanel } from "../components/ErrorPanel";
import { ReleaseHint, ReleaseInput } from "../components/ReleaseField";
import { stopAtYear } from "../lib/stopAtYear";
import { SettingsLine } from "../components/SettingsLine";
import { NameMatches as Matches } from "../components/NameMatches";
import { Button, Field, Mono, Skeleton, Switch, TextInput } from "../components/ui";
import { Expandable } from "../components/v2/Expandable";
import { Segmented } from "../components/v2/Segmented";
import { nameExamples } from "../lib/batchExamples";
import { useShowcase } from "../lib/showcase";
import { announce } from "../lib/announce";
import { refusedArguments } from "../lib/refusals";
import { draftOver, keepDraftOver } from "../lib/drafts";
import { revealArea, useFocusMove } from "../lib/focus";
import { groupedInteger } from "../lib/numbers";
import { useOrganisms } from "../lib/organisms";
import { organismName } from "../lib/organismNames";
import { databaseLabel, sortDatabases } from "../lib/databases";
import { href, navigate, useLocation } from "../lib/router";
import { usePhone } from "../lib/usePhone";
import { useRequest, type RequestState } from "../lib/useRequest";
import { namePieces, type SettingPiece } from "../lib/settingWords";
import { typedYear } from "../lib/releaseDates";
import { useReleaseDates } from "../lib/releaseDatesContext";
import "../styles/tables.css";
import { Menu } from "../components/v2/Menu";

/** The page's head: the same in every state, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function NamesHead({ folded = false }: { folded?: boolean }) {
  return (
    <header className={`page-head${folded ? " page-head--folded" : ""}`}>
      <h1>Names, release by release</h1>
      {folded ? null : (
        <p className="lede">Each answer gives the database that attaches a name to a gene, and the exact releases.</p>
      )}
    </header>
  );
}

/** The two questions of the page. */
type Question = "genes" | "names";

/** The question shown: the address's (`ask=names`), else the one whose answer the address holds (a gene and no name:
 *  the names of the gene), else the genes a name names. */
function questionOf(search: URLSearchParams): Question {
  const ask = search.get("ask");
  if (ask === "names" || ask === "genes") return ask;
  return search.get("gene") && !search.get("name") ? "names" : "genes";
}

export function NamesPage() {
  const { current } = useOrganisms();
  if (!current) return null;
  return <NamesForOrganism key={current.organism} description={current} />;
}

function NamesForOrganism({ description }: { description: GraphDescription }) {
  const organism = description.organism;
  const location = useLocation();
  const asked = {
    name: location.search.get("name") ?? "",
    foldCase: location.search.get("fold_case") === "true",
    gene: location.search.get("gene") ?? "",
    release: location.search.get("release") ?? "",
  };
  // A release of the address that is no whole number is refused here, as Convert refuses it: nothing is asked. One
  // that is a year (components/ReleaseField.tsx) is not sent either: the form stands open with the year's releases.
  const notRelease = asked.release.trim() !== "" && !/^\d+$/.test(asked.release.trim());
  const yearAsked = useYearAsked(asked.release, description.releases);
  const releaseValue = asked.release.trim() === "" || notRelease ? null : Number(asked.release.trim());
  const sendable = !notRelease && !yearAsked;
  const named = useRequest(
    asked.name && sendable ? `${organism}|${asked.name}|${asked.foldCase}|${asked.release}` : null,
    (signal, fresh) => api.genesNamed(organism, asked.name, asked.foldCase, releaseValue, { signal, fresh }),
  );
  const names = useGeneNames(organism, sendable ? asked.gene : "", releaseValue);
  const namedArea = useRef<HTMLDivElement>(null);
  const namesArea = useRef<HTMLDivElement>(null);
  useFollow(
    asked.name ? `${asked.name}|${asked.foldCase}|${asked.release}` : null,
    named,
    namedArea,
    (count) =>
      `${groupedInteger(count)} attachment${count === 1 ? "" : "s"} of the name ${asked.name} to genes${asked.release ? ` at release ${asked.release}` : ""}.`,
    `Finding the genes named ${asked.name}…`,
  );
  useFollow(
    asked.gene ? `${asked.gene}|${asked.release}` : null,
    names,
    namesArea,
    (count) =>
      `${groupedInteger(count)} name${count === 1 ? "" : "s"} attached to ${asked.gene}${asked.release ? ` at release ${asked.release}` : ""}.`,
    `Finding the names of ${asked.gene}…`,
  );

  const go = (parameters: Record<string, string | boolean | null>) => {
    navigate(href("/names", { organism, ...Object.fromEntries(location.search.entries()), ...parameters }));
  };
  const showcase = useShowcase(organism);
  const examples = nameExamples(showcase.state === "done" ? showcase.answer.data : null);
  const question = questionOf(location.search);
  // The choice is kept in the address (a link or a reload shows the same question), replacing the entry.
  const choose = (next: Question) => {
    const kept = Object.fromEntries(location.search.entries());
    const plain = next === "genes" ? !(kept["gene"] && !kept["name"]) : Boolean(kept["gene"] && !kept["name"]);
    navigate(href("/names", { organism, ...kept, ask: plain ? null : next }), { replace: true });
  };
  const answered = question === "genes" ? Boolean(asked.name) : Boolean(asked.gene);
  // Once a question is asked its form folds to one line that says it, as Convert and A list fold theirs; Change opens
  // it, and the next question folds it again.
  const [formOpen, setFormOpen] = useState(false);
  const opened = formOpen || !answered || yearAsked;
  const phone = usePhone();
  const examplesOf = question === "genes" ? examples.names : examples.genes;
  // On a phone the examples stand flat inside the fold "What this answers" (what a press revealed holds no menu);
  // elsewhere they are one menu under the form.
  const tryThem = answered ? null : (
    <TryExamples
      label={question === "genes" ? "Try a name" : "Try a gene"}
      values={examplesOf}
      flat={phone}
      onPick={(value) => {
        go(
          question === "genes"
            ? { name: value, fold_case: null, ask: null }
            : { gene: value, release: null, ask: "names" },
        );
      }}
    />
  );
  return (
    <div className={`page page--names${answered ? " page--answered" : ""}`}>
      <NamesHead folded={answered} />
      <section className="names-panel" aria-labelledby="names-question">
        <h2 id="names-question" className="visually-hidden">
          {question === "genes" ? "Genes a name names" : "Names of a gene"}
        </h2>
        {/* The question stands on the page in every state (a switch of two views); what Change opens is flat. */}
        <Segmented<Question>
          className="names-choice"
          label="The question"
          value={question}
          onChange={(next) => {
            setFormOpen(false);
            choose(next);
          }}
          options={[
            { value: "genes", label: "A name → its genes" },
            { value: "names", label: "A gene → its names" },
          ]}
        />
        {opened ? null : (
          <NamesFolded
            question={question}
            asked={question === "genes" ? asked.name : asked.gene}
            release={asked.release}
            foldCase={asked.foldCase}
            onChange={() => {
              setFormOpen(true);
            }}
          />
        )}
        {question === "genes" ? (
          <div className="names-view" key="genes">
            {opened ? (
              <>
                {formOpen ? null : (
                  <Expandable className="names-about" summary="What this answers">
                    <p className="names-panel__intro">
                      Every gene of the reference sequence to which a database attaches the name, at which releases, and
                      whether as the name or as a synonym; for each gene, what the same databases call it at the
                      graph&rsquo;s last release. The name is a symbol or an id of an external database
                      {description.synonym_databases.length
                        ? ` (${sortDatabases(description.synonym_databases).slice(0, 3).map(databaseLabel).join(", ")}, accessions…)`
                        : ""}
                      .
                    </p>
                    {phone ? tryThem : null}
                  </Expandable>
                )}
                <NameForm
                  placeholder={examples.names[0] ?? ""}
                  name={asked.name}
                  foldCase={asked.foldCase}
                  release={asked.release}
                  focus={formOpen}
                  flat={formOpen}
                  onSubmit={(name, foldCase, release) => {
                    setFormOpen(false);
                    go({
                      name: name || null,
                      fold_case: foldCase ? "true" : null,
                      release: release || null,
                      ask: null,
                    });
                  }}
                />
                {phone ? null : tryThem}
              </>
            ) : null}
            <div aria-busy={named.state === "loading"} ref={namedArea}>
              {notRelease ? (
                <NotRelease
                  description={description}
                  release={asked.release}
                  onClear={() => {
                    go({ release: null });
                  }}
                />
              ) : null}
              {named.state === "loading" ? <TableSkeleton /> : null}
              {named.state === "failed" ? (
                <ErrorPanel error={named.error} onRetry={named.retry} context="The search" level={3} />
              ) : null}
              {named.state === "done" ? (
                <Matches
                  matches={named.answer.data.matches}
                  description={description}
                  empty={
                    <>
                      No external database attaches the name <Mono>{asked.name}</Mono>
                      {asked.foldCase ? " (in any letter case)" : " (as written)"} to a gene of this graph&rsquo;s
                      reference sequence.
                    </>
                  }
                  asked={asked.name}
                  first="gene"
                  release={releaseValue}
                  endpoint={`GET /api/v1/organisms/${organism}/genes-named${queryString(genesNamedQuery(asked.name, asked.foldCase, releaseValue))}`}
                />
              ) : null}
            </div>
          </div>
        ) : (
          <div className="names-view" key="names">
            {opened ? (
              <>
                {formOpen ? null : (
                  <Expandable className="names-about" summary="What this answers">
                    <p className="names-panel__intro">
                      Every name a database attaches to the gene itself (symbols, their synonyms, gene numbers such as
                      NCBI&rsquo;s), grouped as IDTrack lists them, at which releases. The accessions of its transcripts
                      and proteins (RefSeq, UniProt and others) are not names of the gene: convert the gene to their
                      database to get them. A gene id with its version (as Ensembl writes it at a release) names that
                      version; without its version, every version the graph holds, or at a release the one listed there.
                    </p>
                    {phone ? tryThem : null}
                  </Expandable>
                )}
                <GeneForm
                  genePlaceholder={examples.genes[0] ?? ""}
                  gene={asked.gene}
                  release={asked.release}
                  focus={formOpen}
                  flat={formOpen}
                  onSubmit={(gene, release) => {
                    setFormOpen(false);
                    go({ gene: gene || null, release: release || null, ask: "names" });
                  }}
                />
                {phone ? null : tryThem}
              </>
            ) : null}
            <div aria-busy={names.state === "loading"} ref={namesArea}>
              {notRelease ? (
                <NotRelease
                  description={description}
                  release={asked.release}
                  onClear={() => {
                    go({ release: null });
                  }}
                />
              ) : null}
              {names.state === "loading" ? <TableSkeleton /> : null}
              {names.state === "failed" ? (
                <ErrorPanel
                  error={names.error}
                  onRetry={names.retry}
                  context="The names"
                  level={3}
                  actions={
                    asked.release && refusedArguments(names.error).includes("release") ? (
                      <Button
                        onClick={() => {
                          go({ release: null });
                        }}
                      >
                        List the names at every release
                      </Button>
                    ) : null
                  }
                />
              ) : null}
              {names.state === "done" ? (
                <Matches
                  matches={names.answer.data.matches}
                  description={description}
                  empty={
                    <>
                      No external database attaches a name to <Mono>{asked.gene}</Mono> on the reference sequence.
                    </>
                  }
                  asked={asked.gene}
                  first="name"
                  release={releaseValue}
                  endpoint={`GET /api/v1/organisms/${organism}/names-of${queryString(namesOfQuery(asked.gene, releaseValue))}`}
                />
              ) : null}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/** A question once asked, folded to one line that says it, the release and what is not a default ("The name: INS ·
 *  every release", "… · at release 98 · any letter case"), and Change, which opens its form with the focus in its
 *  field. */
function NamesFolded({
  question,
  asked,
  release,
  foldCase,
  onChange,
}: {
  question: Question;
  asked: string;
  release: string;
  foldCase: boolean;
  onChange: () => void;
}) {
  const releases = useOrganisms().current?.releases ?? [];
  const { dates } = useReleaseDates();
  return (
    <p className="names-folded">
      <span>
        {question === "genes" ? "The name: " : "The gene: "}
        <Mono>{asked}</Mono> · {lineText(namePieces(release, question === "genes" && foldCase, { releases, dates }))}.
      </span>{" "}
      <Button aria-expanded="false" onClick={onChange}>
        Change
      </Button>
    </p>
  );
}

/** The settings line's words as plain text (a folded question's). */
const lineText = (pieces: readonly SettingPiece[]) =>
  pieces.map((p) => p.map((part) => part.text).join("")).join(" · ");

function NameForm({
  name: addressName,
  foldCase: addressFoldCase,
  release: addressRelease,
  onSubmit,
  placeholder,
  focus,
  flat,
}: {
  placeholder: string;
  name: string;
  foldCase: boolean;
  release: string;
  /** Put the focus in the field when the form appears (opened by Change). */
  focus: boolean;
  /** Opened by Change: its settings stand open, with no fold of their own (what a press opened holds no fold). */
  flat: boolean;
  onSubmit: (name: string, foldCase: boolean, release: string) => void;
}) {
  // The form follows the address (a link, Back) without being made anew, so that a submit keeps its focus; a name
  // typed and not sent is kept across an organism switch (lib/drafts.ts), as the address keeps a name sent.
  const addressKey = `${addressName}|${String(addressFoldCase)}|${addressRelease}`;
  const [synced, setSynced] = useState(addressKey);
  const [name, setNameState] = useState(() => draftOver("names.name", addressName));
  const [foldCase, setFoldCase] = useState(addressFoldCase);
  const [release, setRelease] = useState(addressRelease);
  // The settings open by themselves where the address set one (a release, any letter case).
  const settingsId = useId();
  const [settingsOpen, setSettingsOpen] = useState(() => focus || addressFoldCase || addressRelease.trim() !== "");
  if (synced !== addressKey) {
    setSynced(addressKey);
    setNameState(draftOver("names.name", addressName));
    setFoldCase(addressFoldCase);
    setRelease(addressRelease);
  }
  const setName = (text: string) => {
    setNameState(text);
    keepDraftOver("names.name", addressName, text);
  };
  const form = useFocusOnOpen(focus);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (
      stopAtYear(form.current, () => {
        setSettingsOpen(true);
      })
    )
      return;
    keepDraftOver("names.name", name.trim(), name.trim());
    onSubmit(name.trim(), foldCase, release.trim());
  };
  const releases = useOrganisms().current?.releases ?? [];
  const { dates } = useReleaseDates();
  return (
    <form ref={form} onSubmit={submit} noValidate className="names-form" aria-label="Genes a name names">
      <Field label="Name" className="names-form__field">
        {({ id, describedBy }) => (
          <TextInput
            id={id}
            className="input--mono"
            value={name}
            placeholder={placeholder}
            autoCapitalize="off"
            autoCorrect="off"
            aria-describedby={describedBy}
            aria-required="true"
            maxLength={256}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        )}
      </Field>
      <div className="names-form__submit">
        <Button type="submit" variant="primary">
          Find genes
        </Button>
      </div>
      {flat ? null : (
        <SettingsLine
          className="names-form__line"
          pieces={namePieces(release, foldCase, { releases, dates })}
          expanded={settingsOpen}
          controls={settingsId}
          onPress={() => {
            setSettingsOpen((o) => !o);
          }}
        />
      )}
      <div
        id={settingsId}
        className="names-form__settings"
        role="group"
        aria-label="Settings"
        hidden={!flat && !settingsOpen}
      >
        <AtRelease
          value={release}
          onChange={setRelease}
          hint="Only the genes it names at this release. Empty: every release."
        />
        <div className="names-form__switch">
          <Switch
            checked={foldCase}
            onChange={setFoldCase}
            label="Ignore letter case"
            hint="Also match the name written in other letter case (Ins, INS)."
          />
        </div>
      </div>
    </form>
  );
}

function GeneForm({
  gene: addressGene,
  release: addressRelease,
  onSubmit,
  genePlaceholder,
  focus,
  flat,
}: {
  genePlaceholder: string;
  gene: string;
  release: string;
  /** Put the focus in the field when the form appears (opened by Change). */
  focus: boolean;
  /** Opened by Change: its settings stand open, with no fold of their own (what a press opened holds no fold). */
  flat: boolean;
  onSubmit: (gene: string, release: string) => void;
}) {
  const addressKey = `${addressGene}|${addressRelease}`;
  const [synced, setSynced] = useState(addressKey);
  const [gene, setGene] = useState(addressGene);
  const [release, setRelease] = useState(addressRelease);
  const settingsId = useId();
  const [settingsOpen, setSettingsOpen] = useState(() => focus || addressRelease.trim() !== "");
  if (synced !== addressKey) {
    setSynced(addressKey);
    setGene(addressGene);
    setRelease(addressRelease);
  }
  const form = useFocusOnOpen(focus);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (
      stopAtYear(form.current, () => {
        setSettingsOpen(true);
      })
    )
      return;
    onSubmit(gene.trim(), release.trim());
  };
  const releases = useOrganisms().current?.releases ?? [];
  const { dates } = useReleaseDates();
  return (
    <form ref={form} onSubmit={submit} noValidate className="names-form names-form--gene" aria-label="Names of a gene">
      <Field label="Ensembl gene" className="names-form__field">
        {({ id, describedBy }) => (
          <TextInput
            id={id}
            className="input--mono"
            value={gene}
            placeholder={genePlaceholder}
            autoCapitalize="off"
            autoCorrect="off"
            aria-describedby={describedBy}
            aria-required="true"
            maxLength={256}
            onChange={(e) => {
              setGene(e.target.value);
            }}
          />
        )}
      </Field>
      <div className="names-form__submit">
        <Button type="submit" variant="primary">
          List names
        </Button>
      </div>
      {flat ? null : (
        <SettingsLine
          className="names-form__line"
          pieces={namePieces(release, false, { releases, dates })}
          expanded={settingsOpen}
          controls={settingsId}
          onPress={() => {
            setSettingsOpen((o) => !o);
          }}
        />
      )}
      <div
        id={settingsId}
        className="names-form__settings"
        role="group"
        aria-label="Settings"
        hidden={!flat && !settingsOpen}
      >
        <AtRelease
          value={release}
          onChange={setRelease}
          hint="Only the names that hold at this release. Empty: every release."
        />
      </div>
    </form>
  );
}

/** A form opened by Change: the focus goes into its field once it appears. */
function useFocusOnOpen(focus: boolean) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (focus) form.current?.querySelector<HTMLInputElement>(".names-form__field input")?.focus();
  }, [focus]);
  return form;
}

/** The field of the release a question is asked at (empty: every release). */
function AtRelease({ value, onChange, hint }: { value: string; onChange: (value: string) => void; hint: string }) {
  const releases = useOrganisms().current?.releases ?? [];
  return (
    <Field
      label="At release"
      hint={
        <ReleaseHint value={value} releases={releases}>
          {hint}
        </ReleaseHint>
      }
      className="names-form__release"
    >
      {({ id, describedBy }) => (
        <ReleaseInput
          id={id}
          className="input--mono input--release"
          value={value}
          releases={releases}
          placeholder="all"
          describedBy={describedBy}
          onChange={onChange}
        />
      )}
    </Field>
  );
}

/** Whether the address's release is a year (components/ReleaseField.tsx), or may be one while the table of dates is
 *  read: it is not sent. */
function useYearAsked(release: string, releases: readonly number[]): boolean {
  const { state, dates } = useReleaseDates();
  const text = release.trim();
  if (state === "loading") return /^\d{4}$/.test(text) && !releases.includes(Number(text));
  return typedYear(dates, releases, text) !== null;
}

/** A release of the address that is no whole number, refused on the page (nothing is asked), with the graph's
 *  releases and the question asked at every release one press away. */
function NotRelease({
  description,
  release,
  onClear,
}: {
  description: GraphDescription;
  release: string;
  onClear: () => void;
}) {
  return (
    <div className="notice notice--danger" role="alert">
      <h3 className="notice__title">Not a release: {release}</h3>
      <p>
        A release is a whole number; the <em>{organismName(description.organism)}</em> graph holds releases{" "}
        <Mono>{description.releases[0]}</Mono> to <Mono>{description.releases[description.releases.length - 1]}</Mono>.
        Nothing was asked of the API.
      </p>
      <div className="notice__actions">
        <Button onClick={onClear}>Ask at every release</Button>
      </div>
    </div>
  );
}

/** The request of the names of a gene (`gene`: empty where none is asked). IDTrack answers a gene id with its version
 *  for that version, and one without its version for every version of it the graph holds (at a release, the version
 *  listed there); each name says its version. */
function useGeneNames(organism: string, gene: string, releaseValue: number | null) {
  return useRequest(gene ? `${organism}|${gene}|${String(releaseValue)}` : null, (signal, fresh) =>
    api.namesOf(organism, gene, releaseValue, { signal, fresh }),
  );
}

/** How long a search waits before its wait is said (a quicker answer is said alone). */
const WAIT_SAID_MS = 150;

/** A search the person asked after the page opened: brought into view when it starts, its wait said once where it
 *  passes 150 ms ("Finding the genes named INS…"), said in one sentence and its result focused when it ends (the
 *  search of the address the page opened with is left where it is). */
function useFollow(
  key: string | null,
  state: RequestState<{ matches: unknown[] }>,
  area: RefObject<HTMLDivElement | null>,
  sentence: (count: number) => string,
  waiting: string,
): void {
  const first = useRef(key);
  const follow = useRef(false);
  const moveFocus = useFocusMove();
  useEffect(() => {
    if (key === null || key === first.current) return;
    first.current = null;
    follow.current = true;
    revealArea(area.current);
    const timer = window.setTimeout(() => {
      if (follow.current) announce(waiting);
    }, WAIT_SAID_MS);
    return () => {
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new search counts, not its sentence's identity
  }, [key, area]);
  const settled = state.state === "done" || state.state === "failed";
  useEffect(() => {
    if (!settled || !follow.current) return;
    follow.current = false;
    if (state.state === "done") announce(sentence(state.answer.data.matches.length));
    moveFocus(() => area.current, '[role="alert"] .notice__title, .names-verdict, .empty');
  }, [settled, state, area, sentence, moveFocus]);
}

/** The examples of a question behind one control, Try a name (or a gene): a popover of the identifiers of the Convert
 *  page's figures for this organism, a press of one asking it. The control stands before they come (the showcase is
 *  asked beside the page), so nothing moves when they arrive. `flat`: the same examples as a row of buttons, for a
 *  place a press has already opened (a fold), where no menu may stand. */
function TryExamples({
  label,
  values,
  onPick,
  flat = false,
}: {
  label: string;
  values: string[];
  onPick: (value: string) => void;
  flat?: boolean;
}) {
  if (flat)
    return (
      <div className="names-try names-try--flat" role="group" aria-label={label}>
        <span className="names-try__label">{label}</span>
        {values.length ? (
          values.map((value) => (
            <button
              key={value}
              type="button"
              className="button names-try__button"
              onClick={() => {
                onPick(value);
              }}
            >
              <Mono>{value}</Mono>
            </button>
          ))
        ) : (
          <span className="muted">Reading this graph&rsquo;s examples…</span>
        )}
      </div>
    );
  return (
    <div className="names-try">
      <Menu className="names-try__menu" trigger={label}>
        {(close) =>
          values.length ? (
            <ul className="names-try__list" aria-label={label}>
              {values.map((value) => (
                <li key={value}>
                  <button
                    type="button"
                    className="names-try__value"
                    onClick={() => {
                      close();
                      onPick(value);
                    }}
                  >
                    <Mono>{value}</Mono>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Reading this graph&rsquo;s examples…</p>
          )
        }
      </Menu>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="result--loading names-skeleton">
      <p className="visually-hidden">Looking up…</p>
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} width="100%" height={24} className="skeleton--row" />
      ))}
    </div>
  );
}
