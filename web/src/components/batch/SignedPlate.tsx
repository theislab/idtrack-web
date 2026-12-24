// The plate of a converted list with its signature line (DESIGN.md, "The figure grammar", the plate): its Key, its picture
// to take away, and what is drawn. The line stands at its head at every height, because a filter changes how many rows
// are under it.
import { useMemo, type ReactNode } from "react";
import type { GraphDescription } from "../../api/types";
import { stretchesIn } from "../../lib/list/outcome";
import { anyFound, datedOf, plateClaim, sinceOf } from "../../lib/list/plate";
import { useOrganisms } from "../../lib/organisms";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { Plate } from "../figure/Plate";
import { legendOf } from "../life/legendOf";
import { PictureMenu } from "../life/PictureMenu";
import { listKeyOf } from "./listKey";
import { pictureOfList, type ListDrawn } from "./pictureOfList";

export function SignedPlate({
  drawn,
  outlined,
  title,
  order,
  description,
  children,
}: {
  drawn: Omit<ListDrawn, "ways" | "others">;
  /** The outline of its names stands over the rows now, in place of the line of their sum. */
  outlined: boolean;
  /** The page's title, which is the picture's. */
  title: string;
  /** What is sought among the rows, and their order. */
  order: ReactNode;
  description: GraphDescription;
  children: ReactNode;
}) {
  const { version } = useOrganisms();
  const { dates } = useReleaseDates();
  const { run, rows, noun, band, fits, to } = drawn;
  const now = to === description.releases.at(-1) ? "today" : `at ${String(to)}`;
  const { chosen } = run;
  const [ways, others] = useMemo(() => {
    const all = rows.map(({ name, row }) => ({ row, ...stretchesIn(name.found, row, chosen) }));
    return [all.some(({ row, own }) => sinceOf(own, row, to)) ? now : null, all.some((one) => one.others.length > 0)];
  }, [rows, chosen, to, now]);
  // While the list is answered the line keeps the room of its longer claim and of its picture's button, so that nothing
  // under it moves on a phone when the first answers come.
  const waits = run.state === "running";
  const claim = plateClaim(noun, waits ? now : ways, others);
  const names = useMemo(() => rows.map(({ name }) => name), [rows]);
  const found = useMemo(() => anyFound(names), [names]);
  const key = listKeyOf(
    {
      noun,
      lanes: found,
      others,
      ways,
      band: band !== null,
      fits: fits !== null,
      outline: outlined && found,
      sum: !outlined && datedOf(names) > 1,
    },
    description,
  );
  const picture = useMemo(
    () =>
      pictureOfList({ ...drawn, ways, others }, { description, dates, title, version, site: window.location.origin }),
    [drawn, ways, others, description, dates, title, version],
  );
  const tools = (
    <>
      {(run.at ?? waits) ? (
        <span className="list-plate__picture" data-waits={!run.at || undefined}>
          <PictureMenu source={picture} />
        </span>
      ) : null}
      {order}
    </>
  );
  return (
    <Plate headed claim={claim} legend={legendOf(key)} tools={tools}>
      {children}
    </Plate>
  );
}
