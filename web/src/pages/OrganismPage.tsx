// An organism's page: what became of its gene IDs, drawn from every one of them: the section through them by the release
// that listed them first, and on the same rule what each release changed; the databases a conversion can end in, those
// drawn that begin or end within the releases; and the data themselves: when and by what they were built, the file and
// the crosswalks to download. Where the server holds more organisms they stand together at the end, at one scale. Every
// value is the api's or IDTrack's documentation's.
import { Fragment, useEffect, type ReactNode } from "react";
import { api } from "../api/client";
import type { GraphDescription, GraphVersion } from "../api/types";
import { CrosswalkFiles } from "../components/CrosswalkFiles";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ErrorPanel } from "../components/ErrorPanel";
import { DATABASES_KEY } from "../components/explore/namesKey";
import { OrganismPlate } from "../components/explore/OrganismPlate";
import { OrganismRows } from "../components/explore/OrganismRows";
import { ReleaseRows, type ReleaseRow } from "../components/explore/ReleaseRows";
import { Plate } from "../components/figure/Plate";
import { PlateWaiting } from "../components/figure/PlateWaiting";
import { ReleaseRule } from "../components/figure/ReleaseRule";
import { GraphDownload } from "../components/GraphDownload";
import { Line } from "../components/Line";
import { WaysHead } from "../components/shell/Ways";
import { CopyButton, Link, Mono, OutLink } from "../components/ui";
import { InfoPanel } from "../components/v2/InfoPanel";
import { convertHref, plainConversion } from "../lib/convertParameters";
import { crosswalkView } from "../lib/crosswalkFiles";
import { databaseRows } from "../lib/databaseRows";
import { organismNamed } from "../lib/explore/organismAddress";
import { docsPage } from "../lib/links";
import { groupedInteger, plural } from "../lib/numbers";
import { commonName, organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { momentWords } from "../lib/releaseDates";
import { href, navigate, useLocation } from "../lib/router";
import { useCrosswalks } from "../lib/useCrosswalks";
import { useRequest } from "../lib/useRequest";
import "../styles/gene.css";
import "../styles/explore.css";

export function OrganismPage() {
  const { organisms, version, status } = useOrganisms();
  const location = useLocation();
  // The answer of /organisms the page already holds (one request for every view), with the names each graph takes.
  const listed = useRequest("organisms", (signal, fresh) => api.organisms({ signal, fresh }));
  const asked = decodeURIComponent(location.path.replace(/^\/organisms\//, "").replace(/\/$/, ""));
  const named = listed.state === "done" ? organismNamed(asked, listed.answer.data) : null;
  const description = organisms.find((o) => o.organism === named);
  // Another name of an organism (`PIG`, `Homo sapiens`) shows the page at its own address, as the api reads the name.
  useEffect(() => {
    if (named !== null && named !== asked) navigate(href(`/organisms/${named}`), { replace: true });
  }, [named, asked]);
  // Until both answers are in, the page's frame, the one prerender.tsx serves. A name of no graph has a page of its own
  // (components/OrganismNotHeld.tsx).
  if (status !== "done" || listed.state !== "done" || !description)
    return <div className="page page--organism" aria-busy="true" />;
  const file = version?.graphs.find((g) => g.organism === description.organism) ?? null;
  return <Organism key={description.organism} description={description} organisms={organisms} file={file} />;
}

function Organism({
  description,
  organisms,
  file,
}: {
  description: GraphDescription;
  organisms: readonly GraphDescription[];
  file: GraphVersion | null;
}) {
  const counts = useCounts(description.organism);
  return (
    <div className="page page--organism">
      <OrganismHead description={description} counts={counts} file={file} />
      <GeneIds description={description} counts={counts} />
      <Databases description={description} />
      <Files description={description} file={file} />
      {organisms.length > 1 ? (
        <Section id="organisms" title="The organisms">
          <ErrorBoundary part="The organisms" resetKey={description.organism}>
            <OrganismRows organisms={organisms} />
          </ErrorBoundary>
        </Section>
      ) : null}
    </div>
  );
}

/** The two answers the page's plate is drawn from, asked together. */
function useCounts(organism: string) {
  return useRequest(`counts|${organism}`, async (signal, fresh) => {
    const [layers, history] = await Promise.all([
      api.layers(organism, { signal, fresh }),
      api.history(organism, { signal, fresh }),
    ]);
    return { ...layers, data: { layers: layers.data, history: history.data } };
  });
}
type Counts = ReturnType<typeof useCounts>;

/** The organism, and what became of its gene IDs in two sentences. The sentences
 *  come with the drawing's answer, whose numbers they say; their room is held until then. */
function OrganismHead({
  description: d,
  counts,
  file,
}: {
  description: GraphDescription;
  counts: Counts;
  file: GraphVersion | null;
}) {
  const layers = counts.state === "done" ? counts.answer.data.layers : null;
  const last = d.releases.length - 1;
  const listed = layers?.layers.reduce((sum, layer) => sum + (layer.listed[last] ?? 0), 0) ?? 0;
  const held = `Ensembl ${String(d.releases[0])} to ${String(d.releases[last])}`;
  const count = (n: number) => (layers ? groupedInteger(n) : <span className="organism-count" />);
  return (
    <WaysHead page="organism" title={<em>{organismName(d.organism)}</em>}>
      {counts.state === "failed" ? (
        <p className="lede">
          <Line text={`The gene IDs of ${held}.`} />
        </p>
      ) : (
        <p className={layers ? "lede" : "lede organism-lede--held"}>
          <Line text={held} /> list {count(layers?.genes ?? 0)} gene IDs. {count((layers?.genes ?? 0) - listed)} of them
          are retired today.
        </p>
      )}
      <TablesHere file={file} />
    </WaysHead>
  );
}

/** The way to the tables between two releases, which stand at the page's end: only where the server has them. Where it
 *  gives files, the line's room is held until it has said which. */
function TablesHere({ file }: { file: GraphVersion | null }) {
  const listed = useCrosswalks(file ?? undefined);
  if (listed.state === "loading") return <p className="organism-tables" aria-hidden="true" />;
  if (listed.state !== "done" || !crosswalkView(listed.answer.data.files)) return null;
  return (
    <p className="organism-tables">
      <a href="#files">Tables between two releases</a>
    </p>
  );
}

function Section({ id, title, info, children }: { id: string; title: string; info?: ReactNode; children: ReactNode }) {
  return (
    <section className="gene-section organism-section" id={id} aria-labelledby={`${id}-title`}>
      <div className="gene-section__head part-head">
        <h2 id={`${id}-title`}>{title}</h2>
        {info}
      </div>
      {children}
    </section>
  );
}

/** Every gene ID by the release that listed it first, and what each release changed. */
function GeneIds({ description: d, counts }: { description: GraphDescription; counts: Counts }) {
  return (
    <section id="history" aria-label="The gene IDs, release by release" className="organism-history">
      {counts.state === "failed" ? (
        <ErrorPanel error={counts.error} onRetry={counts.retry} context="The counts of the gene IDs" level={2} />
      ) : (
        <ErrorBoundary part="The drawing of the gene IDs" resetKey={d.organism}>
          <OrganismPlate description={d} answers={counts.state === "done" ? counts.answer.data : null} />
        </ErrorBoundary>
      )}
    </section>
  );
}

/** A database's name: it leads to Convert, set to end in the database at the last release that has it. */
function DatabaseLink({ organism, row }: { organism: string; row: ReleaseRow }) {
  return (
    <Link
      to={convertHref(organism, {
        ...plainConversion(""),
        toRelease: row.runs[row.runs.length - 1]?.to ?? null,
        finalDatabase: row.key,
      })}
    >
      {row.label}
    </Link>
  );
}

const DATABASES_CLAIM = "The databases that begin, end or pause within these releases";

/** The databases a conversion can end in: a line for each that begins, ends or pauses within the releases, the others
 *  in one sentence. */
function Databases({ description: d }: { description: GraphDescription }) {
  const answer = useRequest(`databases|${d.organism}`, (signal, fresh) => api.databases(d.organism, { signal, fresh }));
  const rows = answer.state === "done" ? databaseRows(answer.answer.data, commonName(d.organism)) : null;
  const all = rows ? rows.some.length + rows.every.length : 0;
  return (
    <Section
      id="databases"
      title="Databases"
      info={<InfoPanel about="databases-by-release" name="Databases by release" />}
    >
      {answer.state === "failed" ? (
        <ErrorPanel error={answer.error} onRetry={answer.retry} context="The databases" level={3} />
      ) : rows ? (
        <>
          {rows.every.length ? (
            <p className="organism-databases">
              {rows.some.length
                ? `You can convert to ${groupedInteger(rows.every.length)} of the ${plural(all, "database")} at every release: `
                : `You can convert to any of the ${plural(all, "database")} at every release: `}
              {rows.every.map((row, i) => (
                <Fragment key={row.key}>
                  {i === 0 ? "" : i < rows.every.length - 1 ? ", " : " and "}
                  <DatabaseLink organism={d.organism} row={row} />
                </Fragment>
              ))}
              .
            </p>
          ) : null}
          {rows.some.length ? (
            <Plate claim={DATABASES_CLAIM} legend={DATABASES_KEY}>
              <ReleaseRule graph={d}>
                {(frame) => (
                  <ReleaseRows
                    groups={[
                      {
                        key: "some",
                        rows: rows.some.map((row) => ({
                          ...row,
                          label: <DatabaseLink organism={d.organism} row={row} />,
                        })),
                      },
                    ]}
                    frame={frame}
                    label="The databases, by release"
                  />
                )}
              </ReleaseRule>
            </Plate>
          ) : null}
        </>
      ) : (
        <PlateWaiting graph={d} />
      )}
    </Section>
  );
}

/** The data themselves: one line of when they were built, by what, and their fingerprint; then the files. */
function Files({ description: d, file }: { description: GraphDescription; file: GraphVersion | null }) {
  return (
    <Section
      id="files"
      title="Data and files"
      info={<InfoPanel about="graph-build" name="Where this data comes from" />}
    >
      <p className="organism-build">
        {d.build_date ? (
          <>
            Built on <time dateTime={d.build_date}>{momentWords(d.build_date)}</time>
          </>
        ) : (
          "Built"
        )}{" "}
        {d.package_version ? `by IDTrack ${d.package_version} ` : ""}from Ensembl’s releases {d.releases[0]}–
        {d.releases[d.releases.length - 1]}. <OutLink href={docsPage("graphs.html")}>How to build it yourself</OutLink>
      </p>
      {d.content_digest ? (
        <p className="organism-build organism-digest">
          Content digest <Mono>{d.content_digest.slice(0, 12)}</Mono>
          <CopyButton text={d.content_digest} what="the whole content digest" />
        </p>
      ) : null}
      {file ? (
        <div className="organism-files">
          <GraphDownload file={file} />
          <CrosswalkFiles graph={file} />
        </div>
      ) : null}
    </Section>
  );
}
