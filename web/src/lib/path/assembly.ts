// A step across an assembly change, defined once for every page: the answer's model, its reading and anatomy, and
// the table of a list all ask this one predicate, so a step shown as a handoff is counted as one wherever
// it is counted. It imports nothing but the api's types, so that every model can use it.
import type { PathStep } from "../../api/types";

/** A step of Ensembl's history (a mapping between two genes, or of a gene to itself) whose two ends lie on different
 *  genome assemblies: the assembly of its old end is not that of its new end. */
export function crossesAssembly(step: PathStep): step is PathStep & { old_assembly: number; assembly: number } {
  return (
    (step.kind === "history" || step.kind === "self_loop") &&
    step.old_assembly !== null &&
    step.assembly !== null &&
    step.old_assembly !== step.assembly
  );
}
