// The key of a way of working, at the head of its section's pages (components/shell/Ways.tsx) and in what the masthead
// opens (WaysPanel.tsx).
import { useId } from "react";
import type { WayPage } from "../../lib/pages";
import { Link } from "../ui";
import { WayDrawing } from "./WayDrawing";

/** One key: a link, named by the way's name (and what it takes along) and described by its line. */
export function WayKey({
  way,
  to,
  line,
  current,
  hand,
}: {
  way: WayPage;
  to: string;
  /** What it does; without it the key is folded to its name. */
  line?: string;
  current: boolean;
  /** What it takes along. */
  hand?: string | undefined;
}) {
  const lineId = useId();
  return (
    <Link to={to} className="way-key" current={current} describedBy={line === undefined ? undefined : lineId}>
      <span className="way-key__name">{way.name}</span>
      {hand === undefined ? null : (
        <>
          {" "}
          <span className="way-key__hand">
            with <bdi>{hand}</bdi>
          </span>
        </>
      )}
      {line === undefined ? null : (
        <>
          <span className="way-key__line" id={lineId} aria-hidden="true">
            {line}
          </span>
          <span className="way-key__drawing">
            <WayDrawing way={way.way.drawing} />
          </span>
        </>
      )}
    </Link>
  );
}
