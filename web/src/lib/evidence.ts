// What the notes of an answer share wherever they are shown (an answer's lines, a list's rows): their tone, and the bound
// a server sets on some of them.
//
// A note of tone "warning" changes how far an answer can be trusted; one of tone "fact" says what happened.

/** A note's tone, as IDTrack gives it (`note_tones` of the vocabulary). */
export type EvidenceTone = "warning" | "fact";

/** The notes whose way on, in IDTrack's sentence, is a larger `budget_states`: a reading beside the answer whose search
 *  needs more than the budget (`other_reading_not_followed`, "give from_release and a larger budget_states"). This
 *  server fixes that budget for every request (`search_states` of `/limits`), so a mark of these codes says so beside
 *  IDTrack's sentence, and where IDTrack itself follows the reading (`components/Evidence.tsx`, `BoundHere`). */
export const BOUND_BY_THE_SERVER: ReadonlySet<string> = new Set(["other_reading_not_followed"]);
