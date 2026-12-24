The words of this site and of its answers, each with one meaning.

## What you bring {#bring}

- **Identifier** {#identifier}: any text that stands for a gene, a transcript or a protein: an ID, a name or a number.
- **Gene ID** {#gene-id}: Ensembl's name for a gene, such as `ENSG00000141510`, often with a version after a dot. An ID stays the same when the gene's symbol changes.
- **Version** {#version}: the number after the dot, which rises when the model of the gene changes.
  also: version suffix, version number
- **Symbol** {#symbol}: a gene's short name, such as TP53, approved by a naming committee or written by a database.
  also: gene symbol, gene name, official name, HGNC symbol
- **HGNC** {#hgnc}: the HUGO Gene Nomenclature Committee, which approves the symbols of human genes.
- **Synonym** {#synonym}: a name that a database records for a gene beside its own name for it.
  also: alias, previous symbol, former name, old name, also known as
- **Accession** {#accession}: an ID issued by another database, such as NM_000546 or P04637.
- **Database** {#database}: a source of identifiers that Ensembl links to its genes, such as HGNC, RefSeq or UniProt. EntrezGene is its name for the numbers of NCBI Gene.
- **List** {#list}: the identifiers of one dataset, gene set or table.

## Time and place {#time}

- **Ensembl** {#ensembl}: a public catalogue of the genes of many species, kept at the European Bioinformatics Institute. IDTrack reads its records.
- **Release** {#release}: one numbered edition of Ensembl, such as 116 of June 2026. There are several a year.
  also: Ensembl version, annotation version
- **Source release** {#source-release}: the release an identifier was written at, whose meaning it is given. On the form: *Written at*.
- **Target release** {#target-release}: the release the answer belongs to.
- **Target database** {#target-database}: the database whose IDs the answer gives.
- **Range** {#range}: releases in a row, written 74–75: those a list fits alike, or those an identifier is read at.
- **Assembly** {#assembly}: the genome sequence a release is built on, such as GRCh37 (also hg19) or GRCh38 (hg38).
  also: genome build, reference genome, hg19, hg38
- **Place** {#place}: where a gene lies on an assembly: sequence, strand, first and last base. An *identical place* agrees in all four, once both genes are on one assembly.
- **Retired** {#retired}: said of a gene ID that Ensembl no longer lists. The release it was *last listed at* is the last that has it, and another ID may follow it.
- **History travel** {#history-travel}: following a gene from release to release by Ensembl's own records.
- **Graph** {#graph}: all identifiers of one organism and the links between them over all its releases, in one file.
- **Digest** {#digest}: a fingerprint of what a graph contains. Equal digests mean equal data.
  also: checksum, fingerprint, hash

## How one gene follows another {#follow}

- **Ensembl's gene history** {#gene-history}: the events Ensembl records between releases: a new version, a replacement, a split, a merge, an end.
- **Recorded link** {#recorded-link}: a step that Ensembl's gene history states.
- **Successor by transcripts** {#successor-by-transcripts}: the gene that has the old gene's transcripts, found by Ensembl's own records of them.
- **Inferred link** {#inferred-link}: a step that IDTrack makes where Ensembl's gene history and the transcripts name no gene, to the gene at the identical place or through a shared identifier.
- **Shared identifier** {#shared-identifier}: one identifier that two genes have had.
- **Score** {#score}: Ensembl's figure, at most 1, for how well a gene fits its successor.
  also: mapping score
- **Path** {#path}: the steps from your text to the answer.

## The answer {#answer}

- **Status** {#status}: what came back, one of seven words.
- **Tie** {#tie}: several genes that the evidence cannot rank. All of them are returned. The API's status `tie` also covers one gene with several IDs in the database you asked for, which the pages count apart.
  also: ambiguous, multiple genes, several genes, one to many
- **Candidate** {#candidate}: any gene the search reached.
- **Corroborated** {#corroborated}: two or three independent sources of evidence name the answer, and none names only other genes.
- **Single** {#single}: one independent source of evidence names the answer, and none contradicts it.
- **Contested** {#contested}: one kind of evidence names only other genes than the answer.
- **Change** {#change}: what became of the name or the gene: unchanged, renamed, reassigned, replaced, split, merged or retired.
- **Warning** {#warning}: a sentence that changes how far an answer can be trusted.
- **Note** {#note}: a sentence that only tells you something about an answer.
- **Other reading** {#other-reading}: another meaning of the same text. It never replaces the answer.

## Lists {#lists}

- **Dated** {#dated}: said of a list whose range lies on one assembly and spans three years at most.
- **Crosswalk** {#crosswalk}: a table of the gene IDs of one release with their answers at another.
- **Copy** {#copy}: a name that a single-cell tool made unique with a suffix, such as TBCE-1.
