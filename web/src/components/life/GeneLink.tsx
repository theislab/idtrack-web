// The links over a drawing: a lane's gene ID to its gene, but for the gene of the page, and from what a press opened to
// the page of its name or to the databases of its gene.
import { ID_REACH, type LifePoint } from "../../lib/life/layout";
import type { TextMark } from "../../lib/life/marks";
import { convertHref, plainConversion } from "../../lib/convertParameters";
import { geneHref } from "../../lib/genePage";
import { href } from "../../lib/router";
import { widthOf } from "../figure/rule";
import { Link } from "../ui";

/** Whether a mark that a press opens stands right under a gene ID, in what a finger would reach of the ID. */
const pressedUnder = ({ x, y, text, role }: TextMark, points: readonly LifePoint[]) =>
  points.some(
    ({ area, press }) =>
      press &&
      "width" in area &&
      area.y >= y &&
      area.y < y + ID_REACH &&
      area.x < x + widthOf(text, role) &&
      area.x + area.width > x,
  );

/** Where a mark leads. */
function leadsTo({ page, href: to, text }: TextMark, organism: string): string {
  const id = to ?? text;
  if (page === "name") return href("/names", { organism, name: id });
  return page === "databases" ? `${convertHref(organism, plainConversion(id))}#databases` : geneHref(organism, id);
}

/** A lane's gene ID, a link to its gene, but for the gene of the page: at least 24 px high, and 44 px for a finger but
 *  over what is pressed under it. */
export function GeneLink({
  mark,
  organism,
  gutter,
  points,
}: {
  mark: TextMark;
  organism: string;
  gutter: boolean;
  /** What is pressed in the drawing. */
  points?: readonly LifePoint[];
}) {
  const place = `${gutter ? "" : " life__gene--under"}${points && pressedUnder(mark, points) ? " life__gene--close" : ""}`;
  return (
    <span
      className={`life__gene${mark.page ? "" : " mono"}${mark.role === "asked-id" ? " life__gene--asked" : ""}${place}`}
      style={{ left: mark.x, top: mark.y - 4, ...(mark.opacity === undefined ? {} : { opacity: mark.opacity }) }}
      data-entry={mark.entry?.join(" ")}
    >
      {mark.here ? <strong>{mark.text}</strong> : <Link to={leadsTo(mark, organism)}>{mark.text}</Link>}
    </span>
  );
}
