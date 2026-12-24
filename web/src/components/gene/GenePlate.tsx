// A gene's page as one plate (DESIGN.md, "A gene's page"): under one release rule, which carries the gene's place on
// each assembly, its symbols as large words, its versions, the gene IDs Ensembl's events join to it, and every other
// name and ID over the releases at which a database gives it. The same as tables takes the drawing's place at a press;
// for a reader who does not see the drawing that press stands first.
import { useMemo, useState } from "react";
import type { GeneLife, GraphDescription } from "../../api/types";
import { assemblyBands } from "../../lib/assemblyBands";
import { databaseLabel } from "../../lib/databases";
import { geneHref } from "../../lib/genePage";
import { geneKeyOf } from "../../lib/gene/key";
import { layoutGene, placesOnRule } from "../../lib/gene/layout";
import type { GeneModel, GroupKey } from "../../lib/gene/model";
import { PLACES_HEIGHT } from "../../lib/gene/places";
import { geneTables } from "../../lib/gene/tables";
import { GENE_CLAIM } from "../../lib/geneWords";
import { idtrackVersion } from "../../lib/idtrackVersion";
import { usePrinting } from "../../lib/printing";
import { assemblyNames } from "../../lib/pathReading";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useVocabulary } from "../../lib/vocabularyContext";
import { Plate } from "../figure/Plate";
import { ReleaseRule, type RuleFrame } from "../figure/ReleaseRule";
import { useTableTurn } from "../figure/useTableTurn";
import { legendOf } from "../life/legendOf";
import { LifeMarks } from "../life/LifeMarks";
import { OpenedSteps } from "../life/OpenedSteps";
import { PictureMenu } from "../life/PictureMenu";
import { PICTURE_WIDTH } from "../life/pictureOfLife";
import { useOpening, type Opening } from "../life/useOpening";
import { InfoPanel } from "../v2/InfoPanel";
import { GeneDrawing } from "./GeneDrawing";
import { GeneTables } from "./GeneTables";
import { pictureOfGene } from "./pictureOfGene";
import "../../styles/gene-plate.css";

export function GenePlate({
  gene,
  model,
  description,
  version,
  request,
}: {
  gene: GeneLife;
  model: GeneModel;
  description: GraphDescription;
  /** The version the page's address names. */
  version: string | null;
  /** The address of the request the gene was read from, from the site's root: an entry of the Picture menu. */
  request: string;
}) {
  const { dates } = useReleaseDates();
  const vocabulary = useVocabulary();
  const [open, setOpen] = useState<ReadonlySet<GroupKey>>(() => new Set());
  const { asTable, box, first, press } = useTableTurn("Read the drawing as tables");
  const bands = useMemo(() => assemblyBands(description), [description]);
  const symbols = useMemo(
    () => [...new Set(gene.lives.flatMap((life) => life.names.map((n) => databaseLabel(n.database))))].join(" and "),
    [gene],
  );
  const opening = useOpening(model.life, description);
  const { opened, at } = opening;
  const live = !usePrinting();
  const legend = useMemo(() => {
    const layout = layoutGene(model, { width: PICTURE_WIDTH, releases: description.releases, bands, open, opened });
    return legendOf(geneKeyOf(layout, symbols, live && layout.groups.length > 0));
  }, [model, description, bands, open, opened, symbols, live]);
  const picture = useMemo(() => {
    const address = at(geneHref(description.organism, version ?? gene.gene));
    return pictureOfGene(model, description, {
      open,
      opened,
      dates,
      symbols,
      idtrack: idtrackVersion,
      address: typeof window === "undefined" ? address : new URL(address, window.location.href).href,
    });
  }, [model, description, open, opened, at, dates, symbols, gene, version]);
  const tables = useMemo(
    () => geneTables(gene, model.names, { assemblies: assemblyNames(description.assemblies), vocabulary, version }),
    [gene, model, description, vocabulary, version],
  );
  return (
    <div className="gene-plate" ref={box}>
      {first}
      <Plate
        key={asTable ? "tables" : "drawing"}
        className="life-plate"
        claim={GENE_CLAIM}
        headed={asTable}
        info={model.names.length ? <InfoPanel about="names-by-release" name="Names by release" /> : null}
        controls={
          asTable ? undefined : (
            <OpenedSteps opening={opening} organism={description.organism} more={model.drawn.length > 0} />
          )
        }
        legend={asTable ? [] : legend}
        tools={
          <>
            {asTable ? null : <PictureMenu source={picture} request={request} />}
            {press}
          </>
        }
      >
        {asTable ? (
          <GeneTables gene={gene} organism={description.organism} tables={tables} />
        ) : (
          <ReleaseRule
            graph={description}
            through={false}
            over={{ height: PLACES_HEIGHT, draw: (frame) => <Places model={model} frame={frame} /> }}
          >
            {(frame) => (
              <Drawing
                model={model}
                description={description}
                frame={frame}
                open={open}
                opening={opening}
                onFold={(key) => {
                  setOpen((held) =>
                    held.has(key) ? new Set([...held].filter((k) => k !== key)) : new Set([...held, key]),
                  );
                }}
              />
            )}
          </ReleaseRule>
        )}
      </Plate>
    </div>
  );
}

function Places({ model, frame: { scale, gutter } }: { model: GeneModel; frame: RuleFrame }) {
  const marks = useMemo(() => placesOnRule(model, scale, gutter), [model, scale, gutter]);
  return <LifeMarks marks={marks} />;
}

function Drawing({
  model,
  description,
  frame: { width },
  open,
  opening,
  onFold,
}: {
  model: GeneModel;
  description: GraphDescription;
  frame: RuleFrame;
  open: ReadonlySet<GroupKey>;
  opening: Opening;
  onFold: (key: GroupKey) => void;
}) {
  const layout = useMemo(
    () =>
      width > 0
        ? layoutGene(model, { width, releases: description.releases, bands: assemblyBands(description), open })
        : null,
    [model, width, description, open],
  );
  return layout ? (
    <GeneDrawing life={model.life} description={description} layout={layout} opening={opening} onFold={onFold} />
  ) : (
    <div className="plate__room" />
  );
}
