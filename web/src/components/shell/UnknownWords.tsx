// What of a page's address the page does not know, and what it takes, in one quiet line over it (lib/addressWords.ts).
import { Fragment } from "react";
import { unknownWords } from "../../lib/addressWords";
import { useLocation } from "../../lib/router";
import { Mono } from "../ui";

function Words({ words, last }: { words: readonly string[]; last: string }) {
  return words.map((word, i) => (
    <Fragment key={word}>
      {i === 0 ? "" : i === words.length - 1 ? ` ${last} ` : ", "}
      <Mono>{word}</Mono>
    </Fragment>
  ));
}

/** `reads`: the words of an address that the page takes. */
export function UnknownWords({ reads }: { reads: readonly string[] }) {
  const unknown = unknownWords(useLocation().search, reads);
  if (!unknown.length) return null;
  return (
    <p className="page address-note" role="status">
      This page does not know <Words words={unknown} last="or" /> in its address.{" "}
      {reads.length ? (
        <>
          It takes <Words words={reads} last="and" />.
        </>
      ) : (
        "It takes none."
      )}
    </p>
  );
}
