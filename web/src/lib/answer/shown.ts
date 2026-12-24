// What the pages call an answer's codes that they show in words of their own (./words.ts says them with the answer's
// numbers: "Tie of 3 genes"). *Every code* gives them under the code, and *Reading an answer* the code beside them.

/** The words for each code of a family of the vocabulary, the page's own first where it has several for one code. */
export const SHOWN: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  statuses: {
    // "Not settled", or the genes themselves: "HBD or HBB".
    converted: ["Converted", "Not settled", "Converted, certainty unknown"],
    tie: ["Tie", "One gene, several IDs"],
    no_target: ["Found, no ID"],
    unresolved: ["No gene"],
    not_found: ["Not found", "Not read as typed"],
    unknown_version: ["Unknown version"],
    error: ["Not converted"],
  },
  routes: {
    same_id: ["Same gene ID"],
    gene_record: ["Recorded link"],
    transcript_record: ["By its transcripts"],
    inferred: ["Inferred link"],
  },
};
