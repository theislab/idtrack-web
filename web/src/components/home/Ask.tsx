// The question the home takes: an identifier, the release it was written at where the reader knows it, and Convert,
// which opens its answer. Its parts are those of every form (web/DESIGN.md, "One of each control"). It is a form of its
// own address (`/convert?id=`), so the page's frame asks it before any code has run (what was typed there is typed again
// when the page is drawn over it: main.tsx); the release is chosen once the graph's releases are known. The other fields
// of a conversion are at their defaults here; they stand on the Convert page, over the answer.
import { useEffect, useEffectEvent, useState } from "react";
import type { GraphDescription } from "../../api/types";
import { BY_ITS_DATE } from "../../lib/list/setting";
import { convertHref, plainConversion } from "../../lib/convertParameters";
import { href, navigate } from "../../lib/router";
import {
  fieldsOf,
  keepAsked,
  keepFields,
  keepIdentifier,
  questionOf,
  typedFields,
  typedIdentifier,
} from "../../lib/typedQuestion";
import { readWritten } from "../../lib/writtenAt";
import { AskForm } from "../form/AskForm";
import { Sentence } from "../form/ReadingRow";
import { WrittenAt, WrittenAtWaiting } from "../form/ReleasePicker";
import { useGraphReleases } from "../form/useGraphReleases";

export function Ask({
  current,
  placeholder,
  onWritten,
}: {
  /** The graph asked (null while the organisms are read). */
  current: GraphDescription | null;
  /** An identifier of the graph, as the field's example. */
  placeholder: string | undefined;
  /** The release the identifier is said to be written at (the last of a range; null where none is said). */
  onWritten: (release: number | null) => void;
}) {
  const [identifier, setIdentifier] = useState(() => typedIdentifier());
  const [chosen, setChosen] = useState<string | null>(null);
  const organism = current?.organism ?? null;
  // Until a release is chosen here, the one of the question asked last in this organism.
  const written = chosen ?? (organism === null ? "" : typedFields(organism).fromRelease);
  return (
    <AskForm
      name="Convert an identifier"
      label="Identifier"
      takes="name, Ensembl, UniProt, RefSeq, NCBI"
      className="hero__ask"
      action="/convert"
      field="id"
      value={identifier}
      onValue={(text) => {
        setIdentifier(text);
        keepIdentifier(text);
      }}
      placeholder={placeholder}
      empty="Enter an identifier to convert."
      verb="Convert"
      organism={organism}
      list={{ ...BY_ITS_DATE, written: written || BY_ITS_DATE.written }}
      onAsk={(asked) => {
        const question = organism === null ? null : questionOf(asked, readAt(written));
        if (organism !== null && question) keepAsked(organism, question);
        navigate(organism !== null && question ? convertHref(organism, question) : href("/convert", { id: asked }), {
          transition: true,
        });
      }}
    >
      <Sentence label="How it is read">
        {current ? (
          <Written
            key={current.organism}
            description={current}
            value={written}
            onChange={(value, release) => {
              setChosen(value);
              keepFields(current.organism, readAt(value));
              onWritten(release);
            }}
          />
        ) : (
          <WrittenAtWaiting />
        )}
      </Sentence>
    </AskForm>
  );
}

/** How the home reads an identifier: at the release chosen, everything else at its default. */
const readAt = (written: string) => ({ ...fieldsOf(plainConversion("")), fromRelease: written });

/** "Written at" of the graph in view, with the release its choice names. */
function Written({
  description,
  value,
  onChange,
}: {
  description: GraphDescription;
  value: string;
  onChange: (value: string, release: number | null) => void;
}) {
  const graph = useGraphReleases(description);
  const choose = (chosen: string) => {
    const read = readWritten(chosen, graph);
    if (read.kind === "release") onChange(chosen, read.release);
    else if (read.kind === "range")
      onChange(chosen, graph.releases.filter((r) => r >= read.first && r <= read.last).at(-1) ?? null);
    else onChange(chosen, null);
  };
  // A release kept from the question asked last is held in the picture as one chosen now.
  const begun = useEffectEvent(() => {
    if (value !== "") choose(value);
  });
  useEffect(() => {
    begun();
  }, []);
  return <WrittenAt graph={graph} value={value} onChange={choose} />;
}
