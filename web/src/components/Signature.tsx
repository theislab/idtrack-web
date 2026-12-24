// The line that signs an answer (one conversion, a list, a join, the names of a gene, a gene's page): the version of
// IDTrack, the organism and its releases, the data's digest and the day, so that a screenshot or a print says what it
// is of. Beside it stands Cite, which opens the sentence for a methods section and the reference under the line
// (components/Cite.tsx), or leads to them where the page has them in a section of its own (an answer). On paper the page's address
// stands over it (components/shell/PrintHead.tsx).
import { useId, useState, type ReactNode } from "react";
import type { GraphDescription } from "../api/types";
import { citedRecord, dataWords, type CitedPage } from "../lib/citation";
import { dayWords } from "../lib/site/dates";
import { shortDigest } from "../lib/convertParameters";
import { organismName } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { usePrinting } from "../lib/printing";
import { Cite } from "./Cite";
import { Mono } from "./ui";
import { FoldChevron, Unfold } from "./v2/fold";

/** The line of a page of IDTrack's records (the names of a gene, the genes of a name, a gene's history), read today. */
export function RecordSignature({ description, page }: { description: GraphDescription; page: CitedPage }) {
  const { version } = useOrganisms();
  const [day] = useState(() => new Date());
  return (
    <Signature
      description={description}
      day={day}
      cite={{
        sentence: version
          ? citedRecord({ page, description, version, address: window.location.href.replace(/#.*$/, ""), day })
          : null,
      }}
    />
  );
}

export function Signature({
  description,
  day,
  cite,
}: {
  description: GraphDescription;
  /** When the page received the answer. */
  day: Date;
  /** What Cite opens under the line (`printed`: and what a sheet of paper always carries), or the place of the page it
   *  leads to. */
  cite: { sentence: string | null; note?: ReactNode; printed?: boolean } | `#${string}`;
}) {
  const { version } = useOrganisms();
  const [opened, setOpen] = useState(false);
  const printing = usePrinting();
  const open = opened || (printing && typeof cite !== "string" && cite.printed === true);
  const id = useId();
  const digest = shortDigest(description);
  return (
    <div className="signature">
      <p className="signature__line">
        <span>
          IDTrack{version ? " " : null}
          {version ? <Mono>{version.idtrack_version}</Mono> : null}
          <Parted />
          {dataWords(description)}
          {digest ? (
            <>
              <Parted />
              graph <Mono>{digest}</Mono>
            </>
          ) : null}
          <Parted />
          <time dateTime={day.toISOString()}>{dayWords(day)}</time>
        </span>
        {typeof cite === "string" ? (
          <a href={cite} className="signature__cite">
            Cite
          </a>
        ) : (
          <button
            type="button"
            className="fold__toggle signature__cite"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={() => {
              setOpen(!opened);
            }}
          >
            <FoldChevron />
            Cite
          </button>
        )}
      </p>
      {typeof cite === "string" ? null : (
        <Unfold open={open}>
          <div className="signature__body" id={id} role="region" aria-label="How to cite this">
            <Cite sentence={cite.sentence} organism={organismName(description.organism)} note={cite.note} />
          </div>
        </Unfold>
      )}
    </div>
  );
}

/** The mark between two things the line says, which never begins a line. */
function Parted() {
  return <span aria-hidden="true">&nbsp;· </span>;
}
