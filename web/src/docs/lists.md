How to read a gene list at its own release, convert it, and join it with another.
also: gene list, batch, bulk, column of names

## How is my list read? {#read}
also: symbols, gene IDs, known release, not known, today

| You have | It is read | To change that |
| --- | --- | --- |
| Symbols, as papers and databases print them | as they are used today | Give the release, the year or the month |
| Names of a table that Ensembl's own annotation wrote | at the releases the list fits | Choose *Not known* to read it as today |
| Ensembl IDs, for half of the list or more | at the releases the list fits | Choose *Not known* to read it as today |
| A list whose release or year you give | at the releases you name | Choose *Not known* to read it as today |

## When was the list written? {#dating}
also: which release, unknown release, what year, how old, date, annotation version, GTF, infer the release

```dated
dataset_names
The gene names of a public single-cell sample, GEO GSM4134617, each a line over the releases that knew it. The band marks the releases that fit them alike, 76 to 89 (2014 to 2017).
```

Nobody wrote a date on this list, but its names give one. Names come and go with the releases of Ensembl, so a list fits the [[release]] it was copied from better than any other.

IDTrack counts how many of your identifiers each release has. The band is the [[range]] of the best releases: those with the most, and those with so nearly as many that the difference may be chance. Each name has a bar over the releases that knew it. A name without a bar is only a synonym, or no release knows it as written; many of these mean a mixed list or another organism.

A whole dataset gives a closer date than thirty names. The gene IDs of pbmc3k, a public file of 10x Genomics from 2016, fit releases 74 and 75 alike and the names beside them fit 75 alone, so the file was written at 75 (February 2014). The IDs of pbmc_1k_v3, from 2018, fit 92 and 93, and its names 93 (July 2018). Neither file says its release.

The rule behind the band is a sign test: a release is left out only where it has significantly fewer than the best one, at the level 0.05, with IDs and names counted apart. The list is called [[dated]] where the range is on one assembly and spans three years at most. A synonym is not counted, because a table of that release would have written the gene's own name. The package's page on [dating](idtrack:dating.html) states the whole rule.

### Why is the date missing or surprising? {#undated}
also: no date, wrong date, cannot be dated, mixed list, short list

*The list is short.* Fewer than 10 different names are not dated. Names that never changed fit every release, and old names say more: GNB2L1, NAA38, MLL, C10orf2, FAM123B, SEPT2, MARCH1, WDR67, KIAA1199, GPR56, CCDC19 and HIST1H4A fit releases 48 to 80, from 2007 to 2015. That is still too wide to be a date.

*You know the year.* Give it, because what you know is better than a range we find. With 2012 the same twelve names fit 49 to 69: only the releases published by then are left, and of those none more than four years older.

*The list was made from GRCh37 (hg19) after February 2014.* Ensembl froze the genes of GRCh37 at release 75, so a GRCh37 list of any later year is dated 74 or 75. Its names are those of that release.

*The list was put together from several releases.* No release has all of it. Date and convert its parts one by one.

### Is it read as today, or at its date? {#undated-rule}
also: wide range, bracket, clone names, annotation, GTF, choose the release

Names are read as they are used today, but a list that Ensembl's own annotation wrote is read at its date.

*As today*, a name has the meaning it has at the target release or, if it is not there, at the last release that had it.

*Ensembl's own annotation* shows by the names. Ensembl calls a gene without a symbol after its clone or its family of RNAs, and no name authority gives such a name. Where these are 10% or more of the names, the list is read at the releases it fits. So is a list of Ensembl IDs; where a list has both, it counts as one of IDs if they are at least half of it.

*At its date*, each identifier is read at every release of the range that has it. Where those readings differ, the answer is a tie, and a warning says which release gives which gene. So the range is read only where it spans at most 30 releases and does not include the target release.

The page always says which releases the list fits and how its names are read, with a band where it is read at them and an open bracket where it is not. If the list is read as today and fits other releases, one press reads it at those.

A list read as today can have names that were another gene's at its own date. The page puts these first under **To decide**, each with both genes: ZIM2 has its own gene today, and from release 48 to 64 it was the name of the gene now called PEG3. A name counts as such where the other gene had it, and the gene of the answer did not, at half or more of the releases that the list fits. One press keeps today's genes for all of them.

```facts
list GNB2L1 NAA38 MLL C10orf2 FAM123B SEPT2 MARCH1 WDR67 KIAA1199 GPR56 CCDC19 HIST1H4A: 48-80 undated
list GNB2L1 NAA38 MLL C10orf2 FAM123B SEPT2 MARCH1 WDR67 KIAA1199 GPR56 CCDC19 HIST1H4A written 2012: 49-69 undated
```

## What can I paste? {#paste}
also: upload, open a file, drag and drop, file format, import, CSV, TSV, TXT, Excel, XLSX, XLS, spreadsheet, GMT, gene set, date, March, Sept, duplicates, order, prefix, how many

