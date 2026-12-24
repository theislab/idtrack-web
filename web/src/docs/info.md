The text behind each (i) of the site: a section for each, its place the key the pages name it by, at most 90 words, and at its end the section of the documentation that says more.

## Source release {#source-release}

The Ensembl release your identifier was written at. It matters because names move: NAA38 at release 75 (February 2014) is the gene now called LSM8, and today NAA38 is another gene.

Give a release (75), a range (74-75), or a year or a month (May 2014) and choose among the releases in use then. If you do not know it, the text is read at the target release or, if it is not there, at the last release that has it.

More: /docs/answers#from-release

## Target database {#target-database}

The kind of identifier you get back, such as the Ensembl gene ID, the approved symbol (HGNC Symbol) or the NCBI Gene ID (EntrezGene). IDTrack finds the gene first and then reads its IDs in this database, so your choice here never changes the gene.

A gene can have several IDs there, and you get them all. If it has none, the answer is the gene itself. Ensembl's transcript and protein IDs can be given, but not asked for.

More: /docs/answers#to-release

## Source database {#source-database}

The database your identifier comes from. Leave it empty unless one text means different genes in different databases. For example, 7157 at release 52 (2008) is the NCBI Gene ID of TP53 and also a Havana ID of another gene, so the answer is a tie until you choose EntrezGene.

Once it is set, a text that is no ID of this database has no answer.

More: /docs/graph#databases

## Inferred links {#inferred-links}

Sometimes Ensembl retires a gene ID and names no successor, and its transcripts lead to no gene either. IDTrack can then link the gene at the identical place or, last, one that had the same identifier. Such a link is always marked as inferred, with the place or the identifier behind it.

With inferred links off, such an ID has no answer.

More: /docs/answers#inference

## Status {#status}

*Not settled*, or two names such as *HBD or HBB*: your text can mean another gene too, and the lines above the drawing say which to take.

*No gene*: the data has the identifier, but nothing leads from it to a gene at the release you asked for. *Not found*: no release has the text. *Unknown version*: the ID is known, but not this version of it. The lines below name the next step.

More: /docs/answers#status

## Tie {#tie}

More than one gene fits, for example because Ensembl split the ID, and the evidence does not rank one above the others. IDTrack returns them all and does not choose for you.

More: /docs/answers#status

## The path {#path}

How your identifier reached its answer, over the releases from left to right. Each row is one gene ID, drawn for as long as Ensembl listed it, with its names above it.

The blue line is what IDTrack followed: solid along Ensembl's history, dashed to a successor by transcripts, dotted for an inferred link. *5 more merged here* counts gene IDs that the drawing leaves out; a press adds them. *Key* names every mark.

More: /docs/codes#step-kinds

## What decided the answer {#decided-by}

Four kinds of evidence can say which gene follows another. IDTrack asks them in this order: Ensembl's gene history, the old gene's transcripts, the identical place, and a shared identifier. The first that names a gene decides. If it names several, the answer is a tie.

If a later kind names only other genes, the answer stays but is *contested*, and those genes are listed for you to compare.

More: /docs/answers#evidence

## The genes reached {#candidates}

Every gene the search reached, with the answer first.

*Transcripts* says how many of the old gene's transcripts a gene has at the target release, such as 3 of 5. Where an ID stayed and its transcripts moved, this shows where they went. An empty cell means that IDTrack gives no number, not that the gene has none.

More: /docs/codes#candidate-fields

## How it was reached {#route}

What joins the gene your text named to the answer. *Same gene ID*: Ensembl still lists it. *Recorded link*: Ensembl's gene history leads to another ID. *By its transcripts*: that history does not settle it, and this gene has the old one's transcripts. *Inferred link*: IDTrack made it. *Read at* the target release: no history was followed.

More: /docs/codes#routes

## How it was read {#match}

How your text became an identifier of the data, at which release, and the gene it named there. *Exact* is the text as written. Otherwise the line says what was changed or assumed, such as the letter case, a separator or a newer version.

A *synonym* is a name that a database records for a gene beside its own. Several genes can share one, so check that this is the gene you mean.

More: /docs/codes#match-steps

## Other readings {#other-readings}

*Who had the name* lists every gene ID that a database gave your text to, as its symbol, a synonym or an ID, and at which releases. The genes of the answer come first. Press the releases to read the name as it was then.

*What else it could mean* lists the other ways to read the text itself, such as a symbol that a spreadsheet made a date of. They never replace the answer.

More: /docs/codes#reading-reasons

## In other databases {#in-other-databases}

The IDs of the answer's gene in every database a conversion can end in at the target release. Several IDs of one database are IDs of one gene, not rival answers: TP53 has 25 RefSeq transcripts at 116.

