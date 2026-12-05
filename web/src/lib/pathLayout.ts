// The path's description in one sentence, for a screen reader while a drawing of it is shown (the drawings themselves
// are the path engine's, components/path/).
import { eventCount, eventsPhrase } from "./answerWords";
import { journeyStepsText } from "./path/steps";
import type { PathModel } from "./pathModel";
import { rangeText } from "./values";
import type { Vocabulary } from "./vocabulary";

/** The drawing in one sentence, for a screen reader while the drawing is shown (its accessible description): the
 *  identifier, its releases, the journey's steps counted as every page counts them, the events of Ensembl's history and
 *  the links through a shared identifier on the best answer's path, and the answer. */
export function pathSummary(model: PathModel, vocabulary: Vocabulary): string {
  const r = model.result;
  const best = model.candidates.filter((c) => c.best);
  let shared = 0;
  for (const index of new Set(best.flatMap((c) => c.steps))) {
    if (model.steps[index]?.kind === "shared_out") shared++;
  }
  // Ensembl's events counted in the verdict's words (lib/answerWords.ts, `eventCount`).
  const events = eventCount(model, vocabulary);
  const along = [
    events ? eventsPhrase(events) : "",
    shared ? `${String(shared)} ${shared === 1 ? "link" : "links"} through a shared identifier` : "",
  ].filter(Boolean);
  const from = r.read_at === null ? "" : ` from release ${rangeText(r.read_at)}`;
  const answers = best.map((c) => c.api.target);
  const to = answers.length
    ? `, to ${answers.length === 1 ? answers[0] : `${answers.length} best answers, ${answers.slice(0, 3).join(", ")}${answers.length > 3 ? " and more" : ""}`}`
    : ", to no answer";
  return `The path of ${r.query_id}${from} to release ${r.to_release}: ${journeyStepsText(r)}${along.length ? `, with ${along.join(" and ")}` : ""}${to}.`;
}
