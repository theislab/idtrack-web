What comes back for one identifier, and what it rests on.
also: interpret, what the answer means, understand the result

```example
ENSG00000117289 from 75
Ensembl retired this ID of TXNIP and named no successor. `ENSG00000265972` has three of its five transcripts.
```

## What an answer says {#reading}
also: retired ID, dead ID, replaced ID, deprecated, obsolete, discontinued, removed, old ID, successor, new ID

The sentence at the top says what became of your gene. Under it are the status and how far the evidence agrees. The answer itself is at the end of its line in the drawing. The rest of the page is [the evidence](/docs/answers#evidence).

### Status {#status}
also: no gene, not found, no match, no result, unmapped, unresolved, missing, multiple genes, several genes, ambiguous, one to many, duplicates

| Status | What came back | What to do |
| --- | --- | --- |
| Converted `converted` | One gene. | Read what is above the drawing, then use it. |
| Not settled `converted` | One gene, and another that your text can mean as well: *HBD or HBB* where both have a name. | [Take the one your source means](#which-gene). |
| Converted, certainty unknown `converted` | One gene. The server could not tell just now whether your text can mean another gene too. | Ask again: a line above the drawing has the button. |
| [[tie|Tie]] `tie` | Several genes that the evidence cannot rank. Where some share a symbol, the page counts *gene IDs*, because one gene can have several. | Keep them all unless you know which one was measured. |
| One gene, several IDs `tie` | A gene with more than one ID in the target database. | Keep them all. |
| Found, no ID `no_target` | A gene that has no ID in the target database. | Use the gene, or ask for another database. |
| No gene `unresolved` | Nothing: the data has the identifier, but it leads to no gene. | A name can live on under another gene ID: the page says so, and reads the name there. Else look at the place the gene had, or report the ID as ended. |
| Not found `not_found` | Nothing, because no release has this text. | Check the spelling, the organism, and whether a spreadsheet made a date of it. |
| Not read as typed `not_found` | A text that is no identifier but contains some: a variant, or several names in one cell. | Convert what it contains. |
| Unknown version `unknown_version` | The ID is known, but not this version of it. | Leave the version out, or use one of those listed. |

### Which gene you mean {#which-gene}
also: two genes one name, reused symbol, name moved, wrong gene, ambiguous symbol, HBB or HBD

One name can have been the name of two genes. A line above the drawing names the other gene, whether your text was its symbol or a synonym, and when. A button converts that gene.

IDTrack still answers with the gene that the record leads to. At release 48 Ensembl had one gene over HBB and HBD, whose ID is HBD's today, and HBB has a gene of its own since. Which one to take depends on who wrote the name. An author means the gene that has it as its symbol. A table made with that release means the gene ID beside it.

*Also a name of BRIP1*, above BACH1, is no such doubt. BACH1 is the symbol of the gene of the answer, and a database lists it for another gene too.

```facts
HBB from 48: converted ENSG00000223609
HBB: converted ENSG00000244734
BACH1: converted ENSG00000156273
```

### How the gene was reached {#route}
also: mapping, how it knows, method

{info:route}

### Warnings and notes {#warnings}
also: caution, trust, problems

A *warning* changes how far you can trust an answer. Those about which gene is meant are above the drawing, the others right under it.

A *note* only tells you more. It is under *Also noted*: that a gene was split, that a name was once its symbol, or the lowest score on the path. The score is Ensembl's own and chooses no answer.

These warnings matter most:

- **Also once the symbol of another gene.** You gave no release, and at an earlier one the name was another gene's, as NAA38 was LSM8's until 2014. The line names that gene, and a link reads the name as it was then.
- **Not read at the release given.** For example, release 93 does not have SEPTIN2. Check which release your data is from.
- **The ID stayed, its transcripts moved.** Counts made under this ID then and now measure different transcripts. Compare the two gene models.
- **Not on the reference sequence.** The gene lies on a haplotype or a patch, and data aligned to the reference sequence alone has no counts for it. HLA-DRB4 has three such copies, each with its own ID, so the answer is a tie of the three.

[Every code](/docs/codes#notes) has every warning.

```facts
ENSG00000117289 from 75: converted ENSG00000265972, transcript_record, content
NAA38: converted ENSG00000183011
CD20: converted ENSG00000156738, other_release
CD20 from 102: tie ENSG00000156738 ENSG00000171431
SEPTIN2 from 93: converted ENSG00000168385, read_at_another_release
HLA-DRB4: tie ENSG00000227357 ENSG00000227826 ENSG00000231021, outside_reference
TP53 as RefSeq_mRNA: tie ENSG00000141510, one_gene
```

## What you ask {#request}

### Identifier {#identifier}
also: strip version, remove version, without version, version suffix, dot and number, which identifiers, ID types, transcript, protein, ENSG, ENST, ENSP, RefSeq, UniProt, Entrez, probe, microarray, Affymetrix, HGNC ID

Give one gene, transcript or protein as you have it: an Ensembl ID with or without its version, a symbol, a synonym, or an accession of RefSeq, UniProt, NCBI Gene and others.

A text of another kind is told by its form: a number of HGNC or OMIM, a variant such as `NM_000492.3:c.1521_1523del`, a place on the genome, a microarray probe, or several names in one cell. The answer says what it is, converts the identifiers it contains, or leads to the database that has it.

IDTrack does not guess, so 7157.0 is not found, although 7157 is. `ENSG00000141510.020` is an unknown version, because Ensembl never gave it. `ENSG00000141510.99` is newer than any here, so it is read as the latest, with a warning.

```facts
ENSG00000141510.020: unknown_version
ENSG00000141510.99: converted ENSG00000141510, match_version_newer_than_graph
HGNC:11998: not_found
7157.0: not_found
```

### Source release {#from-release}
also: written at, which release, year, date, old release, input release

On the form: *Written at*.

{info:source-release}

A range is read at each of its releases. ADORA3 from 80 to 81 is a tie, because the symbol moved. If you do not know the release of a list, [its identifiers can often tell](/docs/lists#dating).

```facts
NAA38 from 75: converted ENSG00000128534
ADORA3 from 80-81: tie ENSG00000121933 ENSG00000282608, answers_differ_in_range
```

### Target database and release {#to-release}
also: gene symbol, gene name, HGNC symbol, official symbol, Entrez ID, UniProt, RefSeq, output, convert to, target

{info:target-database}

The target release is the latest here unless you choose another. An older one suits data made with it: RACK1 at release 75 is `ENSG00000204628`, which that release named GNB2L1. [Not every release has every database](/docs/graph#databases).

```facts
RACK1 to 75: converted ENSG00000204628
```

### Source database {#source-database}
also: only one database, numbers, Entrez

{info:source-database}

```facts
7157 from 52: tie ENSG00000128242 ENSG00000141510
```

### Inferred links {#inference}
also: inferred, guess, predicted, switch off, strict

{info:inferred-links}

A successor by transcripts rests on Ensembl's own records, so it stays when inferred links are off. [These rules](/docs/codes#shared-identifier-rules) say which shared identifiers count.

```facts
ENSG00000253918: converted ENSG00000293138, same_coordinates, place
ENSG00000108294 from 75: converted ENSG00000277791, shared_identifier, inferred
```

## The path {#path}
also: steps, history, trace, provenance, picture, figure, save the drawing, save a figure, SVG, PNG, slide

{info:path}

*Picture* under the drawing saves it as SVG or PNG, with its title, its key and its source, and copies a caption for it. Every drawing of the site has the same menu. *Copy* beside the answer gives the answer itself: as one line for a notebook, as a link, or as a file.

## In other databases {#in-other-databases}
also: cross-references, xref, Entrez ID, UniProt, RefSeq, HGNC

{info:in-other-databases}

## Why this gene {#evidence}
also: why, which gene, best gene, choose, pick one, decision

```example
MEG8 from 83
Ensembl still lists the ID that MEG8 had, but six of its seven transcripts are now in `ENSG00000225746`, the gene called MEG8 today. Both are returned.
```

{info:decided-by}

The order has one exception, where you give a source release: MEG8's listed ID alone would decide, but another gene has more of its transcripts. On one assembly the answer is then a tie of the two. Across a change of assembly the ID decides, so MEG8 read at 75 gives `ENSG00000258399` alone, contested.

```facts
MEG8 from 83: tie ENSG00000258399 ENSG00000225746, id_kept_content_moved
MEG8 from 75: converted ENSG00000258399, contested, id_kept_content_moved
```

### How it was read {#match}

{info:match}

### What the evidence says {#statements}

A line for each kind of evidence, with a filled mark where it names the answer, a half one where it names a gene of a tie, and an open one where it names only other genes. A short dash means that it names no gene or was not needed. That is no sign of doubt, because where Ensembl's history names a gene the others often have nothing to add.

The records of other databases are shown, but they never decide an answer.

### The genes reached {#candidates}
also: all candidates, all genes, alternatives, best, other genes, one or all

{info:candidates}

### Who had the name, and what else it could mean {#other-readings}
also: other meanings, ambiguous name, who had the ID

{info:other-readings}

```facts
SEPT2 from 93: converted ENSG00000168385, other_reading
```

### Where the genes lie {#places}
also: coordinates, position, chromosome, location, locus, overlap

Sequence, strand, first and last base of the gene you started from and of each gene of the answer. Places on different assemblies are compared through Ensembl's own mapping between them.

Only an identical place can decide an answer, and only where Ensembl's history and the transcripts name no gene. An overlap decides nothing, because neighbouring genes can overlap.

## The record {#record}
also: request, JSON, reproduce, version, digest

What you need to get this answer again: the version of IDTrack, the digest of the data, and the request itself. The digest is a fingerprint, so two servers with the same digest have the same data.

State the version and the digest beside any table you publish. The sentence for a Methods section is under *Cite*, at the end of every answer.

### Checked again {#check}
also: verify, validate, double-check

The server has looked up every piece of evidence once more in the stored tables, with other code than made the answer, and has decided the answer again from them. Anything that differed would be listed.

The check covers the answer. The notes and the other genes reached are not part of it.

### Will my link still give this answer? {#links}
also: permalink, share a link, bookmark, same answer later, old link, does a link expire, reproducible

A link copied from an answer names its release and its graph. If the site has moved to another graph since, it says so above the answer. To get the first answer again, run the version and the graph its citation names on your own computer:

```bash
pip install idtrack==<version>
idtrack fetch --digest <digest>
idtrack convert <digest> <identifier> --from-release <release> --to-release <release>
```