Paste one name a line, a column or a whole table of a spreadsheet, a gene set file, or names in a sentence. Or open or drop a file: text, CSV, TSV, GMT, an Excel workbook (`.xlsx` or the older `.xls`), or a gzip of these. The page says how many identifiers it read and from which column or sheet, and you can choose another.

A file stays in your browser, and only the identifiers read from it are sent. The server does not save them, and the converted list is kept in this browser alone.

Order and repeats are kept, and your table comes back row for row. A row without a name keeps its place.

A list can have up to 100 000 identifiers. The page sends a long one in parts of {limit:batch_max} and shows the rows as they are answered. A file you take before all of them are has `partial` in its name. If the server is busy or your connection is lost, the page waits and then goes on from there.

### What is recognised in a cell? {#forms}
also: UniProt, FASTA, MaxQuant, DIA-NN, FragPipe, GENCODE, GFF, GTF, HGVS, variant, ClinVar, ANNOVAR, GEO, Affymetrix, bar, pipe, colon, bracket, prefix, accession, HGNC ID, MGI ID, decoy, contaminant, spike-in, Excel date

Many files write more than the identifier. The page shows one of each kind with what it read, and your table keeps the cell as it was.

| In the file | Read as |
| --- | --- |
| `1-Mar`, a gene name that a spreadsheet changed | not found; the result offers the genes it can have been |
| `Aug-01`, in an old workbook whose dates are four years and a day off | `Sep-05`, so SEPT5 is offered |
| `TBCE-1` beside `TBCE`, a name that a single-cell tool numbered | a [[copy]] of `TBCE`; alone it is not found |
| `DDR1 /// MIR4640` or `ATP5B;ATP5A1`, several names | each of them, with their answers in the one row |
| `GRCh38_TP53`, a prefix that a pipeline adds; quotation marks, spaces, bullets | the identifier alone |
| `sp\|P05787\|K2C8_HUMAN`, a protein in UniProt's FASTA, with or without its description | `P05787` |
| `ENST00000832824.1\|ENSG00000290825.2\|…`, a transcript in GENCODE's FASTA | `ENST00000832824.1` |
| `gene:ENSG00000186092`, a feature in Ensembl's GFF | `ENSG00000186092` |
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

```facts
1-Mar: not_found, spreadsheet_date
TBCE-1: not_found
```

## What does the result say? {#table}
also: columns, columns of my file, certainty, to decide, table, filter, sort, result, choose a gene

```converted
GNB2L1 SELT CD3E from 75
Three rows of a list of 2014. CD3E kept its name. Of the others the blue line leads to the new one.
```

The title says which years the list is from and how many of its names lead to one gene today, not counting those left to decide. Below it each name keeps its bar, now with the name and the ID of its gene. Where the bar ends earlier, a blue line leads on, because the gene has another name since. The rows are in the order of their dates; one press puts them in your own order, and **By a column** sorts them by a column of numbers, such as a fold change.

Each count above the rows shows its part alone:

- **To decide**: names that can mean another gene, ties, and names without a gene for which one can be proposed. Begin here. Each row names the other gene and why.
- **Good to know**: answers you can use, with something said of them.
- **Renamed**: names their genes once had.
- **By another name**: a synonym, such as CD45 for PTPRC, the name of a clone, such as RP11-1036F1.1 for RPL14P2, or a symbol that is another gene's now.
- **Of unknown certainty**: rarely, the server cannot say how sure an answer is. **Ask again** asks for those rows alone.

Press a row to read what became of the name, what contradicts the answer, and its path. The bar is hollow at the releases where the name was another gene's. *The whole answer* leads to the evidence.

To decide a row, press "Use this one": your gene is then in every copy and file, marked as your choice. One press takes all the dates that a spreadsheet made of one gene each, and another keeps the gene ID you gave in every tie where Ensembl still lists it.

In another database a gene can have several IDs, or none. That is no tie, because the gene is known. Two counts above the rows show these genes alone, and a file has every ID in one cell. Press the row to take one of them.

## Why do several rows have one gene? {#shared}
also: duplicates, duplicated genes, merged genes, collapse, sum counts, same gene twice

A list that names both GNB2L1 and RACK1 names one gene twice, because the second name replaced the first. Two rows also meet where Ensembl merged their gene IDs. In a count matrix they are now one gene, and you add them, keep one or leave both. **Share a gene** above the rows shows them together. In a file, `same_gene_as` names, beside each identifier, the others that lead to its gene. The package's page on [count matrices](idtrack:harmonization.html) shows how to do each.

## What can I take away? {#download}
also: download, export, save, copy, gene set, GMT, enrichment, share a list, link, history of lists, methods section, citation, workbook

{info:files}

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

The last 20 lists you converted are kept in this browser alone, until you press Forget or the browser clears its storage. Each has an address, but in another browser that address opens nothing. To send a list to someone else, use "Link to this list" under Copy. The link contains the list itself and how it is read, after a `#`, which a browser never sends to a server.

## How do I convert a whole release? {#crosswalks}
also: all genes, every gene, a list of all genes, whole genome, mapping table, bulk download, conversion table, crosswalk

