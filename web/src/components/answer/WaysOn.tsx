// Where an answer holds no gene, or could be another, what to do next: each way is one press that asks the same question
// otherwise (another text, without its version, in another database), with the settings of the question kept. A string
// the data does not hold is told what it is by its form alone, never by a guess of its gene.
import type { ReactNode } from "react";
import { api } from "../../api/client";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { visibleCharacters } from "../../lib/answer/said";
import { formPages, searchPages, togetherWords } from "../../lib/answer/forms";
import {
  carriedNames,
  nameLivesOn,
  numberInName,
  releasesOfOtherMeanings,
  symbolOf,
  weighedOf,
} from "../../lib/answer/words";
import { convertHref, type ConvertParameters } from "../../lib/convertParameters";
import { databaseIdWords, NCBI_NUMBERS } from "../../lib/databases";
import { giveList, NO_LIST } from "../../lib/list/source";
import { notLookedUp, toldStatus } from "../../lib/noTarget";
import { stableId } from "../../lib/path/steps";
import { useOrganisms } from "../../lib/organisms";
import { commonName, organismName } from "../../lib/organismNames";
import { convertsWords, otherOrganismId } from "../../lib/otherOrganism";
import { href } from "../../lib/router";
import { spreadsheetDay } from "../../lib/spreadsheetDay";
import { useRequest } from "../../lib/useRequest";
import { Link, Mono, OutLink } from "../ui";

interface Way {
  key: string;
  to: string;
  words: ReactNode;
  /** What the way takes along, as the press goes there. */
  onGo?: () => void;
}

