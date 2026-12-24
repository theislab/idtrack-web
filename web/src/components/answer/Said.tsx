// A sentence of the answer (lib/answer/words.ts) as the page draws it: what was typed set apart from the page's words,
// an ID in the monospaced face with a link to its gene's page, a symbol a little stronger; in the page's title (`plain`)
// all of it in the title's face, without a link.
import type { Said as Words } from "../../lib/answer/said";
import { GeneId } from "../Identifier";
import { Line } from "../Line";

export function Said({
  said,
  organism = null,
  plain = false,
}: {
  said: Words;
  organism?: string | null;
  plain?: boolean;
}) {
  return said.map((word, i) => {
    if (typeof word === "string")
      return word ? (
        <span key={i}>
          <Line text={word} />
        </span>
      ) : null;
    if ("asked" in word)
      return (
        <bdi key={i} className="said__asked">
          {word.asked}
        </bdi>
      );
    if ("id" in word)
      return plain ? <span key={i}>{word.id}</span> : <GeneId key={i} id={word.id} organism={organism} />;
    return (
      <span key={i} className="said__symbol">
        {word.symbol}
      </span>
    );
  });
}
