// The families that name a path's relatives (lib/pathRelatives.ts), asked of the api by one of their ids
// (`GET /organisms/{organism}/lineages?id=`): the family of the first event's earlier id, then, where an event of the
// path lies in another family (beyond a bridge), that family too, one request at a time and at most FAMILIES_ASKED in
// all. The answers are held for the page session by the api client, so a drawing seen again asks nothing. Until they
// come, and where a request fails, the drawing keeps its counted stubs and says nothing it does not know.
import { useEffect, useMemo, useState } from "react";
import { api, isAbort } from "../api/client";
import type { LineagesResponse } from "../api/types";
import { familyIds, relativesOf, type EventRelatives } from "./pathRelatives";
import type { PathModel } from "./pathModel";

/** The most families asked for one answer (a path through more families keeps the stubs of the others' events). */
const FAMILIES_ASKED = 4;

export type RelativesState =
  | { state: "none" }
  | { state: "loading" }
  | { state: "done"; relatives: Map<number, EventRelatives> }
  | { state: "failed" };

export function useRelatives(organism: string, model: PathModel): RelativesState {
  const wanted = useMemo(() => familyIds(model), [model]);
  const key = `${organism}|${wanted.join(",")}`;
  const [held, setHeld] = useState<{ key: string; state: RelativesState }>({ key: "", state: { state: "none" } });
  useEffect(() => {
    if (!wanted.length) return;
    const controller = new AbortController();
    const families: LineagesResponse[] = [];
    void (async () => {
      for (const id of wanted) {
        if (families.some((f) => f.ids.includes(id))) continue;
        if (families.length >= FAMILIES_ASKED) break;
        const answer = await api.lineageOf(organism, id, { signal: controller.signal });
        families.push(answer.data);
      }
      setHeld({ key, state: { state: "done", relatives: relativesOf(model, families) } });
    })().catch((error: unknown) => {
      if (isAbort(error)) return;
      setHeld({ key, state: { state: "failed" } });
    });
    return () => {
      controller.abort();
    };
  }, [key, wanted, organism, model]);
  if (!wanted.length) return { state: "none" };
  return held.key === key ? held.state : { state: "loading" };
}
