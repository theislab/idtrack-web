What each code and each column of an answer, a table or a file says. `GET /api/v1/vocabulary` gives the same as JSON, and the codes of errors are in the [API's reference](/docs/api/reference#errors).
also: vocabulary, enumeration, values, legend

## What came back {#answer}

### Status {#statuses}
also: no gene, not found, unresolved, ambiguous

`status` of an answer, and the column `status` of a table and of a file. Under each code is what the pages call it. They show `tie` as two: several genes are a tie, and several IDs of one gene are not.

{codes:statuses}

### Change {#changes}

`change` of an answer: what became of the identifier between the release it was read at and the target release.

{codes:changes}

### Certainty {#certainties}
also: sure, reliable, trust, decide

`code` of `certainty`: whether one can go on with the answer. A list is counted and sorted by it.

{codes:certainties}

### Why it is not settled {#claims}

`because` of `certainty`: what leaves an answer to decide, or what there is to know of a `noted` one. `claims` of each of its `rivals`: a gene beside the answer, and what supports it.

{codes:claims}

## Warnings and notes {#notes}

`notes` of an answer, each with its `tone`. A table has all their codes in the column `notes`, and those of the warnings alone in `warnings`.

### Warnings {#warnings}

{codes:notes.warning}

### Notes {#facts}

{codes:notes.fact}

### Tones {#note-tones}

{codes:note_tones}

## How the text was read {#reading}

### Match {#match-steps}

The last part of `match`. `synonym:exact` is a synonym, written as the database writes it.

{codes:match_steps}

### Before the match {#match-prefixes}

Each part of `match` before the last.

{codes:match_prefixes}

### Other readings {#reading-reasons}

`reason` of each of the `other_readings`.

{codes:reading_reasons}

### Who had the text {#name-kinds}

`kind` in `had_by`: what a database gave the text to a gene as.

{codes:name_kinds}

### Forms of a text {#text-forms}
also: rsID, HGVS, variant, OMIM, probe set, genome position, not found

`form` of an answer: what a text that was not found is by its form. IDTrack read none of it; `identifiers` has what in it to ask.

{codes:text_forms}

## What the answer rests on {#support}

The column `class` of a table joins four of these with `/`: what decided, the agreement, the assemblies, and whether there was a fork, as in `record/single/same/no_fork`.

### Route {#routes}

`route` of an answer and of each candidate, with what the pages call it.

{codes:routes}

### What decided {#decided-by}

`decided_by` of an answer: the kind of [statement](#statements) that gave it.

{codes:decided_by}

### Agreement {#agreements}

`agreement` of an answer: whether independent [origins](#origins) name the same gene.

{codes:agreements}

### Origins {#origins}

`origins_for` and `origins_against` of an answer.

{codes:origins}

### Statements {#statements}

What each kind of evidence can say, in the order in which IDTrack asks.

{codes:statements}

### Rows of evidence {#evidence-kinds}

`kind` of each row of `evidence`, and the `links` of a candidate.

{codes:evidence_kinds}

### Two places compared {#place-classes}

`place` of a row of evidence.

{codes:place_classes}

### Two assemblies {#assembly-relations}

`assembly_relation` of an answer: the assembly of the release read, against the one of the target release.

{codes:assembly_relations}

### Fields of a candidate {#candidate-fields}

What each of the `candidates` has.

{codes:candidate_fields}

## The path {#path}

An answer has its `path` where the request says `explain=true`.

### Steps {#step-kinds}

`kind` of each of the `steps`.

{codes:step_kinds}

### Reasons of a step {#step-reasons}

`reason` of each of the `steps`, and of each step that was `refused`.

{codes:step_reasons}

### Shared identifiers {#shared-identifier-rules}

`through` of each of the `shared_identifiers`: why an identifier that two genes have had was taken as a link, or refused.

{codes:shared_identifier_rules}

### Places of two genes {#place-relations}

`places` of a step, and of each of the `shared_identifiers`.

{codes:place_relations}

## Lists and joins {#lists}

### Columns of a list's table {#standard-columns}
also: column names, header, TSV columns, table columns

The table the API answers a list with, and `standard_columns` of the vocabulary. A tie is told by `status`, not by a `;`. Several genes or targets are joined by `;`, but the two need not match place by place: equal targets are written once, and a gene without an ID in the target database is left out, as the note [`answer_gene_without_id`](/docs/codes#note-answer-gene-without-id) then says. Asked for `ensembl_gene`, a tie shows every gene. The last five columns are the API's own; the others are as IDTrack writes them.

{columns:batch}

### Columns of a join's table {#join-columns}
also: column names, header

The table the API answers a join with, which the page of [several lists](/join) also saves.

{columns:join}

### Columns of a list's file {#list-file}

The table of every answer that the page of a [list](/convert) saves, as TSV, JSON and the second sheet of its Excel file. Your own table is [a file of its own](/docs/lists#download).

{columns:list-file}

A database added to the list has a column named after it, with the IDs that the genes of the row have there.

### Columns of a file of pairs {#pairs-file}

The table of [two lists joined](/join) by which you merge your two data sets: a row for each pair, then the identifiers without a partner. The version and settings of the join are at its top, and the first line is the call that skips them.

{columns:pairs-file}

### Forms of a list {#list-kinds}

`kind` of each list of a join.

{codes:list_kinds}

### Classes of a join {#report-classes-join}

`report_class` of each row of a join.

{codes:report_classes.join}

### Ways of joining {#join-methods}

Each is a column of the join's table.

{codes:join_methods}

### What a way does with a row {#method-outcomes}

The value of those columns.

{codes:method_outcomes}

### Classes of a table of two releases {#report-classes-crosswalk}
also: crosswalk classes, table of all genes

`report_class` of each row of the [crosswalk files](/docs/lists#crosswalks).

{codes:report_classes.crosswalk}

## Databases and releases {#data}

### Kinds of database {#database-kinds}

`kind` of each database of an organism's data.

{codes:database_kinds}

### What an identifier is to its gene {#identifier-kinds}

`kind` of each identifier of two joined lists (`each_identifier`), at the releases it was read at.

{codes:identifier_kinds}

### Dates of the releases {#release-date-sources}

`sources` of a release's date: the table of Ensembl that states its month.

{codes:release_date_sources}
