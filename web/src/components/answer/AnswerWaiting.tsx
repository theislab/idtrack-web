// An answer on its way: what was asked stands where its sentence will, and under it the rule of the drawing in its place,
// with the releases the question names. After a moment one line says that it is converted, after a longer one with a way
// to stop it. Drawn also by the build, before the organism is known (src/prerender.tsx):
// its style is the entry's.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../api/client";
import type { GraphDescription } from "../../api/types";
import type { ConvertParameters } from "../../lib/convertParameters";
import { postsAsked } from "../../lib/life/layout";
import { loadStore, useLoad } from "../../lib/loadStore";
import { AnswerView } from "../../lib/answerPart";
import { NO_ANSWER_YET, NOT_WHOLE_YET } from "../../lib/recovery";
import { useQuiet } from "../../lib/waits";
import { PlateWaiting } from "../figure/PlateWaiting";
import { Button } from "../ui";
import { answerColumn } from "./column";

/** How long a conversion is on its way before the page says so, and before it says that this is longer than usual: most
 *  take some milliseconds, a name that hundreds of genes carry some seconds. */
const SAID_MS = 600;
const LONG_MS = 2000;

/** An Ensembl ID of a gene, a transcript or a protein: it is of one gene, where a name can be of many. */
const ENSEMBL_ID = /^ENS[A-Z]*[GTP]\d{11}(\.\d+)?$/;

function WaitingLine({ identifier, onCancel }: { identifier: string; onCancel: () => void }) {
  const [since] = useState(() => Date.now());
  const [waited, setWaited] = useState<"no" | "said" | "long">("no");
  const quiet = useQuiet(since);
  const { latest } = useLoad();
  useEffect(() => {
    const said = window.setTimeout(() => {
      setWaited("said");
    }, SAID_MS);
    const long = window.setTimeout(() => {
      setWaited("long");
      loadStore.readFailed();
    }, LONG_MS);
    return () => {
      window.clearTimeout(said);
      window.clearTimeout(long);
    };
  }, []);
  // The server is known to be at work only by what it has said since the question was asked, and that may be for another
  // visitor; that the page's own code is missing is known for certain, so it is said first.
  const searching = latest !== null && latest.receivedAt >= since && latest.status.requests.searches_running > 0;
  const many = searching && !ENSEMBL_ID.test(identifier);
  return (
    <>
      {waited === "no" ? null : (
        <p role="status">
          {waited === "said"
            ? "Converting…"
            : quiet && !AnswerView.ready()
              ? NOT_WHOLE_YET
              : many
                ? "This takes longer than usual: many genes may carry this name."
                : quiet && !searching
                  ? NO_ANSWER_YET
                  : "This takes longer than usual."}
        </p>
      )}
      {waited === "long" ? <Button onClick={onCancel}>Cancel</Button> : null}
    </>
  );
}

export function AnswerWaiting({
  description,
  parameters,
  asked,
  onCancel,
}: {
  /** The organism's data (null: not known yet, as in the build's frame). */
  description: GraphDescription | null;
  /** What was asked. */
  parameters: ConvertParameters;
  /** How it was asked, over the sentence (AskedLine.tsx); none while the form stands open. */
  asked: ReactNode;
  /** Stop the conversion; none while nothing can be stopped. */
  onCancel?: (() => void) | undefined;
}) {
  const organism = description?.organism ?? null;
  const { identifier, fromRelease, toRelease } = parameters;
  // The releases the question names, where the data holds them (the api answers for the others).
  const posts = useMemo(() => {
    const held = (release: number | string | null) =>
      typeof release === "number" && description?.releases.includes(release) ? release : null;
    const asked = held(toRelease);
    return asked === null ? undefined : postsAsked(held(fromRelease), asked);
  }, [description, fromRelease, toRelease]);
  // The organism's databases are held for the session: the answer's sections that name them do not wait for them.
  useEffect(() => {
    if (organism) api.databases(organism).catch(() => undefined);
  }, [organism]);
  return (
    <div className="answer answer--waiting">
      <div className="answer__head">
        {asked}
        <h1 className="answer__said">
          <bdi>{identifier}</bdi>
          <span className="visually-hidden">: converting</span>
        </h1>
        <div className="answer__waiting">
          {onCancel ? <WaitingLine identifier={identifier} onCancel={onCancel} /> : null}
        </div>
      </div>
      <PlateWaiting graph={description} posts={posts} right={answerColumn} opens>
        <div className="life-frame life-frame--waiting" />
      </PlateWaiting>
    </div>
  );
}
