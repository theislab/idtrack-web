// The whole of a gene's plate laid out for a width (DESIGN.md, "A gene's page"): its places on the rule, the gene's line
// and those joined to it, and the rows of its other names. Pure: the page, its Key and its picture read one layout.
import { ruleSpan } from "../../components/figure/gutter";
import { releaseScale, type ReleaseScale } from "../../components/figure/releases";
import type { Band } from "../assemblyBands";
import { layoutLife, type LifeLayout } from "../life/layout";
import type { Opened } from "../life/open";
import { withOpened } from "../life/opened";
import type { LifeMark } from "../life/marks";
import { geneGroups, type GeneModel, type GroupKey } from "./model";
import { placeMarks } from "./places";
import { layoutGroup, type GroupLayout } from "./rows";

export interface GeneLayout {
  width: number;
  gutter: number;
  scale: ReleaseScale;
  head: LifeLayout;
  groups: GroupLayout[];
}

export interface GeneOptions {
  width: number;
  releases: readonly number[];
  bands: readonly Band[];
  /** The groups a reader opened. */
  open: ReadonlySet<GroupKey>;
  /** What a reader opened of the drawing over them (none: its drawing lays that out itself). */
  opened?: Opened | null;
}

export function layoutGene(model: GeneModel, { width, releases, bands, open, opened = null }: GeneOptions): GeneLayout {
  const { gutter, x0, x1 } = ruleSpan(width, releases.length);
  const scale = releaseScale(releases, x0, x1);
  const subject = { lane: model.lane, version: model.version };
  const head = withOpened(layoutLife(model.life, { width, releases, bands, subject }), opened, { releases, bands });
  const groups = geneGroups(model.drawn, head.hidden).map((group) =>
    layoutGroup(group, open.has(group.key), { scale, gutter, bands }),
  );
  return { width, gutter, scale, head, groups };
}

/** The gene's places, for the rule to carry (`PLACES_HEIGHT` high). */
export const placesOnRule = (model: GeneModel, scale: ReleaseScale, gutter: number): LifeMark[] =>
  placeMarks(model.places, scale, gutter);
