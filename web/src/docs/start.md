Until August 2014 the symbol NAA38 belonged to the gene that is now called LSM8. Today it belongs to another gene.
also: help, manual, guide, tutorial, getting started, introduction, documentation, how to use

```named
NAA38
The symbol NAA38 over the releases of Ensembl, on the two genes it has named.
```

## What IDTrack does {#what}
also: purpose, overview, how it works, outdated gene names, gene ID changed, wrong gene

[[Ensembl]] is a public catalogue of genes. It appears several times a year as a numbered [[release]], and from one release to the next gene IDs end, begin, split or merge. Names move as well, as NAA38 did, so a list of early 2014 gives the wrong gene when it is read with today's table.

IDTrack reads an identifier at the release it was written at, follows its gene through Ensembl's own history to the release you want, and names the gene there in the database you choose. This is [[history travel]]. It says what each step rests on, and where the evidence does not decide between genes, it returns all of them. It takes gene, transcript and protein identifiers, always answers with a gene, and stays within one species.

## A first conversion {#first}
also: example, demo, try it, first steps, quickstart

Open [Convert](/convert), type GNB2L1, set *Written at* to 84, the release of March 2016, and convert.

```example
GNB2L1 from 84
GNB2L1, read at release 84 and answered at 116. The gene kept its ID, and since release 85 (July 2016) it is called RACK1. The answer rests on Ensembl's own gene history.
```

Leave the release out, and the same name still leads to the same gene, because databases record it as a [[synonym]] of RACK1. A synonym can belong to more than one gene, so give the release where you know it. [Reading an answer](/docs/answers) explains each part.

```facts
GNB2L1 from 84: converted ENSG00000204628, renamed, lowest_score, record
GNB2L1: converted ENSG00000204628, match_synonym
NAA38 from 75: converted ENSG00000128534, reassigned
NAA38: converted ENSG00000183011
```

## Which page to use {#which}
also: where do I start, what can I do, tools, features

| You have | Use | You get |
| --- | --- | --- |
| One identifier | [Convert one identifier](/convert) | The gene, its path, and what the answer rests on |
| A column of identifiers | [Convert a list](/batch) | The date of the list, the gene of each name, and files in your order |
| Two lists of different years | [Join several lists](/join) | The genes in both, also those a join by name loses or mixes up |
| Several tables of different years, for a meta-analysis | [Join several lists](/join) | One table with a row for each gene and what each of up to eight tables calls it |
| A name or a gene ID to look up | [Explore a gene or name](/names) | Every gene that had the name, or all the data has on the ID, over the releases |
| An organism | [Explore an organism](/organisms/homo_sapiens) | Its releases, what each did to the gene IDs, and its files |
| A question about what can happen to an ID | [Explore how IDs change](/organisms) | Each kind of change, on a real gene |
| A program | [The API](/docs/api) | The same answers as JSON or as a table |

## Organisms {#organisms}
also: species, which species, which organisms, newest release, latest release, last release, ortholog, homolog, cross-species, mouse to human, human to mouse, between species

Each organism has data of its own: every identifier Ensembl gave its genes, release by release. Choose the one your identifiers come from.

IDTrack never converts between species. A mouse gene ID asked in human data is not found, and the answer says that it is one of mouse. If a name is written alike in both, it is read as the human gene.

This server has the releases below, each built on one [[assembly]] of the genome.

{assemblies}

## Citing IDTrack {#cite}
also: cite, citation, reference, BibTeX, RIS, Zotero, EndNote, how to cite, methods section, acknowledge, paper

Cite IDTrack where its answers go into your text, with the version that gave them.

{cite}

Your Methods section also needs the release and the data. The sentence is written for you: under *Cite* at the end of every answer, list and join, and on the pages of a gene and of a name. A table of the API's [programs](/docs/api#programs) has the reference and the data in its first lines.

## Only in the package {#python}
also: pip, install, installation, package, command line, CLI, offline, confidential data, count matrix, AnnData, h5ad, scanpy, Seurat, single cell, Geneformer, foundation model, model vocabulary, large lists, own computer

This site runs the Python package IDTrack and changes none of its answers. The package does more, on your own machine:

| To do this | Read |
| --- | --- |
| Bring count matrices of different years to one set of genes | [Harmonizing datasets](idtrack:harmonization.html) |
| Fit a dataset to the genes a trained model knows | [A model's vocabulary](idtrack:vocabularies.html) |
| Make a table from any release to any other | [A whole release](idtrack:crosswalks.html) |
| Convert lists of any length without a network | [Quickstart](idtrack:usage.html) |
| Work from a shell | [Command line](idtrack:cli.html) |

```bash
pip install idtrack
```
