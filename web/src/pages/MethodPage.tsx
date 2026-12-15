// How IDTrack answers (a stepper of its five stages, each drawn on a real answer of this server), how often it is right
// (the benchmarks' published results, one organism at a time, the rest behind tabs), and using its answers: its
// limitations, the data this server answers from and the bounds it enforces (tabs), and how to cite IDTrack (its own
// citation, and a sentence for a methods section from this server's versions) in a drawer.
import { docsPage } from "../lib/links";
import { Fragment, useState } from "react";
import { usePhone } from "../lib/usePhone";
import { Absent, Button, CopyButton, Link, Mono, Prose, TableFrame } from "../components/ui";
import { ReleaseSpan } from "../components/ReleaseDate";
import { CiteReference } from "../components/CiteReference";
import { Drawer } from "../components/v2/Drawer";
import { Expandable } from "../components/v2/Expandable";
import { HoverCard } from "../components/v2/HoverCard";
import { Tabs } from "../components/v2/Tabs";
import type { LimitsResponse } from "../api/types";
import { byteSize, groupedInteger, pythonFloat } from "../lib/numbers";
import { joined } from "../lib/answerWords";
import { commonName, organismName } from "../lib/organismNames";
import { citationOf } from "../lib/answerProvenance";
import { useOrganisms } from "../lib/organisms";
import { href } from "../lib/router";
import { useLimits } from "../lib/vocabularyContext";
import { storedHere } from "../lib/site/storage";
import docs from "../generated/idtrack_docs.json";
import { Accuracy } from "../components/method/Accuracy";
import { limitationBody, limitationLead } from "../lib/method/limitations";
import { MethodStages } from "../components/method/MethodFigure";
import { benchmarkFile, measuredGraph } from "../lib/benchmarks";
import { momentWords } from "../lib/releaseDates";
import "../styles/method.css";

/** The bounds of this server as it reports them (`/limits`), in words. */
function limitRows(l: LimitsResponse): [string, string, string | undefined][] {
  const seconds = (n: number) => `${pythonFloat(n).replace(/\.0$/, "")} s`;
  return [
    ["Identifiers per batch", groupedInteger(l.batch_max), undefined],
    ["Identifiers per list joined", groupedInteger(l.join_max), undefined],
    ["Characters per identifier or name", groupedInteger(l.identifier_max_length), undefined],
    ["Time per request", seconds(l.request_seconds), undefined],
    ["Time per identifier's search", seconds(l.search_seconds), `and ${groupedInteger(l.search_states)} search states`],
    ["Request body", `${groupedInteger(l.body_max_bytes)} bytes`, byteSize(l.body_max_bytes)],
    [
      "Answer",
      `${groupedInteger(l.response_max_bytes)} bytes`,
      `${byteSize(l.response_max_bytes)}; a larger answer is refused, never cut`,
    ],
    [
      "Requests per client",
      l.rate_per_minute === 0 ? "no limit" : `${groupedInteger(l.rate_per_minute)} per minute`,
      l.rate_per_minute === 0 ? undefined : `bursts of ${groupedInteger(l.rate_burst)}`,
    ],
  ];
}

/** How many limitations stand as rows that open at once (fewer on a phone, whose first screen holds fewer words); the
 *  rest are one fold away, each its lead and the link to its section (a list is bounded by design, and nothing a fold
 *  reveals opens further). */
const LIMITATIONS_SHOWN = 5;
const LIMITATIONS_SHOWN_PHONE = 3;

type LimitationSection = (typeof docs.limitations.items)[number];

/** A limitation as one row: its lead sentence on the surface; opened, its whole section of IDTrack's documentation
 *  (every paragraph, with its counts and its examples, code as code) and the link to it. */
function LimitationItem({ item, n }: { item: LimitationSection; n: number }) {
  return (
    <li>
      <Expandable
        summary={
          <>
            <span className="limitations-list__n mono" aria-hidden="true">
              {n}
            </span>
            <Prose text={limitationLead(item)} />
          </>
        }
        className="limitations-list__row"
      >
        <div className="limitations-list__body">
          {limitationBody(item).map((paragraph, i) => (
            <p key={i}>
              <Prose text={paragraph} />
            </p>
          ))}
          <a href={`${docs.limitations.source.replace(/#.*$/, "")}#${item.anchor}`} className="limitations-list__link">
            <Prose text={item.title} />, in IDTrack&apos;s documentation
            <span aria-hidden="true">&nbsp;↗</span>
          </a>
        </div>
      </Expandable>
    </li>
  );
}

