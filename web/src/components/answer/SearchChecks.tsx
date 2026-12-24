// The links the search weighed beside the path drawn (components/PathChecks.tsx), built when a reader opens them.
import { useId, useMemo } from "react";
import type { ConversionResult, GraphDescription } from "../../api/types";
import { buildModel } from "../../lib/pathModel";
import { assemblyNames } from "../../lib/pathReading";
import { RefusedSteps, SharedIdentifiersConsidered } from "../PathChecks";

export function SearchChecks({ result, description }: { result: ConversionResult; description: GraphDescription }) {
  const id = useId().replace(/:/g, "");
  const model = useMemo(() => buildModel(result), [result]);
  const names = useMemo(() => assemblyNames(description.assemblies), [description]);
  if (!result.path) return null;
  return (
    <>
      <SharedIdentifiersConsidered path={result.path} model={model} id={id} verdict="allowed" />
      <SharedIdentifiersConsidered path={result.path} model={model} id={id} verdict="refused" />
      <RefusedSteps path={result.path} model={model} names={names} id={id} />
    </>
  );
}
