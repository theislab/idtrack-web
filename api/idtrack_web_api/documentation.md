## Documentation: [Start here](/docs)

Until August 2014 the symbol NAA38 belonged to the gene that is now called LSM8. Today it belongs to another gene.

`GET /api/v1/organisms/homo_sapiens/genes-named?name=NAA38`: The symbol NAA38 over the releases of Ensembl, on the two genes it has named.

### What IDTrack does

Ensembl is a public catalogue of genes. It appears several times a year as a numbered release, and from one release to the next gene IDs end, begin, split or merge. Names move as well, as NAA38 did, so a list of early 2014 gives the wrong gene when it is read with today’s table.

IDTrack reads an identifier at the release it was written at, follows its gene through Ensembl’s own history to the release you want, and names the gene there in the database you choose. This is history travel. It says what each step rests on, and where the evidence does not decide between genes, it returns all of them. It takes gene, transcript and protein identifiers, always answers with a gene, and stays within one species.

### A first conversion

Open [Convert](/convert), type GNB2L1, set *Written at* to 84, the release of March 2016, and convert.

`GET /api/v1/organisms/homo_sapiens/convert?identifier=GNB2L1&from_release=84&explain=true`: GNB2L1, read at release 84 and answered at 116. The gene kept its ID, and since release 85 (July 2016) it is called RACK1. The answer rests on Ensembl’s own gene history.

Leave the release out, and the same name still leads to the same gene, because databases record it as a synonym of RACK1. A synonym can belong to more than one gene, so give the release where you know it. [Reading an answer](/docs/answers) explains each part.

### Which page to use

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

### Organisms

Each organism has data of its own: every identifier Ensembl gave its genes, release by release. Choose the one your identifiers come from.

IDTrack never converts between species. A mouse gene ID asked in human data is not found, and the answer says that it is one of mouse. If a name is written alike in both, it is read as the human gene.

This server has the releases below, each built on one assembly of the genome.

Assemblies: `assemblies` of each organism of `GET /api/v1/organisms`, with the releases each `serves`.

### Citing IDTrack

Cite IDTrack where its answers go into your text, with the version that gave them.

The reference and its BibTeX entry stand at the head of this text.

