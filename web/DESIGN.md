# The design of IDTrack's web app

**The site is a printed scientific plate that answers.** A plate has one subject, exact marks, a key, and paper around it. Nothing on it is there to decorate, and nothing on it needs an apology.

This document says how the site looks and behaves, and why: the ten rules, then what holds on every page, then each page with what is its own. Sizes and lists stand in the files it names, whose comments say the details. The commands and the tests are in [SETUP.md](../SETUP.md), sections 14.2 and 14.4.

## The ten rules

1. **One page, one question.** A page is named by the question it answers, opens with the means to ask it, and is quiet about everything else. What a page is for is clear in three seconds at any width.
2. **The answer first, then what it rests on, then the drawing, then the detail.** A reader may stop at any depth and leave with something true. How sure an answer is stands beside the answer, never behind a press. Where the drawing leads to the answer, as for one identifier, it holds the answer, so that nothing is said twice.
3. **Every mark is a datum.** Lines, ticks and colours come from Ensembl's record or from IDTrack's answer. Hue names a kind of evidence or a state and nothing else; everything else is ink on paper. Colour is never the only code.
4. **Space is composed, never left over.** Twelve columns, a unit of 8, one left edge from the masthead to the footer. White space sets the subject apart. A screen that is half blank because nothing was thought of for it is a defect, as a crowded one is.
5. **Three faces, three jobs.** The serif says what a page or a section is. The sans speaks. The mono is data: identifiers, releases, counts, code. One scale of sizes, three weights, no exceptions made by eye.
6. **Hairlines, not boxes.** Parts are told apart by space first, a hairline second, a surface last. A box means a field, a button or something that floats. No shadow on the page, no gradient, no glass, no glow.
7. **The look tells what a press does.** A link is underlined and goes somewhere. A button is a box and does something here. ▾ opens a choice. › opens more in place. (i) opens an explanation, on a press alone. One press deep, never a fold inside a fold.
8. **Say it as you would to a colleague at the bench.** Name the thing, the release, the evidence, the next step. One word for one thing on the whole site. No sentence that only repeats its heading, no promise, no adjective that a referee would strike. A term a newcomer may not know has its (i) beside it.
9. **Motion tells or answers.** What was followed is drawn once, along time, because it happened along time; a surface moves a little because it was pressed. The home's rings grow once, in the order of the releases. Nothing moves to be looked at, and nothing keeps a reader waiting.
10. **The same everywhere, and whole everywhere.** One component for one job. Every state is designed: empty, waiting, refused, offline, very long, very narrow, dark, printed. What the page shows, the API returns, under the same names.

**When two rules pull apart:**

- **Truth before beauty, beauty before completeness.** What would mislead goes, however handsome. What is true but not needed here moves to where it is needed.
- **Raise by order, not by addition.** A buried feature surfaces by standing where its moment comes (dating when a list is pasted, a method's sentence when a result is exported), not by one more control on the first screen. For every element that arrives, look for one that leaves.
- **A newcomer reads the page; an expert reads the line.** Defaults are right for the newcomer. The expert's controls are one press away, in the same place on every page, and in the address.
- **If it needs a manual to look at, redraw it. If it needs a word, give it the word.**

**The test.** Print any screen in black and white and lay it beside a page of a good journal. It should hold its own, and a colleague who picks it up should be able to say what it shows.

## The system

Every measure of the site is a token of `src/styles/tokens.css`. `stylelint.config.js` refuses a space, a size or a weight that is none of them, and `tests/typescale.test.ts` and `tests/media.test.ts` hold what it cannot read.

### The column and its axes

- **Every page is one column in the middle of the window**, and the masthead and the footer stand on it too, so their words never move between pages.
- **The column has twelve parts and three upright axes**: its left edge, the start of its third part (`--axis-3`) and of its fifth (`--axis-5`). What begins on a page begins at one of them.
- **The room before the third axis is the gutter** (`components/figure/gutter.ts`), for the labels of a plate's rows and a page's contents, never narrower than the longest gene ID. Below `split` there is none, and its words stand over their row.
- **A text keeps a measure of about 76 characters** (`--measure`), because a longer line is hard to read; a plate and a table take the column.

### Windows

A stylesheet asks for a window by a name of `src/styles/media.css`, and the code by the same name in `lib/media.ts`; neither writes a number.

| Range | What the page is composed as |
| --- | --- |
| `phone`, `slim` | One column; on a phone wide tables are cards, and what a press opens is a sheet |
| `split` | The sections in the masthead, and the gutter |
| `desk` | A page's contents in the gutter beside its text |
| `full` | The whole sheet, with notes in the margin |
| `large`, `vast` | A wider column, a larger home title and lede |

A tablet held upright (`--upright`) has the home of the printed sheet: the words, then the disc across the window, then its key. A low window (`--low`) has a smaller title and less space round it, because its height belongs to what the page is for. `e2e/walk.spec.ts` walks the pages over the widths between, and fails on text cut, a page that scrolls sideways, a drawing that jumps in height, and anything that moves at rest.

### Type

Inter speaks (`--font-sans`), Source Serif 4 names a page or a section (`--font-display`), and JetBrains Mono is data (`--font-mono`): every identifier, release, digest and count, in figures of one width. Nothing is set outside the one scale, in any stylesheet or figure.

| Token | Used for |
| --- | --- |
| `--text-2xs` | the floor: the numbers and labels of a drawing, nowhere else |
| `--text-sm` | tables, captions, notes, labels, controls, a figure's names |
| `--text-md` | running text; the lede on a phone |
| `--text-lg` | a panel's title, the lede, the documentation's text; an ID of an answer of a few genes |
| `--text-xl` | an ID of an answer of one gene; a section's title in the gutter of a page of text, and everywhere below `split`; the lede from `large` |
| `--text-2xl` | a section's title over its section; the page's title below `split` and in a low window |
| `--text-3xl` | the page's title, the largest text of its page; the title of the home's second plate; a name in the drawing of an answer, where it has the room |
| `--text-display` | the home's title |

- **The serif is a cut of its own**, "IDTrack Serif": Source Serif 4 at its display size, whose thin strokes are drawn for a title. `scripts/fonts.py` makes it, and names it so because the face's licence asks another name of a changed version. It also cuts the slanted plain letters of the sans to a small file, because the name of a species is on most pages.
- **Headings have three tiers**, a page's title and a section's in the serif and a panel's in the sans. `app.css` sets them once, and a page's stylesheet only places them. A section's title that stands in the gutter beside its content, on a page of text and under an answer, is a step smaller than one over it. A part of a drawing (a group of a gene's rows, what each release changed) is named in the drawing's gutter as its lanes are, in the sans, though it is a heading to a screen reader. A section that shares the drawing's rule, as *By database* on Names, keeps the serif.
- **An identifier in running text is fitted to the text's x-height** (`--font-mono-fit`), so that the line reads as one. A gene ID is never broken over two lines.
- **The marks of print** (’ “ ” …, and the narrow space in 25 000 and before %) are set by one function (`typeset`) in the documentation and in the API's sentences, and written as such in a page's own strings (`tests/hand.test.ts`). Code, addresses and what a file says of itself keep the straight mark.
- **A face that is on its way moves nothing**, because its fallback is scaled to its measures (`app.css`, "Faces").

### Tidiness

- **The distances between a page's title, its lede, its blocks and its sections are tokens** (`--rhythm-*`), so a page's stylesheet sets no margin of its own for them.
- **There are three kinds of box**: a field, a button, and what floats over the page, which alone has a shadow. A figure has no frame, a fact no tile, an answer no card and a notice no ground, because space and a hairline already part them.
- **Controls have three heights**: beside text, standard, and a page's main action with its field. Under a finger a target takes at least `--finger`, and so does a link that stands in a line of its own (`controls.css`): its reach grows and nothing round it moves. The lines of links on a phone's home are as tall as that, because they follow each other.
- **There is one table** (`app.css`, "Tables"): hairlines between rows and no frame. One that does not fit scrolls in its place and says so, or on a phone becomes a card a row.
- **There is one underline**, solid, and it is a link's. A word that needs an explanation has an (i) or is explained on the page, never a dotted line.

### Colour

| Token | Meaning |
| --- | --- |
| `--hue-history` | What was followed, from where an identifier is read to where it is answered |
| `--hue-external` | The identifier asked, wherever it stood for a gene (its words in `--ink-asked`, a step darker, for the green band under them); in a table's mark, an external database |
| `--hue-event` | A split, a merge, or both |
| `--hue-handoff` | A change of genome assembly |
| `--accent` | What is live: the focus within a control, a selection, the light on the masthead's line while a page waits |

- **One hue stands for one thing, and everything else is ink.** A converted answer and a primary action are ink, because neither is a kind of evidence.
- **Lines have three weights** (`--thread-1` to `--thread-3`): rules and the context; a gene; the path followed.
- **Both themes are designed**, each with its own hues. A first visit is in the light one, whatever the system is set to: the answers are read beside papers and printed, and a figure is saved on light ground, so it looks as it did on the page. The dark theme and the system's are one or two presses away, and the choice is kept.
- **Colour is never the only code**: each kind of step has its own mark, and a state its shape and its word. `tests/palette.test.ts` computes the contrasts, and that the hues stay apart for colour-blind readers.

### Focus and motion

- **Focus is one ring everywhere**; inside a figure the drawing rings the element itself (`.fig-focus`).
- **A press may give no focus**, because Safari on a Mac gives a pressed button none. So what a press opens asks `lib/pointer.ts` for its opener, and nothing closes because the focus left during a press.
- **A field's text is larger where a finger types** (`--field-text`), or Safari on a phone enlarges the page. What a finger opens takes no focus into its field, because the keyboard would cover the list (`byFinger`, `lib/pointer.ts`); opened by the mouse or the keys it does.
- **The page reaches the window's edges and keeps its words off them** (`viewport-fit=cover`): `--edge` is never less than the inset of a phone held on its side, and what stands in the window's foot keeps the home bar's.
- **Every `:hover` style stands under `@media (hover: hover)`**, or a tapped control keeps it.
- **No mark moves through a false value.** No number counts up and no bar grows; what arrives fades in at its place (`arrive`, `app.css`), and what closes fades out (`leave`). `tests/hand.test.ts` holds that every animation a stylesheet calls exists. Under reduced motion everything is still.