They are Ensembl's cross-references, so a database's own file can differ, for example where it changed after that release.

More: /docs/graph#databases

## When the list was written {#list-date}

Ensembl knew each name of your list for some years, drawn as its bar. The list fits the releases where most bars overlap. The band has the best of them and every release that a statistical test finds no worse, so it is wide where the difference may be chance.

Names are read as they are used today, but a list that Ensembl's own annotation wrote is read at its date. To choose, give a release, a range, a year or a month, or *Not known* for today.

More: /docs/lists#dating

## Copies and files {#files}

Your table comes back row for row, with the name, the ID and what happened beside each identifier. Every answer in full is a file of its own, with its version and settings. The Excel file has it all, on three sheets. A gene set has each gene once.

A copied column has a line for every row of your table from its first row of data, blank ones too, so paste it beside that row. The genes of a tie are parted by `;`.

More: /docs/lists#download

## How each list is read {#two-lists-dates}

Unless you say when a list was written, it is dated from its identifiers. A list of Ensembl IDs, or one that Ensembl's own annotation wrote, is read at its date. Other names are read as they are used today. If you know the release, choose it, because one name can mean two genes in lists of different years.

If you give several releases, a name whose meaning changed among them becomes a tie. A list *fits today* where the releases it fits include the latest one.

More: /docs/lists#join

## What the lines say {#join-classes}

A line is grey while a join of equal names or IDs still pairs the two rows, and blue from the release at which their gene has another. It is blue all the way where the two were never equal, such as a name and an ID.

A broken red line joins equal names of two genes. Check those first, then the ties. A broken grey line joins equal names that nothing shows to be one gene, for example because one of them leads to none.

More: /docs/lists#join-classes

## The files of a join {#join-files}

*Both tables joined* have every column of each, with `a_` or `b_` before its title. The file of pairs has a row for each pair: the gene as `key`, then the cell of each list and its line there. The rows without a partner follow. *For R* and *For Python* copy the lines that merge your two tables by the pairs.

IDTrack's table and report have every row of both lists, with what each way of joining does with it, for lists joined in one request.

More: /docs/codes#pairs-file

## The files of several lists {#many-files}

The table has a row for each gene: its ID as `key`, its symbol, in how many lists it is, and for each list its identifier and the chosen columns. Several rows of one gene share one cell, parted by `; `.

The file of identifiers gives the gene of each cell of each list. *For R* and *For Python* copy the lines that use it to make the same table of your own files.

More: /docs/lists#join-more

## Ways of joining {#join-ways}

The same two lists, joined by every way they allow: by gene ID, by name, by ID and then by name, by Ensembl's own record of its gene IDs, and by the history IDTrack follows.

*No partner* counts the rows a way leaves alone. *To another gene* counts the rows it joins to a gene that is not theirs by IDTrack's reading; nothing in such a table shows them. A way is left out where it has nothing to compare.

More: /docs/lists#join-ways

## Names by release {#names-by-release}

A line covers the releases at which a database gave a name to a gene. The gene's own symbol is the strongest mark, and a synonym is dotted. Where a name ends at one gene and begins at another it has moved, so it means different genes in lists written before and after.

IDs of the gene's transcripts and proteins are not names. To get those of RefSeq or UniProt, convert the gene to their database.

More: /docs/graph#names

## Where this data comes from {#graph-build}

All releases of an organism are in one file, the graph. Its content digest is a fingerprint of everything inside, so if a colleague's answer names the same digest, you both asked the same data.

A new Ensembl release makes a new graph with a new digest. Name the digest in your methods, beside the version of IDTrack.

More: /docs/graph#graph

## Databases by release {#databases-by-release}

You can convert to a database at each release at which Ensembl linked it. Each line covers those releases, and a gap is Ensembl's: a source can start late, stop, or be renamed.

Press a database to convert to it. Some come twice, once with their IDs and once with their labels, as CCDS and miRBase do.

More: /docs/graph#databases

## Every gene ID, release by release {#layers}

Each release adds a layer: the gene IDs it is the first to list. The layer thins as later releases drop them, and those it lost are under the line. So the right edge shows how much of each year's IDs is still listed today.

Every ID is counted once. A few vanish and come back: they stay in their first layer, and count as gone while no release lists them. The lowest layer is where the data begin, so its IDs may be older.

More: /docs/graph#history

## Ensembl's events {#events}

What Ensembl recorded about this ID from one release to the next: that it passed into another ID, was split into several or was merged with others. Each event links to those IDs, with Ensembl's score where it gave one.

An ID that ends without such an event was retired, and Ensembl names no gene after it. A conversion then asks where its transcripts went, then its place, and last the identifiers it shares.

More: /docs/graph#events