/** IDTrack's limitations: the first few each a row that opens to its whole section; the rest in one fold, each its
 *  lead sentence and the link to its section of the documentation. */
function Limitations() {
  const items = docs.limitations.items;
  const shown = usePhone() ? LIMITATIONS_SHOWN_PHONE : LIMITATIONS_SHOWN;
  const page = docs.limitations.source.replace(/#.*$/, "");
  return (
    <>
      <ol className="limitations-list">
        {items.slice(0, shown).map((item, i) => (
          <LimitationItem key={item.anchor} item={item} n={i + 1} />
        ))}
      </ol>
      {items.length > shown ? (
        <Expandable summary={`And ${String(items.length - shown)} more`} className="limitations-more">
          <ol className="limitations-list limitations-list--flat" start={shown + 1}>
            {items.slice(shown).map((item, i) => (
              <li key={item.anchor}>
                <span className="limitations-list__n mono" aria-hidden="true">
                  {shown + i + 1}
                </span>
                <Prose text={item.lead} />{" "}
                <a href={`${page}#${item.anchor}`} className="limitations-list__link">
                  Its section<span aria-hidden="true">&nbsp;↗</span>
                </a>
              </li>
            ))}
          </ol>
          <p className="method-using__sources small">
            Read from{" "}
            <a href={docs.limitations.source}>
              IDTrack&apos;s documentation<span aria-hidden="true">&nbsp;↗</span>
            </a>{" "}
            at <Mono>{docs.docsCommit.slice(0, 12)}</Mono>. Across species, IDTrack&apos;s{" "}
            <a href={docsPage("_notebooks/06_other_organisms.html")}>
              tutorial<span aria-hidden="true">&nbsp;↗</span>
            </a>
            ; what the benchmarks measure IDTrack answers wrongly:{" "}
            <a href={benchmarkFile("results/limitations/limitations.tsv")}>
              their known limitations<span aria-hidden="true">&nbsp;↗</span>
            </a>
            .
          </p>
        </Expandable>
      ) : null}
    </>
  );
}

/** The page's head: the same in every state, and drawn into the page the server sends before the code runs
 *  (scripts/prerender.ts). */
export function MethodHead() {
  return (
    <header className="page-head method-head">
      <h1>How IDTrack answers, and how often it is right</h1>
      <p className="lede">Five acts, played here on a real answer of this server.</p>
      <p className="method-head__to">
        <a href="#accuracy">How often it is right ↓</a>
      </p>
    </header>
  );
}

/** The five stages, one shown at a time. */
function StagesSection() {
  return (
    <section className="method-section" id="method-stages" aria-labelledby="method-stages-title">
      <h2 id="method-stages-title" className="visually-hidden">
        The five stages of an answer
      </h2>
      <MethodStages />
    </section>
  );
}

/** IDTrack's citation and a sentence for a methods section, in a drawer. */
function Cite({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { version } = useOrganisms();
  const idtrackVersion = version?.idtrack_version ?? null;
  // IDTrack's own entry (its documentation at the pinned commit), with the version of the IDTrack that answers here.
  const bibtex = citationOf(docs.citation.bibtex, version);
  const today = new Date().toISOString().slice(0, 10);
  const methodsSentence = version
    ? `Gene identifiers were converted with IDTrack ${version.idtrack_version}${
        version.idtrack_commit ? ` (commit ${version.idtrack_commit.slice(0, 7)})` : ""
      } through its web server (API ${version.api_version}) on ${today}, on graphs of Ensembl release${
        new Set(version.graphs.map((g) => g.snapshot_release)).size === 1 ? "" : "s"
      } ${[...new Set(version.graphs.map((g) => g.snapshot_release))].join(", ")} (${version.graphs
        .map((g) => `${organismName(g.organism)}: content digest ${g.content_digest.slice(0, 12)}`)
        .join("; ")}).`
    : null;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Cite IDTrack"
      subtitle="Its citation, and a sentence for a methods section"
    >
      <div className="method-cite">
        <p>
          IDTrack&apos;s citation, as its documentation gives it (
          <a href={docs.citation.source}>
            Citing IDTrack<span aria-hidden="true">&nbsp;↗</span>
          </a>
          ). For answers of this site, the version to cite is the IDTrack that answered them on this server
          {idtrackVersion ? (
            <>
              , <Mono>{idtrackVersion}</Mono>
            </>
          ) : null}{" "}
          (<span className="mono">GET /api/v1/version</span>, <span className="mono">idtrack_version</span>), which the
          entry below carries. For IDTrack run as a package, its documentation says: <Prose text={docs.citation.note} />
        </p>
        <CiteReference bibtex={bibtex} />
        {methodsSentence ? (
          <>
            <h3 className="method-sub method-cite__sub">For a methods section</h3>
            <p className="method-cite__sentence">{methodsSentence}</p>
            <div className="method-cite__copy">
              <CopyButton text={methodsSentence} what="the sentence for a methods section" />
            </div>
            <p className="muted small">
              Written from this server&apos;s versions (<span className="mono">GET /api/v1/version</span>) and
              today&apos;s date; the digests name the graphs exactly (the full digests: This server&apos;s data, on this
              page).
            </p>
          </>
        ) : null}
      </div>
    </Drawer>
  );
}

/** The data this server answers from: IDTrack's version and each graph with its content digest. */
function ServerData() {
  const { version, organisms } = useOrganisms();
  if (!version) return <p className="muted">The server&apos;s version could not be read.</p>;
  return (
    <>
      <p>
        IDTrack <Mono>{version.idtrack_version}</Mono>
        {version.idtrack_commit ? (
          <>
            {" "}
            at commit <Mono>{version.idtrack_commit.slice(0, 12)}</Mono>
          </>
        ) : null}
        , API <Mono>{version.api_version}</Mono>, graph format <Mono>{version.graph_format_version}</Mono>.
      </p>
      <TableFrame label="Graphs" className="table-frame--cards">
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Organism</th>
              <th scope="col">Ensembl releases</th>
              <th scope="col">Built</th>
              <th scope="col">Built by IDTrack</th>
              <th scope="col">Content digest</th>
              <th scope="col">Benchmarked</th>
            </tr>
          </thead>
          <tbody>
            {version.graphs.map((g) => {
              const d = organisms.find((o) => o.organism === g.organism);
              return (
                <tr key={g.organism}>
                  <td data-label="Organism">
                    <Link to={href(`/organisms/${g.organism}`)}>
                      <em>{organismName(g.organism)}</em>
                    </Link>
                  </td>
                  <td data-label="Ensembl releases">
                    <Mono>
                      {d ? `${d.releases[0] ?? ""}–` : ""}
                      {g.snapshot_release}
                    </Mono>
                    {d ? <ReleaseSpan releases={d.releases} /> : null}
                  </td>
                  <td data-label="Built">
                    {g.build_date ? (
                      <time dateTime={g.build_date}>{momentWords(g.build_date)}</time>
                    ) : (
                      <Absent meaning="Not recorded in the graph file" />
                    )}
                  </td>
                  <td data-label="Built by IDTrack">
                    {g.package_commit ? (
                      <>
                        commit <Mono>{g.package_commit.slice(0, 7)}</Mono>
                      </>
                    ) : (
                      <Absent meaning="Not recorded in the graph file" />
                    )}
                  </td>
                  <td data-label="Content digest" className="cell-digest">
                    <HoverCard
                      className="cell-digest__card"
                      triggerClassName="cell-digest__short mono"
                      trigger={g.content_digest.slice(0, 12)}
                      label={`${g.content_digest.slice(0, 12)}: the content digest of ${organismName(g.organism)}, whole`}
                    >
                      <span className="mono cell-digest__whole">{g.content_digest}</span>
                    </HoverCard>{" "}
                    <CopyButton text={g.content_digest} what={`the content digest of ${organismName(g.organism)}`} />
                  </td>
                  <td data-label="Benchmarked">
                    {measuredGraph(g.organism, g.content_digest) ? "this graph" : "another graph"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
    </>
  );
}

/** IDTrack's known limitations, each a row by its lead sentence. */
function KnownLimitations() {
  return (
    <>
      <p className="method-scope" role="note">
        <strong>Within one organism.</strong> IDTrack converts within one organism&apos;s graph and computes no
        orthology between species.
      </p>
      <Limitations />
    </>
  );
}

/** What the site keeps in the visitor's browser, counted from the privacy page's own list (lib/site/storage.ts). */
export function BrowserKept() {
  const { version } = useOrganisms();
  if (!version) return null;
  const kept = storedHere(version.analytics_id ?? null).length;
  return (
    <p className="muted">
      The site itself sets no cookie; it keeps {kept} things in your browser and sends none of them:{" "}
      <Link to={href("/privacy#browser")}>each is listed on the privacy page</Link>.
    </p>
  );
}

/** What the bound of one search's states refuses here: of the largest search IDTrack measured in each organism this
 *  server holds (its documentation's measure, `searchBudget` of `src/generated/idtrack_docs.json`), those that count
 *  more than the bound, each with what it is, the others as fitting, and IDTrack's own default beside it. */
function StatesBound({ bound }: { bound: number }) {
  const { organisms } = useOrganisms();
  const measured: Partial<Record<string, { states: number; what: string }>> = docs.searchBudget.items;
  const held = organisms.flatMap((o) => {
    const largest = measured[o.organism];
    return largest ? [{ organism: o.organism, ...largest }] : [];
  });
  if (!held.length) return null;
  const name = (organism: string) => commonName(organism) ?? organismName(organism);
  const over = held.filter((h) => h.states > bound).sort((a, b) => b.states - a.states);
  const within = held.filter((h) => h.states <= bound).map((h) => name(h.organism));
  const measure = (
    <a href={docs.searchBudget.source}>
      IDTrack&apos;s measure<span aria-hidden="true">&nbsp;↗</span>
    </a>
  );
  return (
    <p>
      A search counts its work in states, the same on every machine.{" "}
      {over.length ? (
        <>
          Of the largest search IDTrack measured in each organism here,{" "}
          {over.length === 1 ? "this one counts" : "these count"} more than this server&apos;s{" "}
          <Mono>{groupedInteger(bound)}</Mono> and {over.length === 1 ? "is" : "are"} refused here (
          <Mono>search_budget_exceeded</Mono>):{" "}
          {over.map((h, i) => (
            <Fragment key={h.organism}>
              {i ? "; " : ""}
              {name(h.organism)}, <Mono>{groupedInteger(h.states)}</Mono> states, {h.what}
            </Fragment>
          ))}
          .{" "}
          {within.length ? (
            <>
              {within.length === 1 ? "That" : "Those"} of {joined(within)} {within.length === 1 ? "fits" : "fit"}.{" "}
            </>
          ) : null}
          IDTrack itself allows <Mono>{groupedInteger(docs.searchBudget.budget)}</Mono> states by default and answers{" "}
          {over.length === 1 ? "it" : "them"}: {measure}.
        </>
      ) : (
        <>
          The largest search IDTrack measured in each organism here fits this server&apos;s{" "}
          <Mono>{groupedInteger(bound)}</Mono>: {measure}.
        </>
      )}
    </p>
  );
}

/** The bounds this server enforces, as it reports them. */
function ServerLimits() {
  const limits = useLimits();
  return (
    <>
      <p>
        The API bounds what one request may ask, so that one person&apos;s search cannot hold the server for others: a
        request over a bound is refused with a message that names the bound.
      </p>
      {limits ? null : <p className="muted">The server&apos;s bounds could not be read.</p>}
      <dl className="limits">
        {(limits ? limitRows(limits) : []).map(([k, v, note]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <Mono>{v}</Mono>
              {note ? <span className="limits__note"> {note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      {limits ? <StatesBound bound={limits.search_states} /> : null}
      <BrowserKept />
    </>
  );
}

export function MethodPage() {
  // `#cite` (a link from another page) opens the citation at once.
  const [citing, setCiting] = useState(() => typeof window !== "undefined" && window.location.hash === "#cite");
  return (
    <div className="page page--about page--method">
      <MethodHead />
      <StagesSection />
      <Accuracy />
      <section className="method-section method-using" id="method-using" aria-labelledby="method-using-title">
        <div className="method-section__head method-section__head--row">
          <div>
            <h2 id="method-using-title">Using its answers</h2>
          </div>
          <Button
            variant="secondary"
            aria-haspopup="dialog"
            aria-expanded={citing}
            onClick={() => {
              setCiting(true);
            }}
          >
            Cite IDTrack
          </Button>
        </div>
        <Tabs
          label="Using its answers"
          param="about"
          className="method-using__tabs"
          items={[
            {
              id: "limitations",
              label: "Limitations",
              count: { n: docs.limitations.items.length },
              panel: () => <KnownLimitations />,
            },
            { id: "data", label: "This server's data", panel: () => <ServerData /> },
            { id: "limits", label: "This server's limits", panel: () => <ServerLimits /> },
          ]}
        />
      </section>
      <Cite
        open={citing}
        onClose={() => {
          setCiting(false);
          if (window.location.hash === "#cite")
            window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
        }}
      />
    </div>
  );
}
