// The room of a drawing in the page the server sends, where no width is known: its height on a wide window and on a phone
// (styles/docs.css shows one), so that the text under it does not move when it is drawn.
import { useSyncExternalStore, type ReactNode } from "react";

export interface Heights {
  wide: number;
  phone: number;
}

export function Room({ heights }: { heights: Heights }) {
  return (["wide", "phone"] as const).map((at) => (
    <svg
      key={at}
      className={`docs-example__room docs-example__room--${at}`}
      width="1"
      height={heights[at]}
      aria-hidden="true"
      focusable="false"
    />
  ));
}

const never = () => () => undefined;

/** A drawing that is laid out where it is shown, and its room until then. */
export function Laid({ heights, children }: { heights: Heights; children: ReactNode }) {
  const shown = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return shown ? children : <Room heights={heights} />;
}
