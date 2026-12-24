import { exampleOrganism } from "../examples";
import { hasOwnAddress, type WayPage } from "../pages";
import { href } from "../router";

/** Where a way of working stands for an organism (null: before one is known). */
export const wayHref = (way: WayPage, organism: string | null): string =>
  hasOwnAddress(way)
    ? href(way.path, organism === null ? {} : { organism })
    : way.path.replace(":organism", encodeURIComponent(organism ?? exampleOrganism([])));
