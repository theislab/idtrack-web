// The steps by which a drawing was opened (DESIGN.md, "The opened drawing"), and how the page's address writes them: one
// parameter, a step after the other in the order of the presses. A step names what was pressed and nothing of what it
// gave, so that a link opens the same marks on any graph.
import type { Side } from "./model";

/** A step: the split of a gene in Ensembl's record or the merge into it (`release`: the first after it), the genes of a name, the IDs of a
 *  gene in other databases, or a part of the drawing set apart from the rest: the path through a gene, the genes of a
 *  name. */
export type Step =
  | { kind: Side; gene: string; release: number }
  | { kind: "name"; name: string }
  | { kind: "ids"; gene: string }
  | { kind: "path"; gene: string }
  | { kind: "named"; name: string };

/** Whether a step is an event of a gene. */
export const isEvent = (step: Step): step is Extract<Step, { kind: Side }> =>
  step.kind === "split" || step.kind === "merge";

/** The parameter of the address that holds the steps of a page's drawing. */
export const OPEN = "open";

/** The most steps a drawing holds. */
export const STEPS_MOST = 24;

const PREFIX = { name: "named.", ids: "ids.", path: "only.", named: "only-named." } as const;
/** What stands between two steps: a sign that no address escapes, escaped itself where a name holds it. */
const BETWEEN = "*";

/** A step as the address writes it: "split.76.ENSG00000185990", "named.F8A1". Two steps are one where these are. */
export function stepText(step: Step): string {
  switch (step.kind) {
    case "split":
    case "merge":
      return `${step.kind}.${String(step.release)}.${step.gene}`;
    case "ids":
    case "path":
      return PREFIX[step.kind] + step.gene;
    default:
      return PREFIX[step.kind] + step.name;
  }
}

const readStep = (text: string): Step[] => {
  const [, side, release, gene] = /^(split|merge)\.(\d+)\.(.+)$/.exec(text) ?? [];
  if (gene && (side === "split" || side === "merge")) return [{ kind: side, release: Number(release), gene }];
  for (const kind of ["name", "ids", "path", "named"] as const) {
    const rest = text.startsWith(PREFIX[kind]) ? text.slice(PREFIX[kind].length) : "";
    if (rest) return [kind === "name" || kind === "named" ? { kind, name: rest } : { kind, gene: rest }];
  }
  return [];
};

export const writeSteps = (steps: readonly Step[]): string =>
  steps.map((step) => stepText(step).replaceAll("%", "%25").replaceAll(BETWEEN, "%2A")).join(BETWEEN);

/** The steps an address holds; what is no step is passed over. */
export const readSteps = (text: string | null): Step[] =>
  (text ?? "")
    .split(BETWEEN)
    .flatMap((part) => readStep(part.replaceAll("%2A", BETWEEN).replaceAll("%25", "%")))
    .slice(0, STEPS_MOST);

/** An answer's address with the steps that its drawing was opened by. */
export const withSteps = (address: string, steps: string | null): string =>
  steps
    ? `${address}${address.includes("?") ? "&" : "?"}${new URLSearchParams({ [OPEN]: steps }).toString()}`
    : address;

export const sameStep = (a: Step, b: Step): boolean => stepText(a) === stepText(b);
