// Convert a list (web/DESIGN.md, "The list"): the form of a list, and in its place the result of one. A result has an
// address of its own (`?list=`), by which this browser finds it again: after Back, a reload, or a week. An address that
// holds a list itself (after `#`) fills the form and presses it.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { GraphDescription } from "../api/types";
import { EarlierLists } from "../components/batch/EarlierLists";
import { ListForm } from "../components/batch/ListForm";
import { ListResult } from "../components/batch/ListResult";
import { useGraphReleases } from "../components/form/useGraphReleases";
import { Ways, WaysHead } from "../components/shell/Ways";
import { Link } from "../components/ui";
import { ErrorPanel } from "../components/ErrorPanel";
import { readDraft, writeDraft } from "../lib/drafts";
import { useFocusMove } from "../lib/focus";
import type { ListDate } from "../lib/list/date";
import { keptRun } from "../lib/list/keep";
import type { Chosen } from "../lib/list/outcome";
import {
  goOn,
  leaveRun,
  showRun,
  startRun,
  useListRun,
  type ListAsk,
  type ListRun,
  type ListTaken,
  type ListBounds,
} from "../lib/list/run";
import {
  BY_ITS_DATE,
  formHref,
  isSetting,
  listHref,
  settingOf,
  withReleases,
  type ListSetting,
} from "../lib/list/setting";
import { settingOfRun } from "../lib/list/ask";
import { dropFragment, holdsList, unpackList, useFragment } from "../lib/list/share";
import { sourceOfNames } from "../lib/list/ofNames";
import { heldList, holdList, NO_LIST, type ListSource } from "../lib/list/source";
import { groupedInteger } from "../lib/numbers";
import { useOrganisms } from "../lib/organisms";
import { navigate, useLocation } from "../lib/router";
import { useLimits } from "../lib/vocabularyContext";
import { ListFormWaiting } from "../components/batch/ListFormWaiting";
import "../styles/list-plate.css";
import "../styles/list.css";

/** The page's head: the same in every state of its form, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function BatchHead() {
  return (
    <WaysHead page="batch">
      <p className="lede">IDTrack finds from the names when a list was written, then gives each name its gene today.</p>
    </WaysHead>
  );
}

export function BatchPage() {
  const { current } = useOrganisms();
  const { search } = useLocation();
  if (current) return <ListPage key={current.organism} description={current} />;
  if (search.has("list")) return <ListOnItsWay />;
  return (
    <div className="page page--batch">
      <BatchHead />
      <ListFormWaiting />
    </div>
  );
}

/** The page of a list until it is read from this browser, or from the address that holds it. */
function ListOnItsWay({ kept = true }: { kept?: boolean }) {
  return (
    <div className="page page--batch" aria-busy="true">
      <Ways page="batch" />
      <p className="list-on-its-way">
        {kept ? "Opening the list this browser keeps…" : "Opening the list of the address…"}
      </p>
    </div>
  );
}

/** The most one request takes until the server has said it. */
const BOUND = 1000;

/** The form as an address filled it: `press`, until it is converted or changed by hand; and the genes chosen in its
 *  ties. */
interface Opened {
  n: number;
  press: boolean;
  chosen: Chosen;
}
const NOTHING_OPENED: Opened = { n: 0, press: false, chosen: {} };
const byHand = ({ n }: Opened): Opened => ({ ...NOTHING_OPENED, n });

/** The list of an address: the one in hand, or one this browser keeps. */
function useListOf(organism: string, id: string | null, bounds: ListBounds) {
  const run = useListRun(organism);
  const shown = id !== null && run?.id === id ? run : null;
  const [missing, setMissing] = useState<string | null>(null);
  const wanted = id !== null && !shown;
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    void keptRun(id).then((kept) => {
      if (!current) return;
      if (kept?.organism !== organism) {
        setMissing(id);
        return;
      }
      showRun(kept);
      // A list left on its way goes on from where it stood.
      if (kept.state === "running") goOn(organism, bounds);
    });
    return () => {
      current = false;
    };
  }, [wanted, id, organism, bounds]);
  return { run, shown, missing: wanted && missing === id };
}

