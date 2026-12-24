// How an answer was asked, in one line over it, in the words of the form's own row: the form is folded into it, and
// Edit unfolds it in its place.
import type { ConvertParameters } from "../../lib/convertParameters";
import { databaseLabel } from "../../lib/databases";
import { moreWords } from "../../lib/settingWords";
import { releaseWords, writtenWords, type GraphReleases } from "../../lib/writtenAt";
import { Button } from "../ui";

const withDate = ({ words, date }: { words: string; date?: string | undefined }) =>
  date ? `${words} (${date})` : words;

export function AskedLine({
  parameters,
  graph,
  onEdit,
}: {
  parameters: ConvertParameters;
  graph: GraphReleases;
  onEdit: () => void;
}) {
  const written = writtenWords(String(parameters.fromRelease ?? ""), graph);
  const to = releaseWords(String(parameters.toRelease ?? graph.last), graph);
  const parts = [
    parameters.fromRelease === null ? "Written at: not known" : `Written at ${withDate(written)}`,
    `converted to ${withDate(to)} as ${databaseLabel(parameters.finalDatabase ?? "ensembl_gene")}`,
    ...moreWords(parameters.fromDatabase, parameters.inference),
  ];
  return (
    <div className="asked">
      <p>
        {parts.map((part, i) => (
          <span key={part} className="asked__part">
            {i ? " · " : ""}
            {part}
          </span>
        ))}
      </p>
      <Button onClick={onEdit}>
        Edit<span className="visually-hidden"> the conversion</span>
      </Button>
    </div>
  );
}