Your Methods section also needs the release and the data. The sentence is written for you: under *Cite* at the end of every answer, list and join, and on the pages of a gene and of a name. A table of the API’s [programs](/docs/api#programs) has the reference and the data in its first lines.

### Only in the package

This site runs the Python package IDTrack and changes none of its answers. The package does more, on your own machine:

| To do this | Read |
| --- | --- |
| Bring count matrices of different years to one set of genes | [Harmonizing datasets](idtrack:harmonization.html) |
| Fit a dataset to the genes a trained model knows | [A model’s vocabulary](idtrack:vocabularies.html) |
| Make a table from any release to any other | [A whole release](idtrack:crosswalks.html) |
| Convert lists of any length without a network | [Quickstart](idtrack:usage.html) |
| Work from a shell | [Command line](idtrack:cli.html) |

```bash
pip install idtrack
```

## Documentation: [Reading an answer](/docs/answers)

What comes back for one identifier, and what it rests on.

`GET /api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000117289&from_release=75&explain=true`: Ensembl retired this ID of TXNIP and named no successor. `ENSG00000265972` has three of its five transcripts.

### What an answer says

The sentence at the top says what became of your gene. Under it are the status and how far the evidence agrees. The answer itself is at the end of its line in the drawing. The rest of the page is [the evidence](/docs/answers#evidence).

#### Status

| Status | What came back | What to do |
| --- | --- | --- |
| Converted `converted` | One gene. | Read what is above the drawing, then use it. |
| Not settled `converted` | One gene, and another that your text can mean as well: *HBD or HBB* where both have a name. | [Take the one your source means](/docs/answers#which-gene). |
| Converted, certainty unknown `converted` | One gene. The server could not tell just now whether your text can mean another gene too. | Ask again: a line above the drawing has the button. |
| Tie `tie` | Several genes that the evidence cannot rank. Where some share a symbol, the page counts *gene IDs*, because one gene can have several. | Keep them all unless you know which one was measured. |
| One gene, several IDs `tie` | A gene with more than one ID in the target database. | Keep them all. |
| Found, no ID `no_target` | A gene that has no ID in the target database. | Use the gene, or ask for another database. |
| No gene `unresolved` | Nothing: the data has the identifier, but it leads to no gene. | A name can live on under another gene ID: the page says so, and reads the name there. Else look at the place the gene had, or report the ID as ended. |
| Not found `not_found` | Nothing, because no release has this text. | Check the spelling, the organism, and whether a spreadsheet made a date of it. |
| Not read as typed `not_found` | A text that is no identifier but contains some: a variant, or several names in one cell. | Convert what it contains. |
| Unknown version `unknown_version` | The ID is known, but not this version of it. | Leave the version out, or use one of those listed. |

#### Which gene you mean

One name can have been the name of two genes. A line above the drawing names the other gene, whether your text was its symbol or a synonym, and when. A button converts that gene.

IDTrack still answers with the gene that the record leads to. At release 48 Ensembl had one gene over HBB and HBD, whose ID is HBD’s today, and HBB has a gene of its own since. Which one to take depends on who wrote the name. An author means the gene that has it as its symbol. A table made with that release means the gene ID beside it.

*Also a name of BRIP1*, above BACH1, is no such doubt. BACH1 is the symbol of the gene of the answer, and a database lists it for another gene too.

#### How the gene was reached

What joins the gene your text named to the answer. *Same gene ID*: Ensembl still lists it. *Recorded link*: Ensembl’s gene history leads to another ID. *By its transcripts*: that history does not settle it, and this gene has the old one’s transcripts. *Inferred link*: IDTrack made it. *Read at* the target release: no history was followed.

#### Warnings and notes

A *warning* changes how far you can trust an answer. Those about which gene is meant are above the drawing, the others right under it.

A *note* only tells you more. It is under *Also noted*: that a gene was split, that a name was once its symbol, or the lowest score on the path. The score is Ensembl’s own and chooses no answer.

These warnings matter most:

- **Also once the symbol of another gene.** You gave no release, and at an earlier one the name was another gene’s, as NAA38 was LSM8’s until 2014. The line names that gene, and a link reads the name as it was then.
- **Not read at the release given.** For example, release 93 does not have SEPTIN2. Check which release your data is from.
- **The ID stayed, its transcripts moved.** Counts made under this ID then and now measure different transcripts. Compare the two gene models.
- **Not on the reference sequence.** The gene lies on a haplotype or a patch, and data aligned to the reference sequence alone has no counts for it. HLA-DRB4 has three such copies, each with its own ID, so the answer is a tie of the three.

[Every code](/docs/codes#notes) has every warning.

### What you ask

#### Identifier

Give one gene, transcript or protein as you have it: an Ensembl ID with or without its version, a symbol, a synonym, or an accession of RefSeq, UniProt, NCBI Gene and others.

A text of another kind is told by its form: a number of HGNC or OMIM, a variant such as `NM_000492.3:c.1521_1523del`, a place on the genome, a microarray probe, or several names in one cell. The answer says what it is, converts the identifiers it contains, or leads to the database that has it.

IDTrack does not guess, so 7157.0 is not found, although 7157 is. `ENSG00000141510.020` is an unknown version, because Ensembl never gave it. `ENSG00000141510.99` is newer than any here, so it is read as the latest, with a warning.

#### Source release

On the form: *Written at*.

The Ensembl release your identifier was written at. It matters because names move: NAA38 at release 75 (February 2014) is the gene now called LSM8, and today NAA38 is another gene.

Give a release (75), a range (74-75), or a year or a month (May 2014) and choose among the releases in use then. If you do not know it, the text is read at the target release or, if it is not there, at the last release that has it.

A range is read at each of its releases. ADORA3 from 80 to 81 is a tie, because the symbol moved. If you do not know the release of a list, [its identifiers can often tell](/docs/lists#dating).

#### Target database and release

The kind of identifier you get back, such as the Ensembl gene ID, the approved symbol (HGNC Symbol) or the NCBI Gene ID (EntrezGene). IDTrack finds the gene first and then reads its IDs in this database, so your choice here never changes the gene.

A gene can have several IDs there, and you get them all. If it has none, the answer is the gene itself. Ensembl’s transcript and protein IDs can be given, but not asked for.

The target release is the latest here unless you choose another. An older one suits data made with it: RACK1 at release 75 is `ENSG00000204628`, which that release named GNB2L1. [Not every release has every database](/docs/graph#databases).

#### Source database

The database your identifier comes from. Leave it empty unless one text means different genes in different databases. For example, 7157 at release 52 (2008) is the NCBI Gene ID of TP53 and also a Havana ID of another gene, so the answer is a tie until you choose EntrezGene.

Once it is set, a text that is no ID of this database has no answer.

#### Inferred links

Sometimes Ensembl retires a gene ID and names no successor, and its transcripts lead to no gene either. IDTrack can then link the gene at the identical place or, last, one that had the same identifier. Such a link is always marked as inferred, with the place or the identifier behind it.

With inferred links off, such an ID has no answer.

A successor by transcripts rests on Ensembl’s own records, so it stays when inferred links are off. [These rules](/docs/codes#shared-identifier-rules) say which shared identifiers count.

### The path

How your identifier reached its answer, over the releases from left to right. Each row is one gene ID, drawn for as long as Ensembl listed it, with its names above it.

The blue line is what IDTrack followed: solid along Ensembl’s history, dashed to a successor by transcripts, dotted for an inferred link. *5 more merged here* counts gene IDs that the drawing leaves out; a press adds them. *Key* names every mark.

*Picture* under the drawing saves it as SVG or PNG, with its title, its key and its source, and copies a caption for it. Every drawing of the site has the same menu. *Copy* beside the answer gives the answer itself: as one line for a notebook, as a link, or as a file.

### In other databases

The IDs of the answer’s gene in every database a conversion can end in at the target release. Several IDs of one database are IDs of one gene, not rival answers: TP53 has 25 RefSeq transcripts at 116.

They are Ensembl’s cross-references, so a database’s own file can differ, for example where it changed after that release.

### Why this gene

`GET /api/v1/organisms/homo_sapiens/convert?identifier=MEG8&from_release=83&explain=true`: Ensembl still lists the ID that MEG8 had, but six of its seven transcripts are now in `ENSG00000225746`, the gene called MEG8 today. Both are returned.

Four kinds of evidence can say which gene follows another. IDTrack asks them in this order: Ensembl’s gene history, the old gene’s transcripts, the identical place, and a shared identifier. The first that names a gene decides. If it names several, the answer is a tie.

If a later kind names only other genes, the answer stays but is *contested*, and those genes are listed for you to compare.

The order has one exception, where you give a source release: MEG8’s listed ID alone would decide, but another gene has more of its transcripts. On one assembly the answer is then a tie of the two. Across a change of assembly the ID decides, so MEG8 read at 75 gives `ENSG00000258399` alone, contested.

#### How it was read

How your text became an identifier of the data, at which release, and the gene it named there. *Exact* is the text as written. Otherwise the line says what was changed or assumed, such as the letter case, a separator or a newer version.

A *synonym* is a name that a database records for a gene beside its own. Several genes can share one, so check that this is the gene you mean.

#### What the evidence says

A line for each kind of evidence, with a filled mark where it names the answer, a half one where it names a gene of a tie, and an open one where it names only other genes. A short dash means that it names no gene or was not needed. That is no sign of doubt, because where Ensembl’s history names a gene the others often have nothing to add.

The records of other databases are shown, but they never decide an answer.

#### The genes reached

Every gene the search reached, with the answer first.

*Transcripts* says how many of the old gene’s transcripts a gene has at the target release, such as 3 of 5. Where an ID stayed and its transcripts moved, this shows where they went. An empty cell means that IDTrack gives no number, not that the gene has none.

#### Who had the name, and what else it could mean

*Who had the name* lists every gene ID that a database gave your text to, as its symbol, a synonym or an ID, and at which releases. The genes of the answer come first. Press the releases to read the name as it was then.

*What else it could mean* lists the other ways to read the text itself, such as a symbol that a spreadsheet made a date of. They never replace the answer.

#### Where the genes lie

Sequence, strand, first and last base of the gene you started from and of each gene of the answer. Places on different assemblies are compared through Ensembl’s own mapping between them.

Only an identical place can decide an answer, and only where Ensembl’s history and the transcripts name no gene. An overlap decides nothing, because neighbouring genes can overlap.

### The record

What you need to get this answer again: the version of IDTrack, the digest of the data, and the request itself. The digest is a fingerprint, so two servers with the same digest have the same data.

State the version and the digest beside any table you publish. The sentence for a Methods section is under *Cite*, at the end of every answer.

#### Checked again

The server has looked up every piece of evidence once more in the stored tables, with other code than made the answer, and has decided the answer again from them. Anything that differed would be listed.

The check covers the answer. The notes and the other genes reached are not part of it.

#### Will my link still give this answer?

A link copied from an answer names its release and its graph. If the site has moved to another graph since, it says so above the answer. To get the first answer again, run the version and the graph its citation names on your own computer:

```bash
pip install idtrack==<version>
idtrack fetch --digest <digest>
idtrack convert <digest> <identifier> --from-release <release> --to-release <release>
```

## Documentation: [Lists and their dates](/docs/lists)

How to read a gene list at its own release, convert it, and join it with another.

### How is my list read?

| You have | It is read | To change that |
| --- | --- | --- |
| Symbols, as papers and databases print them | as they are used today | Give the release, the year or the month |
| Names of a table that Ensembl’s own annotation wrote | at the releases the list fits | Choose *Not known* to read it as today |
| Ensembl IDs, for half of the list or more | at the releases the list fits | Choose *Not known* to read it as today |
| A list whose release or year you give | at the releases you name | Choose *Not known* to read it as today |

### When was the list written?

A list of 30: The gene names of a public single-cell sample, GEO GSM4134617, each a line over the releases that knew it. The band marks the releases that fit them alike, 76 to 89 (2014 to 2017).

Nobody wrote a date on this list, but its names give one. Names come and go with the releases of Ensembl, so a list fits the release it was copied from better than any other.

IDTrack counts how many of your identifiers each release has. The band is the range of the best releases: those with the most, and those with so nearly as many that the difference may be chance. Each name has a bar over the releases that knew it. A name without a bar is only a synonym, or no release knows it as written; many of these mean a mixed list or another organism.

A whole dataset gives a closer date than thirty names. The gene IDs of pbmc3k, a public file of 10x Genomics from 2016, fit releases 74 and 75 alike and the names beside them fit 75 alone, so the file was written at 75 (February 2014). The IDs of pbmc_1k_v3, from 2018, fit 92 and 93, and its names 93 (July 2018). Neither file says its release.

The rule behind the band is a sign test: a release is left out only where it has significantly fewer than the best one, at the level 0.05, with IDs and names counted apart. The list is called dated where the range is on one assembly and spans three years at most. A synonym is not counted, because a table of that release would have written the gene’s own name. The package’s page on [dating](idtrack:dating.html) states the whole rule.

#### Why is the date missing or surprising?

*The list is short.* Fewer than 10 different names are not dated. Names that never changed fit every release, and old names say more: GNB2L1, NAA38, MLL, C10orf2, FAM123B, SEPT2, MARCH1, WDR67, KIAA1199, GPR56, CCDC19 and HIST1H4A fit releases 48 to 80, from 2007 to 2015. That is still too wide to be a date.

*You know the year.* Give it, because what you know is better than a range we find. With 2012 the same twelve names fit 49 to 69: only the releases published by then are left, and of those none more than four years older.

*The list was made from GRCh37 (hg19) after February 2014.* Ensembl froze the genes of GRCh37 at release 75, so a GRCh37 list of any later year is dated 74 or 75. Its names are those of that release.

*The list was put together from several releases.* No release has all of it. Date and convert its parts one by one.

#### Is it read as today, or at its date?

Names are read as they are used today, but a list that Ensembl’s own annotation wrote is read at its date.

*As today*, a name has the meaning it has at the target release or, if it is not there, at the last release that had it.

*Ensembl’s own annotation* shows by the names. Ensembl calls a gene without a symbol after its clone or its family of RNAs, and no name authority gives such a name. Where these are 10% or more of the names, the list is read at the releases it fits. So is a list of Ensembl IDs; where a list has both, it counts as one of IDs if they are at least half of it.

*At its date*, each identifier is read at every release of the range that has it. Where those readings differ, the answer is a tie, and a warning says which release gives which gene. So the range is read only where it spans at most 30 releases and does not include the target release.

The page always says which releases the list fits and how its names are read, with a band where it is read at them and an open bracket where it is not. If the list is read as today and fits other releases, one press reads it at those.

A list read as today can have names that were another gene’s at its own date. The page puts these first under **To decide**, each with both genes: ZIM2 has its own gene today, and from release 48 to 64 it was the name of the gene now called PEG3. A name counts as such where the other gene had it, and the gene of the answer did not, at half or more of the releases that the list fits. One press keeps today’s genes for all of them.

### What can I paste?

Paste one name a line, a column or a whole table of a spreadsheet, a gene set file, or names in a sentence. Or open or drop a file: text, CSV, TSV, GMT, an Excel workbook (`.xlsx` or the older `.xls`), or a gzip of these. The page says how many identifiers it read and from which column or sheet, and you can choose another.

A file stays in your browser, and only the identifiers read from it are sent. The server does not save them, and the converted list is kept in this browser alone.

Order and repeats are kept, and your table comes back row for row. A row without a name keeps its place.

A list can have up to 100 000 identifiers. The page sends a long one in parts of `batch_max` and shows the rows as they are answered. A file you take before all of them are has `partial` in its name. If the server is busy or your connection is lost, the page waits and then goes on from there.

#### What is recognised in a cell?

Many files write more than the identifier. The page shows one of each kind with what it read, and your table keeps the cell as it was.

| In the file | Read as |
| --- | --- |
| `1-Mar`, a gene name that a spreadsheet changed | not found; the result offers the genes it can have been |
| `Aug-01`, in an old workbook whose dates are four years and a day off | `Sep-05`, so SEPT5 is offered |
| `TBCE-1` beside `TBCE`, a name that a single-cell tool numbered | a copy of `TBCE`; alone it is not found |
| `DDR1 /// MIR4640` or `ATP5B;ATP5A1`, several names | each of them, with their answers in the one row |
| `GRCh38_TP53`, a prefix that a pipeline adds; quotation marks, spaces, bullets | the identifier alone |
| `sp\|P05787\|K2C8_HUMAN`, a protein in UniProt’s FASTA, with or without its description | `P05787` |
| `ENST00000832824.1\|ENSG00000290825.2\|…`, a transcript in GENCODE’s FASTA | `ENST00000832824.1` |
| `gene:ENSG00000186092`, a feature in Ensembl’s GFF | `ENSG00000186092` |
| `NM_000235.4(LIPA):c.129C>G (p.Tyr43Ter)`, a variant in HGVS | `NM_000235.4` |
| `NM_181809 // BMP8A // bone morphogenetic protein 8a // …`, a gene assignment of Affymetrix | `NM_181809` |
| `TP53\|7157`, a name with its NCBI Gene ID | `TP53` |
| `HGNC:1101`, the number of a gene at HGNC or MGI | the gene that has it, BRCA2 |
| `ERCC-00002`, a spike-in | no gene |
| `__no_feature` of HTSeq or `N_unmapped` of STAR, a sum | no gene |
| `CON__P02769` of MaxQuant or `contam_P02769` of FragPipe, a contaminant | no gene |
| `REV__P05787` or `rev_P05787`, a decoy | no gene |

Lines that are no gene are counted apart, and are left out of the rows to look at and of the sentence for your Methods.

A variant on a whole chromosome (`NC_000007.14:g.140753336A>T`) names no gene, so it is not found. Of a FASTA file the heads are read and the sequences left out.

### What does the result say?

GNB2L1, SELT, CD3E, read at 75: Three rows of a list of 2014. CD3E kept its name. Of the others the blue line leads to the new one.

The title says which years the list is from and how many of its names lead to one gene today, not counting those left to decide. Below it each name keeps its bar, now with the name and the ID of its gene. Where the bar ends earlier, a blue line leads on, because the gene has another name since. The rows are in the order of their dates; one press puts them in your own order, and **By a column** sorts them by a column of numbers, such as a fold change.

Each count above the rows shows its part alone:

- **To decide**: names that can mean another gene, ties, and names without a gene for which one can be proposed. Begin here. Each row names the other gene and why.
- **Good to know**: answers you can use, with something said of them.
- **Renamed**: names their genes once had.
- **By another name**: a synonym, such as CD45 for PTPRC, the name of a clone, such as RP11-1036F1.1 for RPL14P2, or a symbol that is another gene’s now.
- **Of unknown certainty**: rarely, the server cannot say how sure an answer is. **Ask again** asks for those rows alone.

Press a row to read what became of the name, what contradicts the answer, and its path. The bar is hollow at the releases where the name was another gene’s. *The whole answer* leads to the evidence.

To decide a row, press “Use this one”: your gene is then in every copy and file, marked as your choice. One press takes all the dates that a spreadsheet made of one gene each, and another keeps the gene ID you gave in every tie where Ensembl still lists it.

In another database a gene can have several IDs, or none. That is no tie, because the gene is known. Two counts above the rows show these genes alone, and a file has every ID in one cell. Press the row to take one of them.

### Why do several rows have one gene?

A list that names both GNB2L1 and RACK1 names one gene twice, because the second name replaced the first. Two rows also meet where Ensembl merged their gene IDs. In a count matrix they are now one gene, and you add them, keep one or leave both. **Share a gene** above the rows shows them together. In a file, `same_gene_as` names, beside each identifier, the others that lead to its gene. The package’s page on [count matrices](idtrack:harmonization.html) shows how to do each.

### What can I take away?

Your table comes back row for row, with the name, the ID and what happened beside each identifier. Every answer in full is a file of its own, with its version and settings. The Excel file has it all, on three sheets. A gene set has each gene once.

A copied column has a line for every row of your table from its first row of data, blank ones too, so paste it beside that row. The genes of a tie are parted by `;`.

**Your table** comes back with your titles and your cells unchanged. Four columns follow the column of identifiers:

| Column | What it says |
| --- | --- |
| `idtrack_name_today` | the name of the gene at the target release |
| `idtrack_ensembl_gene` | its Ensembl ID, with the version unless you asked for gene IDs without one |
| `idtrack_what_happened` | in a few words, what became of your identifier: `renamed`, `tie of 2 genes`, `no gene`, another gene beside it, `your choice`; empty where nothing changed |
| `idtrack_certainty` | `settled`, `noted` (use it, with something to know), `to_decide`, `chosen` where you chose, or `not_known` where the server could not tell it; empty without a gene |

If you asked for another database, `idtrack_answer` has its IDs before the last two of these. In a tie, a gene without a name is given by its ID.

**Add a column** gives your genes their IDs in more databases, such as EntrezGene and Uniprot/SWISSPROT, without converting the list again. Each database becomes a column of every file, named after it (`idtrack_EntrezGene` in your table), and a column to copy. Several IDs of one gene are parted by `,`.

**A gene set**, for an enrichment, has each gene once by its symbol, or by its ID where it has none. Rows to decide, of unknown certainty or without a gene are left out, and the menu says how many. Paste it, or save it as GMT.

**Every answer** is a table of its own, as TSV or JSON, with a row for each identifier: the genes beside each answer, what to know of it in full, the releases it was read at, and its `line` in your table. [Every column](/docs/codes#list-file) is described. The TSV begins with the version and the settings. Its first line is the call that skips them, for R and for Python. Do not skip by the sign `#`, because a cell such as `#N/A` would cut its row.

Your table is parted as yours was: by tabs, by commas, or by semicolons where your decimals have commas. In the Excel file your numbers are numbers and your dates are dates. Everything else stays text, so that no spreadsheet makes a date of SEPT2 or 123 of 00123. In the TSV, an identifier that a spreadsheet would run as a formula has an apostrophe before it.

The last 20 lists you converted are kept in this browser alone, until you press Forget or the browser clears its storage. Each has an address, but in another browser that address opens nothing. To send a list to someone else, use “Link to this list” under Copy. The link contains the list itself and how it is read, after a `#`, which a browser never sends to a server.

### How do I convert a whole release?

Take a crosswalk file instead of the form. They are published with each release of IDTrack, and where a server gives their addresses, [the page of the organism](/organisms/homo_sapiens#files) lists them. A file of a whole release, such as 84, 93 or 102, has all its gene IDs with their answers at the latest one. Others have the IDs that ended between one release and the next. The [package](idtrack:crosswalks.html) makes such a table of any other release, and its page describes the columns. The [class](/docs/codes#report-classes-crosswalk) of a row says what became of its gene ID.

### Why join by gene, not by name?

A join by name loses genes without a word: a list of 2014 says GNB2L1, a list of today says RACK1, and the two never meet. The other error is worse: both lists say NAA38, and they mean two genes.

CD3E, GNB2L1, NAA38, AL669831.1 (read at 75) and CD3E, RACK1, NAA38, AL669831.1 (read at 98): Two short lists, of 2014 and 2019. [Several lists](/join) opens with twenty genes drawn so.

#### What do the lines say?

A line is grey while a join of equal names or IDs still pairs the two rows, and blue from the release at which their gene has another. It is blue all the way where the two were never equal, such as a name and an ID.

A broken red line joins equal names of two genes. Check those first, then the ties. A broken grey line joins equal names that nothing shows to be one gene, for example because one of them leads to none.

The line of a tie can part, because it leads to several genes. A bracket joins several rows of one gene. Press a line to see the history of both identifiers. What only one list has is under the drawing, with the reason, and [IDTrack’s report](/docs/codes#report-classes-join) gives every row a class.

#### How is each list read, and what is paired?

Unless you say when a list was written, it is dated from its identifiers. A list of Ensembl IDs, or one that Ensembl’s own annotation wrote, is read at its date. Other names are read as they are used today. If you know the release, choose it, because one name can mean two genes in lists of different years.

If you give several releases, a name whose meaning changed among them becomes a tie. A list *fits today* where the releases it fits include the latest one.

Each row is then followed to one target release, and two rows are paired where they reach the same gene. A gene counts as in both lists where at least one of its rows leads to it alone; the headline says how many rest on a tie.

*Names that were another gene’s* when the list was written are marked on their pair, *was PEG3’s* beside ZIM2, and come near the top. One press joins the list again as it was at its date.

*A date that a spreadsheet made of a name* has no gene in a join. Convert that list alone first, choose the gene of each date, and open its file here.

*Repeats* of an identifier are drawn once, with their count. Different identifiers of one gene, such as its transcripts, are paired each with each.

*What a join of equal names or IDs would find* is said too. Names are compared with names and IDs with IDs, whichever column is converted.

*A gene on a haplotype or a patch* has an ID of its own at Ensembl, as HLA-DRA does. It is paired by the gene of the same symbol on the reference sequence, and the page and the file say so.

*Two ties that meet*, such as Y_RNA in both lists, share hundreds of genes, so their pairs are counted apart. So are contaminants, decoys and spike-ins, which are no genes of the sample.

*Long lists*: two of up to `join_max` identifiers are joined in one request. Longer ones, and those that fit too many releases for one, are converted in parts and joined in your browser. The page then draws the first hundred lines and leaves the rest to the file. The package also [compares the ways of joining](idtrack:joining.html) lists of this length. A finished join is kept while the page is open, so take its files with you.

#### How do I join more than two lists?

Drop up to eight files at once, and they fill the lists in their order. *Add a list* gives a place for one more, and *An earlier list* fills it with one you converted before, with its table and the genes you chose in it. When you change one list, the others keep their answers.

The answer is a table with a row for each gene and a column for each list, the genes of the most lists first. Press the head of a list to have its own order. The fold change and the p value of each table are beside its identifiers where their titles say so, and *Columns* chooses any others. A gene on several rows of a table has all of them in its cell, as *1.5; -1*: none is dropped and nothing is averaged. These columns stay in your browser.

Genes are joined by the rule for two lists: each list has an identifier that leads to the gene, and at least one of these leads to it alone. A tie that no list settles is kept apart, and so is a name without a gene.

The headline also says how many of the genes in two or more lists a join by name would miss. A gene absent from a list may have been left out of it, for example by a filter for expressed genes. It is not lost.

To send a join to someone else, use *Link to these lists* under *Copy*. It contains the identifiers of each list, its counts and where it is read, after a `#`, which a browser never sends to a server.

The table has a row for each gene: its ID as `key`, its symbol, in how many lists it is, and for each list its identifier and the chosen columns. Several rows of one gene share one cell, parted by `; `.

The file of identifiers gives the gene of each cell of each list. *For R* and *For Python* copy the lines that use it to make the same table of your own files.

### How do the ways of joining differ?

The same two lists, joined by every way they allow: by gene ID, by name, by ID and then by name, by Ensembl’s own record of its gene IDs, and by the history IDTrack follows.

*No partner* counts the rows a way leaves alone. *To another gene* counts the rows it joins to a gene that is not theirs by IDTrack’s reading; nothing in such a table shows them. A way is left out where it has nothing to compare.

The sentence for your Methods is under *Cite*: where each list was read, how many genes are in both, and how many pairs only the history found.

IDTrack’s table, one of the files to download, has a row for every row of both lists. [Each way](/docs/codes#join-methods) is a column with one of [three outcomes](/docs/codes#method-outcomes), and [its other columns](/docs/codes#join-columns) say what the row is.

### What do counts add to a join?

Paste the total count of each gene as a second column, and every way of joining is also compared by the share of the counts it keeps, because a join can lose few rows and much of the signal. A column is read as counts where its title says so, or where it has whole numbers and its title says nothing else, such as a rank or a logarithm. You can choose another, or none. The counts change no answer.

## Documentation: [Names, genes and the graph](/docs/graph)

What the pages of a name, a gene and an organism show, and the data behind them.

`GET /api/v1/organisms/homo_sapiens/genes-named?name=MEG8`: Until May 2017 the symbol MEG8 belonged to the gene that is now called MIR493HG.

### Names by release

[Explore a gene or name](/names) shows every gene that had a name and, under *By database*, which database gave it, and when.

A line covers the releases at which a database gave a name to a gene. The gene’s own symbol is the strongest mark, and a synonym is dotted. Where a name ends at one gene and begins at another it has moved, so it means different genes in lists written before and after.

IDs of the gene’s transcripts and proteins are not names. To get those of RefSeq or UniProt, convert the gene to their database.

### The page of a gene

`ENSG00000161570`, an ID of CCL5, was last listed at release 75 (February 2014), but it still has [its page](/organisms/homo_sapiens/genes/ENSG00000161570), as every gene ID in the data does. One drawing shows, over the releases, its places, symbols and versions, the IDs that Ensembl’s events join to it, its other names, and its IDs in other databases. *As a table* gives the same to copy. Type a gene ID on [Explore](/names) to open its page.

A name can end as the symbol and go on as a synonym, as GNB2L1 did at release 85 (July 2016). Ensembl carries the synonyms of some databases only up to a release: a synonym that ends there may still be listed by its database.

### Ensembl’s events and scores

`GET /api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000161570&from_release=75&explain=true`: At release 76, the first on GRCh38, Ensembl merged this ID of CCL5 and one other into `ENSG00000271503`.

What Ensembl recorded about this ID from one release to the next: that it passed into another ID, was split into several or was merged with others. Each event links to those IDs, with Ensembl’s score where it gave one.

An ID that ends without such an event was retired, and Ensembl names no gene after it. A conversion then asks where its transcripts went, then its place, and last the identifiers it shares.

The score says how well the old gene fits the new one, up to 1. An answer shows the lowest score on its path: MEG8 from release 83 has a step of 0.35. IDTrack computes no scores of its own and chooses no gene by them. They only compare the branches of one split, and put the genes of a tie in order.

### History

[The page of an organism](/organisms/homo_sapiens) draws all its gene IDs, then its databases.

Each release adds a layer: the gene IDs it is the first to list. The layer thins as later releases drop them, and those it lost are under the line. So the right edge shows how much of each year’s IDs is still listed today.

Every ID is counted once. A few vanish and come back: they stay in their first layer, and count as gone while no release lists them. The lowest layer is where the data begin, so its IDs may be older.

Under the layers, the [rings](/docs/graph#rings) of the home page are laid flat and show what each release changed. In the human data, releases 55 (2009) and 76 (2014), each the first on a new genome assembly, retired the most IDs, and release 113 (2024) brought the most new ones.

### Databases by release

You can convert to a database at each release at which Ensembl linked it. Each line covers those releases, and a gap is Ensembl’s: a source can start late, stop, or be renamed.

Press a database to convert to it. Some come twice, once with their IDs and once with their labels, as CCDS and miRBase do.

A database has [one of three kinds](/docs/codes#database-kinds) of identifier. The package’s documentation says [how each is chosen and named](idtrack:databases.html).

### Assemblies

Human releases up to 54 (May 2009) are on the assembly NCBI36, which others call hg18, 55 to 75 (February 2014) on GRCh37 or hg19, and all later ones on GRCh38 or hg38. A gene ID is followed across each change by Ensembl’s own mapping. [Start here](/docs#organisms) lists the assemblies of every organism here.

For the genes of GRCh37, choose 75 as the source or the target release, because Ensembl keeps that assembly as it was then.

### The graph and its digest

All releases of an organism are in one file, the graph. Its content digest is a fingerprint of everything inside, so if a colleague’s answer names the same digest, you both asked the same data.

A new Ensembl release makes a new graph with a new digest. Name the digest in your methods, beside the version of IDTrack.

In the graph every identifier of one organism is a point. Two kinds of lines join the points: Ensembl’s events, from gene to gene, and the links between genes and databases, each with its releases. An answer is read from this file alone, so the same graph always gives the same answer.

A database that is missing here was not linked by Ensembl, or was left out when the graph was built. Its IDs are then not found, and never taken for another gene. The graphs are the ones the package publishes, and its documentation says [how to load one](idtrack:graphs.html).

### The rings

The home page draws every release as a ring, the oldest at the centre. Read a ring from the upright line at its top. To the right it counts the gene IDs new at that release and, in orange, the splits and merges; to the left those retired. The Key says how many a mark stands for.

The human data, a ring for each release. *Picture* saves it.

The blue line is one identifier, from the release it is read at (the circle) to what it is now (the square): here a gene that was renamed, GNB2L1, now RACK1. The home page begins with it, then follows others, one after another. The line runs outwards while a gene ID is listed, and along the ring of the release at which that ID was replaced, merged or split. It is solid where Ensembl records the way, dashed where the gene’s transcripts lead on, dotted where IDTrack infers it. Press the identifier for its answer; the button at the lower left of the disc stops the change.

## Documentation: [The API](/docs/api)

JSON or a table over HTTPS, without a key, for up to `batch_max` identifiers a request. A program gets the same answers as the pages.

### Convert one identifier

A list of 2016 says GNB2L1. Send the name with the release it was written at (`from_release`) and with what you want back (`to_database`).

`status` says what came back, and the answer’s gene is the candidate marked `best`. Here the gene is the same and its symbol is now RACK1.

Give the source release whenever you know it. SEPT2 with `from_release=84` is SEPTIN2. Without a release the same text is a tie of SEPTIN6 and SEPTIN2, because today it is a synonym of both.

`GET /api/v1/organisms/homo_sapiens/convert?identifier=GNB2L1&from_release=84&to_database=HGNC%20Symbol`
answers
```json
{
  "candidates": [
    {
      "gene": "ENSG00000204628.14",
      "target": "RACK1",
      "best": true,
      …
    }
  ],
  "status": "converted",
  "change": "renamed",
  …
}
```

### Convert a list

Write one identifier on each line of a file and send the file. The answer is a table with a row for each identifier, in your order. Blank lines are left out, and cells are quoted as in CSV.

`target` has IDs of the database you asked for where `answers_requested_database` is `true`, several of them parted by `;`. `certainty` is `settled`, `noted` or `to_decide`: check the last before you trust the row. It is empty where there is no gene and none to propose, so count these rows too. It is `not_known` where the server could not tell it: ask for these again. `because` says why, and `rivals` gives the genes beside the answer. The table has [more columns](/docs/codes#standard-columns), which say how each identifier was read and what decided.

**A tie is told by `status`, not by a `;`.** `target` has each ID once and leaves out a gene that has none, so a tie of two genes can show a single symbol. To see every gene of a tie, ask for `ensembl_gene`.

One request takes `batch_max` identifiers. One that is not found is a row like the others and stops nothing. The line for curl stops at an error (`-f`), so that no error is saved as a table. Leave out `-f` to read the reason.

`POST /api/v1/organisms/homo_sapiens/convert/batch?from_release=84&to_database=HGNC%20Symbol` with a body of `text/plain`:
```
GNB2L1
SEPT2
NAA38
```
answers
```
query	status	target	gene	certainty
GNB2L1	converted	RACK1	ENSG00000204628.14	settled
SEPT2	converted	SEPTIN2	ENSG00000168385.20	noted
NAA38	converted	NAA38	ENSG00000183011.16	noted
```

#### Longer lists, and pipelines

These programs convert a list of any length. Each dates the whole list once, sends it in parts, waits where the server asks it to, and writes one table, whose first lines begin with `#` and say how it was made. An interrupted run goes on from its finished parts when you give the same command again. A program is one file, so keep it with your pipeline.

On a server with two cores and little else to do, 1 000 names of a known release took 4 seconds, 10 000 took 40 seconds, and 30 000 took 2 minutes. Beside the lists of others it takes longer, because lists take turns. The [Python package](/docs#python) on your own machine does not wait.

All three take the same options. Give `--from-release 84` where you know the release: a list read at one release is converted soonest, while over a range each name is searched at every release of it. `--help` lists the others.

The Nextflow process converts one list after another, since the server counts the requests of an address together. A task that was interrupted, or that the server could not answer for now, goes on from its finished parts, which are in the folder `idtrack_parts` of the pipeline’s work folder. For whole matrices, or for data that must stay on your machine, use the [Python package](/docs#python), which gives the same answers without a server. To convert a whole annotation, look first at the [crosswalk files](/docs/lists#crosswalks), which have all gene IDs of a release.

- [`idtrack_list.py`](/clients/idtrack_list.py): Python 3.8 or later, nothing else.
- [`idtrack_list.R`](/clients/idtrack_list.R): R 4.1 or later, with httr2 and jsonlite.
- [`idtrack_list.nf`](/clients/idtrack_list.nf): a Nextflow process around the Python program.

To write your own:

- An answer of the API may have `"error": null`, so ask whether `error` has a value, not whether the key is there.
- Date the whole list once. Send its `read_at` as `from_release` and the `range` of its `dating` as `list_releases` with every part, and leave out the one that is `null`. The range is not the `from_release`: some names would then get other answers. Of more than `dating_max` names, date that many, spread evenly over the list.
- Keep a name and its numbered copies (`TBCE`, `TBCE.1`) in one part, because a copy is read by the name beside it.

### When was it written?

If you do not know the source release, ask. A list fits the releases at which its identifiers existed. `read_at` is what to send as `from_release`, the `range` of `dating` is what to send as `list_releases`, and `sentence` says how far to trust it. If you know the year, send it as `written`, such as `"2012"`: only the releases published by then are left.

These twelve names fit releases 83 to 100 alike, which is more than three years, so they have no date. None of them is a name that only Ensembl’s annotation gives, so `read_at` is `null`: each is read as it is used today, and `reading` names the range you can send instead. A full list is dated more sharply, above all by its gene IDs.

With `from_release=infer` a list is dated and read in one request. Names are read as they are used today, but a list that Ensembl’s own annotation wrote, or one with Ensembl IDs for half or more of it, is read at its date. Where the range is wider than 30 releases or includes the target release, `read_at` is `null` for these too. A release or a range you send is always the one read. With `infer`, `certainty` also marks each name that was another gene’s at the releases your list fits (`name_at_date`). For a list you send in parts, give each part this range as `list_releases`. [How a list is read](/docs/lists#undated-rule) says more.

`POST /api/v1/organisms/homo_sapiens/dating` with a body of `text/plain`:
```
RACK1
PRKN
NECTIN1
MRE11
GPAT3
SEPT2
SEPT7
MARCH1
MARCH5
HIST1H4C
TMEM173
CTGF
```
answers
```json
{
  "dating": {
    "datable": false,
    "sentence": "cannot tell when it was written: its symbols fit every release from 83 (December 2015) to 100 (April 2020) alike (more than 3 years of releases); 12 of 12 identifiers found",
    …
  },
  "read_at": null,
  "reading": "Each identifier is read as it is used at release 116, or as it was last used; the list fits releases 83 to 100, which you can give instead.",
  …
}
```

### Join two lists

Equal names can be two genes, and one gene can have two names. A join reads each list as its [date](/docs/api#dating) says and joins two rows where they reach the same gene.

Here GNB2L1 is paired with RACK1 (`restored`), and the two NAA38 are not paired, because the name moved to another gene between the lists (`another_gene_by_symbol`). [Every class](/docs/codes#report-classes-join) of a row is with the codes. With `certainty` the answer also says [how sure](/docs/codes#certainties) each gene is, as for a list converted alone. A list to join has `join_max` identifiers at most. For longer ones convert both to one release, each with the `read_at` of its own [date](/docs/api#dating), and join them where they share a gene in `gene`.

`POST /api/v1/organisms/homo_sapiens/join` with a body of `application/json`:
```
{"a":["GNB2L1","TP53","NAA38"],"from_release_a":75,"b":["RACK1","TP53","NAA38"],"from_release_b":116}
```
answers
```json
{
  "join": {
    "table": [
      {
        "query": "GNB2L1",
        "partner": "RACK1",
        "report_class": "restored",
        …
      },
      {
        "query": "TP53",
        "partner": "TP53",
        "report_class": "kept",
        …
      },
      {
        "query": "NAA38",
        "partner": "",
        "report_class": "another_gene_by_symbol",
        …
      },
      …
    ],
    …
  },
  …
}
```

### Reading an answer

Every identifier gets one of [seven values of `status`](/docs/codes#statuses). Two of them can answer in the database you asked for: `converted` is one gene, and `tie` is several genes, or several IDs of one gene, that the evidence cannot rank. `answers_requested_database` says whether an answer does: read `target` only where it is `true`.

To link to the page of an answer, write the same names after `/convert`: `/convert?organism=homo_sapiens&identifier=GNB2L1&from_release=84` opens it for a reader.

**Take no answer whose `certainty` is `to_decide` without a look.** One gene can still be the wrong one: read at release 48, `HBB` leads to HBD, because Ensembl had one gene over both. `because` says why, and what there is to know of an answer that is `noted`; `rivals` gives the genes beside it. The table has the three as columns. These fields say the rest.

| Field | What it says |
| --- | --- |
| `candidates` | Every gene the search reached. The answer is the one marked `best`; a tie has several. |
| `candidates[].gene`, `target`, `symbol` | The gene ID with its version, its ID in the database you asked for, and its official symbol. |
| `answers_requested_database` | Whether the answer has IDs of the database you asked for. `false`: no gene was found, or the genes found have no ID there. |
| `display_names` | For a gene without an official symbol, the name Ensembl shows for it, with its database. |
| `symbol_of` | The genes whose official symbol your text is at the target release. Other genes than the answer’s: the name has passed on. |
| `read_at` | The releases your identifier was read at. |
| `read_at_fallback` | `true` where the release you gave does not have it, so it was read elsewhere. |
| `match` | [How your text was matched](/docs/codes#match-steps): `exact`, or as a synonym, in another letter case, without its version. |
| `change` | [What became of it](/docs/codes#changes): `unchanged`, `renamed`, `replaced`, `split` and others. |
| `route` | [What the answer rests on](/docs/codes#routes), from the same gene ID to an inferred link. |
| `agreement` | How many independent sources name the answer, or that they contradict each other. |
| `other_readings` | Other meanings of the text that the search met, each with its reason. None replaces the answer. One of other releases whose `genes` include the answer’s gene says only that another gene had the name too. |
| `certainty` | [Whether to go on with the answer](/docs/codes#certainties): `settled`, `noted`, or `to_decide`, with the reasons (`because`) and the genes beside it (`rivals`). `null` where there is no gene and none to propose, or where `not_added` names it. |
| `had_by` | Every gene that had your text: which database gave it, as a symbol, a synonym or an ID, at which releases, and what the gene is today. The same whatever release you ask. |
| `other_meanings` | Those of them that had it while the answer’s gene did not. If your list is from then, send one of these `releases` as `from_release`. |
| `form` | Where your text was not found: [what it is by its form](/docs/codes#text-forms), such as a variant or a number of OMIM, and the identifiers in it to ask. |
| `notes` | Each [warning and note](/docs/codes#notes), with its `code`, its `tone` and a sentence. |

[Reading an answer](/docs/answers) explains each, and [Every code](/docs/codes) says what each value means. A program reads the same from `GET /api/v1/vocabulary`.

### What to ask for

Send one of these as `to_database`.

| Database | You get | Such as |
| --- | --- | --- |
| `ensembl_gene` | Gene IDs with their version, also if you leave it out | `ENSG00000204628.14` |
| `base_ensembl_gene` | Gene IDs without version, as most count matrices have them | `ENSG00000204628` |
| `HGNC Symbol`, `MGI Symbol` | The official symbol, human and mouse | `RACK1` |
| `EntrezGene` | NCBI’s gene numbers | `10399` |
| `Uniprot/SWISSPROT` | UniProt’s reviewed accessions | `P63244` |

All gene IDs of a release are already converted in its [crosswalk file](/docs/lists#crosswalks), where IDTrack publishes one.

A release has its own set: [the databases of a release](/docs/api/reference/final-databases). To see one identifier in all of them, [convert it into each](/docs/api/reference/convert-each-database).

### Errors and limits

An error is one JSON object. Its `code` never changes its meaning, so let your program decide by it. Its `message` tells a person what to change, and `allowed` lists the values that would do.

`GET /api/v1/organisms/homo_sapiens/convert?identifier=SEPT2&from_release=2018`
answers
```json
{
  "error": {
    "code": "unknown_release",
    "message": "`from_release`=2018 is not a release of this graph, which covers the Ensembl releases 48 to 116. 2018 is a year: Ensembl published releases 92, 93 and 94 in 2018 (`GET /api/v1/releases`). Send the one your identifier was written at. A list tells its own, which can be an earlier one: ask `POST .../dating` and send its `read_at` as `from_release` and the `range` of its `dating` as `list_releases` (`45-54`), each left out where it is `null`; or send `from_release` `infer`.",
    "argument": "from_release",
    …
  }
}
```

| You get | What to do |
| --- | --- |
| `429`, or `503` | Wait the seconds of the header `Retry-After`, then send the same request again. |
| `503` `request_budget_exceeded` a second time | Send half of the list. |
| `413` `too_many_readings` | Name the one release each list of the join was written at. |
| Any other `413` | Send the list in parts. |
| `408` | Send it again, whole and at once: it did not arrive in time. |
| `500` | Send it again after a few seconds, and wait longer each time. |
| Any other `4xx` | Change the request. The same request gets the same error. |

#### Limits

| What | Limit |
| --- | --- |
| Identifiers to convert in one request | `batch_max` |
| Identifiers to date in one request | `dating_max` |
| Identifiers in each list of a join | `join_max` |
| Readings of a join: each identifier once for every release its list is read at | `join_readings_max` |
| Size of a list to convert or to join | `list_body_max_bytes` |
| Size of a list to date | `body_max_bytes` |
| Time to search for one request | `request_seconds` |
| Requests that search, a minute from one address (the rate limit) | `rate_per_minute` |
| Searches at once from one address | `rate_concurrent_searches` |
| Search time a minute from one address | `rate_search_seconds` |
| Search time an address can save up | `rate_search_burst_seconds` |

A server can set others: `GET /api/v1/limits` gives [all of its limits](/docs/api/reference/limits).

[Every error](/docs/api/reference#errors) is in the reference, with what raises it.

### The same answer next year

An answer depends on the release you convert to, on the version of IDTrack and on the graph, which has all identifiers of an organism over its releases. Tables name all three in their first lines.

The [programs for a list](/docs/api#programs) take the release and the graph as options, and stop where the server has another graph. The Python package fetches the graph you name, whatever the server has by then. To compare two tables, leave out the lines `# command` and `# written`.

In a request of your own, send `to_release`: without it you get the last release the server has, which moves on with a new graph. Keep the headers `Idtrack-Version` and `Idtrack-Graph-Digest`, or ask for a table with `provenance=true`. An equal digest next year means the same data.

```bash
python3 idtrack_list.py genes.txt converted.tsv \
  --to-database "HGNC Symbol" --from-release 84 --to-release 116 \
  --graph 0c48a186f46a
```

```bash
pip install idtrack==0.2.0
idtrack fetch --digest 0c48a186f46a
idtrack convert 0c48a186f46a -f genes.txt -o converted.tsv \
  --to-database "HGNC Symbol" --from-release 84 --to-release 116
```


What the API itself promises:

- The form of v1 stays, from 23 December 2026 on: endpoints, parameters and fields are added, never removed or renamed, so a client leaves out the fields it does not know.
- The values of an error’s `code` and of the codes of an answer (`GET /api/v1/vocabulary`) keep their meaning; new ones may be added.
- A change that cannot be made so gets an address of its own (`/api/v2`).
- The answers can change with a new version of IDTrack or a new graph, so every answer names both (`Idtrack-Version`, `Idtrack-Graph-Digest`).
- To repeat an answer, install that version of the package and take the graph with that digest; `GET /api/v1/version` gives its address.

[Every change](/docs/api/reference#promise) is in the reference, by day.

The answers of a `GET` carry an `ETag`. Send it back as `If-None-Match`, and an unchanged answer is a `304` without a body.

### Every endpoint

[The reference](/docs/api/reference) lists all of them by what they answer. Each has a page with a form that writes its request, sends it and shows the answer.

## Documentation: [API reference](/docs/api/reference)

Every endpoint, in four groups, with a request of each. An endpoint has a page of its own, where you fill in its request, send it and read the answer. [Every field](/docs/api/fields) is all of it on one page, for your browser’s search.

### Conversion

What an identifier, or a list of them, is at the release you name. Ensembl retired ENSG00000117289 after release 75 and names no successor. The answer is TXNIP’s ID of today, which has three of its five transcripts, and a note says so.

`GET /api/v1/organisms/homo_sapiens/convert?identifier=ENSG00000117289&to_database=HGNC%20Symbol`
answers
```json
{
  "candidates": [{ "gene": "ENSG00000265972.8", "target": "TXNIP", … }],
  "status": "converted",
  "notes": [
    {
      "text": "Ensembl's gene record of ENSG00000117289.7 is silent; at 116 ENSG00000265972.8 (TXNIP) holds 3 of its 5 transcripts of release 75 (ENST00000425134, ENST00000486597 and ENST00000488537).",
      …
    },
    …
  ],
  "decided_by": "content",
  …
}
```

| Endpoint | What it answers |
| --- | --- |
| [`GET /organisms/{organism}/convert`](/docs/api/reference/convert) | Convert one identifier: every candidate, the best marked, what decided it, optionally its path |
| [`GET /organisms/{organism}/convert/each-database`](/docs/api/reference/convert-each-database) | Convert one identifier into every database: an answer for each the target release can end in |
| [`GET /organisms/{organism}/convert/evidence-check`](/docs/api/reference/verify-evidence) | Convert one identifier and check its evidence again: every row found again, the answer decided again |
| [`POST /organisms/{organism}/convert/batch`](/docs/api/reference/convert-batch) | Convert a list: one answer per identifier in the order given, each with its own status |
| [`POST /organisms/{organism}/convert/genes`](/docs/api/reference/convert-genes) | The IDs of a list of genes in several databases at once |
| [`POST /organisms/{organism}/dating`](/docs/api/reference/dating) | When a list of identifiers was written: the range of releases it fits, or that it cannot tell |
| [`POST /organisms/{organism}/join`](/docs/api/reference/join) | Join two lists through identifier history, beside every exact join, with IDTrack’s report |

### Names

Which genes a name has named, and when. NAA38 named one gene until release 75, and has named another since 76.

`GET /api/v1/organisms/homo_sapiens/genes-named?name=NAA38`
answers
```json
{
  "lives": [
    {
      "gene": "ENSG00000128534",
      "names": [
        {
          "name": "LSM8",
          "database": "HGNC Symbol",
          "releases": [[48, 56], [76, 116]]
        },
        {
          "name": "NAA38",
          "database": "HGNC Symbol",
          "releases": [[57, 75]]
        }
      ],
      …
    },
    {
      "gene": "ENSG00000183011",
      "names": [
        {
          "name": "LSMD1",
          "database": "HGNC Symbol",
          "releases": [[48, 75]]
        },
        {
          "name": "NAA38",
          "database": "HGNC Symbol",
          "releases": [[76, 116]]
        }
      ],
      …
    }
  ],
  …
}
```

| Endpoint | What it answers |
| --- | --- |
| [`GET /organisms/{organism}/genes-named`](/docs/api/reference/genes-named) | The genes a name names, per database and release, and what each is today |
| [`GET /organisms/{organism}/genes-around`](/docs/api/reference/genes-around) | What lies around genes: the life of each, its links to other gene IDs, and the genes of its names |
| [`GET /organisms/{organism}/names-near`](/docs/api/reference/names-near) | The gene symbols one letter away from a text |
| [`GET /organisms/{organism}/names-of`](/docs/api/reference/names-of) | The names external databases give a gene, per database and release |

### Organisms

What the graph of an organism has: its releases, its databases, its history, and the life of every gene ID.

`GET /api/v1/organisms/homo_sapiens/genes/ENSG00000167548`
answers
```json
{
  "gene": "ENSG00000167548",
  "active": [[48, 116]],
  "versions": [{ "gene": "ENSG00000167548.6", "active": [[48, 49]], … }, …],
  "lives": [
    {
      "names": [
        {
          "name": "MLL2",
          "database": "HGNC Symbol",
          "releases": [[48, 72]]
        },
        {
          "name": "KMT2D",
          "database": "HGNC Symbol",
          "releases": [[73, 116]]
        }
      ],
      …
    }
  ],
  …
}
```

| Endpoint | What it answers |
| --- | --- |
| [`GET /organisms`](/docs/api/reference/list-organisms) | Every loaded organism and what its graph holds |
| [`GET /organisms/{organism}`](/docs/api/reference/describe-organism) | What one organism’s graph holds: releases, assemblies, databases, its build |
| [`GET /organisms/{organism}/final-databases`](/docs/api/reference/final-databases) | The databases a conversion to a release can end in |
| [`GET /organisms/{organism}/databases`](/docs/api/reference/databases-by-release) | What a conversion to each release can end in: a release-by-database matrix, and each assembly’s databases |
| [`GET /organisms/{organism}/history`](/docs/api/reference/history) | Ensembl’s gene history in the graph: gene IDs active per release, recorded links between releases |
| [`GET /organisms/{organism}/layers`](/docs/api/reference/layers) | Every gene ID counted by the release that lists it first, and how many of them each release lists |
| [`GET /organisms/{organism}/crosswalks`](/docs/api/reference/crosswalks) | The crosswalk files of the release made from the graph, each with its address and SHA-256 |
| [`GET /organisms/{organism}/lineages`](/docs/api/reference/lineages) | The gene IDs of the graph with the links between them: releases, new versions, other IDs |
| [`GET /organisms/{organism}/genes/{gene}`](/docs/api/reference/gene-page) | One gene ID’s whole life: its versions, places and names, and the links to and from it |

### Server

Which IDTrack and which data answer. Keep both with a result.

`GET /api/v1/version`
answers
```json
{
  "idtrack_version": "0.2.0",
  "graphs": [
    {
      "organism": "homo_sapiens",
      "snapshot_release": 116,
      "content_digest": "0c48a186f46a69d705f9d3c3d6da15ec91c950c6dbd38e68beefb0d9850e5828",
      …
    }
  ],
  …
}
```

| Endpoint | What it answers |
| --- | --- |
| [`GET /`](/docs/api/reference/index) | Where everything is: the API’s documents and every endpoint |
| [`GET /health`](/docs/api/reference/health) | The server is up and holds its graphs (no allowance taken) |
| [`GET /status`](/docs/api/reference/status) | The server’s load: CPU, memory and requests of every worker and the master |
| [`GET /version`](/docs/api/reference/version) | The versions of the API, IDTrack and every loaded graph, its files, and the graphs IDTrack publishes |
| [`GET /vocabulary`](/docs/api/reference/vocabulary) | What the codes of the answers mean: IDTrack’s own tables, the API’s where IDTrack has none |
| [`GET /releases`](/docs/api/reference/list-releases) | The month Ensembl published each of its releases, as IDTrack states it |
| [`GET /changes`](/docs/api/reference/changes) | What v1 of this API promises, and its changes with their dates |
| [`GET /limits`](/docs/api/reference/limits) | The bounds this server enforces, as configured |

### Headers of an answer

| Header | What it says |
| --- | --- |
| `X-Request-ID` | The request’s ID (also `error.request_id`): the client’s own `X-Request-ID` where it sent one of 1 to 64 letters, digits and `._:-`, else 32 hexadecimal digits the server made; quote it when reporting an `internal_error`. |
| `Idtrack-Version` | The version of IDTrack that answered (as `idtrack_version` of `GET /api/v1/version`). |
| `Idtrack-Graph-Digest` | The content digest of the graph that answered (`content_digest` of the organism in `GET /api/v1/version`): record it with the answer, so it stays tied to its graph without a second request. |
| `RateLimit-Policy` | Where the per-client allowances apply (`allowances_enforced` of `GET /api/v1/limits`): each allowance as the IETF draft on rate-limit fields writes a policy, `"searches";q=30;w=15`: its name (as `allowance` of a `429` names it), `q` the most a client holds, `w` the seconds in which an empty allowance fills again. |
| `RateLimit` | The client’s standing in the allowances this request drew on, `"searches";r=29;t=1`: `r` what is left (whole units: requests, or seconds of search), `t` the seconds until it is full again. |
| `Server-Timing` | The server’s own time on the request, in milliseconds, as metrics `name;dur=` (`x-metrics` gives the meaning of each): `app`: the server’s whole time on the request, from the moment a worker took its connection until its answer started; it contains `queue`, `search` and `write`; `queue`: for a request that searched: the time it waited for a search thread, in the queue the workers share and in its worker; `search`: for a request that searched: the search’s own time; `write`: for a request that searched: the time spent writing its answer and compressing it; `cache`: `cache;desc="revalidated"`: a `304` to an `If-None-Match` that names the answer’s `ETag`. An answer sent again from the server’s memory (for up to ten minutes) is not named, so that no client learns what another asked. |
| `Retry-After` | Whole seconds to wait before sending the request again. |
| `ETag` | The answer’s tag: what the server’s answers are made of (its versions, graphs and settings) and the request, digested, so a server started again over the same keeps it; send it as `If-None-Match` to be answered `304` while it holds (`-gzip` ends the tag of a compressed answer; either form matches). |
| `Cache-Control` | `public, max-age=600`: an answer may be reused for ten minutes, then revalidated. |

### Every error

An error has the code of its cause. [What to do](/docs/api#errors) about each status is in the guide.

Codes: `errors` of `GET /api/v1/vocabulary`.

#### What a 429 counts

Codes: `allowances` of `GET /api/v1/vocabulary`.

### What v1 promises

What v1 promises and its changes by day: `GET /api/v1/changes`.

## Documentation: [Every field](/docs/api/fields)

The whole reference on one page, for your browser’s search: every endpoint with its parameters, its answer field by field, and its errors.

### How to read it

The parameters an endpoint needs come first, and each name has its type beside it. What is on the page once is not repeated: a link leads to it. The values that are codes lead to [Every code](/docs/codes), and `GET /api/v1/vocabulary` gives them to a program.

## Documentation: [Every code](/docs/codes)

What each code and each column of an answer, a table or a file says. `GET /api/v1/vocabulary` gives the same as JSON, and the codes of errors are in the [API’s reference](/docs/api/reference#errors).

### What came back

#### Status

`status` of an answer, and the column `status` of a table and of a file. Under each code is what the pages call it. They show `tie` as two: several genes are a tie, and several IDs of one gene are not.

Codes: `statuses` of `GET /api/v1/vocabulary`.

#### Change

`change` of an answer: what became of the identifier between the release it was read at and the target release.

Codes: `changes` of `GET /api/v1/vocabulary`.

#### Certainty

`code` of `certainty`: whether one can go on with the answer. A list is counted and sorted by it.

Codes: `certainties` of `GET /api/v1/vocabulary`.

#### Why it is not settled

`because` of `certainty`: what leaves an answer to decide, or what there is to know of a `noted` one. `claims` of each of its `rivals`: a gene beside the answer, and what supports it.

Codes: `claims` of `GET /api/v1/vocabulary`.

### Warnings and notes

`notes` of an answer, each with its `tone`. A table has all their codes in the column `notes`, and those of the warnings alone in `warnings`.

#### Warnings

Codes: `notes` of `GET /api/v1/vocabulary` with `tone` `warning`.

#### Notes

Codes: `notes` of `GET /api/v1/vocabulary` with `tone` `fact`.

#### Tones

Codes: `note_tones` of `GET /api/v1/vocabulary`.

### How the text was read

#### Match

The last part of `match`. `synonym:exact` is a synonym, written as the database writes it.

Codes: `match_steps` of `GET /api/v1/vocabulary`.

#### Before the match

Each part of `match` before the last.

Codes: `match_prefixes` of `GET /api/v1/vocabulary`.

#### Other readings

`reason` of each of the `other_readings`.

Codes: `reading_reasons` of `GET /api/v1/vocabulary`.

#### Who had the text

`kind` in `had_by`: what a database gave the text to a gene as.

Codes: `name_kinds` of `GET /api/v1/vocabulary`.

#### Forms of a text

`form` of an answer: what a text that was not found is by its form. IDTrack read none of it; `identifiers` has what in it to ask.

Codes: `text_forms` of `GET /api/v1/vocabulary`.

### What the answer rests on

The column `class` of a table joins four of these with `/`: what decided, the agreement, the assemblies, and whether there was a fork, as in `record/single/same/no_fork`.

#### Route

`route` of an answer and of each candidate, with what the pages call it.

Codes: `routes` of `GET /api/v1/vocabulary`.

#### What decided

`decided_by` of an answer: the kind of [statement](/docs/codes#statements) that gave it.

Codes: `decided_by` of `GET /api/v1/vocabulary`.

#### Agreement

`agreement` of an answer: whether independent [origins](/docs/codes#origins) name the same gene.

Codes: `agreements` of `GET /api/v1/vocabulary`.

#### Origins

`origins_for` and `origins_against` of an answer.

Codes: `origins` of `GET /api/v1/vocabulary`.

#### Statements

What each kind of evidence can say, in the order in which IDTrack asks.

Codes: `statements` of `GET /api/v1/vocabulary`.

#### Rows of evidence

`kind` of each row of `evidence`, and the `links` of a candidate.

Codes: `evidence_kinds` of `GET /api/v1/vocabulary`.

#### Two places compared

`place` of a row of evidence.

Codes: `place_classes` of `GET /api/v1/vocabulary`.

#### Two assemblies

`assembly_relation` of an answer: the assembly of the release read, against the one of the target release.

Codes: `assembly_relations` of `GET /api/v1/vocabulary`.

#### Fields of a candidate

What each of the `candidates` has.

Codes: `candidate_fields` of `GET /api/v1/vocabulary`.

### The path

An answer has its `path` where the request says `explain=true`.

#### Steps

`kind` of each of the `steps`.

Codes: `step_kinds` of `GET /api/v1/vocabulary`.

#### Reasons of a step

`reason` of each of the `steps`, and of each step that was `refused`.

Codes: `step_reasons` of `GET /api/v1/vocabulary`.

#### Shared identifiers

`through` of each of the `shared_identifiers`: why an identifier that two genes have had was taken as a link, or refused.

Codes: `shared_identifier_rules` of `GET /api/v1/vocabulary`.

#### Places of two genes

`places` of a step, and of each of the `shared_identifiers`.

Codes: `place_relations` of `GET /api/v1/vocabulary`.

### Lists and joins

#### Columns of a list’s table

The table the API answers a list with, and `standard_columns` of the vocabulary. A tie is told by `status`, not by a `;`. Several genes or targets are joined by `;`, but the two need not match place by place: equal targets are written once, and a gene without an ID in the target database is left out, as the note [`answer_gene_without_id`](/docs/codes#note-answer-gene-without-id) then says. Asked for `ensembl_gene`, a tie shows every gene. The last five columns are the API’s own; the others are as IDTrack writes them.

Columns: `x-columns` of `POST /api/v1/organisms/{organism}/convert/batch` in the OpenAPI document.

#### Columns of a join’s table

The table the API answers a join with, which the page of [several lists](/join) also saves.

Columns: `x-columns` of `POST /api/v1/organisms/{organism}/join` in the OpenAPI document.

#### Columns of a list’s file

The table of every answer that the page of a [list](/convert) saves, as TSV, JSON and the second sheet of its Excel file. Your own table is [a file of its own](/docs/lists#download).

| Column | What it holds |
| --- | --- |
| `query` | The identifier given, without the spaces and quotes around it. |
| `symbol` | The gene’s official symbol at the target release (a tie: each, parted by ;, in the order of the column gene). |
| `shown_name` | The name Ensembl shows for a gene without an official symbol. |
| `gene` | The gene’s Ensembl ID with its version. |
| `target` | The answer in the target database (the target database): the gene’s IDs there, parted by a comma; empty where it has none (a tie: each gene’s, parted by ;). |
| `what_happened` | In a few words; empty where nothing changed. |
| `certainty` | IDTrack’s code: settled, noted (settled, with something to know) or `to_decide`; empty where there is no gene and none to propose; `not_known` where a fault of the server kept back how sure the answer is, which is whole all the same (because and rivals are then empty, and symbol where the gene’s name was kept back too). |
| `because` | IDTrack’s codes: why it is left to decide. |
| `rivals` | The genes beside the answer that have a claim to the identifier. |
| `chosen` | yes: the gene was chosen by the person who converted the list. |
| `same_gene_as` | The other identifiers of this list that lead to the same gene, parted by ;. |
| `other_genes` | Genes the evidence also leads to, below the answer. |
| `authority_id` | The gene’s number at the organism’s name authority, such as HGNC:1101 (a tie: each, parted by ;, in the order of the column gene); empty where it has none, and for a gene chosen from beside the answer. |
| `read_as` | The identifier of the data that it was read as. |
| `read_at` | The Ensembl release or releases it was read at. |
| `status` | IDTrack’s code, one of [`statuses`](/docs/codes#statuses). |
| `change` | IDTrack’s code, one of [`changes`](/docs/codes#changes). |
| `route` | IDTrack’s code, one of [`routes`](/docs/codes#routes). |
| `decided_by` | IDTrack’s code: the kind of statement that decided the answer, one of [`decided_by`](/docs/codes#decided-by). |
| `agreement` | IDTrack’s code: how independent origins agree on it, one of [`agreements`](/docs/codes#agreements). |
| `what_to_know` | What to know before using the answer. |
| `line` | Its line in the table given, where the header and blank rows count, as a spreadsheet numbers its rows. |

A database added to the list has a column named after it, with the IDs that the genes of the row have there.

#### Columns of a file of pairs

The table of [two lists joined](/join) by which you merge your two data sets: a row for each pair, then the identifiers without a partner. The version and settings of the join are at its top, and the first line is the call that skips them.

| Column | What it holds |
| --- | --- |
| `key` | The Ensembl ID, with its version, of the gene that both identifiers lead to (a tie: each gene they share, parted by a semicolon). |
| `symbol` | The gene’s name at the target release. |
| `list_a` | The identifier in list A, as its own table writes it; empty where only list B has the gene. |
| `list_b` | The identifier in list B, as its own table writes it; empty where only list A has the gene. |
| `a_line` | The lines of list A that have the identifier, counted from 1 and parted by a semicolon. |
| `b_line` | The lines of list B that have it. |
| `found_by` | history: the two have different names or IDs; exact match and history: they are also equal; empty: a row without a partner. |
| `check` | What to weigh before using the row, such as a tie. |

#### Forms of a list

`kind` of each list of a join.

Codes: `list_kinds` of `GET /api/v1/vocabulary`.

#### Classes of a join

`report_class` of each row of a join.

Codes: `report_classes.join` of `GET /api/v1/vocabulary`.

#### Ways of joining

Each is a column of the join’s table.

Codes: `join_methods` of `GET /api/v1/vocabulary`.

#### What a way does with a row

The value of those columns.

Codes: `method_outcomes` of `GET /api/v1/vocabulary`.

#### Classes of a table of two releases

`report_class` of each row of the [crosswalk files](/docs/lists#crosswalks).

Codes: `report_classes.crosswalk` of `GET /api/v1/vocabulary`.

### Databases and releases

#### Kinds of database

`kind` of each database of an organism’s data.

Codes: `database_kinds` of `GET /api/v1/vocabulary`.

#### What an identifier is to its gene

`kind` of each identifier of two joined lists (`each_identifier`), at the releases it was read at.

Codes: `identifier_kinds` of `GET /api/v1/vocabulary`.

#### Dates of the releases

`sources` of a release’s date: the table of Ensembl that states its month.

Codes: `release_date_sources` of `GET /api/v1/vocabulary`.

## Documentation: [Limits](/docs/limits)

How to use an answer well, and what this server takes.

### Reading an answer with care

- Give the release a name was written at. Without it, IDTrack reads the name as today’s.
- Keep every gene of a tie, or choose by what your data measured.
- An inferred link is marked as one. Look at the place or the identifier it rests on, or switch such links off.
- Take one organism at a time.

The [documentation of the Python package](idtrack:limitations.html) goes into detail.

### What this server takes

On the pages a list can have 100 000 identifiers, and so can each of two lists to join. What is too long for one request goes in parts, and the page waits where the server asks it to.

One request to the API converts `batch_max` identifiers, dates `dating_max`, or joins two lists of `join_max` each. The search for one identifier ends after `search_seconds` or `search_states` steps, whichever comes first, and a whole request after `request_seconds`.

How often one address may ask is limited too. Requests that search, a minute: `rate_per_minute`. Search time, a minute: `rate_search_seconds`. Beyond either, the answer is `429` and says how many seconds to wait. The guide has [all limits](/docs/api#limits), and the API gives [those of this server](/docs/api/reference/limits).

### Browsers

The pages work in Chrome and Edge from version 117, in Firefox from 129 and in Safari from 17.5, on a computer and on a phone.

### Data and versions

The site, the API and the Python package carry one version number. Every answer names it with the digest of the graph, and [the page of each organism](/organisms/homo_sapiens) says when its graph was built and from which releases. A new release of Ensembl comes as a new graph with a digest of its own.

## Documentation: [Glossary](/docs/glossary)

The words of this site and of its answers, each with one meaning.

### What you bring

- **Identifier**: Any text that stands for a gene, a transcript or a protein: an ID, a name or a number.
- **Gene ID**: Ensembl’s name for a gene, such as `ENSG00000141510`, often with a version after a dot. An ID stays the same when the gene’s symbol changes.
- **Version**: The number after the dot, which rises when the model of the gene changes.
- **Symbol**: A gene’s short name, such as TP53, approved by a naming committee or written by a database.
- **HGNC**: The HUGO Gene Nomenclature Committee, which approves the symbols of human genes.
- **Synonym**: A name that a database records for a gene beside its own name for it.
- **Accession**: An ID issued by another database, such as NM_000546 or P04637.
- **Database**: A source of identifiers that Ensembl links to its genes, such as HGNC, RefSeq or UniProt. EntrezGene is its name for the numbers of NCBI Gene.
- **List**: The identifiers of one dataset, gene set or table.

### Time and place

- **Ensembl**: A public catalogue of the genes of many species, kept at the European Bioinformatics Institute. IDTrack reads its records.
- **Release**: One numbered edition of Ensembl, such as 116 of June 2026. There are several a year.
- **Source release**: The release an identifier was written at, whose meaning it is given. On the form: *Written at*.
- **Target release**: The release the answer belongs to.
- **Target database**: The database whose IDs the answer gives.
- **Range**: Releases in a row, written 74–75: those a list fits alike, or those an identifier is read at.
- **Assembly**: The genome sequence a release is built on, such as GRCh37 (also hg19) or GRCh38 (hg38).
- **Place**: Where a gene lies on an assembly: sequence, strand, first and last base. An *identical place* agrees in all four, once both genes are on one assembly.
- **Retired**: Said of a gene ID that Ensembl no longer lists. The release it was *last listed at* is the last that has it, and another ID may follow it.
- **History travel**: Following a gene from release to release by Ensembl’s own records.
- **Graph**: All identifiers of one organism and the links between them over all its releases, in one file.
- **Digest**: A fingerprint of what a graph contains. Equal digests mean equal data.

### How one gene follows another

- **Ensembl’s gene history**: The events Ensembl records between releases: a new version, a replacement, a split, a merge, an end.
- **Recorded link**: A step that Ensembl’s gene history states.
- **Successor by transcripts**: The gene that has the old gene’s transcripts, found by Ensembl’s own records of them.
- **Inferred link**: A step that IDTrack makes where Ensembl’s gene history and the transcripts name no gene, to the gene at the identical place or through a shared identifier.
- **Shared identifier**: One identifier that two genes have had.
- **Score**: Ensembl’s figure, at most 1, for how well a gene fits its successor.
- **Path**: The steps from your text to the answer.

### The answer

- **Status**: What came back, one of seven words.
- **Tie**: Several genes that the evidence cannot rank. All of them are returned. The API’s status `tie` also covers one gene with several IDs in the database you asked for, which the pages count apart.
- **Candidate**: Any gene the search reached.
- **Corroborated**: Two or three independent sources of evidence name the answer, and none names only other genes.
- **Single**: One independent source of evidence names the answer, and none contradicts it.
- **Contested**: One kind of evidence names only other genes than the answer.
- **Change**: What became of the name or the gene: unchanged, renamed, reassigned, replaced, split, merged or retired.
- **Warning**: A sentence that changes how far an answer can be trusted.
- **Note**: A sentence that only tells you something about an answer.
- **Other reading**: Another meaning of the same text. It never replaces the answer.

### Lists

- **Dated**: Said of a list whose range lies on one assembly and spans three years at most.
- **Crosswalk**: A table of the gene IDs of one release with their answers at another.
- **Copy**: A name that a single-cell tool made unique with a suffix, such as TBCE-1.
