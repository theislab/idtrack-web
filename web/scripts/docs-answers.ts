// The recorded answers of the documentation's examples (src/docs/recorded.json): each request and each name a text
// draws, asked of a server that holds the whole graph, and its answer as it came, with what a drawing needs of that
// graph (its digest, its releases and their assemblies), and the date of each example list a text draws, with the releases of its names; the answers of the names it draws converted or joined. A page draws the
// recorded answer, and asks a server only where that holds another graph (components/docs/Example.tsx); e2e/docs.spec.ts
// fails when a server with the same graph answers otherwise. The answers of the API's samples stand beside them, each
// cut to what its text shows.
//
//   npm run docs:answers -- --server http://127.0.0.1:8000     after a text gained an example, or the graph changed
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cutAnswer, type Shown } from "../src/lib/api/cut.ts";
import { sentBody, urlOf } from "../src/lib/api/request.ts";
import { buildDocs, sampleKey } from "./docs/build.ts";
import { namesKey, pairKey, requestKey } from "./docs/parse.ts";
import { sourcesOfRepository } from "./docs.ts";

const target = fileURLToPath(new URL("../src/docs/recorded.json", import.meta.url));
const at = process.argv.indexOf("--server");
const server = at < 0 ? undefined : process.argv[at + 1];
if (server === undefined) throw new Error("name the server: npm run docs:answers -- --server <address>");

const { examples, names, lists, converted, joined, samples } = buildDocs({
  ...(await sourcesOfRepository()),
  answers: null,
});
const answers: Record<string, unknown> = {};
const graphs: Record<string, unknown> = {};
for (const request of examples) {
  const { organism, ...query } = request;
  const search = new URLSearchParams({ ...query, explain: "true" });
  const address = `${server}/api/v1/organisms/${organism}/convert?${search.toString()}`;
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address}: ${response.status} ${await response.text()}`);
  answers[requestKey(request)] = await response.json();
}
const named: Record<string, unknown> = {};
for (const { organism, name } of names) {
  const address = `${server}/api/v1/organisms/${organism}/genes-named?${new URLSearchParams({ name }).toString()}`;
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address}: ${response.status} ${await response.text()}`);
  named[name] = await response.json();
}
/** What the server answers to a body sent to an endpoint of an organism. */
async function sent(organism: string, endpoint: string, body: object, what: string): Promise<unknown> {
  const address = `${server ?? ""}/api/v1/organisms/${organism}/${endpoint}`;
  const response = await fetch(address, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`${address}, ${what}: ${response.status} ${await response.text()}`);
  return response.json();
}
const dates: Record<string, unknown> = {};
for (const { organism, key, identifiers } of lists)
  dates[key] = await sent(organism, "dating", { identifiers, each_identifier: true }, key);
const answered: Record<string, unknown> = {};
for (const list of converted) {
  const { organism, identifiers, from_release } = list;
  const key = namesKey(list);
  const { results } = (await sent(organism, "convert/batch", { identifiers, from_release }, key)) as {
    results: unknown[];
  };
  answered[key] = { dating: await sent(organism, "dating", { identifiers, each_identifier: true }, key), results };
}
const pairs: Record<string, unknown> = {};
for (const [a, b] of joined) {
  const key = pairKey(a, b);
  const asked = { a: a.identifiers, from_release_a: a.from_release, b: b.identifiers, from_release_b: b.from_release };
  const answer = (await sent(a.organism, "join", { ...asked, each_identifier: true }, key)) as {
    join: { table: unknown; summary: unknown };
    each_identifier: unknown;
  };
  const { table, summary } = answer.join;
  pairs[key] = { join: { table, summary }, each_identifier: answer.each_identifier };
}
for (const organism of new Set(
  [...examples, ...names, ...lists, ...converted, ...joined.flat()].map((e) => e.organism),
)) {
  const response = await fetch(`${server}/api/v1/organisms/${organism}`);
  if (!response.ok) throw new Error(`${organism}: ${response.status} ${await response.text()}`);
  const graph = (await response.json()) as Record<string, unknown>;
  const { content_digest, releases, snapshot_release, serving_assembly, assemblies } = graph;
  graphs[organism] = { organism, content_digest, releases, snapshot_release, serving_assembly, assemblies };
}
// The samples of the API's page, whatever they are answered with: one shows an error.
const shown: Record<string, Shown> = {};
for (const { request, shows } of samples) {
  const body = sentBody(request);
  const response = await fetch(urlOf(server, request), {
    method: request.method,
    ...(body ? { body: body.text, headers: { "Content-Type": body.type } } : {}),
  });
  const answer = { type: response.headers.get("content-type") ?? "", text: await response.text() };
  shown[sampleKey(request, shows)] = cutAnswer(answer, shows);
}
const sorted = Object.fromEntries(Object.entries(answers).sort(([a], [b]) => (a < b ? -1 : 1)));
await writeFile(
  target,
  `${JSON.stringify({ graphs, answers: sorted, names: named, dates, converted: answered, joined: pairs, shown })}\n`,
);
console.log(
  `wrote src/docs/recorded.json: ${[...Object.keys(sorted), ...Object.keys(named), ...Object.keys(dates), ...Object.keys(answered), ...Object.keys(pairs), ...Object.keys(shown)].join("; ")}`,
);
