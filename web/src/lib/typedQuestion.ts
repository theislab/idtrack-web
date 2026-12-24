// The question of one identifier as it was last typed or asked, kept for the tab's session (lib/drafts.ts): Back to the
// home or to Convert finds the identifier and how it was read, as Back to a list finds the list. The two forms ask one
// question, so what is typed in one stands in the other. Over an answer the form begins with what its address asks, and
// what is typed there and not sent is kept for that address alone.
import { fromReleaseOf, plainConversion, releaseOf, type ConvertParameters } from "./convertParameters";
import { draftOver, isRecord, keepDraftOver, readDraft, writeDraft } from "./drafts";

/** What the form's choices hold, as texts. */
export interface Fields {
  fromRelease: string;
  toRelease: string;
  finalDatabase: string;
  fromDatabase: string;
  inference: boolean;
}

const written = (release: number | string | null) => (release === null ? "" : String(release));

/** The choices of a question, as its form holds them. */
export const fieldsOf = (p: ConvertParameters): Fields => ({
  fromRelease: written(p.fromRelease),
  toRelease: written(p.toRelease),
  finalDatabase: p.finalDatabase ?? "",
  fromDatabase: p.fromDatabase ?? "",
  inference: p.inference,
});

/** The question of an identifier with these choices. */
export const questionOf = (identifier: string, f: Fields): ConvertParameters => ({
  identifier,
  fromRelease: fromReleaseOf(f.fromRelease),
  toRelease: releaseOf(f.toRelease),
  finalDatabase: f.finalDatabase || null,
  fromDatabase: f.fromDatabase || null,
  inference: f.inference,
});

const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const isFieldsDraft = (value: unknown): value is { over: string; fields: Fields } => {
  if (!isRecord(value) || typeof value["over"] !== "string" || !isRecord(value["fields"])) return false;
  const f = value["fields"];
  return (
    ["fromRelease", "toRelease", "finalDatabase", "fromDatabase"].every((k) => typeof f[k] === "string") &&
    typeof f["inference"] === "boolean"
  );
};

/** The form before an answer has a place of its own, so that an edit over an answer leaves it as it was. */
const place = (asked: ConvertParameters) => (asked.identifier ? "over" : "asked");
const IDENTIFIER = "convert.identifier";
const fieldsKey = (asked: ConvertParameters, organism: string) => `convert.fields.${place(asked)}.${organism}`;

/** The form with nothing asked yet. */
const NOTHING = plainConversion("");

/** The identifier typed over the question an address asks (nothing asked, on the home and Convert). */
export const typedIdentifier = (asked = NOTHING): string =>
  draftOver(`${IDENTIFIER}.${place(asked)}`, asked.identifier);

export function keepIdentifier(text: string, asked = NOTHING): void {
  keepDraftOver(`${IDENTIFIER}.${place(asked)}`, asked.identifier, text);
}

/** The choices made over it, which belong to one organism. */
export function typedFields(organism: string, asked = NOTHING): Fields {
  const kept = readDraft(fieldsKey(asked, organism), isFieldsDraft);
  return kept?.over === JSON.stringify(asked) ? kept.fields : fieldsOf(asked);
}

export function keepFields(organism: string, fields: Fields, asked = NOTHING): void {
  const same = alike(fields, fieldsOf(asked));
  writeDraft(fieldsKey(asked, organism), same ? undefined : { over: JSON.stringify(asked), fields });
}

/** A question is asked: it is what the form holds when the reader comes back to it, and nothing is left typed over the
 *  answer it was asked from. */
export function keepAsked(organism: string, question: ConvertParameters, from = NOTHING): void {
  const start = from.identifier ? NOTHING : from;
  keepIdentifier(question.identifier, start);
  keepFields(organism, fieldsOf(question), start);
  if (!from.identifier) return;
  keepIdentifier(from.identifier, from);
  keepFields(organism, fieldsOf(from), from);
}
