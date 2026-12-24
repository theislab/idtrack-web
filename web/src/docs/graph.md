What the pages of a name, a gene and an organism show, and the data behind them.

```named
MEG8
Until May 2017 the symbol MEG8 belonged to the gene that is now called MIR493HG.
```

## Names by release {#names}
also: symbol history, previous symbols, who had the name, former names

[Explore a gene or name](/names) shows every gene that had a name and, under *By database*, which database gave it, and when.

{info:names-by-release}

## The page of a gene {#gene}
also: gene page, one gene, look up a gene, gene ID

`ENSG00000161570`, an ID of CCL5, was last listed at release 75 (February 2014), but it still has [its page](/organisms/homo_sapiens/genes/ENSG00000161570), as every gene ID in the data does. One drawing shows, over the releases, its places, symbols and versions, the IDs that Ensembl's events join to it, its other names, and its IDs in other databases. *As a table* gives the same to copy. Type a gene ID on [Explore](/names) to open its page.

A name can end as the symbol and go on as a synonym, as GNB2L1 did at release 85 (July 2016). Ensembl carries the synonyms of some databases only up to a release: a synonym that ends there may still be listed by its database.

## Ensembl's events and scores {#events}
also: mapping score, split, merge, retired, stable ID history, similarity

```example
ENSG00000161570 from 75
At release 76, the first on GRCh38, Ensembl merged this ID of CCL5 and one other into `ENSG00000271503`.
```

{info:events}

The score says how well the old gene fits the new one, up to 1. An answer shows the lowest score on its path: MEG8 from release 83 has a step of 0.35. IDTrack computes no scores of its own and chooses no gene by them. They only compare the branches of one split, and put the genes of a tie in order.

```facts
ENSG00000161570 from 75: converted ENSG00000271503, replaced
MEG8 from 83: tie, lowest_score
```

## History {#history}
also: how many genes, number of genes, gene count, new genes, releases, statistics

[The page of an organism](/organisms/homo_sapiens) draws all its gene IDs, then its databases.

{info:layers}

Under the layers, the [rings](/docs/graph#rings) of the home page are laid flat and show what each release changed. In the human data, releases 55 (2009) and 76 (2014), each the first on a new genome assembly, retired the most IDs, and release 113 (2024) brought the most new ones.

## Databases by release {#databases}
also: which databases, available databases, supported databases, external references, xref

{info:databases-by-release}

A database has [one of three kinds](/docs/codes#database-kinds) of identifier. The package's documentation says [how each is chosen and named](idtrack:databases.html).

## Assemblies {#assemblies}
also: hg18, hg19, hg38, GRCh37, GRCh38, NCBI36, b37, mm9, mm10, mm39, GRCm38, GRCm39, genome build, reference genome, lift over, coordinates, chromosome

Human releases up to 54 (May 2009) are on the assembly NCBI36, which others call hg18, 55 to 75 (February 2014) on GRCh37 or hg19, and all later ones on GRCh38 or hg38. A gene ID is followed across each change by Ensembl's own mapping. [Start here](/docs#organisms) lists the assemblies of every organism here.

For the genes of GRCh37, choose 75 as the source or the target release, because Ensembl keeps that assembly as it was then.

## The graph and its digest {#graph}
also: database, data source, where the data comes from, how it is built, digest, checksum

{info:graph-build}

In the [[graph]] every identifier of one organism is a point. Two kinds of lines join the points: Ensembl's events, from gene to gene, and the links between genes and databases, each with its releases. An answer is read from this file alone, so the same graph always gives the same answer.

A database that is missing here was not linked by Ensembl, or was left out when the graph was built. Its IDs are then not found, and never taken for another gene. The graphs are the ones the package publishes, and its documentation says [how to load one](idtrack:graphs.html).

## The rings {#rings}
also: picture, home page, circle, visualization, colours

The home page draws every release as a ring, the oldest at the centre. Read a ring from the upright line at its top. To the right it counts the gene IDs new at that release and, in orange, the splits and merges; to the left those retired. The Key says how many a mark stands for.

```rings
homo_sapiens
The human data, a ring for each release. *Picture* saves it.
```

The blue line is one identifier, from the release it is read at (the circle) to what it is now (the square): here a gene that was renamed, GNB2L1, now RACK1. The home page begins with it, then follows others, one after another. The line runs outwards while a gene ID is listed, and along the ring of the release at which that ID was replaced, merged or split. It is solid where Ensembl records the way, dashed where the gene’s transcripts lead on, dotted where IDTrack infers it. Press the identifier for its answer; the button at the lower left of the disc stops the change.