Take a [[crosswalk]] file instead of the form. They are published with each release of IDTrack, and where a server gives their addresses, [the page of the organism](/organisms/homo_sapiens#files) lists them. A file of a whole release, such as 84, 93 or 102, has all its gene IDs with their answers at the latest one. Others have the IDs that ended between one release and the next. The [package](idtrack:crosswalks.html) makes such a table of any other release, and its page describes the columns. The [class](/docs/codes#report-classes-crosswalk) of a row says what became of its gene ID.

## Why join by gene, not by name? {#join}
also: two lists, tables, compare, compare lists, intersect, merge, overlap, match, combine, common genes, Venn, meta-analysis

A join by name loses genes without a word: a list of 2014 says GNB2L1, a list of today says RACK1, and the two never meet. The other error is worse: both lists say NAA38, and they mean two genes.

```joined
CD3E GNB2L1 NAA38 AL669831.1 from 75
CD3E RACK1 NAA38 AL669831.1 from 98
Two short lists, of 2014 and 2019. [Several lists](/join) opens with twenty genes drawn so.
```

### What do the lines say? {#join-classes}
also: colours, legend, lost, gained, renamed

{info:join-classes}

The line of a [[tie]] can part, because it leads to several genes. A bracket joins several rows of one gene. Press a line to see the history of both identifiers. What only one list has is under the drawing, with the reason, and [IDTrack's report](/docs/codes#report-classes-join) gives every row a class.

### How is each list read, and what is paired? {#join-rows}
also: several rows, duplicates, how many, limit, dates of two lists

{info:two-lists-dates}

Each row is then followed to one target release, and two rows are paired where they reach the same gene. A gene counts as in both lists where at least one of its rows leads to it alone; the headline says how many rest on a tie.

*Names that were another gene's* when the list was written are marked on their pair, *was PEG3's* beside ZIM2, and come near the top. One press joins the list again as it was at its date.

*A date that a spreadsheet made of a name* has no gene in a join. Convert that list alone first, choose the gene of each date, and open its file here.

*Repeats* of an identifier are drawn once, with their count. Different identifiers of one gene, such as its transcripts, are paired each with each.

*What a join of equal names or IDs would find* is said too. Names are compared with names and IDs with IDs, whichever column is converted.

*A gene on a haplotype or a patch* has an ID of its own at Ensembl, as HLA-DRA does. It is paired by the gene of the same symbol on the reference sequence, and the page and the file say so.

*Two ties that meet*, such as Y_RNA in both lists, share hundreds of genes, so their pairs are counted apart. So are contaminants, decoys and spike-ins, which are no genes of the sample.

*Long lists*: two of up to {limit:join_max} identifiers are joined in one request. Longer ones, and those that fit too many releases for one, are converted in parts and joined in your browser. The page then draws the first hundred lines and leaves the rest to the file. The package also [compares the ways of joining](idtrack:joining.html) lists of this length. A finished join is kept while the page is open, so take its files with you.

### How do I join more than two lists? {#join-more}
also: three lists, four datasets, several tables, meta-analysis, combine studies, share a join, link, atlas, common genes, intersection, overlap

Drop up to eight files at once, and they fill the lists in their order. *Add a list* gives a place for one more, and *An earlier list* fills it with one you converted before, with its table and the genes you chose in it. When you change one list, the others keep their answers.

The answer is a table with a row for each gene and a column for each list, the genes of the most lists first. Press the head of a list to have its own order. The fold change and the p value of each table are beside its identifiers where their titles say so, and *Columns* chooses any others. A gene on several rows of a table has all of them in its cell, as *1.5; -1*: none is dropped and nothing is averaged. These columns stay in your browser.

Genes are joined by the rule for two lists: each list has an identifier that leads to the gene, and at least one of these leads to it alone. A tie that no list settles is kept apart, and so is a name without a gene.

The headline also says how many of the genes in two or more lists a join by name would miss. A gene absent from a list may have been left out of it, for example by a filter for expressed genes. It is not lost.

To send a join to someone else, use *Link to these lists* under *Copy*. It contains the identifiers of each list, its counts and where it is read, after a `#`, which a browser never sends to a server.

{info:many-files}

## How do the ways of joining differ? {#join-ways}
also: join by name, join by ID, methods, naive join

{info:join-ways}

The sentence for your Methods is under *Cite*: where each list was read, how many genes are in both, and how many pairs only the history found.

IDTrack's table, one of the files to download, has a row for every row of both lists. [Each way](/docs/codes#join-methods) is a column with one of [three outcomes](/docs/codes#method-outcomes), and [its other columns](/docs/codes#join-columns) say what the row is.

## What do counts add to a join? {#join-counts}
also: expression, sum, matrix, counts

Paste the total count of each gene as a second column, and every way of joining is also compared by the share of the counts it keeps, because a join can lose few rows and much of the signal. A column is read as counts where its title says so, or where it has whole numbers and its title says nothing else, such as a rank or a logarithm. You can choose another, or none. The counts change no answer.