### A page of text

The documentation, the API's guide and reference, About and the legal pages have one form (`components/TextFrame.tsx`, `styles/docs.css`).

- **The heads stand in the gutter, and what they head begins at the axis where the rule of a drawing begins.** Text, drawings and the second column of every table hang from that one line, so the page is found by running down its left, and the room at the right is a margin. Below `split` the heads stand over their text.
- **What needs the whole width stands under its head**: a drawing, a table, a request beside its words. A table of one text ends where the running text ends, and a first column of codes or addresses longer than the gutter takes twice its room (`lib/docs/table.ts`).
- **A note stands in the margin** from `full`, beside the words it belongs to.
- **A number stays on the line of its word** (`components/Line.tsx`, `lib/typeset.ts`): a release, a version and a year with the word before them, a range, and two numbers said together ("75 and 76", "3 of its 5"), in every sentence of the site. The style keeps them together, never a character, so what is copied is as it was written.

### Notices, empty states and waits

- **A notice** stands between two hairlines, a failure's in the danger ink, its title in the gutter and its words from the rule's axis. It says what happened, what that means and what to do, and offers the press that does it. **An empty state** is one quiet sentence: what would stand there, and how to get it.
- **What no release has is not drawn**: the title says it, one sentence says what to do next, and a link leads on where one helps.
- **A wait holds its place.** What was asked stands as the title and the plate's rule under it, so that nothing moves when the marks come. No bar and no grey block stands for what is not known yet.
- **A wait shows once** (`lib/pending.ts`): one light on the masthead's hairline, for what was asked. A part under an answer that is read beside it says its own wait in its place (`aside`, `lib/useRequest.ts`), so that the light is out while the answer's line is drawn. What takes long says so in its place and offers to cancel; after eight seconds without an answer it says that none has come yet (`QUIET_MS`). Why it takes long is said only where the server is known to be searching.
- **A page promises only what is planned.** What is said of a question without an answer is read from its plan (`nextAskOf`, `components/Waits.tsx`), so no sentence can promise what nothing will do.

## The masthead and the footer