/** Ways on beside each other, each a button's box; `lead` says what they have in common. */
function Ways({ lead, ways }: { lead?: ReactNode; ways: readonly Way[] }) {
  if (!ways.length) return null;
  return (
    <div className="ways">
      {lead ? <p className="ways__lead">{lead}</p> : null}
      <ul className="ways__list">
        {ways.map((way) => (
          <li key={way.key}>
            <Link to={way.to} className="button button--secondary" {...(way.onGo ? { onFollow: way.onGo } : {})}>
              {way.words}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The names of a lost gene offered at once. */
const NAMES_SHOWN = 6;

/** The versions of an ID offered at once. */
const VERSIONS_SHOWN = 8;

/** The name that the text is a numbered copy of (`TP53-1`), and the names of the data that differ from it by one letter,
 *  asked once the text was not found. */
function NearNames({ result, organism, hrefOf }: { result: ConversionResult; organism: string; hrefOf: AskAs }) {
  const near = useRequest(`names-near:${organism}:${result.query_id}`, (signal, fresh) =>
    api.namesNear(organism, result.query_id, { signal, fresh }),
  );
  if (near.state !== "done") return null;
  const { copy_of: name, names } = near.answer.data;
  return (
    <>
      {name === null ? null : (
        <Ways
          lead={
            <>
              A tool that makes repeated names unique adds a number, here{" "}
              <Mono>{result.query_id.trim().slice(name.length)}</Mono>. The name without it is in the data:
            </>
          }
          ways={namesAsWays([name], hrefOf)}
        />
      )}
      <Ways
        lead="Names in the data that differ by one letter:"
        ways={names.map((found) => ({ key: found.name, to: hrefOf(found.name), words: <Mono>{found.name}</Mono> }))}
      />
    </>
  );
}

/** The address that asks the same question of another text. */
type AskAs = (identifier: string) => string;

const namesAsWays = (names: readonly string[], hrefOf: AskAs): Way[] =>
  names.map((name) => ({
    key: name,
    to: hrefOf(name),
    words: (
      <>
        Convert <Mono>{name}</Mono>
      </>
    ),
  }));

/** The genes' names that a spreadsheet turns into the day it keeps as this number, as IDTrack reads that day. */
function NamesOfTheDay({ number, organism, hrefOf }: { number: string; organism: string; hrefOf: AskAs }) {
  const day = spreadsheetDay(number);
  const read = useRequest(day && `spreadsheet-day:${organism}:${day.shown}`, (signal, fresh) =>
    api.convert(organism, { identifier: day?.shown ?? "" }, { signal, fresh }),
  );
  if (!day || read.state !== "done") return null;
  const names = readingsOf(read.answer.data, "spreadsheet_date");
  return names.length ? (
    <Ways
      lead={`A spreadsheet that made ${day.words} of a gene’s name can give it back as ${number}. If your column held names:`}
      ways={namesAsWays(names, hrefOf)}
    />
  ) : null;
}

/** What IDTrack reads a text as for one reason, each reading once. */
const readingsOf = (result: ConversionResult, reason: string): string[] => [
  ...new Set(result.other_readings.filter((o) => o.reason === reason).map((o) => o.graph_id)),
];

/** A text whose form says what it is: the identifiers in it that the data holds, each a press away and all as a list; and
 *  the page elsewhere that has it. */
function ByItsForm({ result, organism, hrefOf }: { result: ConversionResult; organism: string; hrefOf: AskAs }) {
  const held = result.form?.identifiers ?? [];
  const pages = formPages(result, organism);
  const ways = namesAsWays(held, hrefOf);
  if (held.length > 1)
    ways.push({
      key: "list",
      to: href("/batch", { organism }),
      words: togetherWords(held.length),
      onGo: () => {
        giveList({ ...NO_LIST, text: held.join("\n") });
      },
    });
  return (
    <>
      <Ways ways={ways} />
      {pages.length ? (
        <p className="ways__pages">
          {pages.map((page) => (
            <OutLink key={page.href} href={page.href}>
              {page.words}
            </OutLink>
          ))}
        </p>
      ) : null}
    </>
  );
}

/** What to do with a text that nothing is known of: what to check, and where else to look for it. */
function LookElsewhere({ text, description }: { text: string; description: GraphDescription }) {
  const { organism, releases } = description;
  return (
    <>
      <p>
        Nothing in Ensembl {Math.min(...releases)} to {Math.max(...releases)} has this name or ID, so check its spelling
        and its species.
      </p>
      <p className="ways__pages">
        {searchPages(text, organism).map((page) => (
          <OutLink key={page.href} href={page.href}>
            {page.words}
          </OutLink>
        ))}
      </p>
    </>
  );
}

function NotFound({
  result,
  description,
  hrefOf,
}: {
  result: ConversionResult;
  description: GraphDescription;
  hrefOf: AskAs;
}) {
  const organism = description.organism;
  const held = useOrganisms().organisms.map((o) => o.organism);
  const other = otherOrganismId(result);
  if (other)
    return held.includes(other.organism) ? (
      <Ways
        ways={[
          {
            key: other.organism,
            to: convertHref(other.organism, { ...EMPTY, identifier: result.query_id }),
            words: `Convert it in the ${commonName(other.organism) ?? organismName(other.organism)} data`,
          },
        ]}
      />
    ) : held.length ? (
      <p>{convertsWords(held)}</p>
    ) : null;
  // What a spreadsheet's date or a Greek letter stands for, as IDTrack reads them.
  const days = readingsOf(result, "spreadsheet_date");
  if (days.length)
    return (
      <Ways
        lead={days.length > 1 ? "Choose the name your table had, and export its column as text:" : undefined}
        ways={namesAsWays(days, hrefOf)}
      />
    );
  const spelt = readingsOf(result, "greek_letter");
  if (spelt.length)
    return (
      <Ways
        lead={spelt.length > 1 ? "The data writes the Greek letter out, in more than one way:" : undefined}
        ways={namesAsWays(spelt, hrefOf)}
      />
    );
  return (
    <>
      <ByItsForm {...{ result, organism, hrefOf }} />
      {result.form || formPages(result, organism).length ? null : (
        <LookElsewhere text={result.query_id.trim()} description={description} />
      )}
      <NamesOfTheDay number={result.query_id.trim()} organism={organism} hrefOf={hrefOf} />
      {result.form?.identifiers.length ? null : <NearNames result={result} organism={organism} hrefOf={hrefOf} />}
    </>
  );
}

const EMPTY: ConvertParameters = {
  identifier: "",
  fromRelease: null,
  toRelease: null,
  finalDatabase: null,
  fromDatabase: null,
  inference: true,
};

/** The gene beside an answer that has the first claim to its text, by its gene ID. */
function rivalWay(result: ConversionResult, as: (changed: Partial<ConvertParameters>) => string): Way | null {
  const [rival] = result.certainty?.rivals ?? [];
  if (!rival) return null;
  if (rival.claims.includes("last_release"))
    return { key: "rival", to: as({ fromRelease: null }), words: "Read it at its last release" };
  const id = stableId(rival.gene);
  const symbol = symbolOf(result, rival.gene);
  return {
    key: "rival",
    to: as({ identifier: id, fromRelease: null, fromDatabase: null }),
    words: (
      <>
        Convert <Mono>{id}</Mono>
        {symbol ? ` (${symbol})` : null}
      </>
    ),
  };
}

/** A name that NCBI made of a number says no more than the number, which leads on where the name leaves the gene open. */
function numberWay(
  result: ConversionResult,
  { external_databases: databases }: GraphDescription,
  as: (changed: Partial<ConvertParameters>) => string,
): Way[] {
  const number = result.certainty?.code === "to_decide" ? numberInName(result) : null;
  if (number === null || !databases.includes(NCBI_NUMBERS)) return [];
  const to = as({ identifier: number, fromDatabase: NCBI_NUMBERS, fromRelease: null });
  return [{ key: "number", to, words: `Read ${number} as an NCBI gene ID` }];
}

/** A number that is no NCBI gene ID of the data: NCBI's own record of it says what became of it. */
function NcbiRecord({ number }: { number: string }) {
  return (
    <p>
      NCBI may have withdrawn this number, or merged it into another: see{" "}
      <a href={`https://www.ncbi.nlm.nih.gov/gene/${number}`}>NCBI’s record of {number}</a>.
    </p>
  );
}

export function WaysOn({
  result,
  description,
  parameters,
}: {
  result: ConversionResult;
  description: GraphDescription;
  parameters: ConvertParameters;
}) {
  const organism = description.organism;
  const as = (changed: Partial<ConvertParameters>) => convertHref(organism, { ...parameters, ...changed });
  const hrefOf: AskAs = (identifier) => as({ identifier });
  const codes = new Set(result.notes.map((n) => n.code));
  const ways: Way[] = [];
  let lead: ReactNode;
  let before: ReactNode;

  // A number that several databases use was read as one of them: the one most tables mean is a press away.
  const number = result.query_id.trim();
  if (
    (codes.has("bare_number") || codes.has("number_read")) &&
    description.external_databases.includes(NCBI_NUMBERS) &&
    !result.from_databases.includes(NCBI_NUMBERS) &&
    parameters.fromDatabase === null
  )
    ways.push({
      key: "ncbi",
      to: as({ fromDatabase: NCBI_NUMBERS, fromRelease: null }),
      words: `Read ${visibleCharacters(number)} as an NCBI gene ID`,
    });

  // A number the data last had at an earlier release may be a date of a spreadsheet.
  if (codes.has("bare_number") && parameters.fromDatabase === null)
    before = (
      <NamesOfTheDay
        number={number}
        organism={organism}
        hrefOf={(identifier) => as({ identifier, fromRelease: null })}
      />
    );

  switch (toldStatus(result)) {
    case "not_found":
      return (
        <div className="answer__ways">
          <NotFound result={result} description={description} hrefOf={hrefOf} />
        </div>
      );
    case "unknown_version": {
      const bare = result.query_id.trim().replace(/\.\d+$/, "");
      ways.push({
        key: bare,
        to: hrefOf(bare),
        words: (
          <>
            Convert <Mono>{bare}</Mono>
          </>
        ),
      });
      const versions = [...result.known_versions].reverse();
      for (const version of versions.slice(0, VERSIONS_SHOWN))
        ways.push({ key: version, to: hrefOf(version), words: <Mono>{version}</Mono> });
      if (versions.length > VERSIONS_SHOWN)
        lead = `The data has ${String(versions.length)} versions of it; the last ${String(VERSIONS_SHOWN)}:`;
      break;
    }
    case "unresolved": {
      if (codes.has("not_an_id_of_database"))
        ways.push({ key: "any", to: as({ fromDatabase: null }), words: "Look in every database" });
      if (parameters.fromDatabase === NCBI_NUMBERS && result.change === null && /^\d+$/.test(number)) {
        ways.push({ key: "any", to: as({ fromDatabase: null }), words: "Look in every database" });
        before = <NcbiRecord number={number} />;
      }
      const name = nameLivesOn(result);
      if (name !== null)
        ways.push({
          key: "today",
          to: as({ identifier: name, fromRelease: result.to_release }),
          words: (
            <>
              Read <Mono>{name}</Mono> as release {result.to_release} has it
            </>
          ),
        });
      const rival = name === null ? rivalWay(result, as) : null;
      if (rival) ways.push(rival);
      ways.push(...numberWay(result, description, as));
      if (!parameters.inference)
        ways.push({ key: "inference", to: as({ inference: true }), words: "Allow inferred links" });
      // The names today: what the gene was called may be another gene's symbol by now, and the page says so. The one that
      // the gene beside it has now is that gene's way.
      const taken = rival && symbolOf(result, result.certainty?.rivals[0]?.gene ?? "");
      ways.push(
        ...namesAsWays(
          carriedNames(result)
            .filter((name) => name !== taken)
            .slice(0, NAMES_SHOWN),
          (name) => as({ identifier: name, fromRelease: null }),
        ),
      );
      break;
    }
    case "no_target": {
      ways.push({ key: "gene", to: as({ finalDatabase: null }), words: "Convert to its Ensembl gene ID" });
      // The target is taken from the genes of the answer alone; the others reached can have an ID there.
      const others = notLookedUp(result);
      if (others.length) lead = "Its ID may be on another gene of its history, which was not looked up:";
      for (const gene of others.slice(0, VERSIONS_SHOWN))
        ways.push({
          key: gene,
          to: as({ identifier: gene, fromRelease: result.to_release }),
          words: (
            <>
              {databaseIdWords(parameters.finalDatabase ?? "ensembl_gene")} of{" "}
              <Mono>{symbolOf(result, gene) ?? gene}</Mono>
            </>
          ),
        });
      break;
    }
    default: {
      // The gene beside the answer with the first claim to the text.
      const rival = rivalWay(result, as);
      if (rival) ways.push(rival);
      ways.push(...numberWay(result, description, as));
      // The gene that lists the transcript or protein typed today.
      if (weighedOf(result).some((w) => w.code === "in_another_gene"))
        ways.push({
          key: "today",
          to: as({ fromRelease: result.to_release }),
          words: `Read it at release ${String(result.to_release)}`,
        });
      // What the text meant at other times, each a press away.
      for (const release of releasesOfOtherMeanings(result))
        ways.push({
          key: `at-${String(release)}`,
          to: as({ fromRelease: release }),
          words: `Read it at release ${String(release)}`,
        });
    }
  }
  if (!ways.length) return null;
  return (
    <div className="answer__ways">
      {before}
      <Ways lead={lead} ways={ways} />
    </div>
  );
}
