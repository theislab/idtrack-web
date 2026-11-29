// The case an act of Method's play is drawn on where the showcase of the graph in view holds no answer that passes
// every stage (lib/method/play.ts): the act's own case, the showcase's answer its stated rule chooses (`showcaseCase`,
// lib/method/cases.ts), else the stage's documented case, converted (with the path, as the Convert page asks it) and
// shown only where this server holds the graph it was checked on (its content digest). Nothing is asked while the play
// has its answer (`wanted` false).
import { api } from "../../api/client";
import type { ConversionResult, ShowcaseResponse } from "../../api/types";
import { apiQuery, caseQueryOf } from "../home/links";
import type { CaseQuery } from "../home/cases";
import { useRequest } from "../useRequest";
import { useVocabulary } from "../vocabularyContext";
import { showcaseCase, stageCase, type Stage } from "./cases";

export interface ActCase {
  query: CaseQuery | null;
  result: ConversionResult | null;
  /** Where the case comes from: the showcase of the graph in view, or the stage's documented case. */
  from: "showcase" | "documented" | null;
  failed: { message: string; retry: () => void } | null;
  /** Neither the showcase nor a documented case of a graph held here gives the act a case. */
  none: boolean;
}

const NONE: ActCase = { query: null, result: null, from: null, failed: null, none: false };

export function useActCase(
  stage: Stage,
  organism: string | null,
  showcase: ShowcaseResponse | null,
  digests: ReadonlyMap<string, string | null>,
  wanted: boolean,
): ActCase {
  const vocabulary = useVocabulary();
  const ready = wanted && organism !== null && showcase !== null && vocabulary.state !== "loading";
  const found = ready ? showcaseCase(stage, showcase, vocabulary) : null;
  const documented = ready && !found ? stageCase(stage, digests) : null;
  const key = documented ? `method|${JSON.stringify(documented.query)}` : null;
  const answer = useRequest(key, (signal, fresh) => {
    // The key is null, and nothing is asked, without a documented case.
    if (!documented) throw new Error("No documented case of this stage on this server.");
    return api.convert(documented.query.organism, apiQuery(documented.query), { signal, fresh });
  });
  if (!ready) return NONE;
  if (found && organism) {
    return {
      query: caseQueryOf(organism, found.query),
      result: found.result,
      from: "showcase",
      failed: null,
      none: false,
    };
  }
  if (!documented) return { ...NONE, none: true };
  if (answer.state === "failed")
    return {
      query: documented.query,
      result: null,
      from: "documented",
      failed: { message: answer.error.message, retry: answer.retry },
      none: false,
    };
  return {
    query: documented.query,
    result: answer.state === "done" ? answer.answer.data : null,
    from: "documented",
    failed: null,
    none: false,
  };
}
