// The page of one answer (components/answer/AnswerView.tsx) as a test draws it, and all that it says.
import { render } from "@testing-library/react";
import type { ConversionResult, GraphDescription } from "../src/api/types";
import { AnswerView } from "../src/components/answer/AnswerView";
import { conversionQuery, type ConvertParameters } from "../src/lib/convertParameters";
import { OrganismsProvider } from "../src/lib/organisms";
import { readVocabulary } from "../src/lib/vocabulary";
import { VocabularyContext } from "../src/lib/vocabularyContext";
import { description, vocabularyResponse, type Recorded } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

/** What a recorded request asked, as the page's address holds it. */
function parametersOf(entry: Recorded, result: ConversionResult): ConvertParameters {
  const q = entry.query;
  return {
    identifier: result.query_id,
    fromRelease: (q["from_release"] as number | string | undefined) ?? null,
    toRelease: (q["to_release"] as number | undefined) ?? null,
    finalDatabase: (q["to_database"] as string | undefined) ?? null,
    fromDatabase: (q["from_database"] as string | undefined) ?? null,
    inference: q["inference"] !== "false",
  };
}

/** Draws the page of a recorded request; `result` stands in the place of its answer. */
export function show(
  entry: Recorded,
  {
    graph = description(entry.organism),
    result = JSON.parse(entry.raw) as ConversionResult,
    onAgain = () => undefined,
  }: { graph?: GraphDescription; result?: ConversionResult; onAgain?: () => void } = {},
) {
  const parameters = { ...parametersOf(entry, result), toRelease: result.to_release };
  const query = conversionQuery(parameters);
  if (!query) throw new Error(`${entry.name} asks nothing`);
  const view = render(
    <OrganismsProvider>
      <VocabularyContext.Provider value={vocabulary}>
        <AnswerView
          result={result}
          description={graph}
          parameters={parameters}
          query={query}
          raw={entry.raw}
          apiUrl={`/api/v1/organisms/${entry.organism}/convert?identifier=${encodeURIComponent(result.query_id)}`}
          requestId="0123456789abcdef"
          asked={null}
          onAgain={onAgain}
        />
      </VocabularyContext.Provider>
    </OrganismsProvider>,
  );
  return { result, parameters, container: view.container };
}

const BLOCKS = "h1, h2, h3, h4, p, li, dt, dd, th, td, figcaption, blockquote, button, desc, text";

/** Every line of text the page draws, a block that holds no other at a time, and every name it gives a part; what is
 *  written for a program (an address, a request, the answer as sent) is no sentence. */
export function linesOf(container: HTMLElement): string[] {
  const drawn = [...container.querySelectorAll(BLOCKS)]
    .filter((block) => !block.querySelector(BLOCKS) && !block.closest("pre, code"))
    .map((block) => {
      const own = block.cloneNode(true) as Element;
      for (const code of own.querySelectorAll("pre, code")) code.remove();
      return own.textContent;
    });
  const named = [...container.querySelectorAll("[aria-label]")].map((part) => part.getAttribute("aria-label") ?? "");
  return [...drawn, ...named].map((line) => line.replace(/https?:\/\/\S+/g, "…").trim()).filter(Boolean);
}