function ListPage({ description }: { description: GraphDescription }) {
  const { organism } = description;
  const { search } = useLocation();
  const limits = useLimits();
  const { releases, synonyms_until } = description;
  const batch = limits?.batch_max ?? BOUND;
  const bounds = useMemo((): ListBounds => ({ batch, releases, synonyms_until }), [batch, releases, synonyms_until]);
  const graph = useGraphReleases(description);
  const id = search.get("list");
  const { run, shown, missing } = useListOf(organism, id, bounds);
  const focus = useFocusMove();

  const [source, setSource] = useState<ListSource>(heldList);
  const settingKey = `list.setting.${organism}`;
  const [held, setHeld] = useState<ListSetting>(
    () => settingOf(search) ?? readDraft(settingKey, isSetting) ?? BY_ITS_DATE,
  );
  const setting = withReleases(held, graph);
  const [editing, setEditing] = useState(false);
  if (editing && !shown) setEditing(false);

  const give = useCallback((next: ListSource) => {
    setSource(next);
    holdList(next);
  }, []);
  const set = (next: ListSetting) => {
    setHeld(next);
    writeDraft(settingKey, next);
    if (!editing) navigate(formHref(organism, next), { replace: true });
  };
  const [cut, setCut] = useState(false);
  const [opened, setOpened] = useState(NOTHING_OPENED);
  const start = useCallback(
    (
      list: ListTaken,
      ask: ListAsk,
      date: ListDate | null,
      { replace = false, ...more }: { chosen?: Chosen; order?: readonly string[]; replace?: boolean } = {},
    ) => {
      const begun = startRun(organism, list, ask, date, bounds, more);
      setEditing(false);
      setCut(false);
      setOpened(byHand);
      navigate(listHref(organism, begun.id), { replace });
      window.scrollTo({ top: 0 });
      focus(() => document.querySelector("main"), "#list-title");
    },
    [organism, bounds, focus],
  );

  // An address that holds a list, also one put into the bar over a form or a result: the form is filled with its list and
  // its setting and pressed once. The address of the result then takes its place.
  const fragment = useFragment();
  const opening = holdsList(fragment) && !cut;
  useEffect(() => {
    if (!holdsList(fragment) || !limits) return;
    let current = true;
    void unpackList(fragment).then((shared) => {
      if (!current) return;
      setCut(shared?.organism !== organism);
      if (shared?.organism !== organism) return;
      const { name, identifiers, setting, chosen } = shared;
      give(sourceOfNames(identifiers, name));
      setHeld(setting);
      setEditing(false);
      setOpened(({ n }) => ({ n: n + 1, press: true, chosen }));
      dropFragment();
      navigate(formHref(organism, setting), { replace: true });
    });
    return () => {
      current = false;
    };
  }, [fragment, organism, limits, give]);

  const edit = (of: ListRun) => {
    // The text it was read from where that is still at hand, else its names.
    const text = of.list.identifiers.join("\n");
    if (source.text === "" || source.name !== of.list.name || !source.card)
      give({ ...NO_LIST, text, name: of.list.name });
    setHeld(settingOfRun(of));
    setEditing(true);
  };

  const begin = () => {
    give(NO_LIST);
    setHeld(BY_ITS_DATE);
    writeDraft(settingKey, undefined);
    if (run?.state !== "running") leaveRun(organism);
    navigate(formHref(organism, BY_ITS_DATE));
  };

  const notWhole = cut ? (
    <p className="notice" role="status">
      That address is incomplete: it may have been cut on its way. Ask for a file of the list instead.
    </p>
  ) : null;
  if (opening) return <ListOnItsWay kept={false} />;
  if (shown && !editing)
    return (
      <div className="page page--batch">
        <Ways page="batch" />
        {notWhole}
        {shown.state === "refused" && shown.error ? <ErrorPanel error={shown.error} context="The list" /> : null}
        <ListResult
          key={shown.id}
          run={shown}
          description={description}
          graph={graph}
          bounds={bounds}
          dated={limits?.dating_max ?? BOUND}
          onEdit={() => {
            edit(shown);
          }}
          onReadAt={(ask, date) => {
            start(shown.list, ask, date, { replace: true });
          }}
        />
      </div>
    );
  if (id !== null && !missing && !shown) return <ListOnItsWay />;
  return (
    <div className="page page--batch">
      <BatchHead />
      {missing ? (
        <p className="notice" role="status">
          This browser does not have that list. It was converted in another browser, was forgotten, or could not be kept
          here. If someone sent you the address, ask for the one under <em>Copy</em>, <em>Link to this list</em>, which
          holds the list itself.
        </p>
      ) : (
        notWhole
      )}
      {run && !editing && (run.state === "running" || run.state === "stopped") ? (
        <p className="notice" role="status">
          A list is {run.state === "running" ? "being converted" : "half converted"}: {groupedInteger(run.answered)} of{" "}
          {groupedInteger(run.different)} answered. <Link to={listHref(organism, run.id)}>Show it</Link>
        </p>
      ) : null}
      <ListForm
        key={opened.n}
        description={description}
        graph={graph}
        source={source}
        press={opened.press}
        onSource={(next) => {
          give(next);
          setOpened(byHand);
        }}
        setting={setting}
        onSetting={set}
        onConvert={(list, ask, date, order) => {
          start(list, ask, date, { order, chosen: opened.chosen, replace: opened.press });
        }}
        {...(editing
          ? {
              onCancel: () => {
                setEditing(false);
              },
              onNew: begin,
            }
          : {})}
      />
      {editing ? null : <EarlierLists />}
    </div>
  );
}