- **The masthead** (`components/shell/Masthead.tsx`) is one line of words on the page's own paper: the name, the five sections from the third axis, the organism, the search and the theme. Below `split` the sections stand behind one button. Where the window cannot spare its height it goes with the page, and comes back on a scroll up.
- **Every page is a row of one table** (`lib/pages.ts`; the documentation's are `docs/order.ts`): its address, its name in the navigation, its title, its section, its sentence for a search engine and its other words for the search. The masthead, the keys of the ways, the search, the tab and the foot read it, and a page that no part draws does not compile. A section whose word is no page's address (`/explore`) leads there to its first page, as the word does.
- **The organism is chosen here and nowhere else**, so no form asks it again. An address that names an organism the server does not hold is answered from no other's data: every page then says so in the same words, keeps the address, and offers the question for the data in view as one press (`components/OrganismNotHeld.tsx`). The menu also lists, from IDTrack's own list, those the server does not hold yet (`comingOrganisms`); they stand under the words "Coming soon", in every window, as names to read and nothing to press.
- **"Server busy"** stands there only while a search would wait, in two answers of the server running, so that a moment's work never makes the word blink. It opens the card "Server load", as the footer's words do.
- **The footer** (`components/shell/SiteFooter.tsx`) says what the site runs and who makes it, beside the ways on.

### The six ways of working

*Convert* and *Explore* hold three ways of working each: one identifier, a list, several lists; a gene or name, an organism, how IDs change. They are what the site can do, so they are in sight on every page that works and one press away on every other.

- **Each way is a key** (`components/ways/WayKey.tsx`): its name, one line that says what it does, and its drawing. The line is of the page's row in `lib/pages.ts`. It names nothing that a server may not have, since the build draws it before any server has answered: the tables of an organism are named on its page, where they are.
- **The three of a section stand at the head of its pages** (`WaysHead`, `components/shell/Ways.tsx`), on four columns each and in one order, so that the hand which found one finds the next there. The two others are keys, large and with their drawings. **The way in use is the page's title**: its name in the size of a title, with one line under it that says more than the key did where there is more to say. Its box has no floor: one line of ink runs under the keys, up and round the title, and the page hangs from it. It has no drawing, because the page is the picture. The title of an organism's page is the organism, over the count of its gene IDs.
- **Over an answer they are folded to their names**, because there the answer's own sentence is the title. The one in use leads back to its empty page.
- **In the masthead *Convert* and *Explore* open their keys** (`components/ways/WaysPanel.tsx`), at the places they have on the pages, over any page. The press goes nowhere by itself, since a word that led to one way would hide two; with a key held it is a link to the section's first page. The other word changes the keys in place. Any way is two presses from anywhere, and until its page can be drawn the keys stand, so that they go on as that page's own.
- **They take along what is in hand** (`lib/ways/inHand.ts`): over GNB2L1's answer the key says "A gene or name, with GNB2L1" and opens its page, and over a name *One identifier* converts it. What is typed and was not sent counts too, so nobody types a name twice.
- **On a phone the two others share one row**, their names over their drawings without words, and the title stands under them over the whole width. The masthead's words are one button, *Menu*, whose sheet has all six ways in rows, then the other sections and the theme, on one screen.

## The figure grammar

Every figure draws with one grammar (`src/components/figure/`, `src/components/life/`). A mark that means one thing is drawn one way everywhere, so a reader learns it once.

- **The plate** (`Plate.tsx`) holds every picture: the drawing on the bare paper, and its signature line with the Key, what a reader takes away, and the claim, which says in one line what is drawn, with its (i). The line stands under the drawing on every page, as under a figure in print, however tall the drawing is. It stands at the head only of a plate that has as many rows as the data: a list, a table, and an organism's two drawings, which show every gene ID it ever had and every release. Under those the Key would be windows away.
- **The Key** is on every figure that draws marks, first on that line. It opens the legend beside the drawing where there is room, else at the line. Its entries are generated from the marks the figure draws, and no mark is drawn that has none (`tests/figureKeys.test.tsx`). Its state holds for every figure of the visit.
- **A label is measured before it is placed**, by order of priority, where it touches no other label, no mark and no line. One that fits nowhere is left out, and said in a note and in the figure's text alternative. A life places its labels in `lib/life/rows.ts`, the rule in `components/figure/rule.ts`, Explore in `lib/explore/`.
- **A figure is one tab stop** (`roving.ts`), and the arrow keys go along its elements. Pointing at an element shows the same note as focusing it, with its exact values (`FigureNote`), and the note is also the element's name to a screen reader (`lib/note.ts`). The words drawn are then hidden from it, because each is said by a mark or a sentence.
- **A figure is laid out for its frame's width** (`lib/useWidth.ts`), read before the first paint, so its text is never scaled and its frame keeps its height. A canvas takes its box's size, never its backing store's, or it does not follow a window that narrows.
- **In forced colours** every mark takes the system's text colour, and the shapes keep the kinds apart.

### The rule

Every axis of releases is one component, `ReleaseRule` (`ReleaseRule.tsx`; its marks are in `rule.ts`), at the head of its plate. From its top it has the assemblies' names, each where the assembly begins; the words of the question, each over its post; the axis, a column of equal width for every release; and the release numbers with their years, both in the middle under their tick. Where there is no room for all, the first, the last and those of the question come first, and an assembly whose name does not fit whole before the next is not named. A line of an assembly or of a post goes on through the plate, but never through a text.

- **It begins at the third axis on every page**, so between two pages it stands still and only the subject changes. Where nothing stands beside an end, on a phone at both, the axis stops short of the edge by what half a year needs (`gutter.ts`): the last label ends on the page's column, and no text runs out of its figure. Over a plate taller than the window it stays under the masthead, where its head leaves room enough.
- **It gives its plate `width`, `gutter` and `scale`.** Rows, layers and words are laid out from these and measure nothing themselves. A width of 0 is a frame not measured yet, so draw nothing and keep the room.
- **Waiting**: `PlateWaiting` is the same rule with nothing under it, drawn without a request, with the posts the address names. The plate that comes takes its place without moving the axis (`arrival.ts`).
- **One plate has one rule**: what belongs to the same subject stands under it.

### The dial

Where a release is turned to and not only read, the axis is an instrument (`components/ways/Dial.tsx`, whose head says how it is used): the same axis with a knob on it, and a post from its date down through whatever stands on its scale.

- **It is a native range**, so the arrow keys, Home, End and a screen reader turn it, and ‹ › go one release at a time. A press or a pull anywhere on a drawing under it turns it too, because the drawing is what the hand wants to reach. A finger turns it only along the axis; up and down it scrolls the page.
- **Its date goes with it**, the month in the serif at one side of the post and the release at the other, so that no longer name moves the other word. At the ends of the axis both stay over it. On a phone they stand still over the axis, where the finger does not cover them.
- **A dashed knob is a question**: nothing was chosen yet, and words stand in the place of the date.
- **Every place is a share of the axis**, so that it stands in the page the build sends, as the drawings of the ways do.

### The life line

One picture of a gene, the same on every page. Its marks (`lib/life/marks.ts`) are read without a key.

| Mark | What it is | Ink |
| --- | --- | --- |
| a line, with small gaps | a gene ID over the releases Ensembl lists it at, and where its version changes | `--thread-context` |
| a heavy line | what was followed: solid, Ensembl's own record; dashed, a successor by the transcripts or proteins two genes keep; dotted, an inferred link | `--hue-history` |
| an open circle, a filled square | where it is read, and where it is answered | `--hue-history` |
| a full band | the gene's symbol, over its releases | grey ink; the identifier asked in `--hue-external` |
| a strip | another name or an ID that a database gives the gene, and that is not its symbol | the same two |
| a hairline | a name that is only a synonym of the gene | the same two |
| a short strip at a band's foot | a second symbol, at the same releases | grey ink |
| a green ID | the gene ID asked | `--ink-asked` |
| a stroke across the path | where the gene took another symbol | `--hue-history` |
| an orange dot with its words; a ring with a plus | a split or a merge, with the number of genes; one not all of which is drawn, and how many gene IDs it leaves out ("The opened drawing") | `--hue-event` |
| "a tie: both returned" | several genes, none ahead of the others | `--state-warn` |
| an open square, "not taken: rank 3, …" | a candidate ranked lower, and why | the quiet ink |

- **The whole life is drawn, not only the path** (`path.lives` of the API), so a reader sees the gene before the release read and after the release asked, and why the path had to turn.
- **No release is folded, on a phone too**, because a stretch in which nothing happens is a fact, and two pictures compare only where their rules are one.
- **The form of a name says what it is of the gene, its ink whose it is** (`formsOf` in `lib/life/model.ts`): a band is the symbol, a strip another name or an ID, a hairline a synonym; green is the identifier asked, grey any other. It is one rule on every plate, on an answer, a gene, a name, *How IDs change*, the rows under them and an opened part, so that F8A1, a symbol to release 49 and a name in a database to 75, is a band and then a strip wherever it is drawn. A word is strong only where the name was the symbol. An outline without a fill is no form of these: in a list it stands for the years at which another gene had the name.
- **A name has one extent** (`namesOf`), whatever page draws it and at whatever release it was read. So one name ends at one release on an answer, in a list and on a name's page.
- **A band is seen on paper and on a projector, and stays quiet.** The inks of the bands (`life.css`) are the least at which the end of a name is still seen in a grey print and at a tenth less contrast, about 1.2 to 1 for grey and 1.35 for green on the light ground and 1.3 and 1.5 on the dark one, where the eye tells less apart. A hairline at the end of each band did the same with less ink, but it read as one more event beside the lines of the releases and of the renamings. `tests/palette.test.ts` holds the bands, the words on them and the strips along them.
- **A lane is one gene ID**, the gene read first, and the ID in the gutter leads to its gene's page. Only a few tied answers, candidates not taken and joined genes are drawn (`lib/life/model.ts`), and the rest are counted in words. The page of an answer draws up to forty genes and lists the others.
- **Every collision is solved by a rule** (`lib/life/layout.ts`): a text takes the first row where it has room, a shorter form of it before another row. A name stands at releases that had it, never in those of the next one. A name without room is in the note of its line.
- **What was followed is whole.** No paper under a word cuts the path: a text goes beside it, or into another row; only an answer under its own line stands before a path that goes on. Only a gene's own line and an assembly's part for a word.
- **A note waits for the pointer to move** (`roving.ts`). A drawing that comes to stand under a pointer at rest, by the press that asked for it, shows none. `tests/lifeLayout.test.ts` holds this over every recorded answer at many widths, as a figure and as the plate of its page.
- **An answer's life is drawn once**, along time from the release read, and any press or key ends that. The genes and their names stand from the first frame. What was drawn once stands finished when seen again.
- **Picture and words are one model** (`lib/life/model.ts`): the sentences for a screen reader, the caption and the notes are made from what is drawn, so none says what the drawing does not.
- **Picture** (`life/pictureActions.ts`) copies or saves the drawing and copies its caption, from the menu *Picture* (`PictureMenu.tsx`), which has that name on every plate. It always has one width and light ground, because it goes into a paper or a slide, and it carries its Key under its title, because it stands there without its page, and its graph, version and address, so that it can be traced. Its title has the site's own cut, a species in it in italics; an SVG names that face with its fallbacks and is meant for editing, a PNG holds it.

### The opened drawing

A drawing shows what its question needs. Every mark that has more behind it can be pressed, and **a press adds to the drawing** instead of leaving it. It works alike on an answer, in a list's opened row, on a gene's and a name's page, in *How IDs change*, for the two identifiers of a line of two lists, and in the examples of the documentation: a figure asks once for what is opened of its life (`useOpening.ts`) and hands it to the drawing (`LifeDrawing.tsx`), to the line of steps (`OpenedSteps.tsx`), to its Key and to its picture. What a step gives is worked out in `lib/life/open.ts`, where it stands in `lib/life/opened.ts`, both without a page.

| Mark | What it says | What a press gives | From |
| --- | --- | --- | --- |
| a ring with a plus | a split or a merge of Ensembl's record not all of which is drawn, and how many gene IDs it leaves out: *2 more from this split*, *5 more merged here*, and whose split it is where those of several genes go down one line; *show this split* where they all stand in the drawing and only its lines are missing | those gene IDs, each with its line, its names and its own events | `events` of `genes-around` |
| a dot with a minus | a split or a merge that a press opened: *close this split* | takes back what it gave | the steps |
| a plain dot | a split or a merge of which every gene ID is drawn: *split into 2* | nothing | `path` of the answer |
| a name over a line or in a row, a synonym, an ID of another database | the releases at which the gene had it | the other gene IDs that have had it, over the releases at which each had it, or *No other gene has had FANCD1*; where all of them are drawn, sets them apart from the rest. Beside its words a link leads to the page of the name | `names` of `genes-around` |
| *and 3 more gene IDs* on a name’s plate | how many genes of the name are not drawn | those genes | `names` of `genes-around` |
| a gene's line, and the square at its end | the releases that list the gene; the answer | the gene's own IDs in other databases, over the releases at which each holds, with a link to the table of those of its transcripts and proteins | `names` of `genes/{gene}` and `form` of `databases` |
| a line between two genes | what joins them, and between which releases | sets the path through it apart, where the drawing holds more than that path: the rest goes pale | the drawing itself |
| the words over what a press added, with a cross | which mark gave it, and how many gene IDs are not drawn | closes it | the steps |
| the circle at which it is read, a gene without an event, a name of hundreds of genes | as above | nothing: it cannot be pressed and does not look so | |

- **The answer does not move.** Its layout is made without what is opened, which stands under it in the order of the presses, on the same scale and under the same rule. A line of Ensembl's record leads down from the event to the genes it gave, between the two releases of the event; a gene that came into it joins that line from the left, one it led to leaves it to the right. Two events between the same two releases have a line each, side by side.
- **What is added is quiet:** the thin line, small names and plain IDs of every gene that is not the subject. What was asked keeps the only heavy line, the only blue and the largest words.
- **A split and a merge are two marks**, each at its own gene, for they are two questions: what else a gene became, and what else a gene came from. Beside each stand its words, wherever they have room; the mark alone says the rest, and its note names the gene IDs.
- **It goes on.** The marks of an added gene are pressed in the same way, and a gene is drawn once, however many marks lead to it. A press adds at most twelve genes, and the mark says how many are left for the next press.
- **What is opened is closed where it was opened:** at its mark, at the cross beside its words, and in the line of steps over the drawing, where one press closes them all. Escape closes the last. A step that stood on another closes with it.
- **A step is called by its gene**, and the gene by the name asked where that was its symbol, else by its symbol at the release of the event, else by its ID. Two steps are never called the same.
- **The address holds the steps** (`open=`, one for each, in their order, `lib/life/steps.ts`; `open-` and the row's name where a page has several drawings), so that a link and Back show the same drawing. The saved picture, its caption and the sentences for a screen reader hold what is opened too; a picture and a sheet of paper have no mark that asks for a press. On paper what a step added begins the next sheet where it has no room on the one before.
- **The look says it before the press.** What opens more has one sign on every plate: a ring with a plus at an event, a small plus after a name and at the end of a line (`lib/life/sign.ts`), gone once it is open. A picture and paper have none. A mark darkens under the pointer, which becomes a hand, and the last line of its note says what comes: *Press to add F8A2 and F8A3*. The first drawing of a visit with such a mark says once, in words over it, that a plus can be pressed; one in which nothing opens says nothing. The focus stays on the mark whose press closed a part. With the keyboard the arrow keys go along the marks and Enter presses. A touch names the mark, and its note holds the press as a button; a mark that closes needs only the touch. Where a gene ID stands under its line, the mark of an event right under it keeps a finger's room from it; among genes too many for words, which stand closer, the ID takes less.
- **What is added is drawn along time** in 0.3 s, and at once where motion is reduced.
- **What lies round a drawing is asked when it comes near the window**, a drawing at a time, and held for the visit (`lib/life/known.ts`). Until the api has answered, the drawing stands as it is, and the line of steps says what a step waits for; where the server failed, a button there asks again. That line has its room from the first moment (`PlateWaiting`), so that nothing moves as a drawing comes.

### The drawings of the ways

Each of the six ways of working has one drawing (`components/ways/WayDrawing.tsx`, whose head says how it is used), the same wherever the way is offered, so that a picture seen once is known again.

- **It is a true example in the marks of the life line**: one name followed to today, a list with the window in which it was written, two lists with the pair that equal names make of two genes crossed out, a name on the two genes it has stood for, an organism's IDs in layers by the release that listed them first, one ID that split.
- **All six stand on one scale of releases** over the whole width of their box, and each can be drawn as it stands at a release, so one dial turns them all. Every place is a share of the box: a drawing measures nothing, stands in the page the build sends, and has any width.
- **It is true at every release**, because a dial turns it: `npm run ways` asks a server for what each drawing says at each of them and writes nothing where one answer is another, and `e2e/ways.spec.ts` asks again.
- **What it says is counted, never typed**: the record behind it (`src/generated/ways.json`, `npm run ways`) has the counts of the list and of the two lists at every release, by IDTrack's own dating and join, for the words beside the drawing.
- **Words leave before marks**: under 160 px of width a drawing has only its marks, and of the list every second name, so that no two bars run into one on a screen of any density.

### Print

Any page prints as dark ink on white (`styles/print.css`, `lib/printing.ts`), without what only a screen can use. Two lines at its head give the version, the graph, the day and the address, so that a sheet found on a desk can be asked again. A figure is laid out again for the sheet with its Key open, an organism's with the releases that changed the most side by side under it. A section's title never ends a sheet.

**The sheet is held either way.** An A4 or US Letter sheet held upright takes a page of 688 px, one held across a page of 950 px with its gutter, the home as on the screen (the words at the left of the disc). A browser does not say which it prints on, and it counts the sheets before the page could ask; so a figure stands on the page twice while it is printed, once for each, and the stylesheet shows the one the paper asks for. No drawing is cut: a disc, a life, a section and a row are each whole on a sheet, and a plate of rows goes on over the next between two of them.

**An answer of one gene is one A4 sheet**: the drawing with the IDs at its end, the reasons, the genes reached, the evidence and the citation, which stands open there. The other databases are left out because each is a conversion of its own. An answer of many IDs or genes takes more sheets, and its drawing is whole on the first, because the rows of many genes stand closer on paper, where nothing is pressed. `e2e/print.spec.ts` prints them.

## Release dates

A biologist knows "2012", not "release 67". The month of each release is one table of IDTrack's (`GET /api/v1/releases`). **The release number stays the datum, and its date is quiet text beside it**, written `May 2012`, on an axis `2012`, a span `Dec 2007 – Sep 2025`. Releases in a row are "48 to 116" in a sentence, and "48–116" in a label, a cell or a file. A day is written by `lib/site/dates.ts`, a count and a share by `lib/numbers.ts` ("1 000", "73 %"), and nowhere else.

- **There is one source and one formatter** (`lib/releaseDatesContext.tsx`, `lib/releaseDates.ts`). A new release's date comes with a new pin of IDTrack (SETUP.md, section 3).
- **A year is turned into releases in sight of the reader, and the releases are what is sent**, because a year can mean two things. So *Written at* answers it with two ranges (`lib/writtenAt.ts`): the releases current in that year, and those a list of that time can be at, up to four years older by IDTrack's own rule for the age of a list.
- **A text that is no release is said to be none** at its choice. Only a whole number is still sent, so that the refusal and the way on are the API's own.

## What a press does

A visitor knows what a press will do before pressing, from the look of the thing. **Nothing opens because the pointer passed**: pointing names a mark of a drawing and darkens what can be pressed. Each kind has a look that no other kind has, one behaviour and one component.

| Kind | Its look at rest | A press | Built by |
| --- | --- | --- | --- |
| Link | words with a solid underline, ↗ after one that leaves the site; plain words in a row of navigation | goes to a page, a place or another site | `Link` (`ui.tsx`) |
| Key of a way | a box with a name, a line and a drawing; pointed at, its edge doubles, and pressed it goes down | goes to that way of working | `WayKey` (`shell/Ways.tsx`) |
| Section | *Convert* and *Explore* in the masthead, a word that ends in ▾ | opens the section's three ways as keys under the masthead; a second press, Escape or a press outside closes them | `Masthead` (`shell/Masthead.tsx`) |
| Button | a box: filled ink for the page's one main action, a hairline for others; a glyph alone in the masthead and to copy an ID | acts here, now | `Button` (`ui.tsx`) |
| Menu, choice | a box that ends in ▾, a choice's saying what is chosen; the masthead's organism without a box | opens its list under it; a choice, a second press, Escape or a press outside closes it. In every opened list the row in hand has a ground of ink, and the one that is chosen is strong with a check | `Menu`, `Picker` (`v2/`) |
| Fold | a line that begins with ›, turned down while open | opens more under itself, and folds it again; nothing floats | `useFold` (`v2/fold.ts`), `Expandable` |
| Switch of view | words on a track, the one in view marked | changes the view in place | `Segmented` (`v2/`) |
| Dial | a ring on the axis of releases, dashed while nothing is chosen | turns to that release, and what stands under it answers | `Dial` (`ways/Dial.tsx`) |
| Filter | a box with its count, above rows only | shows only its rows, or all again | `Filters` (`batch/ListResult.tsx`) |
| (i) | a circle with an i | opens a panel of a few sentences and one link | `InfoPanel` (`v2/InfoPanel.tsx`) |
| Key of a drawing | a box with the key's sign | opens the drawing's legend, and closes it | `Plate` (`figure/Plate.tsx`) |
| A mark of a drawing | the mark; one that can be pressed darkens under the pointer, and its note says what a press gives | adds to the drawing what the mark leads to ("The opened drawing"); a touch names it first, with the press in its note | `LifeDrawing` (`life/LifeDrawing.tsx`) |

- **What a press opens in the page's flow unfolds alike** (`Unfold`, `v2/fold.ts`): a fold, a row, the Key, the form over an answer. It takes its height in 200 ms and gives it back in 160, and what stood open from the start does not move.
- **One press deep.** What a press opened holds no further fold or menu of actions; it may hold links, buttons, the choices of a form and an (i). A long list is cut by a rule the page states, with one press to the whole. A row that opens is one press over its whole width.
- **One surface stands over the page at a time**: a panel, a menu's list, the search. Only the card "Server load" opens over another, from the menu's sheet of a narrow window. The focus goes back to what opened it.
- **A mark is never the only way** to a page or an action: a link or a button beside the figure says it in words.
- **No key alone does anything outside a field.** The one shortcut of the site is Ctrl K (⌘ K), the search (`v2/CommandPalette.tsx`).
- **There is no browser tooltip**, because a `title` attribute is out of reach by touch and by keyboard.
- **Every state is announced as what it is.** A menu's button never says `aria-haspopup="true"`, which promises the keys of an application's menu. An outcome is one sentence for a screen reader, and the focus goes to the result or to its failure.

`e2e/interaction.spec.ts` walks the pages and holds this section.

### The (i)

- **Where one stands**: 8 px after words and 12 after a button, in the middle of the capitals, wherever it is (`.info-root`, `controls.css`): after a field's label, a table's title, a section's head or a figure's claim, one each; never in a cell, a column's head, a menu's row or a link. What must be known before a press stands on the page, and an (i) says why it is so.
- **What it says** is a text of `src/docs/info.md`, as long as its answer and at most 90 words, with one link to a section of the documentation that says more than it does. An (i) that would only repeat the line beside it, or whose link would only repeat the (i), is not set: the section says it alone. Where a block uses words of IDTrack's vocabulary, its (i) lists each with its meaning (`lib/terms.ts`), so that no word needs a mark of its own.
- **The panel** (`v2/Surface.tsx`) never covers what it explains; on a phone it is a sheet. It is the browser's own popover, so that Escape, a press outside and one surface at a time are the browser's rules and not copies of them.
- **The focus** goes to the panel, which a screen reader then reads, and Tab goes on to what follows the mark. A press elsewhere leaves it where the press put it.

### One of each control

Every form is made of the same few parts, so that what a visitor learned on one page holds on the next.

- **One identifier is asked for by one form** (`form/AskForm.tsx`) on the home, on Convert and in Explore. Asked empty it says what it takes, and the field takes the focus. A pasted column is a list, so the page of lists is offered right under the field, and takes the releases and the databases chosen here with it.
- **The field** (`form/fields.tsx`) has over it its label with its (i) and what it holds now, and under it one line that says what to give.
- **The settings are one sentence** (`form/ReadingRow.tsx`): "Written at [not known] · convert to [release 116] as [Ensembl gene ID]", each choice a box inside the words. *More settings* folds what few conversions need, and its line says what of it is not the default. In a form that a press opened it stands open, because that was the one press.
- **A choice from many** (`Picker`) is a field over a list, where Enter takes the option and never sends the form.
- **Written at** (`form/ReleasePicker.tsx`) takes what a reader can know: a release, a range, a year, a month, or *Not known*; for a list also *Find it from the list*, IDTrack's dating.
- **The databases** (`lib/databaseMenu.ts`) keep the API's names, since a program sends them.

## How the page behaves

- **A page is drawn before its code runs.** The build draws each address's masthead and head, the form of one identifier, of a list and of two lists, and a page of text whole, into the page the server sends (`src/prerender.tsx`), and nothing moves as the script takes over. One identifier is asked from there without the script. A list can be pasted while the script is on its way: the page takes it over with the focus and the caret (`src/main.tsx`). A button pressed meanwhile is seen to wait and is done once the page stands, because a control that looks ready and stays silent is a fault. What needs the script is drawn as waiting (`ListFormWaiting.tsx`).
- **A change of page is one crossfade of the whole window** (`lib/router.ts`), in 120 ms. What stands alike on both pages, the masthead and the ways, stands still, and nothing is carried over: a drawing that flew from its place to another would lie over the new page's words, and would pass for the drawing it is not. The focus goes to the new page's heading.
- **The page in view stands until the next can be drawn**, with or without motion, however long its code takes. The masthead's light runs from the press, the page being left does nothing by itself any more, and after eight seconds one line under the masthead says that the page is still on its way (`shell/TurnWait.tsx`).
- **Back returns to where one was** (`lib/place.ts`): the page's own entry of the history holds how far it was scrolled, the link that led away (which of the page's links to its address), which takes the focus again, and what the page keeps of itself (`useKept`): a list its filter, order, search and open rows. The place is given back as the page is drawn and again as it grows, until the reader moves; nothing is brought into view meanwhile. `e2e/place.spec.ts` holds it.
- **The page never asks twice** (`lib/useRequest.ts`): an answer that is a function of the graph and the request is held for the session, until the graph changes on the server.
- **A question without an answer has one recovery** (`lib/recovery.ts`), whether it is one identifier, a part of a list, its date, a join or a file. What passes is waited out and asked again by itself for as long as the question stands: without a network when the connection returns, a server that is away or busy after 5, 10, 20, 40, then 60 s, or after the time it names, and a server that was away as soon as it answers anything. What no waiting mends is left to the person.
- **A connection can die without a word**, in a tunnel or at a change of network. A request of which nothing is heard for longer than the server takes to answer (its own bounds, `/limits`) is given up, and the next goes on another connection (`listening`, `src/api/client.ts`).
- **Every answer is checked before a page reads it** (`src/api/client.ts`) against the API's document, so that an answer of another form is a stated fault and never a page that breaks.
- **There is never a white page.** Each part fails in its own place (`components/ErrorBoundary.tsx`). Code that did not arrive is fetched again when the server answers. Code of which nothing is heard for 20 s, while no other file arrives either, can only be asked for by a new page, so the page is loaded again once the server answers (`lib/chunks.ts`), and what was typed is there again. A page whose own first script does not arrive is loaded once more by itself, then says so above what the server wrote (a script of `index.html`).
- **What was typed survives** (`lib/drafts.ts`) a change of organism, Back and a reload, in this tab alone. So does what was asked: Back from an answer finds the identifier and how it was read, on the home and on Convert, whose forms ask one question (`lib/typedQuestion.ts`).
- **An address is the page**, the settings of an answer included. A value the API refuses is stated in the API's words, with a way on.
- **A word of the address that the page does not know is said**, in one quiet line over it, with the words it takes (`components/shell/UnknownWords.tsx`), because `/convert?q=TAZ` would else look like a page that was asked nothing. The words a page reads stand in its row of `lib/pages.ts` (`reads`); an endpoint's are its parameters. What a sender adds to any link to count its visits (`utm_source`, `gclid`) is passed over.

## The home

The home (`src/pages/HomePage.tsx`, `styles/hero.css`) is for asking at once: the title and the question at the left, and at the right one picture of why it is needed, Ensembl's releases drawn as rings. There is no choice of picture. Under it, one year on a dial shows the six ways of working at once.

- **Its words are for a reader who has not heard of Ensembl.** The lede says what it is, an example names its release with the year, and the line over the field names what can be typed. None of them costs the page a line.
- **The question is asked here** (`components/home/Ask.tsx`), and its form has an address of its own, so it works before the page's code has run. A column pasted into it is offered to the page of lists.
- **The rings are data** (`lib/hero/rings.ts`): each release a ring, the first innermost. From one line straight up the new gene IDs run to the right, the retired to the left, and the splits and merges to the right in the event hue. All marks stand at one angular pitch, so that two releases compare by eye. Nothing is rounded: the last mark is cut to the rest. The scale is closed at both ends at every size: where marks lie on the last release's place, it stands just under the disc.
- **One identifier after another is followed through the rings** (`lib/hero/course.ts`), each its own true history in the site's marks: a hollow circle where it is read, a square at what it is now, outwards along a ray while a gene ID is listed, and along the ring of the release at which that ID is replaced, merged or split; solid where Ensembl records the way, dashed where transcripts lead on, dotted where IDTrack infers it, and an open end where nothing follows. Corners are drawn only as wide as a turn needs to be seen, two IDs of one ray stand side by side, and what lies within a few pixels of a ring is one arc on it.
- **Its words are three** (`lib/hero/pathWords.ts`): the identifier in the middle, what it is now at the rim, and along the rim beside that, smaller, the one thing that happened with its year (`histories.ts`, `happenedTo`), where the eye arrives. None hides a mark of the path, a label of the disc or another word at any size. On a disc where an identifier has no room it is not shown, so a phone shows the short ones.
- **The first is the gene the picture is drawn with**, which kept its ID while its name changed; it needs no file, so the picture stands as early as it ever did. Then come the ones chosen by hand to open with, because they are what most visitors see, then all the others, each part in an order drawn anew with every page load, no two neighbours of one look, none twice before all were shown (`tour.ts`).
- **One comes every two seconds** (`tour.ts`, `TIMES`): it is drawn in the first of them and stands in the other, whatever its path is like, so the picture has a beat. The next comes only while nobody is at the picture: a release or the path in hand, the field in use, the pointer or the focus on the path's words, a menu or an (i) that stands open, a hidden tab and a disc out of view all hold it, and a page that holds costs nothing. A pointer that lies still beside the path was left there and holds for two seconds and a half. A button at the disc's lower left stops and starts the change (WCAG 2.2.2) and is remembered over the pages of a visit. Under reduced motion one history stands and the button brings the next. A screen reader is told once what the picture shows, and never of a change.
- **The path in hand says what is there** (`lib/hero/pathNote.ts`): a bead lies on it, and a note beside it says which gene that is at that release, its ID with the version, how long it had that name, or, at a mark, what Ensembl's record says happened. The marks are taken before the line beside them. On a small disc the note lies over the lower half, where no path goes. A press, Enter too, opens the whole answer. The arrow keys carry the point along the path, release by release.
- **The pen has a thread of its own** (`components/hero/pen.ts`), so that the page stays free for whoever types while a path is drawn, and a phone stays cool. The page draws what stands, once. On a processor slowed four times the histories take less than a tenth of the page's thread, and nothing while one is held. A browser that gives a canvas to no worker lets the page draw. `e2e/histories.spec.ts` holds that the page asks for no frame.
- **The identifier is a link to its answer.**
- **The histories are chosen by rules** (`scripts/make_histories.py`; the rule and its counts stand in each file of `web/scripts/histories/`), because one who knows the gene must agree with every picture: several genes only where Ensembl records the split, an end only where nothing of the gene lives on, a path of ten releases or more, and no name that is another gene's today. A person then reads every choice: which ones the home opens with, and why each, and which names are left out stands in `web/scripts/histories/by_hand/`.
- **The disc is an instrument.** Pointing, touching or the arrow keys take a release in hand, and the caption gives its counts; the path's own note says what the identifier was there.
- **Its place is held from the first paint**, because the stylesheet alone sizes it. It grows once a page load, and any press or key ends that.
- **The five other ways of working stand beside the question**, by the names and in the sections of the masthead, each a key to its page.

Under the first screen stands the second plate (`components/home/Years.tsx`, `styles/home.css`): one release, turned to on a dial, and what each of the six ways of working makes of it. It is the picture that says what IDTrack does.

- **One axis carries all of it.** The dial (`components/ways/Dial.tsx`), its post and the six drawings (`components/ways/WayDrawing.tsx`) share the scale of releases, so that one line at one year runs through six true pictures. The dial stays in view over its rows. It is a range input: the arrow keys, a drag along it and a drag over any drawing turn it. It turns by itself once, when the plate first comes into view, unless motion is reduced.
- **A row is a way of working, its drawing and what is read in it** (`lib/ways/readings.ts`): one claim, a link to the answer it states, and one line under it. Each is a sentence about the recorded data at the release in hand; `tests/readings.test.tsx` holds every one of them at every release. A row keeps its height, and the post ends at every word it meets (`e2e/years.spec.ts`).
- **What may be drawn is a rule** (`lib/ways/drawn.ts`). *A list* draws eight of its names, spread over the order in which they ended, from those whose word stands clear of the window at 320 px. *Several lists* draws no gene that another row names, and none that some release has no name for. The name of *A gene or name* is one that has named exactly two gene IDs in the whole record, one of them at least at every release (`lib/ways/record.ts` refuses any other).
- **It stands in the page the server sends**, at release 84, with its drawings and its readings. The first screen does not wait for it: it is laid out once that is painted, its code is asked for once the rings stand, and what the page brought holds its place until then (`HeldYears.tsx`).
- **"In your code" gives the row last touched as a request**, at the dial's release, in the languages of the documentation's API, and what comes back is the server's answer at that moment, cut to what was asked for (`lib/ways/requests.ts`, `Yours.tsx`). `tests/yourCode.test.ts` holds each at every release. **"In your paper"** gives the sentence for a Methods section and the reference, by the same block as an answer (`Cite.tsx`). The two parts come as files of their own when the reader is near them, and are no taller than one screen of a laptop.
- **On a phone** a row is its name, what is read and its drawing over the whole width, and the post stands on the drawings alone.
- **On paper** the first plate has one sheet and the second the next, at the release it was left at.

## The Convert page

`src/pages/ConvertPage.tsx` before a question is the field with its button, how it is read and what comes back as one sentence, and under them one plate (`components/ways/ConvertExample.tsx`). Over an answer the form is one line, and *Edit* opens it in its place.

- **The dial is the sentence's *Written at* once more**, because a visitor knows the year of a table and seldom knows that it matters. The two are one choice and look it: they have one name and say the same words, a turn sets the sentence and a choice there moves the knob, and while the hand is on the one the other is dark. While nothing is chosen both are dashed. A range has one knob too, dashed at its last release.
- **The example turns with it, and says so**: a gene ID that was replaced, on the dial's scale, with its way from the release the dial stands at to the ID of today. A line goes down to it from the knob, dashed where that is. Past the last release that lists it the way begins at that one, and the words say so. Its answer is the same from every release, which the check of the examples asks, so one recorded answer draws it at any.
- **At its end stands what an answer brings beside the gene**: the IDs of it in the other databases. Under them stand five to try, each asked as it says: three identifiers of other kinds, and the two hard cases, a gene ID that split and a name with no gene today.
- **Nothing moves as the dial turns.** The sentence keeps the room of the longest that can stand there, in every window. *More settings* ends the sentence's quiet line, so that nothing lies between the sentence and the dial.

## The answer

An answer (`src/components/answer/`, `src/lib/answer/`) is one flat page, and most of it is one plate: how it was asked, the sentence, how sure it is, the drawing with the answer at the end of its line, and what to weigh. Under it stand the gene in the other databases, *Why this gene*, and the line that signs it. Nothing of it stands behind a tab.

- **The first sentence is the title** (`lib/answer/words.ts`). It says what became of the gene from the answer's fields alone, and never more than they hold: "is now" only where the gene's symbol was the text typed and no other gene has that symbol today (else "At release 75, TAF9 was the symbol of the gene now called AK6."), every gene of a tie and none before another. It is never surer than the answer's `certainty`: where another gene has a claim to the name, the sentence and the status name both ("HBD or HBB"). A row of a list takes its words from there too; `tests/answerWords.test.ts` holds it.
- **Who had a name, when and how has one source** (`lib/answer/record.ts`), made from the API's `had_by`: an answer, a row of a list and the page of the name say it by the same functions, so that no two of them can differ. "The symbol of", "a synonym of" and "another name of" are what the database gave it as, and "is" and "since" hold at the last release of the data. A sentence never says "only". The releases of a gene are all at which it had the name: where it was the symbol at some of them alone, the sentence says both ("was the symbol of ENSG00000273259 at releases 77 to 79, and a name of it at releases 74 to 87"), and where the release asked is one of them, the line's own title names it. `tests/told.test.ts` reads the sentences back and holds each to the record, and `npm run told` does so for names drawn from a whole graph.
- **A title names its gene by the word it does not yet hold**: by its symbol where the text typed is another word ("GNB2L1 is now RACK1."), by its ID where the text typed is the symbol itself ("TP53 is the symbol of ENSG00000141510."). It never says "this gene" of a gene not named before. Where IDs of another database were asked and the name still holds, the title answers for them: "TP53 has 25 RefSeq mRNA IDs at release 116."
- **An advice names only what settles the matter**: the release or the source database only where giving it would tell the genes of a tie apart and it was not given yet; nothing where there is nothing to do. Several genes of one symbol that all lie outside the reference sequence are copies of one gene, and are told so.
- **The head begins at one height on every answer**, and on the wait before it. The sentence has the width of the sheet, so most are one line, and what a longer one takes moves what stands under it.
- **The answer stands at the end of its gene's line** (`AnswerPlate.tsx`), where the line arrives at the release asked, in a column of its own at the right of the rule. So the eye ends where the answer is. A narrow window has no such column, and each answer stands under the end of its own line, also on paper. A path that goes on to another gene passes behind it: the ground of an answer is only as high as its letters, so the path is seen between its rows. The rows of many genes keep a narrower column, as wide as their answers, down to a small window and on paper (`column.ts`).
- **The copies of a gene are counted under its ID** ("and 7 copies on haplotypes, patches or Y"), and the line leads to their IDs, because reads can be counted on them. A gene set apart that has another symbol than the answer is no copy of it, and is not counted there.
- **The names are large words in their bands**, as large as the height of the plate lets all of them be (`lib/life/layout.ts`). One gene has its names in the size of the title, a few genes share the height, and many genes have a row each without words. The sizes are the page’s own, its title’s, a section’s, an ID’s and a figure’s text, so that the drawing adds none to them. The name asked is green and has that row wherever it was the gene's symbol, at a size at which it fits its band; a second symbol at the same releases is a strip along the band's foot, and its note says which. Where the gene had another symbol and the name asked still stood in some database, it is a strip along the head of that symbol's band, and a line there once it is only a synonym. A gene that never had it as its symbol has it over the bands, on that strip or line.
- **What the drawing leaves out is listed right under it, and nothing else is** (`listedUnder`): a gene of more IDs than its line gives has their number there, and a tie of more genes than are drawn has the others in columns. `tests/answerPage.test.tsx` holds that the two together are the answer.
- **The genes have one order on the whole page** (`inDrawnOrder`). In a tie nothing ranks them, so their lines stand in the order of their names as far as a branch stays under the gene it leaves (`lib/byName.ts`), and the sentence, the lists, the tables and the row of a list name them as their lines stand; the steps from gene to gene run from the top of the drawing down. Where IDTrack ranks, its order leads. A saved answer keeps the order of the API.
- **A state is a shape and a word**: a filled dot for a converted answer, a half one for a tie of genes, an open one for no answer, a cross for an error, and a broken ring round a dot where one gene came back and nothing tells whether another can be meant. A tie of one gene's IDs says so, because the gene is not in doubt. A tie whose gene IDs share a symbol counts gene IDs and no genes, by one function for the answer, a row of a list and a join (`lib/answer/count.ts`).
- **What could not be told is said, and never looks like “none”.** The API names the parts of an answer that a fault kept from being made (`not_added`), and what stands in their place is empty. One calm line under the sentence says what is missing, with a press that asks again, which is real because neither the server nor the page holds such an answer. The gene stands as IDTrack gave it. Whatever reads such a part asks `isUntold` (`lib/answer/untold.ts`) before it says a “no”, a number of genes or a “now”; genes whose symbols are not told are counted as gene IDs; and without their histories nothing is drawn: the answer stands in its place in the plate, on the rule (`UndrawnPlate`). The copied line and the sentence for a methods section say it too, and a list has a kind of row for it. `tests/untold.test.tsx` puts every part away from every recorded answer.
- **Beside the status stands why it is right, not how it was found**: whose record joins the text to the gene ("HGNC, NCBI and UniProt call this gene TP53 at release 116."), and for a former symbol until when it was one. That no history was followed is a line of *Why this gene*. A note of IDTrack that says the same as this line is not listed again. That nothing speaks against an answer stands only where no line of it names another gene of the text (`sureOf`).
- **A link is told as what it is.** Transcripts "are now in" a gene where Ensembl lists them there by their own IDs; where they ended and others took their place, they "were replaced by" transcripts of it. An entry of another database keeps its gene in that database whatever Ensembl does, so the sentence says who linked it, and until when ("Ensembl linked O15016 to TRIM66 until release 103.").
- **How sure it is stands beside the status**, before the drawing; on a phone after it, so that the sentence, the state and the answer share the first window. What can change which gene is meant, that another gene has the name or had it, is one calm line above the drawing at every width, and that gene has a way of its own under the answer. Every other warning is one sentence under the drawing. It says what is so and what to do with this answer; it points at no list of limits. The page judges nothing by a threshold of its own.
- **What a name meant at other times** is that line too, and where no release was given, a press reads the name as it was then. **Settled** is an answer whose text no other gene has at the target release, and none had at the release given (`api/idtrack_web_api/certainty.py`). A gene that had it at other releases alone, while it was the symbol of the answer's gene, is told only with what each database said of the name. A name that NCBI made of a gene's number (`LOC389458`) is held to that number: it is as sure as the number is, and where the number leads to another gene, the line, the status and the sentence name that gene. Where a gene ID, read at the release given, leads to no gene and from its last release it does, the sentence says so.
- **Symbols beside Ensembl IDs** are the answer's own (`symbols`), and a gene the name authority does not name shows none. A gene of more symbols than its line has room for says the first and how many more there are. Only a gene ID is a link, to its page.
- **The gene in the other databases** is an index (`OtherDatabases.tsx`): each database over its IDs, whole and each copied by a press. A tie of a few genes has a column for each, so that every ID says whose it is. The databases that hold none are counted, and a press names them.
- **Why this gene** (`Why.tsx`) stands open, and a part with nothing to say is not there. The five kinds of evidence stand in one order on every answer, those that name no gene too, so that a witness that is missing is seen. The links the search weighed are its one fold.
- **An identifier without an answer** is given the life of the gene it named, "No gene" where its answer would stand, and IDTrack's sentence of why. One that is not found is told what its form says it may be, never a guess of the gene; an Ensembl ID of another organism is said to be one (`lib/otherOrganism.ts`).
- **What a reader takes away of the answer** is one menu, *Copy*, beside it at the head of the page, over the column of the IDs: the answer as a line, its address and the file. The drawing has its own menu, *Picture*. It comes from the values the page shows (`lib/answer/take.ts`), and names the release, the graph and the version.
- **Every meaning comes from the API.** A status, a note or a reason is shown by its title in `GET /api/v1/vocabulary` (`lib/vocabulary.ts`), in the site's words for an ID (`lib/prose.ts`). A note whose own sentence is written for a programmer is told from the same fields of the answer in a reader's words (`ownWords` in `lib/answer/words.ts`), and the answer as sent holds the original. An absence is stated as wide as the result and no wider: "No HGNC Symbol for the gene of the best answer at release 116".

### Accuracy

The model (`src/lib/pathModel.ts`) keeps every node and step as the API sent it, also a field it does not know, and adds only what drawing needs. `tests/pathModel.test.ts` holds this over recorded answers.

## The list

- **A text is read for what it is** (`lib/list/read.ts`): names, a table, gene sets or a sentence. The page says what it read and left out, and asks where it cannot tell.
- **An identifier is read out of the form it is written in** (`lib/list/forms.ts`), because a piece of one can be the name of another gene: `sp` of `sp|P05787|K2C8_HUMAN` is a synonym. Bars, colons and brackets part nothing within a known form, and one example of each form is shown with what was read of it. Contaminants and decoys of a search program are told by their marks and counted beside the names (`lib/list/noGenes.ts`).
- **The question for the column has a button of one width for each**, its title over its first values. The table's own key stands first, then what its title says to be identifiers. Entry names of UniProt are offered only where there is nothing else, because no release holds them.
- **The form and the answer are one plate** (`components/batch/ListPlate.tsx`), which shows when the list was written. A name is green over the releases at which its gene had it, hollow over those at which it was another gene's, and blue from where its gene lost it to the release asked (`lib/list/bearers.ts`). The line on the axis is the sum of the rows, so the picture and the date are one count (`lib/list/plate.ts`).
- **The field stands where the names will stand**, a line of it on a row of the plate, so the lanes come as the names are typed, and the press only adds the names of today. An empty field shows the example in pencil, greyer than any answer.
- **The press is at hand and stands over no other control.** The row with the settings and the button stays in the window's foot while the plate runs on below it, but never above the first line of the field: where it covered a way to a file or a choice, too little of that was left for a finger. On a phone the button stands under the field, as in the form of one identifier, and nothing stands over the page.
- **A field never moves under the thumb.** Where the plate has no gutter the field stands right under its label, the press under it, and what the page says comes after both: how to give a list, the example, what was read, the date, the settings.
- **The date is found as the list is pasted.** The band is drawn where the list is read, so a list that is read as today has a bracket over the releases it fits and no band, and a very short list neither. The page always says what was found and how the names are read, by the server's one rule (`read_at`), and one press reads the list at the releases it fits.
- **A row holds what was given and what was asked in every window**: the identifier, the gene's name and its ID. Beside the rule they are columns, below `split` one line over the lane, on which the identifier is never cut and the ID takes a line of its own where there is no room. What is said of the gene stands under it. How many lines that takes is told before the row is drawn (`components/batch/rowShape.ts`), so the page keeps its height while a long list is scrolled.
- **The rows stand by their date**, the names that ended first, because in that order the list is seen to age. One press gives the person's own order, which every file has.
- **A long list has a silhouette** (`lib/list/silhouette.ts`), a hairline for a name or for several. The names every release knows are one line with their number, because a thousand equal bars say nothing. Over the rows it is at most 120 px high, so that the first of them stand in the window with it. It is the outline of all names by their date, so it gives way to the line of the sum where a filter, a text or the list's own order puts other rows under the rule.
- **The sentences under the title say what to do, then stop** (`ledeOf`). They name what is left to decide, and what has no gene, while there are at most five of either; of more they give the number. Where nothing asks for the eye they say what became of the names. The counts under them say the rest.
- **Every count is a filter, and what waits for a person comes first.** In a list that is read as today that begins with the names that were another gene's at the list's own date, each with both genes, because there a reader is the likeliest to take the wrong one. One press keeps the genes of today for all of them.
- **A file gives the person's own table back as it was** (`lib/list/export.ts`): every row at its own number, those without a name too, every cell unaltered. Only the workbook reads the cells, and only a column whose every filled cell is a plain number under a title that identifies nothing becomes one of numbers (`lib/list/numeric.ts`), because one more column of text is an inconvenience and one changed identifier is an error.
- **A row that is settled with something to know says what it is** (`knowWords`, `alsoWords`): it names the other gene that has the name or had it, not that there is one, and the file's column `what_to_know` holds the same for every such row, in full. `tests/listBearers.test.ts` holds both over the recorded answers.
- **A gene chosen in a tie** is said to be chosen, in every copy and file too. Its row leaves the ties and is counted under *chosen by you*, so the counts are always the whole list. One press takes the dates that can have been one gene alone, each as such a choice, and one gives them back.
- **A row is counted by its gene**, never by the status of the answer. One gene with several IDs in the database asked, or with none, is an answer and nothing to decide: two counts beside the kinds show these rows, and the title counts the genes of one ID. A last one shows the rows that share a gene, together. The rule is in `lib/list/outcome.ts`, and every count, sentence and file reads it there.
- **What a fault of the server kept back is said to be not known** (`not_added` of an answer), and never that there is none. Such a row has IDTrack's answer and stands in a group of its own, neither settled nor to decide. The sentence under the title counts it where there is one, every file writes `not_known`, and one press asks again for those rows alone (`askAgain` in `lib/list/run.ts`). A join says of which list it is, pairs nothing by it, and is asked again as a whole.
- **The plate of a converted list is signed** as every other: its Key, its picture to take away, and the claim. The picture has a row for each name, and of a long list the outline with its counts. The lanes and what stands on the axis are marks (`laneMarks.ts`, `headMarks.ts` in `components/batch/`), so the page, the Key and the picture draw one thing.
- **A long list is asked in parts** (`lib/list/run.ts`). Nothing that passes ends it, and nothing answered is asked twice. From its second part on it says how long the rest takes (`lib/list/allowance.ts`): by the time its names took so far, and by the pauses it has to make for the visitor's own share of the server, which its limits and the rate limit header of each answer tell. The time is said coarsely, and changes only when it is well past the one that stands there. A single question that waits for the same share is no failure and is said as quietly, with the list as its cause (`components/Refusal.tsx`). Over the plate of a long list the page holds the room of the most that will stand there at the end, part by part (`components/batch/EndRoom.tsx`), so no row moves while the answers come or as they end; a short list holds the room of its sentences. The end is said on the status line.
- **Lists stay in the browser** (`lib/list/keep.ts`). A list on its way is written down at its first answers, now and then, before it waits and as the page is hidden or left, and the page says *kept* only of what is. A link to share holds the list after `#`, which no browser sends to a server.

## Several lists

- **The join is one plate, a bridge between two dates** (`components/join/Bridge.tsx`, `lib/join/`): each gene goes from its name in the earlier list at the left to its name in the later one at the right, over the releases between.
- **A list stands at the releases it fits, also where it is read as today** (`bankOf`, `lib/join/dates.ts`): the head says how it is read, and a name that is only a synonym now is drawn as its gene's own to the release at which it was replaced. A name that was another gene's at that date is marked on its pair, *was PSG1's*, and stands near the top, because there a wrong pair would be made.
- **A name that another gene had too says so in the words of a list's row** (`alsoWords`, `lib/list/words.ts`): *also once the symbol of LSM8*, beside its name or under it, and the opened line says in which years. It is good to know and nothing to decide, so the title and the counts stay as they are, but equal names with such words stand on a line of their own and not in the one line of all equal names.
- **A line is grey while a join of equal names pairs its two ends, and blue from the release at which it no longer does**, so the picture shows what a join by name loses. Only a gene's name and its ID take over from one another so, because a gene has one of each at a time; a line to a synonym is blue all the way.
- **Red says that two genes meet under one name, and only where the evidence is Ensembl's own record** (`areTwoGenes`, `lib/join/pairs.ts`). Equal names of which less is known are broken in grey, because nothing on the page calls a pair wrong where only the evidence is missing.
- **One gene in several rows is held by a bracket**, and an identifier without a partner stands under the plate with why it stands alone.
- **Lists between which no release lies for certain cross without a rule**, and the plate says why. A list without a date that fits the release both are converted to stands there, as *Fits today*: old names that are synonyms by now fit it too, so it is not called up to date.
- **The form is that plate before the join** (`FormPlate.tsx`). What a join by name pairs is drawn while the lists are typed, because it needs no answer; the press adds what only their history says. Its example holds only for lists read at the releases they were written at, so the two choices show these in pencil too, and the press that takes the lists sets them.
- **A join too long for one request is made in parts, and its reader need not know** (`lib/join/run.ts`, `lib/join/parts.ts`). A table of expression has 15,000 rows and the server joins 1,000 a list within the time of a request, so a refusal turned away most of those who come with one. Both lists are then converted in the batches of a list, each read where the join would read it, and paired in the browser by the report's own rules. This also takes lists that fit too many releases for one request, which were once asked to name a single one: reading them at all their releases is the rule of every other list here. What is left out is the comparison of the ways of joining, because Ensembl's own record of each row is in the report alone, and IDTrack's files; the page says so once, under the drawing, with the command that gives them. While it is made the page shows how far both lists are as it does for one (`ListProgress.tsx`), and says that the answers are kept while it is open, since nothing of a join is written down.
- **Of such a join the plate draws a hundred lines**, at most half of them what is to be looked at first, because no one reads a thousand. Their lives are asked of the server's own join. The file has every pair.
- **A gene is in both lists where one of two rows that meet leads to it alone.** `Y_RNA` in two tables shares hundreds of genes, and counting them gave more genes in both lists than either has rows. Such pairs are counted in words of their own.
- **A join is finished once its genes are paired** (`pairing`, `lib/join/run.ts`). After the last list has its answers, the IDs outside the reference sequence are paired with their gene on it, which changes the counts; so until then the page says that it joins and has no counts and no file. Where that gene could not be asked, the page, the files and the sentence for a methods section say so.
- **One form holds two to eight lists** (`JoinForm.tsx`, `useJoinLists.ts`). Those who come with six tables have six files, so files chosen or dropped together fill the lists in order, and an earlier list comes back with its table. Two lists stand on the plate (`FormPlate.tsx`); three or more stand side by side (`FormGrid.tsx`), since a bridge has two ends. There is one press, one progress, one *Stop* and one place for what went wrong. What was answered is asked again only of the list that changed.
- **The table of several lists is the one to go on working with** (`ManyTable.tsx`, `lib/join/columns.ts`): a row a gene, and for each table its identifier and the columns taken along. The first fold change and p value are taken by their titles, because most come for these; *Columns* takes any other. Repeats stand in one cell, parted by `; `, because which row of a gene counts is its reader's to say. The page, the files and the lines of R and Python give one and the same table, which `tests/joinMany.test.ts` holds them to by running both.
- **One way of counting** goes through title, sentence and file: a gene, in how many lists it is, and how many of these a join by equal names would miss in a list that has them. A list without names is named and left out of that count.
- **A join has an address of its own while its page is open** (`JoinView.tsx`): *Back* leads from an opened line to the lines, from the answer to the lists in their form, and forward again. No browser keeps a join, so *kept while this page is open* stands beside *Download*, and after a reload the page says that the join is gone.
- **When every identifier is answered, the bar says what is still asked for** (`JoinProgress.tsx`), because a full bar without a word looks like one that hangs.
- **A list with a spreadsheet's dates names the way out** (`SettleDates.tsx`): a join finds no gene for `1-Mar`, and which gene it was is a choice that A list has the room for. One press takes the list there as it was given, and the join reads its file by itself.
- **A join can be sent** (`lib/join/share.ts`): its address holds the lists themselves after a `#`, as that of one list does (`lib/list/share.ts`): the names, the setting as the form has it (*found from the list* stays that, whatever it came to) and the genes chosen. Opened, it fills the form and presses it, so that there is one way of joining and *Edit* finds the lists in their fields. The lists after the first two follow one by one.

`tests/joinPairs.test.ts` holds each pair to what IDTrack's report says of its rows, and `tests/joinRun.test.ts` the pairs made in parts to the same.

## A gene or a name

Explore's first way (`src/pages/NamesPage.tsx`) says which genes a name has stood for; a gene ID typed there opens the gene's page. Before a question it draws a name that is one gene's symbol and a synonym of another, because a name alone does not say its gene, and names a few more to try. The genes are lives on one rule, so a name that moved is seen to move, and under them stands a row for each database that gave the name (`lib/nameRows.ts`).

**The line that signs an answer** (`components/Signature.tsx`) closes an answer, two lists, a name's genes and a gene's page with IDTrack's version, the organism, the graph's digest and the day, so that a screenshot says what it is of. Cite (`components/Cite.tsx`) stands beside it. Its sentence for a Methods section has one form everywhere (`lib/methods.ts`): the tool first, then what was read and what came of it in the counts of the page, and at the end one bracket with the address, the graph and the day. Another gene that the identifier can mean gets a short sentence of its own.

## A gene's page

`src/pages/GenePage.tsx` is IDTrack's record of one Ensembl gene ID, and nothing the page computes. Everything known of the gene is one plate under one rule (`components/gene/GenePlate.tsx`, `lib/gene/`), so that all of it is read against the same releases.

- **Its place on each assembly** stands under the assembly's name, first base over last, so that two assemblies compare digit by digit.
- **Its symbols are large words**, each where it began, all of the largest size at which every one stands. A symbol of a few releases that would make the others small goes over them.
- **Every other name has a row** that begins where a database first gives it (`rows.ts`), in the forms of every plate ("The life line"). Two dates can be true of one name: GNB2L1 was the symbol of RACK1 until release 84 and is a synonym since. So the large word says when it was the symbol, and its row begins where that ends, a strip where a database gives it as a name and a hairline where it is only a synonym. No release of a name is drawn twice.
- **The sentence at its head** comes with the answer into a room held for it, and says as much as fits there (`Line.tsx`, `Fitting`): the whole, or without the releases of its symbols, or what the gene is today. So the plate stands still for every gene. The head of a name does the same.
- **As a table** puts everything of the plate in tables. To a reader who does not see the drawing that press comes first (`components/figure/FirstStop.tsx`), and the plate's groups are headings.

`tests/genePlate.test.tsx` holds that every name is drawn at each of its releases, once and as what it is there, and that no text meets another.

## Explore

How IDs change (`src/pages/ExplorePage.tsx`) has a row for each thing that happens to a gene ID (`components/explore/Fates.tsx`), which shows it on a gene people know, from its recorded answer. It is about IDs alone: what happens to a name is the matter of *A gene or name*. Over the rows stands that page's field (`components/explore/LookUp.tsx`) under the words "Have an ID? See what became of it", because who reads what happens to other IDs has one of his own.

An organism's page (`src/pages/OrganismPage.tsx`) is one column without tabs. The tables between two releases stand far down it, so its head has a link to them, where the server gives files.

- **The section** (`lib/explore/section.ts`) is drawn from every gene ID the organism ever had, never a sample. A layer is the gene IDs one release listed first: over the ground those still listed, under it those retired since. An ID that vanishes and comes back stays in its first layer, and the (i) says so. The layers named are the largest, none chosen by hand.
- **What each release changed** (`lib/explore/flat.ts`) stands under it: the home's rings laid flat, with the same ticks. On a sheet of paper those of an organism with a very large release are drawn smaller, so that the whole drawing is on it.
- **As a table** puts the numbers of both, a row a release, in the drawings' place, as on a gene's page (`figure/useTableTurn.tsx`). The two drawings are 138 marks for 69 releases, so a reader who does not see them meets that press first.
- **The databases** of every release are one sentence, and each of the others has a line, because those are the ones that limit a conversion.
- **The organisms** stand together at the end where a server holds several, at one scale, so that a gene ID is as high in every row.

## The server's load

"Server load", at the foot of every page and behind "Server busy", opens a card (`src/components/ServerLoad.tsx`) that says what a visitor needs: how the server does, in one sentence, and how long an answer takes now. What else `GET /api/v1/status` measures is one link away, and README.md ("The server's load") says what each number means and when each state holds. A page at rest asks for the load four times a minute, and once where the visitor asks the browser to save data (`lib/loadStore.ts`).

- **The state rule** (`src/lib/load.ts`) reads the requests that failed, the work that waits, the memory and the search threads. A failed request outranks the rest for five minutes, because a server that answers nothing has no work and would read as well. Work that waits comes next, because then a visitor waits. Memory reads high only near its limit, since the peak of full load is ordinary (SETUP.md, 10.7).
- **A reading that is not current** shows no number: the card says why, when the last answer came and when the page asks again.

## The documentation

`/docs` and its pages (`src/pages/DocsPage.tsx`, `src/components/docs/`) say how to use the site and how to read what it answers. A page of the site holds one sentence, an (i) after it a few more, and the section it leads to the rest. They agree because they are one source, `src/docs/`: a Markdown file for each page, `info.md` for the (i)s, `order.ts` for the pages' order. `npm run docs` (`scripts/docs.ts`) makes the data the pages draw, which is committed.

**How it is written.** A section begins with an example, states the rule in one sentence and says what to do. What is looked up stands apart, under *Every code* and in the API's reference. An (i) is two short paragraphs: what the thing is, then what to do with it. Beside plain Markdown a text has constructs of its own:

| Construct | What it becomes |
| --- | --- |
| `## Dating a list {#dating}` | A heading with its place given by hand, so that its words may change and its address stays |
| `[text](/docs/lists#dating)`, `[text](idtrack:dating.html)` | A link to a place of the site, or of the Python package's documentation |
| `also: hg19, genome build` under a heading | The other words a reader uses for the place, for the search alone |
| `[[term]]`, `[[term\|as written]]` | A word of the glossary, leading to it, once a page |
| `{limit:batch_max}` | A bound of the server: the default as sent, the server's own once it is known |
| `{codes:notes}`, `{info:events}` and others (`scripts/docs/build.ts`) | What is generated from the API's vocabulary or the text of an (i) |
| A block `example`, `named`, `dated`, `converted`, `joined` | A conversion, a name, an example list, the rows of a converted list or two lists joined, drawn as the site draws it, with what to see in it and the press that opens it |
| A block `rings` | The home's rings of an organism, with their Key and the *Picture* menu |
| A block `request` | A request of the API in each language, over its recorded answer |
| A block `facts` | What the text says a server answers, never shown |
| `> **For a program.** ...` | A note in the margin |

**What is tested.** An unknown construct or a link to no place stops the script with the file and the line. `tests/docs.test.ts` holds that every code has its row, `tests/words.test.ts` one word for one thing, and `tests/siteLinks.test.ts` every link of the site. What a text states of an answer stands in a `facts` block beside it, and `e2e/docs.spec.ts` asks a server for each.

- **Every place has an address**, which its § copies.
- **The site has one search** (`v2/CommandPalette.tsx`, `v2/commands.ts`), over every page, every section of the documentation and of the pages about the site, the glossary and the codes (`scripts/docs/search.ts`, `scripts/docs/site.ts`). One rule orders it (`lib/search.ts`): the small words of a question are dropped, a rare word weighs more than a common one, and where nothing holds every word, what holds most of them stands. Where a reader's word is not the text's, the place gets it by `also: `, never by a case in the code. `tests/search.test.ts` holds questions of readers with the words they type first, and that every address of the sitemap is found.
- **A code has one place** (`lib/docs/codes.ts`), its row under *Every code*, or in the API's reference for an error, and every link to a code leads there.

## The API

- **The guide** (`/docs/api`) and **the reference** (`/docs/api/reference`) are pages of the documentation. The reference shows a real request of each group of endpoints over the list of the group.
- **An endpoint has a page of its own** (`src/pages/ReferencePage.tsx`), which opens with its form, its request and the answer; what there is to say of it follows. A parameter shows its sentence, and its rules open under it. *Send* sends exactly that request and writes it into the address, so that a filled form is a link.
- **Every field** (`/docs/api/fields`) is the whole of the API's document on one page with nothing folded, for the browser's search. It writes a rule and an object's fields once, and leads there from every other place (`lib/api/fields.ts`).
- **There is one sample for all code** (`components/api/CodeSample.tsx`), and its language is one choice for the whole site. One description of a request (`lib/api/request.ts`) makes its address and its code in each language; `tests/apiCode.test.ts` runs every one.
- **The lines that repeat a table** (`lib/api/pinned.ts`, `{pinned}` in a text) name the version, the graph and the release of the server that sent the page, never values written by hand.
- **As an API call** (`components/api/ApiCall.tsx`) stands at the end of every answer and among the actions of a list, and shows the request that gives the same answer. A list too long for one request is converted by a program the API serves. In R a list of any length is that program's one call, `convert_list`, because a user of R expects a table from a line, as other packages give it.

## The examples

Every example, every placeholder, the home's questions and the API's first request come from one collection, chosen by hand, so that no page types an identifier of its own. It is data of the API (`api/idtrack_web_api/example_data/`; `examples.py` says what a file holds), because the API is installed alone; `npm run examples` copies it.

- **An example says only what its answer carries.** Its entry holds the facts its text states, and `scripts/check_examples.py` asks a server for every one. The browser tests of the lists press each example's own button and hold its claim to the answer of the request that is then sent.
- **An example stands on one page.** *One identifier*, *A gene or name* and *How IDs change* share none, because one that is met twice teaches nothing the second time. The home, where most visitors begin, may ask any of them.
- **A page opens with other genes than the key over it**, for the same reason. *Several lists*, *A gene or name* and *How IDs change* have an example each for their key alone (`ways` in the data), and no field shows a gene of a key. The key of *A list* is the page's own list, since it names none of it.
- **An example is of one graph**, named by its digest. A graph of other content shows none, only a plain name of the organism.
- **What is drawn before a visitor asks is a recorded answer** (`lib/recordedAnswers.ts`), written by the command that checks the examples, so that none is recorded that does not hold.
- **The conversions chosen for what happens to IDs** (`convert_case_*` and `convert_history_*` of `tests/fixtures`) are those of a graph whose best path has the most changes of an ID, splits, merges, links through a shared identifier and steps between assemblies, a case a kind; `e2e/convoluted.spec.ts` tests the answer's page on them.

## The site's own pages

They have the form of every page of text.

- **About** (`src/pages/AboutPage.tsx`) opens with who made IDTrack and why, in two sentences a person would say. Then it describes: what IDTrack does, what the site holds, the paper and how to cite, the people with their institutes, and in a line each where it is had. It holds no figure of merit, compares nothing and has no list of limits.
- **What the site holds** (`components/site/Held.tsx`) stands on the rule of releases, a line for each organism. Those the Python package also has are one sentence under it (`lib/site/coming.ts`), grouped by the release each begins at, so that a late start is said and not left to be found. Both drawings of the page begin at the one axis, so a release stands under itself down the page.
- **The legal notice, privacy, the licences and the accessibility statement** (`src/pages/site/`) carry the day their text last changed; `tests/documents.test.tsx` fails where the words changed and the day did not.
- **An address that is no page** (`components/NotFound.tsx`) draws a real gene ID that ends where Ensembl retired it, among IDs that run on, and offers to convert an identifier the address holds.
- **While the API cannot answer** Caddy sends `deploy/maintenance.html`, which needs no request (`npm run maintenance`), and a page already open says so: both draw the line that is interrupted and comes back (`lib/site/motif.ts`).
- **Visits are counted only with consent** (`components/shell/Consent.tsx`, `lib/analytics.ts`), both answers of one weight. Nothing one converts is ever sent.
