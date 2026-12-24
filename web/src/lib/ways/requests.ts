// The example of each way of working as a request of the API and as code of the Python package, at the release the home's
// dial stands at (components/home/InYourCode.tsx), and what is shown of the answer.
import { codeOf, programCode, pythonLiteral, shortListCode, type CodeText } from "../api/code";
import { conversionCall, joinCall, listCall } from "../api/calls";
import type { ApiRequest } from "../api/request";
import { plainConversion, type ConvertParameters } from "../convertParameters";
import { calledAt, DRAWN, LAST, listRows, pairRows, type Way } from "./drawn";

const organism = DRAWN.organism_name;
const [FIRST = 0] = DRAWN.releases;
const SYMBOL = "HGNC Symbol";
/** Names enough to see what comes back, few enough to stand in the code. */
const NAMES = 6;

/** The one identifier, as the release in hand names its gene. */
export const oneAsked = (release: number): ConvertParameters => ({
  ...plainConversion(calledAt(DRAWN.one, release) ?? DRAWN.one.gene),
  fromRelease: release,
  finalDatabase: SYMBOL,
});

const listed = listRows(NAMES).map(([name]) => name);
const named = (release: number) => pairRows(NAMES).flatMap((gene) => calledAt(gene, release) ?? []);
const [old = { gene: "" }] = DRAWN.change.ids;

const get = (operation: string, path: string, values: Record<string, string>): ApiRequest => ({
  operation,
  method: "GET",
  path: `/api/v1/organisms/{organism}/${path}`,
  values: { organism, ...values },
  body: null,
});

export function requestAt(way: Way, release: number): ApiRequest {
  switch (way) {
    case "one":
      return must(conversionCall(organism, oneAsked(release)));
    case "list":
      return listCall(organism, { identifiers: listed, from_release: release, to_database: SYMBOL });
    case "two":
      return joinCall(organism, {
        a: named(release),
        b: named(LAST),
        from_release_a: release,
        from_release_b: LAST,
      });
    case "name":
      return get("genes_named", "genes-named", { name: DRAWN.name.name, release: String(release) });
    case "organism":
      return get("history", "history", {});
    case "change":
      return must(conversionCall(organism, { ...plainConversion(old.gene), fromRelease: FIRST, toRelease: release }));
  }
}

function must(request: ApiRequest | null): ApiRequest {
  if (!request) throw new Error("The example asks nothing.");
  return request;
}

/** What is shown of the answer: the columns of its table, or the fields of its JSON. */
export function showsAt(way: Way, release: number, raw: string): string[] {
  const all = (length: number | undefined, fields: (i: number) => string[]) =>
    Array.from({ length: length ?? 0 }, (_, i) => fields(i)).flat();
  switch (way) {
    case "one":
      return ["query_id", "candidates.0.target", "status", "change", "answer_genes"];
    case "list":
      return ["query", "status", "target"];
    case "two": {
      const { join } = JSON.parse(raw) as { join: { table: { side: string }[] } };
      return all(join.table.filter(({ side }) => side === "a").length, (i) =>
        ["query", "partner"].map((field) => `join.table.${String(i)}.${field}`),
      );
    }
    case "name": {
      const { genes } = JSON.parse(raw) as { genes: { genes: unknown[] }[] };
      return all(genes.length, (i) => [
        `genes.${String(i)}.gene`,
        ...all(genes[i]?.genes.length, (j) => [`genes.${String(i)}.genes.${String(j)}.symbol`]),
      ]);
    }
    case "organism":
      return [`releases.${String(DRAWN.releases.indexOf(release))}`];
    case "change":
      return ["query_id", "status", "change", "answer_genes"];
  }
}

const list = (names: readonly string[]) => pythonLiteral(names);

/** The same with the Python package, on its own graph. */
function packageCode(way: Way, release: number): string {
  const at = String(release);
  const asked = JSON.stringify(calledAt(DRAWN.one, release) ?? DRAWN.one.gene);
  const lines: Record<Way, () => string[]> = {
    one: () => [
      `result = api.convert(${asked}, from_release=${at}, to_database="${SYMBOL}")`,
      "print(result.status, result.targets())",
    ],
    list: () => [
      `genes = ${list(listed)}`,
      `for result in api.convert_many(genes, from_release=${at}, to_database="${SYMBOL}"):`,
      "    print(result.query_id, result.status, result.targets())",
    ],
    two: () => [
      `then = ${list(named(release))}`,
      `today = ${list(named(LAST))}`,
      `joined = api.join(then, today, from_release_a=${at}, from_release_b=${String(LAST)})`,
      "print(joined.methods_sentence())",
      'joined.to_tsv("joined.tsv")',
    ],
    name: () => [
      `for match in api.genes_named("${DRAWN.name.name}"):`,
      `    if ${at} in match.releases:`,
      "        print(match.gene, match.database)",
    ],
    organism: () => {
      const then = String(release === LAST ? FIRST : release);
      const file = `gone_since_${then}.tsv`;
      return [
        `# Every gene ID of release ${then} that ${String(LAST)} no longer lists, and what it is there.`,
        `api.crosswalk(${then}, ${String(LAST)}).to_tsv("${file}")`,
      ];
    },
    change: () => [
      `result = api.convert("${old.gene}", from_release=${String(FIRST)}, to_release=${at})`,
      "print(result.status, result.targets())",
    ],
  };
  return [
    "# pip install idtrack",
    "from idtrack import API",
    "",
    'api = API.fetch("human")  # once; afterwards API.open("human")',
    ...lines[way](),
  ].join("\n");
}

/** A Nextflow pipeline that converts the list: what fetches its process, the pipeline and its start, as one script. */
function pipelineCode(origin: string, release: number): string {
  const [fetched, pipeline] = programCode(origin).pipeline;
  return [
    fetched?.text,
    `mkdir -p lists && printf '%s\\n' ${listed.join(" ")} > lists/genes.txt`,
    "",
    "cat > main.nf <<'END'",
    // The list is read at the release in hand, as in the other languages.
    pipeline?.text.replace(`"${SYMBOL}"`, `"${SYMBOL}" --from-release ${String(release)}`),
    "END",
    "nextflow run main.nf",
  ].join("\n");
}

export type YourLanguage = "curl" | "python" | "r" | "nextflow" | "package";

/** The code of a way's example, in each language it is given in. */
export function yourCode(origin: string, way: Way, release: number): (Omit<CodeText, "key"> & { key: YourLanguage })[] {
  const request = requestAt(way, release);
  const code = way === "list" ? shortListCode(origin, request) : codeOf(origin, request);
  const of = (key: "curl" | "python" | "r", label: string) =>
    code.filter((c) => c.key === key).map((c) => ({ ...c, key, label }));
  return [
    ...of("curl", "HTTP"),
    ...of("python", "Python"),
    ...of("r", "R"),
    ...(way === "list"
      ? [
          {
            key: "nextflow" as const,
            label: "Nextflow",
            language: "bash" as const,
            text: pipelineCode(origin, release),
          },
        ]
      : []),
    { key: "package", label: "Python package", language: "python", text: packageCode(way, release) },
  ];
}
