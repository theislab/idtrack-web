// Where each way of working stands for the organism in view.
import { useOrganisms } from "../organisms";
import type { WayPage } from "../pages";
import { wayHref } from "./address";

export function useWays() {
  const { current } = useOrganisms();
  const organism = current?.organism ?? null;
  return { organism, to: (way: WayPage) => wayHref(way, organism) };
}
