# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.54.0] - 2026-12-29

### Fixed

- `get_page_count`, `get_metadata` and the other tools that refuse an encrypted file whose key
  cannot be derived answered "This PDF is password-protected, so its text could not be extracted."
  whatever was asked for (#156). The `ENCRYPTED_PDF` sentence now says that the key could not be
  derived and the file could not be read. `code`, `hint` and `detail` are unchanged.
- `locate_objects` on such a file wrote two notes that contradict each other: "coordinates and
  types are reliable" and "no indirect object could be read" (#156). The first is now written only
  when the key was derived.

- `inspect_signatures` returned `totalFields: 0`, `signedCount: 0`, `unsignedCount: 0` and
  `fields: []` for a file whose key cannot be derived, and for a file whose catalog cannot be read
  (#156). The four are now `null` in both cases: the fields were not looked for, which is not the
  same as "there are none". A file with no `/AcroForm` still returns `0` and `[]`.
- The messages that cite the clause for deriving the key said ISO 32000-2 §7.6.4.3.2. That
  subclause covers revision 4 and earlier only; revision 6 is §7.6.4.3.3. They now cite §7.6.4.3
  (13 places).

### Added

- `search_text` (JSON): when the result was cut at `maxResults`, `hint` says how to get the rest
  (#156). The Markdown response already said so.
- `get_page_count` and `get_metadata` answer for a file that pdf.js cannot open when the catalog
  can still be read without it (#155). Until now both refused with `INVALID_PDF`.
  `get_page_count` walks the page tree and returns the number of leaves reached, with
  `scope.pageCountSource: "page-tree"` (`"pdfjs"` when pdf.js opened the file); `pageCount` is
  `null` when the tree cannot be walked to the end. `get_metadata` reads the document information
  dictionary, the catalog and the XMP stream directly, sets `scope.documentOpen` to
  `{ status: "failed", code, reason }`, and returns `isLinearized` and `hasSignatures` as `null`.
  Still refused: a file whose catalog cannot be read, and `read_images`, `inspect_annotations`,
  `extract_tables` and `compare_structure` on a file pdf.js cannot open.

### Changed

- README (English and Japanese): the section "A file cut short is not reported as empty" read as
  if every tool returns what it could read once the catalog is reached. The tools that need pdf.js
  to open the file do not: they refuse with `INVALID_PDF`, or return `scope.textExtraction:
  failed`. The section now names them (#155). Behaviour is unchanged.

## [0.53.1] - 2026-12-29

### Fixed

- **`render_page` on Node.js 24 and later did not find `@hyzyla/pdfium` when it was installed
  while the server was running.** `RENDERER_NOT_AVAILABLE` says to install the package and call
  again without restarting, and `SPEC-READER-RENDER-PAGE-001` requires that. On Node.js 24.24.0,
  25.9.0 and 26.15.1 the second call still answered `RENDERER_NOT_AVAILABLE` until the server was
  restarted; on Node.js 22.24.0 it rendered.
  - Cause: the server asked again with `import('@hyzyla/pdfium')` on the main thread. Node.js 24
    and later remember, per thread, that a package's `package.json` was not there, so the same
    `import()` kept failing with `Cannot find package '…/node_modules/@hyzyla/pdfium/index.js'`
    after the package was installed. A new worker thread starts without that memory.
  - Fix: the server now checks for the renderer in a new worker thread on each call
    (`src/services/pdfium-probe.worker.mjs`) and keeps only a successful result. The main thread
    no longer loads PDFium at all; rendering already ran in a worker of its own.
  - Why it was not caught: the acceptance tests for `SPEC-READER-RENDER-PAGE-001` replaced the
    import with a fake, so Node's own package resolution was never exercised, and the end-to-end
    run in pdf-agent-stack used Node.js 22 only. A test now removes and restores the real package
    under a temporary `node_modules` and goes through Node's resolution.

## [0.53.0] - 2026-12-26

Added `SPEC-READER-COMMON-ERRORS-022` to `025` and `SPEC-READER-INSPECT-STRUCT-PARENTS-009`.
OpenSpec change `cut-file-notes-remaining-tools` (#148).

### Added

- **`scope.crossReference` in the eleven remaining single-file tools** (`get_page_count`,
  `get_metadata`, `read_images`, `render_page`, `inspect_annotations`, `inspect_tags`,
  `inspect_struct_parents`, `inspect_form`, `inspect_signatures`, `extract_tables`,
  `extract_structured_text`), with the value `SPEC-READER-COMMON-ERRORS-018` gives for the same
  file and one line in Markdown, when the result was read through a rebuilt cross-reference table.
- **`scope.afterEof` in the ten of them that did not have it** (all but `inspect_signatures`),
  with the value `SPEC-READER-COMMON-ERRORS-020` gives for the same file and one line in Markdown.
- **`compare_structure` returns `scope.file1.crossReference` / `scope.file2.crossReference`**
  for each file whose table was rebuilt, next to `afterEof`, with one line per such file in
  Markdown.
- `read_images` and `render_page` have no JSON response: they write the lines in the text part
  (`render_page` inside `## Scope of this reading`). `get_page_count` writes the items in JSON
  only; its default response is still the bare number.

### Fixed

- **`inspect_struct_parents` no longer answers "the catalog has no /StructTreeRoot" for a cut
  file whose catalog does refer to one.** When the cross-reference table was rebuilt and the
  object `/StructTreeRoot` refers to is not in the file, it returned `structTreeRoot: false` and
  `scope.structParents: { status: "read" }`, while `inspect_tags` reported the same file as
  `failed`. It now returns `structTreeRoot: null`, `null` counts, and
  `scope.structParents: { status: "failed", code: "INVALID_PDF", reason, missingObjects }`.
- **`summarize` no longer reports a missing `/Metadata` target as `INTERNAL_ERROR`.** In the same
  kind of file, `scope.xmpDeclarations` was `{ code: "INTERNAL_ERROR", reason: "/Metadata is
  null, not a stream" }`. The reference is there and its target is not in the file: it is now
  `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`.

### Why

- The two items were returned by some tools only (seven and eight of the nineteen that take a
  file), so the same file was reported as cut by one tool and as an ordinary file by the next.
  A file whose `xref` keyword alone is damaged is read by all nineteen tools; twelve of them said
  nothing about the rebuilt table.

### Not changed

- A file read as written, with only white space after the last `%%EOF`: all nineteen tools
  return what 0.52.0 returns (972 responses over 27 files compared, none different).
- The values returned. Both items describe what was read; they change no count.
- Which files are refused. Tools that return `INVALID_PDF` for a cut file (the pdfjs readers,
  `compare_structure`) still do; making them read such a file is a separate change.
- `read_images` and `render_page` now open the file once more per call, through the
  range reader, to read where the cross-reference table and the end of the file are.

## [0.52.0] - 2026-12-26

Added `SPEC-READER-COMMON-ERRORS-021`. OpenSpec change `compare-structure-after-eof` (#153).

### Added

- **`compare_structure` returns `scope.file1.afterEof` / `scope.file2.afterEof`**
  (`{ bytes, objects, reason }`, the values `SPEC-READER-COMMON-ERRORS-020` gives for the same
  file) for each file that has bytes other than white space after the `%%EOF` following the last
  `startxref`, with one line per such file in Markdown. Only the file it applies to gets a key;
  when it applies to neither, the response is byte-for-byte what 0.51.0 returns.

### Why

- Comparing a signed document with a copy cut short inside the signature's incremental update
  returned `Has Signatures: true / false` and nothing else: the response did not say that the
  second file had been read as its earlier revision. The eight tools of 0.51.0 say so in
  `scope.afterEof`; `compare_structure` was not one of them. The compared values are unchanged —
  they are still those of the revision that was read.

### Not changed

- `compare_structure` still says nothing when a file's cross-reference table was rebuilt
  (`scope.crossReference`, #148). The tools outside the eight of 0.51.0 and `compare_structure`
  still do not return `scope.afterEof`.

## [0.51.0] - 2026-12-26

Added `SPEC-READER-COMMON-ERRORS-020` and `SPEC-READER-INSPECT-SIGNATURES-006`. OpenSpec change
`objects-after-eof` (#151).

### Added

- **`scope.afterEof: { bytes, objects, reason }`** in `inspect_structure`, `inspect_catalog`,
  `inspect_fonts`, `locate_objects`, `read_text`, `search_text`, `summarize` and
  `inspect_signatures`, with one line in Markdown, when bytes other than white space follow the
  `%%EOF` after the last `startxref`. `bytes` is the length from the first such byte to the end
  of the file and `objects` the number of `N G obj` found there, as returned by
  `@normativepdf/recover` 0.3.0. The item is absent when only white space follows.
- **`inspect_signatures` says in `note` that it read an earlier revision** when
  `scope.afterEof.objects` is 1 or more. The counts are unchanged.

### Why

- A file cut off in the middle of an incremental update reads without error as the revision
  before that update, because the last `startxref` left in it belongs to that revision. For a
  document whose signature field was added by the update, `inspect_signatures` answered
  `totalFields: 0`, `scope.signatureFields: { status: "read" }` and
  `No AcroForm found in the document.` — correct for the revision it read, with nothing saying
  which revision that was. `scope.crossReference` (0.50.0) does not apply: the table was read as
  written.
- ISO 32000-2 §7.5.5 requires the last line of a file to contain only `%%EOF`. The item is an
  observation; "an incremental update was probably cut short" is a reading of it, stated in
  `reason`, and no verdict is given.

### Changed

- `@normativepdf/recover` ^0.2.3 → ^0.3.0.

### Not covered

- The other tools (`inspect_form`, `inspect_annotations`, `inspect_tags`, `extract_tables`, …)
  do not return `scope.afterEof` yet.
- A file cut exactly at the end of an earlier revision has nothing after `%%EOF` and cannot be
  told from a complete one. The objects after the marker are counted, not read.

## [0.50.0] - 2026-12-25

Added `SPEC-READER-COMMON-ERRORS-018` and `019`, `SPEC-READER-INSPECT-FONTS-002` and
`SPEC-READER-INSPECT-CATALOG-005`. OpenSpec change `rebuilt-table-reads` (#148).

### Added

- **Seven tools say when they read a rebuilt cross-reference table** (`inspect_structure`,
  `inspect_catalog`, `inspect_fonts`, `locate_objects`, `read_text`, `search_text`, `summarize`).
  When the table in the file could not be read (for example the file is cut short and has no
  `startxref`) and was rebuilt from the objects found in the file, the JSON response carries
  `scope.crossReference: { status: "rebuilt", reason }` and the Markdown response one line.
  `reason` is why the table could not be read. The result covers only the objects that are in the
  file: `inspect_structure`'s `objectStats`, for example, counts those. A file read as written
  gets no such item, and its responses are unchanged.

### Fixed

- **`inspect_fonts` no longer skips fonts whose dictionary is not in a cut file.** On a 4-page
  file with 2 fonts cut at 30% and 60%, it answered `totalFontCount: 1` with no sign that a font
  was left out. When the table was rebuilt and an object reached from the font resources
  (`/Resources`, `/Font` and each font, `/DescendantFonts`, `/FontDescriptor`, `/FontFile*`) is
  not in the file, `fonts`, `totalFontCount`, `embeddedCount` and `subsetCount` are now `null`,
  and `scope.fonts` is `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`.
- **`inspect_catalog` no longer says that a missing object "is null".** For `/Outlines` pointing
  to an object after the cut, the reason was "/Outlines is null, not a dictionary". An entry
  whose target is not in a rebuilt file is now `{ status: "unreadable", reason, missingObjects }`
  (`outlines`, `optionalContent`, `embeddedFiles`, `names`, `metadata`, `openAction`,
  `additionalActions`). When an outline item or a name tree node is missing, the count read up
  to that point is not returned: `outlines` and `embeddedFiles` become `unreadable`, and
  `names.dests` / `names.javaScript` become `null`.
- **`locate_objects` no longer says "freed by a later revision" for an object after the cut.**
  In a rebuilt file, a number that is not found is reported with `found: false` and a reason
  that says the file may be cut short.

What is still not reported: a file whose last incremental update is cut short while an earlier
`startxref` and `%%EOF` are intact is read as its earlier revision, and nothing marks it (#151).
A file read through an older `startxref` (the table was not rebuilt) gets no
`scope.crossReference`. The six tools fixed up to 0.49.0 (`inspect_form`, `inspect_signatures`,
`inspect_struct_parents`, `inspect_tags`, `extract_tables`, `extract_structured_text`) report
missing objects but do not carry `scope.crossReference`.

## [0.49.0] - 2026-12-25

Removed `SPEC-READER-RESPONSE-LIMIT-001` (replaced by `009`); modified `005` and
`SPEC-READER-COMMON-ERRORS-003`; added `SPEC-READER-RESPONSE-LIMIT-006` to `009`,
`SPEC-READER-INSPECT-TAGS-005`, `SPEC-READER-EXTRACT-TABLES-004` and
`SPEC-READER-EXTRACT-STRUCTURED-TEXT-007`. OpenSpec changes `truncation-follow-up-pages` and
`cut-file-reads` (#148).

### Fixed

- **Following `truncation.omittedPages` no longer loses tables or elements** (`extract_tables`,
  `extract_structured_text`, JSON). When a response was cut in the middle of a page, that page was
  left out of `omittedPages` because some of its items had been returned, so the rest of the page
  appeared in no response. On a 17-page file with 60 tables, following the hint collected 56
  tables; on pages 1-12 of a 138-page file, 111 of 120 text elements. 0.47.1 behaved the same.
  `omittedPages` (and `scope.notReturnedPages`) now list every page that has an item not returned.
  A page that is partly returned is also listed in the new `truncation.partlyReturnedPages`:
  calling again with `omittedPages` returns the items of those pages a second time.
  `read_text`, `read_url` and `inspect_annotations` return one item per page, so their values do
  not change.
- **The hint no longer names a call that returns the same response.** When `omittedPages` is the
  whole range that was read (the response was cut inside the first page), the hint says to call
  with one page at a time. When a single page does not fit, it says that `pages` cannot reach the
  rest and names the other narrowing argument, if the tool has one (`roles`).
- **`extract_structured_text` (JSON) no longer returns one element for a long document.** The
  per-page `extractability` list took most of the 25,000 characters, so on a 138-page file with
  1,502 elements only the root `Document` was returned and the hint repeated the same call.
  `elements` is now cut first, and `extractability` is returned only for the pages of the returned
  leaf elements (recorded in `truncation.nestedCuts`). When all elements fit and only
  `extractability` is cut (for example with `roles`), the hint says that all elements are
  returned and `scope.notReturnedPages` is not written.
- **A file cut short is no longer reported as having no structure elements or no tags** (#148).
  When the cross-reference table had to be rebuilt and `/StructTreeRoot`, or an object reached
  from it through `/K`, is not in the file:
  - `inspect_tags` returned `scope.structureTree.status: "read"` with `totalElements: 0` (or a
    tree missing its later branches). It now returns `rootTag`, `maxDepth`, `totalElements` and
    `roleCounts` as `null`, and `scope.structureTree` as
    `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`.
  - `extract_tables` returned `isTagged: false` and "Document is not tagged." for a tagged file.
    It now returns `tables` and `totalTables` as `null` with a `note`; `isTagged` is what the
    catalog says.
  - `extract_structured_text` now reports the structure tree as not read
    (`scope.textExtraction` is `failed`, `elements` is `null`).
  A cut file whose structure tree is all in the file is read as before.

### Changed

- `SPEC-READER-COMMON-ERRORS-003` now says what the tools do: a file cut short is refused with
  `INVALID_PDF` when the catalog cannot be read even after the cross-reference table is rebuilt.
  When the catalog can be read, a tool may return a result, and must not answer `0`, `false` or
  an empty list for what it could not read. How `inspect_structure`, `inspect_catalog`,
  `inspect_fonts`, `locate_objects`, `read_text`, `search_text` and `summarize` say that they read
  a rebuilt table is not decided yet.

### Documentation

- README: the `PDF_READER_STRUCT_CACHE` row now says when a kept structure tree is used again
  (the file's real path, size and modification time are all unchanged), and that a file rewritten
  in place with the same size and the same modification time is answered from the kept tree.
  The behaviour is that of 0.48.0 and is not changed.

## [0.48.1] - 2026-12-24

### Fixed

- **`inspect_tags` no longer spends seconds fitting a large tree into the response limit**
  (#145). No response changes.
  - Cause: `formatJsonWithinLimit` measured every array in the value by turning it into a
    string, so a nested array was serialised once per ancestor, and each step of the binary
    search serialised its whole candidate before comparing it with the limit.
  - Now: one walk of the value gives every array's size from its children's, and a candidate
    is counted without building the string, stopping as soon as the count passes the limit.
  - On S1000D Issue 4.2 (202,559 structure elements, Linux x64, built server over stdio, tree
    already kept): `inspect_tags` 4.7 s → 1.1 s.
- **`extract_structured_text` with `pages` or `roles` no longer assembles the text of elements
  it does not return** (#146). No response changes.
  - Cause: every element's text, rows and boxes were built first and the elements outside
    `pages` / `roles` were dropped afterwards, twice per call. An element's pages were
    de-duplicated with a linear search, which on the root element costs content items × pages.
  - Now: an element that will not be returned is skipped before its text is assembled (its
    children are still visited), and whether an element touches the range is decided without
    collecting its content items.
  - Same document: `extract_structured_text` with `pages: "1500"` 2.5–2.8 s → 1.8–1.9 s.
  - Not changed: the first call on a file still reads the whole structure tree (#77 stage 3
    was not taken up), and a call without `pages` and `roles` assembles every element as before.

## [0.48.0] - 2026-12-24

Added `SPEC-READER-STRUCT-TREE-001` to `004`. OpenSpec change `read-struct-tree` (#77 stage 2).

### Changed

- **The structure tree is read through normativepdf's `readStructTree`, and kept per file**
  (#77 stage 2). `inspect_tags`, `extract_structured_text`, `extract_tables`, and the
  `/ActualText` lookup of `read_text`, `search_text` and `summarize` share one reading.
  - Before: every call opened the file and walked the whole structure tree (ISO 32000-2 §14.7)
    with reader's own walk, even with `pages` set to one page.
  - Now: the tree is read once per file and reused while the file's real path, size and
    modification time stay the same. Up to the 2 most recently used files and 500,000
    structure elements in total are kept; a document with more than 500,000 elements is not
    kept. `PDF_READER_STRUCT_CACHE=off` turns this off. What is kept is reader's element tree
    only, not the document, and it is frozen, so a response cannot change with the order or
    the number of calls.
  - On S1000D Issue 4.2 (202,559 structure elements, Linux x64), calling the built server over
    stdio, a call after the tree is kept against the same call with `PDF_READER_STRUCT_CACHE=off`:
    `inspect_tags` 3.5 s against 7.4–8.2 s; `extract_tables` with `pages: "3000-3002"` 0.7 s
    against 4.4 s; `extract_structured_text` with `pages: "1500"` 2.0 s against 5.9 s;
    `read_text` with `pages: "1500"` 1.0 s against 4.9 s. The first call on a file is as slow
    as before (`inspect_tags` 7.3 s). The kept tree for that document is about 68 MiB of heap
    (about 350 bytes an element).
  - Not looked into: where the remaining 3.5 s of `inspect_tags` on that document goes.
  - reader's reading is unchanged where `readStructTree` differs: content of an element
    without `/Pg` is still placed on its nearest ancestor's `/Pg` page, a dictionary whose
    `/S` is not a name is still not read (nor anything under it), and nothing deeper than 200
    levels is read.
- **A structure element that the same reference reaches twice is read once**, where it first
  appears in document order. 0.47.2 read it under each parent that held it. This is the one
  case where a response can differ; none of the 2,913 corpus files nor S1000D Issue 4.2 has
  such an element.
- Dependencies: normativepdf 0.12.0 → 0.15.0, `@normativepdf/recover` ^0.2.1 → ^0.2.3.

## [0.47.2] - 2026-12-24

Added `SPEC-READER-EXTRACT-TABLES-003`. OpenSpec change `extract-tables-needed-pages` (#77).

### Changed

- **`extract_tables` with `pages` reads text only from the pages its tables are on** (#77). The
  response is unchanged; only the time is.
  - Before: even with `pages: "1500"`, the text of every page was read through pdf.js, although
    only the tables that touch the range are returned. On S1000D Issue 4.2 (202,559 structure
    elements, 1,153 tables) a one-page call took 12.2–14.2 s, of which walking the structure
    tree was about 1.6 s.
  - Now: the tables that touch the range are chosen first, and text is read from the pages
    their marked-content references are on. A table that touches the range is returned whole,
    so pages outside the range are read when it spans them. The same calls take 2.4–3.0 s
    (Linux x64). `extract_structured_text` has done the same since 0.42.0.
  - All pages are still read when `pages` is not passed, when the page tree cannot be walked
    to the end, or when its page count differs from pdf.js's.
  - Checked against 0.47.1 with the whole return value compared: 1,242 calls over 2,938 files
    (veraPDF-corpus, pdf20examples and this repository's specimens; 588 tagged, 52 with
    tables) and 16 calls on S1000D Issue 4.2 (whole document, 12 pages or ranges that return
    25 tables including tables spanning pages, 2 pages with none). No difference.
  - What remains: about 2.2 s of a one-page call on that document is opening the file and
    walking the whole structure tree. That is the next stage of #77.

## [0.47.1] - 2026-12-24

Added `SPEC-READER-LINE-END-TEXT-001` to `004`. OpenSpec change `line-end-text` (#136).

### Fixed

- **`read_text` and `search_text` returned no text for the last run of a line** (#136). pdf.js
  marks the item that ends a line with `hasEOL: true`, and that item carries text whenever a
  run was pending; only a textless item (`str: ''`) is a bare line-break marker. The code
  read every `hasEOL: true` item as a bare marker and dropped its text. In a document whose
  lines are drawn inside one `BT` … `ET` with `T*` or `Td`, every line but the last was
  missing, with no error and no note: `scope` said `Text extraction: done`. The issue measured
  `read_text` returning 21%–79% of the characters `pdftotext` returns on two documents of
  about 3,500 pages, and `search_text` finding fewer matches without reaching zero. The
  `textPreview` of `summarize` reads the same text and is fixed with it. The bug has been in
  every release since 0.9.1.
- **`extract_structured_text` and `extract_tables` dropped every line but the last of a
  marked-content sequence that holds several lines.** A `P` whose one sequence draws three
  lines answered with the third line only, and a `TD` with two lines with the second. The
  lines are now joined the way lines in separate sequences already were: one space at a line
  break, none between two CJK characters.
- **`includeBbox` of `extract_structured_text` measured only the last line** of such a
  sequence. The `text-extent` rectangle now covers every line.
- **Why the tests did not catch it:** every tagged specimen put one line in one
  marked-content sequence. pdf.js then reports the line break as a textless item, which the
  old reading handled. No specimen had a line break inside a sequence or inside one
  `BT` … `ET` of an untagged page.
- **Still not done:** `search_text` looks for the query inside one line, so a phrase that
  continues onto the next line is not found. A word hyphenated at a line end is not rejoined
  (`read_text` returns two lines, `extract_structured_text` returns `hyphen- ated`). Both were
  the behaviour before this change.

## [0.47.0] - 2026-12-24

Modified `SPEC-READER-COMMON-ERRORS-003` and added `017`. OpenSpec change `file-tools-invalid-pdf`.
Added `SPEC-READER-INSPECT-STRUCT-PARENTS-007` and `008`. OpenSpec change
`struct-parents-missing-objects` (spec PR #139, #138).

### Changed

- **`inspect_struct_parents` no longer counts over objects that are not in a file cut short**
  (#138). It rebuilds the cross-reference table of such a file and walks the page tree, each
  page's `/Annots`, the XObjects in page resources and the parent tree's `/Kids`. When one of
  those points to an object the file does not have, the counts (`parentTree`, `holders`,
  `keysHeldByMoreThanOneObject`) are now `null`, `examples` is `[]`, and the new
  `scope.structParents` is `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`.
  The `note` says this is not a document without those links. In 0.46.1 the same file
  answered `holders.annotations.withStructParent: 0` for an annotation that had been cut away,
  which could not be told from an annotation with no key.
- `scope.structParents` is `{ status: "read" }` otherwise, and `failed` with `ENCRYPTED_PDF`
  or `INVALID_PDF` when the structure tree could not be read. `inspect_form` and
  `inspect_signatures` already answered this way (`scope.formFields`, `scope.signatureFields`).
- **Still not reported:** the tool does not say that it read a rebuilt cross-reference table
  when nothing it walks is missing, and it does not walk `/Contents`, the values of the parent
  tree's `/Nums`, or objects no page refers to.

### Fixed

- **The common-errors spec counted 17 tools that take a file; there are 19.** The
  requirement that unreadable files return `INVALID_PDF` was written before
  `inspect_struct_parents` (0.36.0) and `inspect_form` (0.45.0), and its acceptance test
  did not call them. Both return `INVALID_PDF` for a 0-byte file and for a file that is not
  a PDF, and the spec and the test now say so. For a file cut short they rebuild the
  cross-reference table: when the catalog can be read from it they return a result
  (`inspect_form` reports what it read in `scope.formFields`, as its own spec requires),
  and when it cannot they return `INVALID_PDF`. The spec now names them as the exception.
  No tool behaves differently.

## [0.46.1] - 2026-12-24

### Fixed

- **Tool counts in the plugin description and the README.** `.claude-plugin/plugin.json`
  said the server has 19 tools and that the other 17 tools work without `@hyzyla/pdfium`;
  the README (English and Japanese) said the other 17 tools can be used on a downloaded
  copy of a URL's PDF. The server has 20 tools, and the
  19 tools other than `read_url` (or other than `render_page`) all take a local file.
  Only the text changed; no tool behaves differently.

## [0.46.0] - 2026-12-21

Added `SPEC-READER-INSPECT-ANNOTATIONS-005` to `008` and modified `SPEC-READER-INSPECT-FORM-003`.
OpenSpec changes `annotation-appearance` (spec PR #131, #93) and `inherit-button-opt` (#130).

### Added

- **`inspect_annotations` reports the shape of each annotation's appearance dictionary**
  (#93). Each annotation now carries `appearance` and `appearanceState`, read from the
  annotation dictionary in the file:
  - `appearance.normal` / `rollover` / `down`: whether `/AP`'s `N`, `R` and `D` are an
    appearance stream (`stream`), an appearance subdictionary (`subdict`), not present
    (`absent`), or could not be read (`unreadable`, for a reference whose object is missing
    from a file read with a rebuilt cross-reference table). A missing `R` or `D` means `N`
    is used (ISO 32000-2 Table 170); it is not an error.
  - `appearance.states`: the keys of `N`'s subdictionary, in file order (`null` when `N` is
    not a subdictionary).
  - `appearance.sameAsNormal`: `{ rollover, down }`, whether `R` / `D` are the same indirect
    object as `N` (`null` when they cannot be compared).
  - `appearance` is `null` when the annotation has no `/AP`, which Table 166 allows for
    Popup, Projection and Link annotations and for a zero-size `Rect`.
  - `appearanceState`: the `/AS` name, or `null`.
  The markdown output lists annotations with appearance states in a new table.

  What it still does not do: it does not return the content of appearance streams, and
  it does not judge whether `/AS` names a state that `N` defines or matches a field's `/V`
  (ISO 32000-2 §12.7.5.2.3); that is pdf-verify-mcp#48. `hasAppearance` keeps its value
  (pdf.js could select a normal appearance stream, which is also true for a widget when
  `NeedAppearances` is set); its description now says so. `NeedAppearances` itself, which
  is deprecated in PDF 2.0 (Table 224), is returned by `inspect_form`.

### Fixed

- **`inspect_form` reads a radio button's `/Opt` from the field's ancestors** (#130).
  ISO 32000-2 Table 230 marks the `Opt` of check box and radio button fields as
  inheritable. 0.45.0 read `/Opt` only from the terminal field's own dictionary, so a
  radio button whose `/Opt` sits on an ancestor field returned its state name (`1`)
  as `value` and as `options` instead of the export value (`blue`). The `/Opt` of a
  choice field (Table 234) is not inheritable and is still read from the field itself.
  The fixture test of 0.45.0 put `/Opt` on the terminal field, so it did not catch this.

## [0.45.0] - 2026-12-20

Added `SPEC-READER-INSPECT-FORM-001` to `006` and modified `SPEC-READER-TOOLS-LIST-003`
(20 tools). OpenSpec change `inspect-form` (spec PR #128, #83).

### Added

- **`inspect_form` reads the fields of an interactive form** (#83).
  - Before: no tool returned form field names and values. `inspect_annotations` lists widgets
    with `contents: null`, so an agent learned the names from the error text of a form-filling
    tool and the values from `qpdf --qdf` output.
  - Now `inspect_form` walks `/AcroForm /Fields` (ISO 32000-2 §12.7.4) and lists every terminal
    field: `name` (fully qualified), `kind`, `value`, `defaultValue`, `options`, `flags`
    (`readOnly`, `required`, `noExport`), `alternateName` (`/TU`), and `widgets` (page from the
    pages' `/Annots`, object number, `/AS`), plus `hasXfa`, `needAppearances` and
    `scope.formFields`. `FT`, `Ff`, `V` and `DV` are inherited from ancestors; a dictionary
    without `/T` is a widget, not a field; a cycle in the tree stops the walk.
  - Values use the shape `pdf-writer-mcp`'s `fill_form` takes, and match its `listFields` on
    the three specimens in `tests/fixtures/forms/` (filled by `fill_form` 0.42.1). One
    difference: a radio button with nothing selected is `null` here and `""` in `listFields`.
  - When the fields could not be looked for (key not derived, catalog unreadable, or a rebuilt
    table where `/Fields` or `/Kids` points to a missing object), `totalFields` and `fields` are
    `null` and `scope.formFields` says why.
  - What it does not do: it does not judge whether `/V` and `/AS` agree (that is a verdict, left
    to `pdf-verify-mcp`), does not read XFA data, and does not return the appearance dictionaries
    (`/N`, `/R`, `/D`; #93).

## [0.44.0] - 2026-12-20

Added `SPEC-READER-INSPECT-SIGNATURES-004` and `-005`, `SPEC-READER-INSPECT-STRUCTURE-010` and the
capability `inspect-fonts` (`SPEC-READER-INSPECT-FONTS-001`). OpenSpec change
`missing-objects-not-absent` (pdf-agent-stack#79, spec PR #126).

### Changed

- **A file cut short no longer reads as a document without signature fields, pages or fonts**
  (pdf-agent-stack#79).
  - Before: for a file whose catalog and page tree could be read but which was cut short before
    the page and the signature field (no `startxref`, so the cross-reference table was rebuilt),
    `inspect_signatures` returned `totalFields: 0`, `inspect_structure` `pageTree.totalPages: 0`,
    and `inspect_fonts` `totalFontCount: 0`. A host that does not read `note` saw a document with
    no signatures, no pages and no fonts.
  - Now `inspect_signatures` returns `null` for `totalFields`, `signedCount`, `unsignedCount` and
    `fields` when the table was rebuilt and `/AcroForm /Fields` or `/Kids` points to an object not
    in the file, with `scope.signatureFields: { status: "failed", code: "INVALID_PDF", reason,
    missingObjects }` and a note that this is not a document without signatures. Every response
    now has `scope.signatureFields` (`read` when the tree was read in full).
  - `inspect_structure` returns `pageTree.totalPages: null`, and `inspect_fonts` returns `null`
    for `fonts` and the four counts, when the page tree could not be walked. This includes an
    encrypted document whose key could not be derived, which used to get `0`.
  - Not changed: a file whose catalog cannot be reached is still refused with `INVALID_PDF`;
    values read from an intact catalog (`isTagged: false`, `absent` in `inspect_catalog`) stay;
    the nine tools that read through pdf.js still refuse such a file. In a file with a readable
    cross-reference table, a reference to an undefined object is still the null object
    (ISO 32000-2 §7.3.10), so no field is reported missing.

## [0.43.0] - 2026-12-20

Added `SPEC-READER-COMMON-ERRORS-014` to `-016`. OpenSpec change `two-stage-size-limit`
(pdf-agent-stack#74, spec PR #119).

### Added

- **`inspect_signatures` lists signature widgets outside the form tree** (#122,
  `SPEC-READER-INSPECT-SIGNATURES-002` and `-003`, OpenSpec change `signatures-outside-form`, spec PR #124).
  - Before: only the fields reachable from `/AcroForm /Fields` (ISO 32000-2 §12.7.3) were read. A
    signed document whose catalog has no `/AcroForm` got `totalFields: 0` and the note "No AcroForm
    found in the document.", while pdf-writer-mcp and pdf-verify-mcp count its signature.
  - Now `/FT /Sig` widgets in the pages' `/Annots` (own or inherited `/FT`) that the form tree
    does not reach are listed in the new `signaturesOutsideForm` (the field items plus `page` and
    `objectNumber`), and the note gives their number. `totalFields`, `signedCount` and
    `unsignedCount` still count only the form fields. Only the page tree and `/Annots` are read,
    so the tool still reads in parts; a signature dictionary on no page is still left to
    pdf-verify-mcp's `verify_signatures`.
- **`allowLargeFile` reads a file over the size limit in one call, up to a ceiling** (014, 015).
  - Before: a local file over `PDF_READER_MAX_FILE_SIZE_MB` (default 200 MiB) could be read by a
    read that loads the whole file or parses every object only after changing the configuration
    that starts the server and starting it again.
  - Now every tool that reads a local file (all but `read_url`) accepts `allowLargeFile`
    (boolean, default `false`). With `true`, such a file is read if it is not over the ceiling,
    `PDF_READER_MAX_FILE_SIZE_CEILING_MB` (MiB, default 1,024; a value below the size limit is
    raised to it). The consent applies to that call only; the server does not remember it.
  - The response says that the file was read over the limit with consent: a first line in
    markdown, and `largeFile: { sizeBytes, limitBytes, ceilingBytes, consent: "argument" }` at
    the top of JSON. `compare_structure` takes one consent for both files and reports the larger.
  - A file over the ceiling is refused with `FILE_TOO_LARGE`, `detail.reason: "OVER_CEILING"`,
    `ceilingBytes`, `ceilingEnvVar`, and `next_actions` `raise_size_ceiling` (after the `pages`
    call where one applies).
  - Still not done: asking the user from the server (MCP elicitation). The caller asks.

### Changed

- **`FILE_TOO_LARGE` for a local file offers `allow_large_file`** (016): `next_actions` is the
  same tool with `pages` (where it applies), then `allow_large_file` (`example.arguments`
  `{ "allowLargeFile": true }`), then `raise_size_limit`; `detail` carries `ceilingBytes`.
  The 2 GiB limit of reading a file whole (011) and the `read_url` download limit do not change.

### Fixed

- **`compare_structure` dropped `next_actions` and `detail` from `FILE_TOO_LARGE`** (#121).
  - Symptom: with a file over `PDF_READER_MAX_FILE_SIZE_MB`, `compare_structure` returned
    `code: FILE_TOO_LARGE` with no `next_actions` (no `allow_large_file`, `raise_size_limit` or
    `raise_size_ceiling`) and `detail: { cause: "PdfReaderError(INVALID_PDF)" }`, without
    `sizeBytes`, `limitBytes`, `ceilingBytes` or `reason: "OVER_CEILING"`. The tools that read one
    file returned them. Since 0.42.0; against SPEC-READER-COMMON-ERRORS-015 and -016.
  - Cause: when one of the two files could not be read, the error was rebuilt with only the code
    and the hint of the failed file.
  - Now the rebuilt error also carries the failed file's `next_actions` and `detail`.
  - Why it was missed: the e2e tests for the size limit checked only `code` for
    `compare_structure`. They now check `next_actions` and `detail` too.

## [0.42.0] - 2026-12-19

Added the capability `actual-text` with `SPEC-READER-ACTUAL-TEXT-001` to `-004`. OpenSpec change
`actual-text-parent-tree` (#77 stage 1, spec PR #115).

### Changed

- **`read_text` and `search_text` with `pages` look up structure-element `/ActualText` through the
  parent tree, for the requested pages only** (#77 stage 1).
  - Before: even with `pages: "1500"`, the whole structure tree was walked to find `/ActualText`
    (ISO 32000-2 §14.9.4). On S1000D Issue 4.2 (3,407 pages, about 200,000 structure elements)
    that took 4.09 s, most of it the walk (measured 2026-12-13).
  - Now each requested page's `/StructParents` gives the array of parents indexed by MCID
    (§14.7.5.4), and `/P` (Table 355) is followed to the structure tree root; the outermost
    `/ActualText` on the way replaces the content, as the whole walk does.
  - The whole walk is still used when the parent tree could give a different answer: no or
    unreadable `/ParentTree`, a page or form XObject with MCIDs but no `/StructParents`, an MCID
    with no entry in its array, a `/P` chain that does not reach the root, or more than 100 pages.
  - Calls without `pages` walk the whole tree as before. The returned text does not change: on
    the 22 fixtures and 3 specimens of this repository, `read_text` with and without each single
    page gave the same output as 0.41.0 (67 calls).

### Added

- `scope.actualText` in `read_text` and `search_text` (`method`: `parentTree`, `fullWalk` or
  `none`; `reason` when `pages` was given and the whole walk was used: `NO_PARENT_TREE`,
  `PAGE_WITHOUT_STRUCT_PARENTS`, `MCID_NOT_IN_PARENT_TREE`, `PARENT_CHAIN_BROKEN`,
  `RANGE_TOO_WIDE` or `XOBJECT_WITHOUT_STRUCT_PARENTS`). The Markdown response has the same in one
  line under "Scope of this reading".

## [0.41.0] - 2026-12-19

Every tool. Added `SPEC-READER-ARGUMENT-NAMES-005`, removed `-002` and `-003`, and changed `-004`.
OpenSpec change `reject-legacy-arguments` (spec PR #113, pdf-agent-stack#75).

Added `SPEC-READER-INSPECT-ANNOTATIONS-004`. OpenSpec change `annotation-rect-from-file` (#107,
spec PR #114).

### Removed

- **The argument names used up to 0.38.0 are rejected** (pdf-agent-stack#75). 0.39.0 and 0.40.0
  accepted them with a note at the end of `content`.
  - A call that uses any old name (for example `file_path` or `response_format`) is refused before
    the handler runs and before the file is opened, also when the new name is given with the same
    value: `INVALID_ARGUMENT` (`retryable: true`) with `detail.reason: "RENAMED_ARGUMENT"`,
    `detail.argument` (the new name) and `detail.legacyArgument` (the first old name). The `error`
    text lists every old name with its new name, and `next_actions[0].example` holds the same
    arguments with the new names. One line with the tool name and the old names goes to stderr.
  - `detail.reason: "CONFLICTING_ARGUMENTS"` is no longer returned: an old name is refused whatever
    its value.
  - The check runs before the schema check of the SDK. Without it, an old name would be refused by
    the strict schema as an unknown key, and the caller would not learn the new name.

### Fixed

- **`inspect_annotations` returned the box pdf.js draws as `rect`, not the annotation's `/Rect`**
  (#107).
  - Symptom: a Text annotation with `/Rect [50 300 70 320]` and no appearance stream was reported
    as `[50, 298, 72, 320]`; a Line annotation without an appearance stream got the box pdf.js
    computes from the line; an annotation without `/Rect` got `[0, 0, 0, 0]`.
  - Cause: the value came from pdf.js's annotation data, which replaces the rectangle with what it
    will draw (a 22×22 icon for a Text annotation, ISO 32000-2 §12.5.6.4). §12.5.3 says a viewer
    shall not change `/Rect` for NoZoom and NoRotate annotations: the place of the annotation is
    `/Rect`.
  - Now `rect` is the annotation dictionary's `/Rect` read from the file, ordered as
    `[lower-left x, lower-left y, upper-right x, upper-right y]` (§7.9.5), and `null` when `/Rect`
    is absent or is not 4 finite numbers. An annotation written directly in `/Annots` (not as an
    indirect object) is matched by its position in `/Annots`.
  - Why it was not caught: the only test of `rect` checked that it was an array or `null`, not
    its value. Found while trying the published version (#107).

## [0.40.0] - 2026-12-19

Added `SPEC-READER-RENDER-PAGE-005`. OpenSpec change `render-form-widgets` (#82, spec PR #109).

Every tool that cuts a response at the length limit now says what it did not return in the same
way (#85). Added `SPEC-READER-RESPONSE-LIMIT-005`, `SPEC-READER-INSPECT-CATALOG-004`,
`SPEC-READER-INSPECT-ANNOTATIONS-003` and `SPEC-READER-INSPECT-TAGS-004`. OpenSpec change
`consistent-truncation-scope` (#110).

### Fixed

- **`render_page` did not draw form fields** (#82).
  - Symptom: a 400×300 pt page with a filled text field and a checked check box (both with
    appearance streams) rendered as a blank PNG, while the response said "Pages rendered 1" and
    the README said "vector art and forms included".
  - Cause: `@hyzyla/pdfium` 3.0.1 `page.render()` defaults to `renderFormFields: false`, which
    calls only `FPDF_RenderPageBitmap`. Widget annotations are drawn by `FPDF_FFLDraw` after a
    form fill environment is created.
  - Now the worker passes `renderFormFields: true`. The images of pages without a form are the
    same pixels as before (tested), and document JavaScript is not run: the form fill
    information the library passes has no JavaScript platform (a document whose JavaScript
    rewrites the field value renders the same pixels as one without it).
  - Still the same: an annotation without an appearance stream (`/AP`) is not drawn; the
    description now says so.
- **`extract_structured_text` without `roles` now lists the pages it did not return.** Without
  `roles` the elements are the structure tree flattened by `depth`, and a container element's
  `pages` gathers the pages of all its descendants. The root `Document` element is always
  returned and has every page, so the pages of the elements that were cut were all counted as
  returned: a cut response had neither `truncation.omittedPages` nor `scope.notReturnedPages`,
  while the same call with `roles` had both. A container element no longer counts as returning
  its descendants' pages. Not caught because the truncation tests used a flat list.
- **`inspect_catalog` no longer reports `outlines.truncated: false` on a response cut at the
  length limit.** `outlines.truncated` only looked at `maxOutlineItems`, so a response whose
  bookmark list was cut by the length limit said `truncation.truncated: true` and
  `outlines.truncated: false`. It is now `true` whenever items were left out, and
  `outlines.nextOutlineStart` gives the `outlineStart` that continues the list.

### Added

- `inspect_annotations` returns `scope`: `scope.annotations` (`{ status: "read" }`) and
  `scope.pagesRead` (the pages read, in the form `pages` takes). A cut response also has
  `scope.notReturnedPages`, equal to `truncation.omittedPages`. The Markdown has a
  "Scope of this reading" section.
- `inspect_tags` returns `scope.structureTree`: `{ status: "read" }`, or
  `{ status: "failed", code, reason }` for an encrypted document whose key cannot be derived and
  for a catalog that cannot be read (where `isTagged` is `null`). The Markdown has the same
  "Scope of this reading" section.

### Changed

- **The server `instructions` now fit in 2,033 characters, with the rules first**
  (pdf-agent-stack#66). Grok Build 1.0.104 cuts `instructions` and tool descriptions
  at 2,033 characters. The 0.39.0 `instructions` were 3,018 characters and the model
  saw them only up to "locate_objects turns an object number into a p…"; the
  read-only rule and the folder rules never reached it. The rules (`null` is "not
  read", an empty extraction is not "no text", signatures are structure only, no
  conformance verdicts, folders and `OUTSIDE_LOCATIONS`, branch on `code`, read-only)
  are now a list near the top, and end before character 2,033 even with the
  "NOT CONFIGURED" notice in front. The text moved to `src/instructions.ts` so a test
  can read it.
- **Every tool description puts its purpose and `Args:` first** (pdf-agent-stack#65,
  #66). Six descriptions are longer than 2,033 characters (after this change:
  `extract_structured_text` 5,529, `read_text` 3,676, `inspect_catalog` 3,588,
  `render_page` 3,312, `read_url` 2,639, `summarize` 2,424); in ten descriptions `Args:` came after the long
  explanations. It now follows the first paragraph. No explanation was removed.
- **`inspect_catalog` opens with attachments** (#84). It already returns each
  embedded file's name, MIME type, size and `/AFRelationship`, but its first sentence
  said "the document-level components hanging off the catalog dictionary", and a host
  searching for "embedded files attachments" was shown `inspect_fonts` three times.
  The first sentence now names attachments, embedded files and `/AFRelationship`.
- **`summarize` and `read_url` no longer list other tools by name** (pdf-agent-stack#65).
  Searching for `read_text` returned `summarize` or `read_url` first, whose
  descriptions named `read_text` (and four other tools). `summarize` still returns the
  `next` suggestions in its response.
- `tests/tier1/instructions.test.ts` checks all four over `initialize` and `tools/list`.

### Not changed

- `search_text` and `read_images` are not cut at the length limit: `search_text` stops at
  `maxResults` and says so with `truncated` and `totalMatches`, and `read_images` stops at its
  byte budget and names each image it did not return. Neither has `truncation.omittedPages`.
- `extract_tables` has no `scope`; it lists `truncation.omittedPages` as before.

## [0.39.0] - 2026-12-19

Minor release. Every tool. Added the capability `argument-names` with
`SPEC-READER-ARGUMENT-NAMES-001` to `-004`, and changed the argument names in the requirements of
`common-errors`, `extract-structured-text`, `get-page-count`, `inspect-catalog`, `locations` and
`response-limit`. OpenSpec change `camel-case-arguments` (#103, pdf-agent-stack#75).

### Changed

- **Argument names are camelCase** (pdf-agent-stack#75). The 15 snake_case names are renamed:
  `file_path` → `filePath`, `file_path_1` / `file_path_2` → `filePath1` / `filePath2`,
  `response_format` → `responseFormat`, `split_columns` → `splitColumns`,
  `compact_whitespace` → `compactWhitespace`, `context_chars` → `contextChars`,
  `max_results` → `maxResults`, `max_width` → `maxWidth`, `max_height` → `maxHeight`,
  `max_outline_items` → `maxOutlineItems`, `outline_start` → `outlineStart`,
  `include_xmp` → `includeXmp`, `include_bbox` → `includeBbox`,
  `object_numbers` → `objectNumbers`. One-word arguments are unchanged. `tools/list` shows only
  the new names.
  - Why: the family servers used different styles for argument names (pdf-writer-mcp camelCase,
    this server and pdf-verify-mcp snake_case), while error details and response fields were
    already camelCase since 0.37.0. A caller had to remember which style each server used.
  - Error details (`detail.argument`), the keys of `next_actions[].example`, `truncation.hint`
    and the note at the end of a cut Markdown response now name the new arguments, also when the
    call used an old name.

### Deprecated

- **The old names are still accepted in 0.39.0 and will be rejected from 0.40.0.**
  - A call that uses only old names is treated as if the new names were given. The first content
    item is unchanged; one text item is appended at the end of `content` naming the old and new
    names and the version that rejects the old ones, and one line with the tool name and the old
    names is written to stderr.
  - When a new name and its old name are both given with the same value, the call is accepted the
    same way. With different values the call is refused before the file is opened:
    `INVALID_ARGUMENT` (`retryable: true`) with `detail.reason: "CONFLICTING_ARGUMENTS"`,
    `detail.argument` (the new name) and `detail.legacyArgument` (the old name).
  - The tool schemas reject unknown keys and the MCP SDK validates arguments before calling the
    handler, so the old names are moved to the new ones inside the schema's validation step
    (`src/tools/legacy-arguments.ts`); the JSON Schema shown by `tools/list` is the original one.

## [0.38.0] - 2026-12-18

Minor release (0.37.0 was released without this change). `inspect_annotations` only. Added the capability `inspect-annotations` with `SPEC-READER-INSPECT-ANNOTATIONS-001` and
`-002`. OpenSpec change `annotation-flags` (#101, #95).

### Fixed

- **`inspect_annotations` left out annotations whose NoView or Invisible flag was set** (#95).
  - Symptom: an annotation with `F 36` (Print + NoView) was not in `annotations` and was not
    counted in `totalAnnotations`, `bySubtype` or `byPage`. A document whose only annotations
    were such ones answered `totalAnnotations: 0`, the same as a document with no annotations.
    Print + NoView is not shown on screen but is printed (ISO 32000-2 §12.5.3 Table 167), so
    the screen and the paper can differ without the tool saying so.
  - Cause: `page.getAnnotations()` was called with its default `intent: "display"`, which in
    pdfjs-dist 4.10.38 drops annotations with Invisible or NoView set (Widgets excepted). It is
    now called with `intent: "any"`.
  - Why it was not caught: the fixtures had no annotation with those flags, and the response had
    no field for the flags, so nothing showed that an annotation was missing. Found while
    measuring #93 on the veraPDF corpus (`isartor-6-5-3-t02-fail-e.pdf`,
    `6-3-2-t02-fail-d.pdf`).
  - On affected documents `totalAnnotations`, `bySubtype` and `byPage` grow, and `hasLinks` /
    `hasMarkup` can turn true. Other documents are unchanged apart from the new fields below.

### Added

- **Each annotation carries its annotation flags**: `annotationFlags` (the `F` value, 0 when
  absent, the default in Table 166) and `annotationFlagNames` (the names from Table 167 in bit
  order, e.g. `["Print", "NoView"]`; a bit outside the table stays in the integer only). Hidden
  annotations were already returned but could not be told from visible ones.
- The Markdown response lists the annotations that their flags keep off the screen (Invisible,
  Hidden, NoView) in a table "Not Shown on Screen".

## [0.37.0] - 2026-12-18

Minor release. Error responses only. Removed `SPEC-READER-COMMON-ERRORS-012`, added `-013`, and
rewrote the field names in `SPEC-READER-COMMON-ERRORS-009`, `-011`, `SPEC-READER-LOCATIONS-003`,
`-004`, `SPEC-READER-READ-URL-003`, `-004` and `SPEC-READER-RENDER-PAGE-004`. OpenSpec change
`remove-legacy-detail-names` (#99, pdf-agent-stack#67).

### Removed

- **The snake_case names inside `detail`**, which 0.36.1 returned next to the camelCase names
  for one release: `size_bytes`, `limit_bytes`, `env_var`, `input_dirs`, `output_dir`,
  `config_path` and `redirected_from`. Read `sizeBytes`, `limitBytes`, `envVar`, `inputDirs`,
  `outputDir`, `configPath` and `redirectedFrom` instead. The values are unchanged.
  - The readers in the PDF family read the camelCase names first since pdf-read 0.2.7,
    pdf-trust 0.9.1 and pdf-publish 0.9.0 (2026-12-17).
  - `next_actions[].example` keeps the argument names (`file_path`, `pages`); tool arguments
    are a separate change (pdf-agent-stack#75).

## [0.36.1] - 2026-12-14

Patch release. Error responses only. Added `SPEC-READER-COMMON-ERRORS-012`; changed `SPEC-READER-COMMON-ERRORS-009` and `-011`.
OpenSpec changes `file-too-large-exact-bytes` (#86) and `error-detail-camel-case`
(pdf-agent-stack#67).

### Changed

- **`FILE_TOO_LARGE` writes the file size and the limit in bytes**, with the rounded MiB figure
  in parentheses (#86).
  - Before: `The file is 200 MiB, over this server's limit of 200 MiB.` — for a file 837 bytes
    over the limit, both figures rounded to the same number and the sentence did not show that
    the file was over.
  - After: `The file is 209,716,037 bytes (200 MiB), over this server's limit of 209,715,200
    bytes (200 MiB).`
  - The same change applies to the `read_url` download limit (`The remote PDF is …`) and to the
    2 GiB limit of one file read (`… can take at most 2,147,483,647 bytes (2048 MiB).`).
  - `code`, `retryable`, `hint`, `next_actions` and the value of `raise_size_limit` are
    unchanged.
- **The fields inside `detail` are named in camelCase**, the same names pdf-verify-mcp and
  pdf-writer-mcp use (pdf-agent-stack#67): `inputDirs`, `outputDir`, `configPath`, `sizeBytes`,
  `limitBytes`, `envVar`, `redirectedFrom`.
  - **Through 0.36.x the earlier names are returned as well, with the same values**
    (`input_dirs`, `output_dir`, `config_path`, `size_bytes`, `limit_bytes`, `env_var`,
    `redirected_from`). A caller can read either. **The earlier names are removed in 0.37.0** —
    read the camelCase names from now on.
  - What a caller may notice: `detail` now has more fields. A caller that compares `detail`
    with an exact set of fields no longer matches.
  - Not changed: the top-level fields (`next_actions` included), the keys of
    `next_actions[].example` (the tool's own argument names, such as `file_path`), and the
    fields of successful responses.
  - `redirected_from` (the `read_url` refusal after a redirect) was not in the proposal's list
    of six fields; it is renamed the same way so that no snake_case field is left without a
    camelCase name.

### Not verified

- The A/B run of `scripts/golden.mjs` over the corpus (the corpus is not in the environment the
  change was made in).

## [0.36.0] - 2026-12-13

Minor release. One new tool and one added field. New capability `inspect-struct-parents`
(`SPEC-READER-INSPECT-STRUCT-PARENTS-001`–`006`), added `SPEC-READER-INSPECT-TAGS-003`, and
`SPEC-READER-TOOLS-LIST-003` in place of `-001`. OpenSpec change `inspect-struct-parents` (#87).

### Added

- **`inspect_struct_parents`** — counts what links page content back to structure elements in a
  Tagged PDF (ISO 32000-2 §14.7.5.4): the shape of the structural parent tree (`/ParentTree`:
  nodes, leaves, depth, entries, least and greatest key, `/ParentTreeNextKey`, and a record of
  places that depart from §7.9.7), how many pages carry `StructParents` and how many annotations
  and XObjects carry `StructParent` / `StructParents`, how many of those keys are not in the
  parent tree, how many keys are held by more than one object, and up to 10 examples.
  - Why: when an edit replaced the parent tree of a 3,547-page document with a one-entry tree
    (pdf-writer-mcp#41), no tool of this server answered differently. `inspect_tags` and
    `extract_structured_text` walk the structure tree from the top, and their counts do not
    change when the entries that lead from content back to elements are lost.
  - It returns counts and records only. Whether a file meets §14.7.5.4 is pdf-verify-mcp's to
    decide (pdf-verify-mcp#44); the response contains no verdict.
  - What is walked: pages, the annotations in each page's `/Annots`, and the XObjects in each
    page's resources, including the resources of form XObjects. The cross-reference table is not
    scanned, so an object that no page refers to is not counted; annotation appearance streams,
    patterns and Type 3 glyph procedures are not walked. `scope` says so in every response.
  - Unread is not zero: with a key that cannot be derived, or an unreadable catalog,
    `structTreeRoot` and every count are `null` and `note` says why. A document without a
    structure tree root has `structTreeRoot: false`.
  - Measured on the S1000D Issue 4.2 specification (46.8 MB, 3,547 pages, 290,178 objects; Linux
    x64, Node 22.23.5, one run): 12,895 entries, 3,489 pages and 9,417 annotations with a key,
    1 key not in the tree, 995 XObjects walked, in 1.2 s. On the edited file: 1 entry, 12,906
    keys not in the tree. `tools/list` now returns 19 tools.
- **`inspect_tags` returns `next`** — when the document has a structure tree root, `next` (an
  array of strings, as in `summarize`) holds one line that names `inspect_struct_parents`. The
  markdown body carries the same line near the top, so it survives truncation.

### Changed

- The server `instructions` gain one paragraph (250 characters, starting at character 538) that
  says when to call `inspect_struct_parents`.

### Acceptance

- Acceptance tests `tests/e2e/33-struct-parents.test.ts` (16 tests) were written first and failed
  (15 of 16; the one that passed asserts an absence). With the implementation reversed four
  ways — not looking keys up, not descending into form XObjects, not adding `next`, counting by
  scanning every object — 3, 1, 2 and 2 of them fail.

## [0.35.2] - 2026-12-13

Patch release. Dependency update only: **normativepdf 0.10.0 → 0.12.0** and **@normativepdf/recover ^0.2.0 → ^0.2.1**.
No tool, argument or response changes. No OpenSpec change.

### Changed

- **normativepdf 0.12.0 and @normativepdf/recover 0.2.1** (which carries the same normativepdf
  0.12.0). Since recover 0.2.1 was published, a fresh install of 0.35.1 resolved `^0.2.0` to
  0.2.1 and carried two copies of normativepdf (0.10.0 and 0.12.0). `npm ls normativepdf` now
  shows a single, deduped 0.12.0.
- This makes `readNumberTree` / `readParentTree` (normativepdf 0.11.0 and later) usable from this
  server, which #87 needs. Nothing calls them yet. Raising normativepdf alone stopped `typecheck`
  with 145 errors (recover 0.2.0 returns a `PdfDocument` of normativepdf 0.10.0); with both
  raised it passes.

### Acceptance

- Golden A/B (`scripts/golden.mjs`; `tests/fixtures`, veraPDF-corpus and pdf20examples; 2,936
  specimens × 23 calls = 67,528 calls; only the two dependencies swapped), taken in both
  `--format json` and `--format markdown`: **0 differences** in each. `golden.mjs t3` reported all
  20 of its planted changes. The `.golden/specimens` and `_wout` sets were not at hand and were
  not measured.
- The CI list (`check:engines`, `lint`, `format`, `typecheck`, `build`, `check:public-types`,
  `test:fixtures`, `test`, `test:e2e`) and `openspec validate --all` / `spec-ids check` on Node
  22.23.5: unit 711 passed / 1 failed / 2 skipped, e2e 495 passed / 1 failed / 2 skipped — the
  same counts as 0.35.1 in the same environment. The one failure
  (`SPEC-READER-READ-URL-004`, a host name written with a trailing dot) needs `localhost.` to
  resolve, which this environment does not do; CI on `main` passes it.

## [0.35.1] - 2026-12-12

Proposed version: 0.35.1 (the maintainer decides). Clearer refusal; nothing new is refused and
nothing refused before is now allowed. Changed `SPEC-READER-LOCATIONS-002`. OpenSpec change
`clearer-refusals`.

### Changed

- A relative `file_path` that leads outside the input folders and the output folder through a
  symbolic link inside them is refused with `INVALID_ARGUMENT` (`detail.reason:
  OUTSIDE_LOCATIONS`) instead of `DOC_NOT_FOUND` (`NOT_FOUND_IN_LOCATIONS`). The link target is
  neither checked for existence nor written in the response. `src/services/locations.ts` is the
  same file in pdf-reader-mcp, pdf-verify-mcp and pdf-writer-mcp.

## [0.35.0] - 2026-12-12

Proposed version: 0.35.0 (the maintainer decides). **Breaking: the folders this server may read
must now be set.** Until they are, every tool call that takes a file path is refused (`read_url`
is not affected). New capability `locations` (`SPEC-READER-LOCATIONS-001`–`005`) and changed
`SPEC-READER-COMMON-ERRORS-002` / `004`, OpenSpec change `locations`.

The folders are set by purpose and shared by pdf-reader-mcp 0.35.0, pdf-verify-mcp 0.36.0 and
pdf-writer-mcp 0.35.0: **input folders** (`PDF_INPUT_DIRS` / `inputDirs`, read only) and **one
output folder** (`PDF_OUTPUT_DIR` / `outputDir`, where pdf-writer-mcp writes). This server reads
from both. The single `allowedDirs` setting of pdf-writer-mcp 0.34.0 is replaced and is **not**
read.

### Migration (do this before upgrading)

1. Pick the folders whose PDFs the server should read (input folders), and the folder where
   pdf-writer-mcp writes its results (output folder), if you use it.
2. Either add them to the server's `env`:

   ```json
   "env": {
     "PDF_INPUT_DIRS": "/absolute/path/to/pdf-in",
     "PDF_OUTPUT_DIR": "/absolute/path/to/pdf-out"
   }
   ```

   (separate input folders with `:`, or `;` on Windows), **or**, if you installed the server as a
   plugin, write them to `~/.config/pdf-agent-stack/config.json`. The file is shared with
   pdf-verify-mcp and pdf-writer-mcp, so one file configures all three.

   ```json
   { "inputDirs": ["/absolute/path/to/pdf-in"], "outputDir": "/absolute/path/to/pdf-out" }
   ```

   If you wrote `allowedDirs` for pdf-writer-mcp 0.34.0, move those folders to `inputDirs` (read)
   and `outputDir` (write) and delete `allowedDirs`. It is not reinterpreted; while it is still
   there, the server prints a warning on stderr.
3. Restart the client. The server's stderr names the folders it uses; without a setting it prints
   a banner and `initialize` returns instructions that start with `IMPORTANT — NOT CONFIGURED`.

### Security

- **Any PDF the server process could read could be returned to the LLM.** Up to 0.34.1,
  `file_path` only had to be absolute, free of `..` and end in `.pdf`. An LLM steered by a
  document it read could pass the path of another PDF on the machine and receive its text,
  metadata and attachment list, and `DOC_NOT_FOUND` told whether a file existed. Now `file_path`,
  `file_path_1` and `file_path_2` are checked before the file is opened: the real path, with
  symbolic links resolved, must be an input folder or the output folder, or inside one.

### Added

- `PDF_INPUT_DIRS` / `inputDirs` and `PDF_OUTPUT_DIR` / `outputDir` in
  `$XDG_CONFIG_HOME/pdf-agent-stack/config.json` (`~/.config` by default;
  `PDF_AGENT_STACK_CONFIG` points elsewhere; the environment variable wins; the file is read on
  every call). Relative, missing and non-folder entries are ignored and named on stderr.
- `file_path`, `file_path_1` and `file_path_2` may be relative. They are looked up in each input
  folder and in the output folder: one match is read; several matches are refused with
  `detail.reason: "AMBIGUOUS_PATH"` and `detail.candidates`; no match is `DOC_NOT_FOUND` with
  `detail.reason: "NOT_FOUND_IN_LOCATIONS"`. A relative path with `..` is refused.
- Refusals are `INVALID_ARGUMENT` with `detail.reason` `OUTSIDE_LOCATIONS` (or
  `LOCATIONS_NOT_SET`, with `detail.config_path`), `detail.argument`, `detail.path` as given,
  `detail.input_dirs` and `detail.output_dir`. The target of a symbolic link is never written into
  the response.
- A stderr banner at startup and an `IMPORTANT — NOT CONFIGURED` notice at the top of the
  `initialize` instructions when no usable folder is set, and a stderr warning when
  `allowedDirs` or `PDF_WRITER_ALLOWED_DIRS` is still set.

### Changed

- A relative `file_path` used to be refused with `INVALID_ARGUMENT`; it is now resolved as above.
  The `file_path` descriptions in `tools/list` say so.

## [0.34.1] - 2026-12-12

Documentation only. No change to the server's behaviour.

### Fixed

- **The 0.34.0 package carried the wrong version in its documents.** The fix for `read_url` was
  prepared as 0.33.0 and released as 0.34.0, but the README section "Destinations read_url
  connects to", its Japanese counterpart, `SECURITY.md` and the CHANGELOG heading still said
  0.33.0. The README shown on npm comes from the published package, so this release is what
  corrects it there. 0.33.0 was never published; 0.34.0 remains the first version with the fix.

## [0.34.0] - 2026-12-12

0.33.0 was never published: the fix was released as 0.34.0. Security fix: `read_url` no longer connects to non-public addresses.
Some calls that succeeded in 0.32.0 now return `INVALID_ARGUMENT`. OpenSpec change
`read-url-destination-check` (SPEC-READER-READ-URL-001 to 004).

### Security

- **`read_url` could be used for server-side request forgery (CWE-918).** Up to 0.32.0 it checked
  only that the URL was HTTP or HTTPS, and `fetch` followed redirects on its own, so an LLM
  steered by a document it read could make the server send GET requests to `localhost`, hosts on
  the local network, or `169.254.169.254`, and return the text of any PDF served there. Reported
  by an external researcher on 2026-12-11. Now:
  - A host that is, or resolves to, an address the IANA IPv4 / IPv6 Special-Purpose Address
    Registries mark as not globally reachable (loopback, private, link-local, shared,
    documentation, benchmarking, reserved), or a multicast address, is refused before any
    connection with `INVALID_ARGUMENT`, `detail.reason: "DESTINATION_NOT_PUBLIC"`, `detail.host`
    and `detail.env_var: "PDF_READER_PRIVATE_HOSTS"`. The resolved addresses are not reported.
  - Host names are resolved once at connect time, every resolved address is checked, and only
    the checked address is connected to, so a DNS answer that changes between check and connect
    (DNS rebinding) does not get through.
  - IPv4 in decimal, hexadecimal or short forms, and IPv4 embedded in IPv6 (IPv4-mapped, NAT64,
    6to4), are judged by the IPv4 address.
  - Redirects are followed one at a time, up to 20 as before, and every target gets the protocol
    check and the destination check. A refused target carries `detail.redirected_from` (the host
    of the first URL). More than 20 redirects still returns `SOURCE_UNAVAILABLE`.

### Added

- **`PDF_READER_PRIVATE_HOSTS`** (comma-separated host names or IP addresses) lists hosts that
  `read_url` may connect to even on a non-public address. Matching ignores case and a trailing
  dot. The same list can be written as `privateHosts` in `~/.config/pdf-agent-stack/config.json`
  (`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`, or the file `PDF_AGENT_STACK_CONFIG` names),
  for plugin installs where the host does not pass environment variables; the environment
  variable wins. Both are read on every call.
- `SECURITY.md`.

### Changed

- `read_url` now uses `fetch` from the `undici` package (7.30.5, pinned; the 7 line supports Node >=20.18.1, so `engines.node` stays `>=22`), because Node's built-in
  `fetch` cannot check the address it actually connects to. Error codes for refused connections,
  unknown hosts, TLS failures, timeouts and blocked ports are unchanged
  (SPEC-READER-COMMON-ERRORS-007).
- `read_url` connects directly and does not use `HTTP_PROXY` / `HTTPS_PROXY` (including with
  `NODE_USE_ENV_PROXY=1`).

### Migration

If you read PDFs from `localhost` or hosts on your own network with `read_url`, list those hosts
in `PDF_READER_PRIVATE_HOSTS` or in `privateHosts` in the config file. Everything else is
unchanged.

## [0.32.0] - 2026-12-06

Proposed version: 0.32.0. `inspect_catalog` gains the `outline_start` argument, so `tools/list`
changes. OpenSpec changes `response-limit-keyed-objects`, `inspect-catalog-outline-start` and
`structured-text-boxes-in-range`.

### Added

- **`inspect_catalog` lists the bookmarks from a later item** (#75; SPEC-READER-INSPECT-CATALOG-003).
  The new `outline_start` (integer, 1-10000, default 1) is the bookmark item to start at, counted
  from 1 in document order (depth-first over `/First` and `/Next`). `outlines.start` gives the
  position of the first item returned, also when `outline_start` is not passed. `count` and
  `maxDepth` still cover the whole tree; `truncated` means that items remain after the last one
  returned, which with `outline_start: 1` is the value it always had. An `outline_start` past the
  last item returns an empty `items`, not an error. Until now the list could not go past item 500
  (`max_outline_items`), and a response cut at the length limit could only be told to ask for
  fewer items: S1000D Issue 4.2 (329 bookmarks) with `max_outline_items: 500` was cut after 69
  items with no way to get item 70. The JSON `hint` now names the value that continues the list
  (`outline_start: 70`), and the Markdown note and the "… N more" line say the same.

### Fixed

- **`inspect_annotations` returned nothing but `truncation` for a long document** (#79;
  SPEC-READER-RESPONSE-LIMIT-003 and 004). On `isartor-6-1-12-t01-fail-a.pdf` (10,000 pages) the
  JSON response was 218 characters: `byPage`, an object with one key per page (88,895
  characters), could not be cut because only lists and strings were, and the fallback dropped
  every field, `totalAnnotations` (1 character) included. Its `hint` said that a narrower `pages`
  range "may not reach" the rest, but `pages: "1-1500"` fits. Now an object whose keys are all
  integers is cut at a key boundary like a list, and for the page tools its keys are the pages
  in `omittedPages`; the same file returns pages 1-1712 of `byPage`, every other field, and
  `omittedPages: "1713-10000"`. A response that still does not fit keeps its short fields
  (numbers, strings, booleans, null, empty lists and objects) and names the dropped ones in
  `truncation.droppedKeys`. When nothing could be returned, the hint of a page tool tells you to
  pass a narrower `pages` range. Found by the golden A/B of #78: it was the only response of
  2,946 files × 22 calls that fell back that way.

### Changed

- **`extract_structured_text` with `pages` and `include_bbox` measures rectangles on the pages
  of the range only** (#76; SPEC-READER-EXTRACT-STRUCTURED-TEXT-005 modified, 006 added). Since
  0.31.0 the tool reads the text of only the pages its returned elements are on, but with
  `include_bbox` it also read every page of the containers that touch the range, to measure
  their rectangles. On S1000D Issue 4.2 (3,547 pages, tagged) the `Document` spans 3,407 pages,
  so `pages: "1500-1502"` with `include_bbox` read almost every page, range by range, and took
  longer than 0.29.0 (30.4 s → 37.1 s). Now `boxes` covers the pages of the range only, measured
  from the content on those pages, and an element that reaches past the range lists the pages it
  was not measured on in `boxesOmittedPages`, in the form `pages` takes. A declared `/BBox` is
  the rectangle of the element's first page and is not returned when that page is outside the
  range. Issue 4.2, `pages: "1500-1502"`: 35.4 s and 1,372 MiB → 6.2 s and 562 MiB; `pages: "1"`:
  30.9 s and 1,259 MiB → 6.3 s and 553 MiB (Linux x64, 8 GB, Node 22.23.5, one run each). The
  elements (55 and 51) and their rectangles on the pages of the range are the same as 0.31.1.
  Without `pages`, or without `include_bbox`, nothing changes.

### Not done

- **Walking only the part of the structure tree that touches the range** (#77). A container's
  `pages` lists every page its descendants are on, and an element with no page is returned for
  any range, so looking elements up through `/ParentTree` (ISO 32000-2 §14.7.5.4) would not give
  the result of walking the whole tree. The whole tree is still walked (about 2.4 s on Issue 4.2).

## [0.31.1] - 2026-12-05

Proposed version: 0.31.1. Documentation only; `dist/` is the same as 0.31.0.

### Fixed

- **The 0.31.0 package named itself 0.30.0 in its README and CHANGELOG.** The changes in 0.31.0
  were prepared as 0.30.0 and released one minor version higher, and the files that go into the
  package (`README.md`, `README.ja.md`, `CHANGELOG.md`) were corrected only after publishing.
  The behaviour described under 0.31.0 below is what 0.31.0 does.

## [0.31.0] - 2026-12-05

Proposed version: 0.31.0. Tool inputs do not change. `inspect_catalog` gains `namedResolution`
on bookmarks and actions, and a response over the length limit has a new shape in JSON.

### Fixed

- **A JSON response over 25,000 characters could not be parsed** (#69; OpenSpec change
  `json-response-limit`, new capability `response-limit`). Twelve tools (`read_text`,
  `read_url`, `inspect_annotations`, `extract_structured_text`, `extract_tables`,
  `inspect_structure`, `inspect_catalog`, `inspect_fonts`, `inspect_signatures`, `inspect_tags`,
  `locate_objects`, `compare_structure`) cut every response at 25,000 characters and appended a
  Markdown note, `response_format: "json"` included. Measured on 0.26.1: `inspect_catalog` on
  S1000D Issue 4.2 (`max_outline_items: 500`) stopped mid-bookmark at 25,085 characters, and so
  did `extract_structured_text` with `pages: "1"`. Now a JSON response is always valid JSON:
  - arrays of plain values (page numbers, say) are first written on one line, which leaves the
    parsed value unchanged; a response that fits that way is not cut at all;
  - otherwise the longest list is cut at an element boundary, and `truncation` at the top of
    the response gives `path`, `returned`, `total` and `hint`; an element too long by itself
    keeps one element and shortens its longest string (`cutStrings`), and a nested tree cuts
    inside the kept element (`nestedCuts`);
  - tools that return content per page put the pages read but not returned in
    `truncation.omittedPages` and `scope.notReturnedPages`, in the form `pages` takes, so the
    reading scope no longer claims pages whose text is missing from the response.

  Why it went unnoticed: no fixture produced a response over the limit, and the note was
  written for Markdown readers.
- **The note on a cut response suggested `pages` to tools that have no `pages` argument** (#69).
  The note (and the JSON `hint`) now names what the tool can do: `pages` for the page tools,
  `max_outline_items` or Markdown for `inspect_catalog`, fewer `object_numbers` for
  `locate_objects`, and, for `inspect_structure`, `inspect_fonts`, `inspect_signatures`,
  `inspect_tags` and `compare_structure`, that there is no argument that narrows the output.
- **Bookmarks that point at a named destination had `page: null`** (#68; OpenSpec change
  `resolve-named-destinations`, new capability `inspect-catalog`). Measured on 0.26.1: S1000D
  Issue 4.2 and Issue 7 write every bookmark that way, and none of the first 40 items had a
  page. `inspect_catalog` now looks the name up where ISO 32000-2 §12.3.2.4 puts it — the
  catalog `/Dests` dictionary (PDF 1.1) and the `/Names` → `/Dests` name tree (§7.9.6) —
  comparing bytes as Annex J.3.3 / J.3.4 require, and resolves bookmarks, `/OpenAction` and `/AA`
  GoTo targets to their page. `named` now keeps the name whether or not it was resolved, and
  `namedResolution` says `resolved` (with `via`: `catalog-dests` or `name-tree`), or why `page`
  is null: `not_found`, `not_a_page` or `unreadable`. On Issue 4.2 and Issue 7 all 329 and 333
  items resolve. The tool description now shows using the bookmarks as a table of contents for
  `pages`.

### Changed

- **`extract_structured_text` given `pages` reads the text of only the pages it returns** (#67;
  OpenSpec change `structured-text-page-range`). It used to build the marked-content-to-text
  map for every page and filter afterwards; on S1000D Issue 4.2 (3,547 pages, tagged) that map
  was 12.7 of the call's seconds. It now works out the returned elements from the structure tree
  first, then reads the pages those elements carry text on (an element that touches the range is
  still returned whole, so this can reach past the range). Issue 4.2, `pages: "1"`: 20.0 s and
  800 MiB → 6.5 s and 533 MiB; `"1500-1502"`: 19.0 s and 819 MiB → 6.4 s and 535 MiB (Linux x64,
  8 GB, Node 22.23.5, one run each). The result is identical (A/B on Issue 4.2 and on every page
  of five tagged fixtures, with and without `include_bbox` and `roles`). The structure tree is
  still walked whole (about 2.4 s on Issue 4.2).
- **`extract_structured_text` given `pages` is no longer subject to the size limit**
  (SPEC-READER-COMMON-ERRORS-009). It reads byte ranges instead of the whole file; without
  `pages`, `FILE_TOO_LARGE` now suggests passing `pages` first, like `read_text`.

## [0.29.0] - 2026-12-05

Proposed version: 0.29.0. Tool inputs and the shape of successful responses do not change.

### Changed

- **The size limit of a local file applies only to reads whose memory grows with the file**
  (#59 stage 5 and #56, option C; OpenSpec change `size-limit-for-whole-reads`). Since 0.28.0
  most tools read only the byte ranges they need. Measured on 0.28.0 with files of 1 GiB and
  2.5 GiB of filler data and the limit lifted, those tools peaked at about 150 MiB at both
  sizes, so `PDF_READER_MAX_FILE_SIZE_MB` was refusing files it did not need to protect against.
  The limit now applies only to:
  - reads that load the whole file: `read_text`, `search_text`, `read_images` and
    `inspect_annotations` without `pages`, and `summarize`, `extract_tables` and
    `extract_structured_text` (about 1.1 times the file);
  - `inspect_structure` and `compare_structure`, which parse every object (about 2.1 times);
  - rebuilding a damaged cross-reference table, which reads the whole file (ISO 32000-2
    Annex C.4).

  `get_page_count`, `get_metadata`, `inspect_catalog`, `inspect_fonts`, `inspect_signatures`,
  `inspect_tags`, `locate_objects`, `render_page`, and the four page tools given `pages` now
  read a file over the limit instead of refusing it. `render_page` still refuses a file of
  4 GiB or more with `RENDERER_LIMIT_EXCEEDED`.
- **`FILE_TOO_LARGE` from a page tool called without `pages` first suggests passing `pages`.**
  `next_actions` is the same tool with `{ file_path, pages: "1" }` (and `query` for
  `search_text`), then `raise_size_limit`. The hint says which reads the limit applies to.

### Fixed

- **A file over 2 GiB given to a read that loads the whole file returned `INTERNAL_ERROR`**
  (SPEC-READER-COMMON-ERRORS-011). Node's `fs.readFile` cannot read more than 2,147,483,647
  bytes, so this happened whenever the limit was raised above 2,048 MiB; `summarize` even
  answered with `isError: false` and wrote `NOT DONE — INTERNAL_ERROR` in its reading scope.
  Such a file is now refused with `FILE_TOO_LARGE` before it is read, with `limit_bytes`
  2147483647, no `env_var` and no `raise_size_limit` (raising the limit cannot help), and a
  call with `pages` as the next action. It was not caught because the default limit (200 MiB)
  kept such files away from these reads, and no test used a file over 2 GiB.
- **A read of the text component that was stopped while the document was being opened could
  wait for ever.** Stopping the component (`destroy`) ends, but its loading promise never
  settles, so `loadDocument` now returns the reason it stopped through a promise of its own.
  Found while stopping a cross-reference rebuild at the size limit.

### Measured

- Golden A/B, tools/list and the memory of the new behaviour: see the change record
  (`openspec/changes/size-limit-for-whole-reads/record.md`).

## [0.28.0] - 2026-12-05

Proposed version: 0.28.0 (decided 2026-12-05). Tool inputs and the shape of successful
responses do not change.

### Changed

- **The tools that read the PDF's object structure no longer read the whole file**
  (#59, stage 4; OpenSpec change `range-read-recover`). normativepdf 0.10.0 and
  @normativepdf/recover 0.2.0 accept a `ByteSource` instead of the whole file and, on an intact
  file, read only the header, the end of the file, the cross-reference sections and the objects
  that are asked for — the last `startxref` is found from the end (ISO 32000-2 R-7.5.5-1). A new
  `FileByteSource` keeps the file open for one tool call, reads it in 64 KiB blocks with
  `fs.readSync` and keeps the 64 most recently used blocks (4 MiB); it is closed when the call ends.
  In `tests/e2e/27-read-once.test.ts`, every tool that went through recover now reads the whole
  file one time fewer and opens it for ranges one time more; with an 8 MiB file of filler data,
  `inspect_catalog`, `inspect_signatures`, `inspect_fonts` and `locate_objects` read under 1 MiB.
  `inspect_structure` still reads nearly the whole file, because it parses every object to count
  them by type.
- **A file that changes while it is being read is refused** with `INVALID_ARGUMENT`,
  `retryable: true` and `detail.reason: "FILE_CHANGED"` (SPEC-READER-COMMON-ERRORS-010). All three
  readers that read by range — the new `FileByteSource`, the one that feeds the text extractor and
  the renderer's worker — record the file's size and modification time when it is opened and
  compare them before reading. Until 0.27.0 a file that became shorter gave `INTERNAL_ERROR`, and a
  rewrite that kept the length was not noticed.
- The `FILE_TOO_LARGE` hint now says that tools that go through every page or every object read
  the whole file, instead of "most tools". README (English and Japanese) updated to match, with
  `FILE_CHANGED` in the error table.
- Dependencies: `normativepdf` 0.10.0 and `@normativepdf/recover` ^0.2.0.

### Measured

An 800 MiB file of filler data with one page, one call per fresh server process, peak memory of
the server process (Linux x64, 8 GiB, one run each):

| Tool | 0.27.0 | 0.28.0 |
| --- | --- | --- |
| `get_metadata` | 0.85 s, 956 MiB | 0.08 s, 153 MiB |
| `inspect_catalog` | 0.61 s, 946 MiB | 0.02 s, 144 MiB |
| `inspect_fonts` | 0.64 s, 946 MiB | 0.01 s, 138 MiB |
| `inspect_signatures` | 0.66 s, 946 MiB | 0.02 s, 143 MiB |
| `inspect_tags` | 0.62 s, 943 MiB | 0.01 s, 144 MiB |
| `locate_objects` | 0.62 s, 946 MiB | 0.02 s, 143 MiB |
| `read_text` (1 page) | 0.77 s, 959 MiB | 0.09 s, 155 MiB |
| `summarize` | 1.50 s, 1,757 MiB | 0.64 s, 958 MiB |
| `inspect_structure` | 1.09 s, 1,743 MiB | 1.28 s, 1,839 MiB |

`summarize` still reads the whole file for the text extractor. `inspect_structure` parses every
object, so it reads the 800 MiB stream through the source and copies it; it is slightly worse.
Not measured on real documents of this size.

### Unchanged

- The answer of every tool on a file that does not change: golden A/B against 0.27.0 over 2,946
  files (veraPDF-corpus, pdf20examples, `_wout`, the test fixtures and the golden specimens), in
  both `json` and `markdown` output — no difference. `tools/list` is identical to 0.27.0.

## [0.27.0] - 2026-12-05

Not 0.26.2: the default behaviour changes.
Tool inputs and the shape of successful responses do not change.

### Changed

- **The default size limit of a local file is now 200 MiB (was 50 MiB).** A file between 50
  and 200 MiB is now read without setting `PDF_READER_MAX_FILE_SIZE_MB`
  (SPEC-READER-COMMON-ERRORS-009, OpenSpec change `raise-default-file-size-limit`, #56 and the
  fifth stage of #59). The value comes from measurements after #59's stages 2a, 2b and 3: with
  an 800 MiB file of filler data, a tool that reads the whole file used about 1.2 to 2.2 times
  the file size. It has not been measured on a real document of about 200 MiB, and tools that go
  through every page (`search_text`, `summarize`) depend more on the number of pages than on the
  file size.
- **The default limit of a `read_url` download stays at 50 MiB.** The two defaults are now
  separate values; how large a download is depends on the remote host.
- The `FILE_TOO_LARGE` hint that is built without a size (when an error is classified by its
  message) now states the two defaults separately instead of "both in MiB, default 50".
- README: the environment variable table, the `FILE_TOO_LARGE` row, the configuration example
  (`400`, above the new default) and the section on what raising the limit costs.

## [0.26.1] - 2026-12-05

Proposed version: 0.26.1 (the maintainer decides).

### Fixed

- **`render_page` no longer tells you to raise the size limit for a file it can never
  render.** In 0.26.0, a file of 4 GiB or more that was also over the size limit got
  `FILE_TOO_LARGE`, whose `next_actions` said to raise `PDF_READER_MAX_FILE_SIZE_MB`; after
  raising it, the same file got `RENDERER_LIMIT_EXCEEDED` (`retryable: false`). The renderer's
  limit is now checked before the size limit (SPEC-READER-RENDER-PAGE-003, OpenSpec change
  `render-page-limit-before-size-limit`). A file under 4 GiB that is over the size limit still
  gets `FILE_TOO_LARGE`.
- **The `FILE_TOO_LARGE` hint no longer says that every tool reads the whole file even for one
  page.** Since 0.25.0 that is not true (`get_page_count`, `render_page`, and `read_images` /
  `inspect_annotations` given `pages` read only the ranges they need). It now says that most
  tools read the whole file. The same sentence in the README is corrected, and the README now
  says its table was measured with 0.24.0.

## [0.26.0] - 2026-12-05

Not 0.25.1: the optional dependency `@hyzyla/pdfium` moves to a new major version and the
`render_page` description changes.

### Changed

- **`render_page` reads only the byte ranges the renderer asks for** (#59, stage 3). The
  optional dependency `@hyzyla/pdfium` is now `^3.0.1` (was `^2.1.13`). This server opens the
  file and passes the open file to the rendering worker, which gives PDFium a read callback
  (`FPDF_LoadCustomDocument`); PDFium follows the cross-reference table from the end of the
  file (ISO 32000-2 §7.5.5) and asks only for the objects the page needs. Previously the
  whole file was read and copied into the renderer's memory. No output changes: the images
  are byte-for-byte the same as when the whole file is passed. Measured at 150 dpi, before
  (whole file) → after (ranges): S1000D Issue 7 (53.5 MiB), page 1,500: read 53.5 → 0.99
  MiB, peak memory 303 → 222 MiB; a one-page file padded to 800 MiB: read 800 → 0.00 MiB,
  peak memory 1,760 → 176 MiB, 0.43 → 0.09 s. The file is closed after the worker has
  stopped. With a renderer that has no range-read entry point, the whole file is read as
  before. The size limit (`PDF_READER_MAX_FILE_SIZE_MB`) still applies.
- **New error code `RENDERER_LIMIT_EXCEEDED` (`retryable: false`).** `render_page` refuses a
  file of 4 GiB or more with it: the renderer's file length and offsets are 32-bit, so it
  cannot address such a file. Raising `PDF_READER_MAX_FILE_SIZE_MB` does not help, which is
  why this is not `FILE_TOO_LARGE` (`retryable: true`). The size limit is still checked first.
  `detail` carries `size_bytes` and `limit_bytes` (4,294,967,295). The file is not read.
  Before, a file over about 2 GiB could not be rendered either: the whole file was copied
  into the renderer's memory, which is limited to 2 GiB. The PDF format itself has no such
  limit (ISO 32000-2 Annex C). SPEC-READER-RENDER-PAGE-003, SPEC-READER-COMMON-ERRORS-002 and
  004 (OpenSpec change `renderer-limit-exceeded`).
- **The example of a page that does not finish rendering changed** in the `render_page`
  description and in the reason given for a page stopped by the time limit. `@hyzyla/pdfium`
  3.x returns a tiling pattern whose `/YStep` is near zero (ISO 32000-2 §8.7.3.1) in a few
  milliseconds, drawing nothing for it. The example is now a function-based shading
  (§8.7.4.5.2) whose PostScript calculator function (§7.10.5) is evaluated for every pixel.
  The time limit itself is unchanged.
- **The `render_page` description says that a rendered page may have a tiling pattern left
  unpainted.** `@hyzyla/pdfium` 3.x skips a tiling pattern whose cell is so small that the
  area would need an extremely large number of tiles (measured: `/YStep` 0.01 over a
  500-point square is drawn, 0.001 or smaller is not). The page is still returned as rendered
  and the response cannot tell; the description now says so and points to
  `inspect_structure` / `locate_objects`.

### Fixed

- **An empty file given to `render_page` stays `INVALID_PDF` with `@hyzyla/pdfium` 3.x.**
  3.x rejects an empty buffer with a new message ("The PDF data is empty"), which this server
  did not classify, so the upgrade alone turned it into `INTERNAL_ERROR`
  (SPEC-READER-COMMON-ERRORS-003). The message is now classified. With range reading the
  renderer reports an empty file as not a PDF, as 2.x did.

## [0.25.0] - 2026-12-05

Proposed version: 0.25.0 (the maintainer decides). No tool output changes, but Node 20 is no
longer supported, which is why this is not 0.24.1.

### Removed

- **Node 20 is no longer supported.** `engines.node` is `>=22` (was `>=20`), and CI runs on
  Node 22 and 24 (was 20 and 22). Node 20 reached its end of life in April 2026. The next
  step of #59 — rendering a page without reading the whole file — needs `@hyzyla/pdfium`
  3.x, which requires Node 22 or later.

### Fixed

- **A read that does not walk every page now reads only the byte ranges it needs** (#59,
  stage 2b). The text extraction library can follow the cross-reference table from the
  end of the file (ISO 32000-2 §7.5.4, §7.5.5, §7.5.8) and ask for the bytes of the objects
  it needs; this server now answers those requests from the open file instead of reading
  the whole file first. Applies to `get_page_count`, `get_metadata`, and to `read_text`,
  `search_text`, `read_images` and `inspect_annotations` when `pages` is given. A read that
  walks every page (no `pages`, `summarize`, `extract_structured_text`, `extract_tables`)
  still reads the whole file: it needs every byte anyway, and reading in ranges was 1.5 to
  2 s slower on a 3,700-page document. Measured on the 800 MiB file, before → after:
  `get_page_count` 956 → 153 MiB (0.69 → 0.08 s), `read_images` of one page 957 → 155 MiB,
  `get_metadata` 1,756 → 955 MiB, `read_text` of one page 1,758 → 957 MiB (the rest is the
  object-level reader, which still reads the whole file). The size limit still applies.
  The file is opened once and closed when the document is released; its size comes from
  the open file, so a symbolic link is measured by its target.

- **A tool call read the file up to 10 times and copied it each time** (#61). Memory was two
  to five times the size of the file: on a one-page file padded to 800 MiB, `read_text` of
  one page used 4.1 GiB. Three changes, none of which changes any output:
  - `readPdfFile` no longer copies what it read (`new Uint8Array(buffer)` made a second copy).
  - Within one tool call, the reads of the object-level reader (`recover-service`) share one
    read of the file. `summarize` read the file 5 times and now reads it twice; the text
    extraction library still reads its own copy, because it detaches the bytes it is given.
    `compare_structure` read each file 4 to 6 times and now reads each twice.
  - `render_page` transfers the bytes to its worker instead of copying them twice.
- Measured on the 800 MiB file (Linux x64, 8 GiB of memory, one run each), 0.24.0 → this
  version: `get_page_count` 1,749 → 954 MiB, `inspect_structure` 2,539 → 1,745 MiB,
  `get_metadata` 2,552 → 1,754 MiB, `summarize` 3,355 → 1,758 MiB, `read_text` 4,139 →
  1,758 MiB, `render_page` 4,179 → 1,815 MiB; every call also became faster (1.4–5.9 s →
  0.6–1.5 s). On the 53.5 MiB, 3,700-page specification the peak memory fell by 3 to 37 %
  for tools that read a few pages; tools that walk every page are dominated by the pages,
  not the file, and changed little. The responses of 0.24.0 and this version were compared
  byte for byte and are the same.

## [0.24.0] - 2026-12-05

Proposed version: 0.24.0 (the maintainer decides; `retryable` and `next_actions` of
`FILE_TOO_LARGE` change). OpenSpec change `file-size-limit-from-env`
(SPEC-READER-COMMON-ERRORS-009 added, 004 and 005 modified).

### Added

- **The size limit can be set with environment variables** (#56).
  `PDF_READER_MAX_FILE_SIZE_MB` sets the limit of a local file and
  `PDF_READER_MAX_DOWNLOAD_SIZE_MB` the limit of a `read_url` download, both in MiB. The
  default of both stays 50, so nothing changes for a server started without them. A value
  that is not a positive number is ignored. Until 0.23.0 the limit was a constant, and a
  53.5 MiB specification (S1000D Issue 7, 3,700 pages, distributed as one file) could not be
  read at all — not one page. ISO 32000-2 does not limit the size of a PDF file (Annex C);
  the limit is this server's own.
- README: the environment variables, and the time and peak memory measured with a 44.7 MiB
  and a 53.5 MiB document.

### Changed

- **`FILE_TOO_LARGE` no longer points to a tool this server does not have** (#56). Its
  `next_actions` was `split_pdf` and its `hint` said to split the file, but none of the 18
  tools splits a PDF. `next_actions` is now `raise_size_limit`, with the variable to set and a
  value that is enough for the file in `example.env`; `hint` names the variable and says the
  server has no tool that splits a PDF. `error` gives the size of the file and the limit in
  force instead of a fixed "50MB", and `detail` carries `size_bytes`, `limit_bytes` and
  `env_var`.
- **`FILE_TOO_LARGE` is now `retryable: true`.** `retryable` says whether changing the
  arguments, flags or environment could make the same reading succeed; with the limit in an
  environment variable, it can.
- `read_url`: the tool description states the download limit and its variable.
- Unchanged: the code `FILE_TOO_LARGE`, where the limit is checked, and every other code.

### Fixed

- **Tools that walk every page opened all pages at once and never released them** (#58).
  Memory grew with the page count: `summarize` on a 3,700-page document (53.5 MiB, with the
  size limit raised) reached 3.7 GiB and was killed by the operating system in a VM with
  3.9 GiB of memory, and on a 3,547-page document inside the default limit it used 3.0 GiB.
  Pages are now handled one at a time and released (`page.cleanup()`) before the next one is
  opened. Measured in the same VM, one run each, before → after:
  - `summarize`, 3,700 pages: killed at 3,694 MiB → 8.5 s, 818 MiB
  - `summarize`, 3,547 pages (tagged): 16.5 s, 3,071 MiB → 10.7 s, 1,388 MiB
  - `search_text`, 3,700 pages: 7.4 s, 802 MiB → 6.0 s, 419 MiB
  - `search_text`, 3,547 pages (tagged): 15.6 s, 1,093 MiB → 12.7 s, 780 MiB
  - `extract_structured_text`, 3 pages of the tagged document: 16.4 s, 1,230 MiB → 12.4 s, 889 MiB
- Affected: `summarize` (image count), `read_text` / `read_url` / `search_text` (text),
  `inspect_annotations`, and the tools that read the structure tree
  (`extract_structured_text`, `extract_tables`). Their output is unchanged: the responses of
  the old and the new build were compared byte for byte on both documents.

### Known and not changed here

- Every tool still reads the whole file into memory on each call, even when one page is
  asked for (#59).
- `read_images` still opens the pages it is asked for at once; the memory it uses is the
  decoded images it returns.

## [0.23.0] - 2026-11-08

Proposed version: 0.23.0 (filtering by `pages` changes for list items). OpenSpec change
`list-item-extent` (SPEC-READER-EXTRACT-STRUCTURED-TEXT-004 added).

### Changed

- **`extract_structured_text`: a list item's `pages` and `boxes` no longer include a list
  nested in it** (#54). Since 0.22.0 a list inside an item's `LBody` is returned as elements of
  its own and kept out of the item's `text`, but the item's `pages` and `boxes` were still
  measured over the whole subtree. For a pdf-writer-mcp nested list, the box of
  `Parent one` ran from y 705.3 to 751.4 and covered both nested items, while its text is
  drawn at 741–751; passing that box to `add_annotation` marked the nested items too. When a
  nested item continued on the next page, that page also appeared in the parent item's
  `pages`, so `pages: "2"` returned the parent item although none of its text is there.
  The item's extent is now measured from its label and its body outside nested lists — the
  same content its `text` comes from — and the nested `L`'s own `pages` and `boxes` cover the
  nested items. ISO 32000-2 §14.8.4.8.2 NOTE: lists inside an LBody "are not considered part
  of the hierarchy". A list placed as a direct child of the parent `L` (H.8.3) was already
  measured this way, so both forms now give an item the same extent.
- Why it was not caught: #52 decided to keep the old extent ("an item's area includes its
  sub-items") and no test looked at a nested item's `boxes`.
- Unchanged: the extent of every other element (the nested `L` and the outer `L` still cover
  their nested items), a declared `/BBox` (`basis: "layout-attribute-bbox"`), and `text`,
  `label`, `depth` and the order of elements.

## [0.22.0] - 2026-11-06

Proposed version: 0.22.0 (the maintainer decides; the output of `extract_structured_text`
changes for documents with nested lists). OpenSpec change `nested-lists-as-elements`
(SPEC-READER-EXTRACT-STRUCTURED-TEXT-003).

### Fixed

- **`extract_structured_text` folded a nested list into its parent item** (#52). A list
  inside an item's `LBody` — the place ISO 32000-1 Table 336 gives it, and how
  pdf-writer-mcp 0.25.0 writes nested lists — came back as part of the parent `LI`'s
  `text`, labels included (`"Parent one • Nested one • Nested two"`), and its items were not
  returned at all. The `LI` text took everything under the `LBody`, and the walk stopped at
  the `LI`. The nested `L` and its `LI`s are now returned right after the parent item, one
  level below it (the `LBody` is not returned, so it is not counted in `depth`), and the
  parent's `text` leaves the nested list out. A nested `L` placed directly under the parent
  `L` (ISO 32000-2 §14.8.4.8.2, example H.8.3) was already returned this way; it now has a
  fixture. Lists without nesting are unchanged (compared on every fixture, JSON and
  Markdown). The tool description says how nested lists are returned.

Why the tests did not catch it: the only list fixture (`structured.pdf`) had no nesting, and
the tool description's "Lbl is reported in label, not mixed into text" was only ever checked
for the item's own label.

## [0.21.0] - 2026-11-06

Proposed version: 0.21.0 (the maintainer decides; a `code` changes). OpenSpec changes
`filesystem-errors-are-arguments` (SPEC-READER-COMMON-ERRORS-008) and
`catalog-unreadable-is-not-absent` (SPEC-READER-INSPECT-TAGS-002, -EXTRACT-TABLES-002,
-EXTRACT-STRUCTURED-TEXT-002; SPEC-READER-INSPECT-SIGNATURES-001, new capability).

### Changed

- **A file this server may not read is `INVALID_ARGUMENT`, not `INTERNAL_ERROR`** (#49). The
  body names the input path — `Cannot read the input file "<path>": permission denied (EACCES)`
  — with `retryable: true` and `detail: { reason, path, cause }`. `reason` is
  `PERMISSION_DENIED`, `NOT_A_DIRECTORY`, `IS_A_DIRECTORY`, `READ_ONLY_FILESYSTEM`, `NO_SPACE`
  or `FILESYSTEM_ERROR`, the same values as pdf-writer-mcp's output side. Node errors are
  classified by their `code`, not by their wording. A missing file is still `DOC_NOT_FOUND`.

### Fixed

- **A document whose catalog cannot be read is no longer reported as untagged or as having
  no AcroForm** (#50). When the trailer's `/Root` points to a missing object or to something
  that is not a dictionary (ISO 32000-2 §7.7.2), `inspect_tags` and `extract_tables` return
  `isTagged: null` with a note (as for a document whose key cannot be derived, #39),
  `extract_structured_text` reports the structure reading as failed (`INVALID_PDF`), and
  `inspect_signatures` says the fields could not be looked for instead of "No AcroForm found".

## [0.20.1] - 2026-11-05

Target version: 0.20.1. OpenSpec change `metadata-dates-prefer-info`
(SPEC-READER-GET-METADATA-002, modified).

### Changed

- **`get_metadata`: the two dates use the document information dictionary in every PDF
  version.** 0.20.0 used the XMP value for all eight fields in PDF 2.0 and later when both
  sources held one. ISO 32000-2 §14.3.3 deprecates the dictionary for document-level metadata
  in PDF 2.0 *except* `CreationDate` and `ModDate`, and §14.5 compares the `LastModified` of
  `PieceInfo` data dictionaries with the dictionary's `ModDate`. So for a PDF 2.0 file that has
  a date in both, `creationDate` / `modificationDate` now carry the dictionary's value (in its
  `D:` form) and `metadataSources` says `info`. A file whose dates are only in XMP still reads
  them from XMP; the other six fields and `metadataConflicts` are unchanged.

## [0.20.0] - 2026-11-05

Target version: 0.20.0 (`get_page_count` gains an argument, and `get_metadata`, `inspect_tags`
and `extract_tables` gain or widen response fields). Four OpenSpec changes, one pr: 51
`read-url-network-errors` (SPEC-READER-COMMON-ERRORS-007), `tags-unreadable-when-key-not-derived`
(SPEC-READER-INSPECT-TAGS-001, -EXTRACT-TABLES-001, -EXTRACT-STRUCTURED-TEXT-001),
`get-metadata-reads-xmp` (SPEC-READER-GET-METADATA-001..003) and `page-count-and-render-scope`
(SPEC-READER-GET-PAGE-COUNT-001..002, SPEC-READER-RENDER-PAGE-002).

### Added

- **`get_metadata` reads the XMP metadata stream as well as the document information
  dictionary** (#42, F-26). The eight document-level fields map to the properties ISO 32000-2
  Table 349 names (`dc:title`, `dc:creator`, `dc:description`, `pdf:Keywords`,
  `xmp:CreatorTool`, `pdf:Producer`, `xmp:CreateDate`, `xmp:ModifyDate`), read in both the
  attribute and the element form. A language alternative (`rdf:Alt`) gives its `x-default`
  item, a sequence (`rdf:Seq`) its items joined with `; `. When both sources hold a value,
  PDF 2.0 and later use XMP (§14.3.3 deprecates the dictionary for document-level metadata in
  PDF 2.0) and earlier versions use the dictionary. New fields: `metadataSources` (`info`,
  `xmp` or `null` per field), `metadataConflicts` (fields whose two values differ; dates are
  compared as instants) and `xmpMetadata` (`read`, `absent`, or `unreadable` with the reason).
  `summarize` returns the same metadata object, so it gains these fields too.
- **`get_page_count` takes `response_format`** (#41, F-25). The default stays the bare number.
  With `json` it returns `{ pageCount, scope }`, where `scope` holds the `/Count` the page tree
  declares (§7.7.3.2), the number of pages reached by walking the tree, and whether that walk
  could be done.
- **`render_page` opens its text with `## Scope of this reading`** (#41): the pages requested,
  the pages rendered, and each page not rendered with the reason — also when every page was
  rendered.

### Fixed

- **`read_url` reported network failures as `INTERNAL_ERROR`** — a failure of this server
  (#46). Node's `fetch` throws `TypeError: fetch failed` whatever went wrong, with the reason
  only in `error.cause.code`, and a timeout is a `TimeoutError` whose message names no code; the
  classifier only read the message. Failures are now classified by the exception's name and
  `cause.code`: a timeout is `SOURCE_TIMEOUT`; a refused or reset connection or an unresolvable
  name is `SOURCE_UNAVAILABLE`; a TLS failure (expired certificate, name mismatch, missing
  intermediate, untrusted or self-signed CA, no TLS version or cipher in common) is
  `SOURCE_API_ERROR` with `retryable: false`, since trying the same URL again does not help; a
  port the Fetch Standard blocks (the issue's reproduction used port 9) is `INVALID_ARGUMENT`.
  The original message and code are kept in `detail.cause`. The acceptance tests use real
  failures against 127.0.0.1 (a closed port, a server that never answers, HTTPS servers with
  self-signed, expired and wrong-name certificates in `tests/e2e/tls-specimens/`).
- **`inspect_tags`, `extract_tables` and `extract_structured_text` said "not tagged" for an
  encrypted PDF whose key cannot be derived** (#39, F-01). The catalog could not be read, and
  that was taken as `/MarkInfo /Marked` being false. `inspect_tags` and `extract_tables` now
  return `isTagged: null` with the counts (`maxDepth`, `totalElements`, `roleCounts`, `tables`,
  `totalTables`) as `null` and a note saying the structure tree could not be read;
  `extract_structured_text` reports the structure reading as failed (`ENCRYPTED_PDF`), which —
  since the extractability observation fails on the same file — makes it the same
  `ENCRYPTED_PDF` error `read_text` returns. The `TagsAnalysis` and `TablesExtractionResult`
  types widen accordingly, and `TagsAnalysis` gains `note`.

## [0.19.0] - 2026-11-05

Target version: 0.19.0 (the `code` of some errors changes, and a reader-specific code is added).
Every error now follows the PDF family contract (pdf-agent-stack `docs/specs/06` §2.3,
pdf-agent-stack#48), pinned by the new common capability `openspec/specs/common-errors`
(SPEC-READER-COMMON-ERRORS-001..006).

### Changed

- **Every error carries `retryable`** (#44). Its value is fixed per `code` (`RETRYABLE` in
  `src/errors.ts`), so the place that throws can no longer choose it: `true` for
  `INVALID_ARGUMENT`, `SOURCE_TIMEOUT`, `SOURCE_UNAVAILABLE` and `RENDERER_NOT_AVAILABLE`;
  `false` for `DOC_NOT_FOUND`, `INVALID_PDF`, `ENCRYPTED_PDF`, `UNSUPPORTED_PDF_FEATURE`,
  `FILE_TOO_LARGE`, `SOURCE_API_ERROR` and `INTERNAL_ERROR`. `DOC_NOT_FOUND` is `false` to match
  pdf-verify-mcp 0.33.0. `ENCRYPTED_PDF` is `false` here (verify says `true`) because this server
  takes no password. Until now only `SOURCE_UNAVAILABLE` and `SOURCE_TIMEOUT` carried it, so a
  receiver could not tell whether to retry. The field is required in the `LawServiceError` type.
- **`hint` and `next_actions[].reason` are English** (#43, F-10). One response used to switch
  language: `error` was English, `hint` and `reason` Japanese. The values of
  `next_actions[].action` and `example` do not change, except below.
- **`SOURCE_API_ERROR` (`read_url` got a non-success HTTP status) suggests `verify_url` instead
  of `retry_later`**, to agree with `retryable: false`.
- **The `INVALID_PDF` hint says that this is a finding about the file, not a failure of this
  server**, and names the clauses (§7.5.2 header, §7.5.5 trailer).

### Fixed

- **An empty file, a file that is not a PDF, or a PDF cut short was reported as
  `INTERNAL_ERROR`** — a failure of this server — **by up to 9 tools** (#40, F-05, F-06). An empty
  file gave `INTERNAL_ERROR` from `get_page_count`, `get_metadata`, `read_text`, `search_text`,
  `read_images`, `render_page`, `summarize`, `inspect_annotations` and `compare_structure`;
  `render_page` gave it for every unreadable file. Cause: the text tools' PDF library throws
  `InvalidPDFException` ("The PDF file is empty, i.e. its size is zero bytes."), and the
  renderer throws a plain `Error` ("File not in PDF format or corrupted"); neither message
  matched any branch of the classifier, so both fell through to `INTERNAL_ERROR`, with no hint
  and no next action. Exceptions are now classified by name first, and the renderer's messages
  are recognised. All 17 tools that take a file now answer `INVALID_PDF` for each of the three
  inputs.
- **The encrypted-document text told the caller to supply a password this server does not
  accept** (#43, F-07). The `hint` said a user password was needed, and `locate_objects` said
  "Supply the user password." No reader tool has a `password` argument. Both now say that
  pdf-reader-mcp takes no password and that a decrypted copy of the file can be read, and that
  pdf-verify-mcp's `password` argument verifies the document without extracting its content.
- **`render_page` without the optional `@hyzyla/pdfium` answered in plain text**, not the JSON
  every other error uses. It now returns `code: "RENDERER_NOT_AVAILABLE"`, `retryable: true`,
  with the same message as `error`. This is the only reader-specific code.

## [0.18.1] - 2026-11-03

### Changed

- **Dependencies: normativepdf 0.9.0 → 0.9.1 and @normativepdf/recover 0.1.2 → 0.1.3.** No tool
  changes its inputs or its output. normativepdf 0.9.1 decodes a UTF-16 surrogate that is not
  part of a pair as U+FFFD when it reads a text string (§7.9.2.2); recover 0.1.3 carries the same
  normativepdf, so `npm ls normativepdf` shows a single, deduped 0.9.1. With only normativepdf
  raised, recover 0.1.2 would have kept 0.9.0 next to it.

  Acceptance (golden A/B, `scripts/golden.mjs`, 2,943 specimens × 22 calls = 64,746 calls, same
  `dist/`, only the two dependencies swapped): **0 differences** in `--format json` and **0** in
  `--format markdown`. Of the 31,429 strings in the corpus none contains an unpaired surrogate,
  so the corpus does not exercise the normativepdf change itself.

## [0.18.0] - 2026-11-02

### Fixed

- **`render_page` now renders after `@hyzyla/pdfium` is installed into a running server** (#34).
  When the optional renderer was missing, the failed load was remembered as `null` for the life
  of the process, so the tool kept answering "install it next to this server … and call again"
  even after it had been installed — until the server was restarted. MCP hosts keep one server
  process for the whole conversation, so following the message did nothing. A failed import or
  initialisation is now forgotten and retried on the next call; a successful one is still loaded
  once and reused (concurrent first calls share one initialisation).
  - Measured on 0.17.0 (npm): missing → install while running → call again returned the same
    message; after a restart it rendered. With this change the second call renders.
  - While the renderer is missing, each `render_page` call now tries one `import()` that fails.
    The other 17 tools never load the renderer.

## [0.17.0] - 2026-10-15

### Removed

- **BREAKING — `validate_tagged` and `validate_metadata` are removed.** `tools/list` now
  returns 18 tools. Both returned pass/fail against PDF/UA, which is pdf-verify-mcp's job
  in the PDF family ("pass/fail against a standard belongs to pdf-verify-mcp; reporting
  observations belongs to pdf-reader-mcp"). They were deprecated in 0.7.0 with a removal
  notice in their descriptions, and they carried known errors that were not going to be
  fixed: `validate_metadata` read only the document information dictionary (PDF/UA-1 §7.1
  requires `dc:title` in XMP), and `validate_tagged` counted Figure tags without reading
  `/Alt`.
  - **Migration:** for PDF/UA or PDF/A conformance, use pdf-verify-mcp's
    `validate_conformance` (`flavour: "pdfua-1"`, `"pdfua-2"`, `"pdfa-*"`). For the facts
    the two tools looked at, use `inspect_tags` (structure tree) and `get_metadata`
    (metadata fields) here.
  - Calling either name now fails at the protocol level: the MCP SDK returns a JSON-RPC
    error `-32602` ("Tool validate_tagged not found"), not a tool result with
    `isError: true`.
  - Also removed with them, because nothing else used them: `isValidPdfDate` (the
    ISO 32000-2 §7.9.4 date-form check), the per-page structure-tree walk that
    `validate_tagged` used, and their input schemas, Markdown formatters and output types.
    `countImagesFromDoc` stays (`summarize` uses it).
- Development: the tool set is now specified in `openspec/specs/tools-list`
  (SPEC-READER-TOOLS-LIST-001: the 18 tools; -002: no tool that returns pass/fail, and no
  tool named `validate_*`), checked against `tools/list` by `tests/tier1/tools-list.test.ts`.
- Development: `scripts/golden.mjs` now covers `inspect_catalog`. It had been missing since
  0.16.0, so `take` stopped with "registered but not in CALLS" until this change.

## [0.16.1] - 2026-10-15

### Fixed

- `inspect_structure` (markdown output) — the `Unreadable` line under *Object Statistics* is
  now printed when the count is 0, as `- **Unreadable**: 0`. The JSON output always carried
  `objectStats.unreadable`; the markdown only printed the line when it was non-zero, so a
  reader could not tell "nothing was unreadable" from "unreadability was not observed"
  (SPEC-READER-INSPECT-STRUCTURE-009).

### Changed

- `scripts/sync-plugin-version.mjs` (run by the `npm version` hook) now also keeps
  `server.json` — the MCP Registry manifest — at the package version, in both places it
  appears (`version` and `packages[].version`), and `--check` reports either file when it
  drifts. Without this, `mcp-publisher publish` fails with "cannot publish duplicate
  version" after a release, as happened to pdf-spec-mcp 0.6.2 on 2026-10-13. No change to
  the server's behaviour.
- Development: specifications now live in `openspec/specs/` (OpenSpec 1.14.1) with
  `SPEC-READER-*` ids checked against test names by `spec-ids` 0.5.0 in CI (`spec-gate`).
  See `AGENTS.md`. The first capability written down is `inspect-structure`. No change to
  the server's behaviour.

## [0.16.0] - 2026-10-12

### Added

- **`inspect_catalog`** — a document-level inventory read from the catalog dictionary
  (ISO 32000-2 §7.7.2, Table 29), for the parts of a PDF that are not page content and that
  page-oriented readers drop (#27; the PDF Association's "FAQ: AI and PDF" lists them as
  things an AI ingestion should not lose):
  - `/Outlines` (§12.3.3): item count and depth by walking `/First` / `/Next` (not `/Count`),
    the first `max_outline_items` items with title and target page — through `/Dest` or a
    `GoTo` `/A`.
  - `/OCProperties` (§8.11.4): every optional content group's `/Name`; the default
    configuration's `BaseState` and `ON` / `OFF` counts; the number of alternate configurations.
  - `/Names` → `/EmbeddedFiles` (§7.7.4, §7.11.4): file name (`/UF` before `/F`, §7.11.3),
    MIME type (`/Subtype`), size (`/Params /Size`, else the decoded length),
    `/AFRelationship` (Table 43), `/Desc`; plus the count of document-level `/AF` (§14.13).
  - `/Names` → `/Dests` and `/JavaScript` counts. A document-level JavaScript entry runs when
    the document opens (§12.6.4.17).
  - `/Metadata` (§14.3.2): packet size, `/Subtype`, every `xmlns:` declared, and the
    **declared** values of `pdfaid:part` / `pdfaid:conformance`, `pdfuaid:part`, and the W3C
    TDMRep `tdm:reservation` / `tdm:policy`. `include_xmp: true` returns the packet text
    (capped at 64 KiB). Prefixes are resolved through their namespace URI, and both the
    attribute and the element form are read.
  - `/OpenAction` and `/AA` (Table 200): the action's `/S`, target page / file / URI, whether
    it carries `/JS`, and the `/S` of each action in its `/Next` chain.
  - `/Collection` presence.

  Each entry is a value, `{ status: "absent" }` (the catalog has no such key — an observed
  fact) or `{ status: "unreadable", reason }` (the key is there but its value could not be
  reached). An encrypted document whose key cannot be derived from the empty user password
  reports every entry as unreadable, never as absent.

  What this tool does **not** do: it does not verify a `pdfuaid:part` claim (that is
  pdf-verify-mcp `validate_conformance`), does not decide whether a `tdm:reservation` should
  be honoured, and does not judge an action. `get_metadata` continues to read the Info
  dictionary (§14.3.3), which is a different object from the XMP packet.

- **`summarize` reads the XMP declarations** (#29). A new `declaredConformance` field carries
  what the packet (§14.3.2) declares — `pdfaid`, `pdfuaid`, `tdm` — as written, and `scope`
  gains a fifth reading, `xmpDeclarations`. Until now the `next` suggestions were derived from
  `MarkInfo /Marked` alone, so the author's PDF/UA declaration — the cue the PDF Association's
  FAQ names for trusting the structure tree over inferred reading order — was invisible at the
  entry point of the read. `next` now says, when `pdfuaid:part` is declared and the catalog is
  marked, to take the structure route first; when it is declared but `/Marked` is not true, it
  reports the disagreement and points at `inspect_tags` and pdf-verify-mcp
  `validate_conformance`. The wording stays at *declares*: the claim is not verified here.
  A document with no `/Metadata` reports all-null blocks with the reading `done`; one whose
  packet could not be read reports `null` and says so in `scope`.

- **W3C TDMRep is read from XMP** (#28): `tdm:reservation` (1 = text-and-data-mining rights
  reserved, 0 = not reserved) and `tdm:policy` (URL), per the TDM Reservation Protocol Final
  Community Group Report (2024-05-10) §6.6. Both namespace spellings the report uses —
  `http://www.w3.org/ns/tdmrep/` (its PDF section) and `http://www.w3.org/ns/tdmrep#` (its
  EPUB section) — are recognised, and the prefix is resolved through the URI. The value is
  returned in `inspect_catalog` (`metadata.declarations.tdm`) and `summarize`
  (`declaredConformance.tdm`), as written. This server does not act on it: it reports the
  rights holder's statement and leaves the decision to the caller. `get_metadata` is unchanged
  — it reads the Info dictionary, which cannot carry this.

- `tests/fixtures/catalog-features.pdf`: outlines on two levels, two layers, two attachments,
  an XMP packet declaring PDF/A-3B, PDF/UA-1 and a TDM reservation, a `GoTo` open action with
  a `/Next` JavaScript action, and a `WC` additional action.

## [0.15.1] - 2026-09-15

### Fixed

- **`summarize` told the caller to decrypt a file it had already decrypted.**
  The `next` suggestion for an encrypted document was derived from
  `metadata.isEncrypted` alone, so it kept saying "content streams and strings
  are ciphertext to this server (§7.6.2) … Decrypt the file first" even after
  0.15.0 began deriving the file encryption key from the empty user password
  (§7.6.4.3.2) and reading the content. On
  `tests/fixtures/encrypted-actualtext.pdf` the same response reported
  `textExtractability: "extracted"`, an empty `unreadablePages` and the page's
  text — the advice contradicted the observation printed beside it.

  The suggestion now follows the observation that says whether anything was
  read. A document whose content was read is told the key was derived and that
  no separate decryption step is needed; one where `textExtractability` is
  `not_observed` or `null` keeps the original advice, which is what that state
  means.

- **An encrypted document was given no other advice.** The same branch returned
  early, so the `isTagged`, `pageCount` and `textExtractability` suggestions
  were withheld from documents that were fully readable — the fixture above is
  tagged, and the pointer to `extract_structured_text` never appeared. Only the
  branch where nothing could be read returns early now.

## [0.15.0] - 2026-08-31

pdf-lib is gone. Every reading that used it now goes through
[`@normativepdf/recover`](https://www.npmjs.com/package/@normativepdf/recover),
which reports **how far it got** instead of returning a partial answer silently.
`inspect_structure` changes shape — read **Changed** before upgrading.

The removal was measured against a frozen baseline of 2,942 specimens ×
67,666 tool calls (veraPDF corpus, pdf20examples, and this repository's own
specimens), in four stages. Every difference in every stage is attributed in
`docs/handoff/pdflib-removal.md`; none of them is a wrong `pass`.

### Changed

- **BREAKING — `inspect_structure` reports COS types, not library class names.**
  `objectStats.byType` and `catalog[].type` used to carry pdf-lib's internal
  class names (`PDFCatalog`, `PDFPageTree`, `PDFPageLeaf`, `PDFRawStream`,
  `PDFNumber`, `PDFInvalidObject`). None of those is a type in ISO 32000-2 §7.3 —
  they are how pdf-lib chose to model the file — so the vocabulary could not
  survive the removal. It is now the ten COS types of §7.3: `dict`, `stream`,
  `array`, `name`, `string`, `integer`, `real`, `boolean`, `null`, `ref`.

  What pdf-lib's `PDFCatalog` / `PDFPageTree` / `PDFPageLeaf` actually carried
  was the dictionary's `/Type`, so that is now reported separately as
  `objectStats.byDocType` (`Catalog`, `Pages`, `Page`, `Font`, `ObjStm`,
  `XRef`, …). Counting the two in one field made "51,237 dictionaries" and
  "13,001 pages" compete for the same slot.

  `PDFNumber` folded integers and reals together; R-7.3.3-6 ("A real number
  shall not be present when an integer is expected") asks for the distinction,
  so `integer` and `real` are counted apart.

- **BREAKING — `inspect_structure` no longer counts objects the cross-reference
  table does not name.** pdf-lib scanned the whole file, so a `N 0 obj` written
  into the bytes but absent from the table was counted. 3,308 calls change.
  Checked against an independent implementation on seven specimens:
  `qpdf --show-object=N` answers `null` for every one of them.

- **`inspect_signatures` no longer says "No AcroForm found" when it could not
  look.** When a document is encrypted and the key cannot be derived from the
  empty user password (§7.6.4.3.2), not one indirect object is readable — the
  catalogue included. Reporting "0 signature fields" there tells the caller a
  signed document is unsigned. `inspect_structure` and `inspect_fonts` said the
  same kind of thing with page and font counts; all three now name the reason.

- **Encrypted documents whose key *can* be derived are now read.** pdf-lib was
  loaded with `ignoreEncryption`, which ignores encryption rather than undoing
  it, so a document with an empty user password was treated as unreadable.
  §7.6.4.3.2 says to try the empty password first; `@normativepdf/recover` does,
  and decrypts. `read_text` on such a file now returns its `/ActualText`
  replacements (§14.9.4) instead of raw glyphs, and `search_text` finds them.

- **Text strings are decoded by the core's one implementation.** The private
  copy in this package stripped a leading `ESC <lang> ESC` sequence from
  PDFDocEncoded bytes as well. §7.9.2.2.2 places language escapes in *Unicode*
  text strings and names only UTF-16BE and UTF-8; in PDFDocEncoding, byte 0x1B
  is U+02D9 (Table D.3), so what was being stripped was content.

### Added

- **`objectStats.unreadable`** — objects the cross-reference table names but
  that could not be read. Counted apart from `totalObjects`, because folding
  them in produces a number that is neither "how many were read" nor "how many
  the table names". `0` is the result of looking, not the absence of looking.

- **Cycle guards on the signature field walk.** pdf-lib's `getAllFields()` has
  none, so a document whose `/Kids` point back at an ancestor never terminates —
  and a walk that does not terminate is not an exception: it is caught by no
  `try`/`catch` and by no test timeout. A specimen is checked in.

### Fixed

- **Embedded fonts reported as not embedded.** pdf-lib's `PDFDict.has` misses
  keys that come from an object stream (`get` finds them, `has` does not), so
  `inspect_fonts` said "not embedded" for fonts whose `FontDescriptor` carries a
  `FontFile*`. Seven calls change.

- **`#xx` escapes in name objects are resolved** (§7.3.5). `/BaseFont` values
  such as `FreeMonoBold#c4` were reported verbatim rather than decoded.

- **Documents pdf-lib could not open at all are now read.** Ten tool calls
  across two specimens (a header with no version number, `%PDF-`) stop being
  errors. Over the whole corpus, `isError` falls from 75 to 61 and **no call
  became an error that was not one before**.

### Removed

- `pdf-lib` as a runtime dependency. It remains in `devDependencies`, where the
  two test-fixture generators use it. `npm ls --omit=dev pdf-lib` reports
  `(empty)`.

### Known limitations

- `inspect_structure` and the other Tier 2 tools do not yet report the
  `ReadingScope` that `read_text` and friends gained in 0.14.0. When the newest
  cross-reference section cannot be read and an older one is used instead, the
  library says so but this server does not pass it on — measured on one
  specimen, where a catalogue entry added by an incremental update disappears
  from the answer without a word.
- `normativepdf` does not implement `/LZWDecode` (§7.4.4), and its inflate
  refuses a stream with trailing bytes after the ADLER32 checksum. Three
  specimens whose content streams pdf-lib could decode are now reported as
  `not_observed` rather than as text-free pages. Both are gaps in the core, not
  in this server; neither turns a failed check into a passing one.

## [0.14.0] - 2026-08-30

Text-returning tools now say which of the readings behind their answer were
actually done. Output shapes change — read **Changed** before upgrading.

### Fixed

- **`read_url` returned an error for every input.** The bytes fetched from the
  URL were handed to pdfjs and then, concurrently, to the extractability
  observation. pdfjs takes ownership of the `Uint8Array` it is given and moves
  its buffer to a worker, so the second reader saw zero bytes and reported
  `Failed to parse PDF document (line:0 col:0 offset=0): No PDF header found`.
  Measured over the 40-specimen smoke set: 40 of 40 calls were `isError`. Each
  reader now gets its own copy of the bytes.

- **The error a caller received for an unreadable file was decided by a race.**
  `read_text`, `read_url`, `search_text`, `summarize` and
  `extract_structured_text` each ran two readings inside `Promise.all`, which
  rejects with whichever rejected first. Twelve calls with the same file
  returned `INVALID_PDF` ten times and `INTERNAL_ERROR` twice, with different
  `hint` and `next_actions` each way. Taking the same golden twice, with
  nothing changed, produced three differences.

- **A damaged file was reported as this server's fault.** pdf-lib's parse
  failures (`Failed to parse ...`, `No PDF header found`,
  `Expected instance of PDF...`) fell through to `INTERNAL_ERROR`; they are
  `INVALID_PDF`.

- **A 3.4 KB file could stop the server for good.** `render_page` called PDFium
  on the main thread, and PDFium runs synchronously inside WebAssembly. Two
  files in the veraPDF corpus (`TWG test suite A018-pdfa2-pass-b.pdf` and
  `-fail-b.pdf`) never came back: twenty minutes in, the process still had to be
  killed. A timer set to fire every second during the call fired zero times —
  the event loop was blocked, so no timeout written in JavaScript could have
  interrupted it.

  The cause is in the file, and it is not a violation. The page is filled with a
  tiling pattern (ISO 32000-2 §8.7.3.1) whose `/YStep` is `-1.175e-38`. Table 74
  says `XStep` and `YStep` "may be either positive or negative but shall not be
  zero"; this is not zero. It is the smallest magnitude a float32 can hold, so
  tiling 500 points at that step asks for more than 10^38 tiles.

  Rendering now runs in a worker thread with a **20-second budget per page**
  (`PDF_READER_RENDER_TIMEOUT_MS` overrides it, or `pageTimeoutMs` in-process).
  `worker.terminate()` does stop a wedged PDFium — measured. Pages rendered
  before the stuck one are still returned; the stuck page is named in `omitted`
  with the reason; pages after it are reported separately as `not attempted`,
  because "could not be rendered" and "never started" are different answers.

  The worker is `src/services/page-renderer.worker.mjs` — plain JavaScript, not
  TypeScript, and it imports nothing from `src`. Node runs it as it is: Node 20
  has no type stripping and Node 22 does not enable it in every release, so a
  `.ts` worker fails with `Unknown file extension ".ts"` (it did, on both CI Node
  versions). For the same reason the worker only produces pixels; the BGRA-to-RGB
  conversion, the downscale and the encoding stay on the calling side, with the
  bitmap handed over as a transferable so nothing is copied. `npm run build`
  copies the worker into `dist` (`scripts/copy-worker.mjs`), and a test fails if
  that coupling is broken.

### Changed

- **Two readings, reported separately (#26).** Taking the characters off a page
  (pdfjs) and observing whether those characters have a route to Unicode
  (ISO 32000-2 §9.10.1, pdf-lib) are separate questions that fail separately.
  Over 2,931 corpus files: 2,927 both succeeded, 3 had the text but not the
  observation, and 1 had neither. In those 3 the tool returned an error and
  **threw away text it had already extracted** — 13, 0 and 86 characters.

  Every text-returning tool now carries `scope`:

  ```jsonc
  { "scope": { "textExtraction": { "status": "read" },
               "extractabilityObservation": {
                 "status": "failed", "code": "INVALID_PDF", "reason": "..." } },
    "pages": [ … ] }
  ```

  Only when *neither* reading could be done is the call an error, and it then
  names both reasons in `detail.cause`.

- **Output shapes.** `read_text` and `read_url` return `{ scope, pages }` where
  they returned a bare array of pages. `search_text`,
  `extract_structured_text` and `summarize` gain `scope`.

- **`null` where a reading did not happen — never `0`, `false` or `""`.**
  "Not read" and "read and found nothing" are different answers.

  | Field | `null` means | The observed answer |
  | --- | --- | --- |
  | `PageText.text` | the extraction did not run | `""` — it ran and produced no characters |
  | `SearchResult.totalMatches` / `matches` | the search did not run | `0` / `[]` — searched, nothing found |
  | `StructuredTextResult.isTagged` / `elements` | the structure tree was not read | `false` / `[]` — read, no tags |
  | `PdfSummary.metadata` / `textPreview` / `imageCount` / `hasText` / `textExtractability` / `unreadablePages` | that reading did not run | the value it measured |

  When the observation could not run, pages carry no `extractability` field at
  all rather than one filled with zeros: `0` fonts observed and "not observed"
  are different answers.

- **`summarize.next` stays silent about a premise it did not observe.** It used
  to derive its suggestions from metadata; with metadata unread it now suggests
  nothing rather than reasoning from absence.

- **`validate_tagged` no longer passes a check it could not make.** TAG-005
  judges Figure tags against the number of images the page draws. When that
  count could not be observed, the check previously fell into the branch for
  "no images", which counted as a pass. It is now excluded from `totalChecks`
  and listed in the new `notChecked` field with the reason.

- **`compare_structure` names which file it could not read.** The comparison
  still needs both files, but the error says which of the two failed, and that
  the other one was fine.

- **The message for a password-protected file describes what happened.** It
  said "pdf-reader-mcp does not support encrypted PDFs"; the text cannot be
  extracted because the file encryption key is derived from the user password
  (ISO 32000-2 §7.6.4.3.2), while the structure observation continues over what
  is not encrypted.

### Added

- `src/services/reading-scope.ts` — the shared shape for the above.
- `tests/e2e/15-reading-scope.test.ts` — 15 tests pinning all four combinations
  of the two readings, including that twelve identical calls return one code.
- `scripts/probe-read-halves.mjs` — runs the two readings separately and counts
  the four combinations over a corpus.
- `scripts/golden-specimens-halves.mjs` — one specimen per combination. The
  `fail/ok` case did not exist anywhere in the 2,931-file corpus; it needs a
  document with a non-empty user password, so it is built with qpdf under
  `--static-id` to keep the bytes identical run to run.
- `scripts/golden.mjs` — freezes the output of all 19 tools across 23 calls, so
  the pdf-lib removal that follows can be attributed difference by difference.
- `scripts/golden-specimens-render.mjs` and
  `tests/e2e/16-render-timeout.test.ts` — a three-page specimen whose second
  page never finishes rasterising, built from the clause rather than copied from
  the corpus, plus the four tests that pin the behaviour above.

## [0.13.0] - 2026-08-27

Infrastructure only: no tool gained or lost a capability, and no tool's output
changed. Four things reach callers — read **Changed** before upgrading.

### Changed

- **Node 18 is no longer supported.** `engines.node` is `>=20` (was `>=18`).
- **MCP SDK v1 → v2** (`@modelcontextprotocol/sdk@^1.6.1` →
  `@modelcontextprotocol/server@^2.0.0`). One difference reaches callers: a
  `tools/call` naming a tool this server does not have now comes back as a
  **JSON-RPC error** (code `-32602`), where v1 returned a tool result with
  `isError: true`. Client code that only reads `isError` will not see it, and
  `await client.callTool(...)` throws instead of resolving. Failures of input
  validation — a missing required argument, a key the schema does not declare —
  still arrive as `isError: true`.
- **Arguments the input schema does not declare are now rejected.** All 19
  tools take a `.strict()` object, so an undeclared key fails the call with
  `-32602 Unrecognized key`. Until now such a key was silently dropped and the
  call ran: `tools/list` already stated `additionalProperties: false`, but that
  statement was produced by zod 3's JSON Schema conversion and nothing enforced
  it — zod 3's default for an object is *strip*, not *strict*. The statement and
  the behaviour now agree.
- **`inputSchema` in `tools/list`**: `$schema` is now
  `https://json-schema.org/draft/2020-12/schema` (was draft-07) for all 19
  tools. `additionalProperties: false` is unchanged in the response — what
  changed is that it is now true of the running server. One bound moved:
  `locate_objects`' `object_numbers` items now carry
  `maximum: 9007199254740991` alongside `minimum: 1` — zod 4 writes the safe
  integer bound that zod 3 left out. It is the only property in the 19 tools
  whose schema body changed. Tool names, descriptions and `required` are
  unchanged — measured tool by tool against 0.12.0 with
  `scripts/tools-list-snapshot.mjs`, which speaks raw JSON-RPC over stdio
  rather than using an SDK client.
- `zod` moves from `^3.23.8` to `^4.2.0` — the version all four servers in the
  family now share. `typescript` moves to `^7.0.2` (a devDependency).

### Added

- `npm run check:public-types` fails if a type from the MCP SDK or from zod
  appears in the published `.d.ts`. The published surface must not force a
  consumer onto our versions of those.
- `npm run check:engines` compares `engines.node` against what the dependency
  tree asks for, and runs in CI alongside a lockfile check.

## [0.12.0] - 2026-08-23

### Added

- **Text extractability is reported per page, in three states rather than two (#21).**
  `read_text` answered with text or with nothing, and nothing meant three different things:
  the page is blank, the page is an image with no text layer, or the page shows glyphs whose
  character codes cannot be converted to Unicode. ISO 32000-2 §9.10.1 separates those
  conditions; the return value did not, so a scanned page and an empty page produced the same
  output, and a font without a `/ToUnicode` CMap dropped its text silently — which made a
  partial extraction look like a complete one.

  Every text-returning path now carries the state: `read_text`, `read_url`, `search_text`,
  `extract_structured_text` and `summarize`. Leaving one path without it would have left the
  hole open, because a caller reaches the same document through any of them.

  | State | Condition |
  | --- | --- |
  | `extracted` | Every font used by a text-showing operator has a route to Unicode under §9.10.2 |
  | `no_text_layer` | No `Tj` / `TJ` / `'` / `"` on the page, and image content is present |
  | `not_extractable` | A font used has no `/ToUnicode`, no standard encoding and no known CID collection |
  | `not_observed` | Encrypted, or the content stream could not be read — nothing was measured |

  `not_observed` is the fourth state and is deliberately not folded into any of the other
  three: an encrypted document is not a document without text, and counting it as `extracted`
  would repeat the failure this change exists to fix.

  `not_extractable` is decided per font, so a page mixing a readable font with an unreadable
  one reports a partial loss and names the fonts responsible, instead of passing as complete.

  The observation is read from the file with pdf-lib, not from pdfjs's output. pdfjs
  synthesises a `toUnicode` map for every font it loads — a standard-encoding font gets one
  built from its encoding — so asking pdfjs whether a font has a `/ToUnicode` CMap answers yes
  for fonts whose dictionary has none.

- **Three fixtures, added before the implementation, because none of the three states could be
  measured without them.** A survey of the existing 17 found no PDF with a `/ToUnicode` CMap,
  none with an image-only page, and no page drawn solely with an unmappable font — so
  `extracted` for composite fonts, `no_text_layer`, and total loss each had zero specimens.

  - `no-text-layer.pdf` — two image-only pages, no text-showing operator.
  - `tounicode-cid.pdf` — Identity-H with a correct `/ToUnicode` CMap; the `extracted` control.
  - `broken-cid-only.pdf` — a page whose only font is Identity-H without `/ToUnicode`.

  `cid-font.pdf` is now the fourth: it gained a well-formed Identity-H font with no
  `/ToUnicode` and a line drawn with it, which makes its page the mixed one. Its existing F3
  (a Type0 with no `/DescendantFonts`) could not serve — pdfjs abandons the whole page over it,
  so the Helvetica text disappears too and there is no "partial" left to observe.

- **`read_url`'s scope is now stated where it is felt (#25).** The tool returns text and
  discards the fetched bytes; the other 18 tools take a `file_path`; so a URL's PDF cannot
  reach them through this server. That was always the behaviour — what was missing was the
  sentence saying it is a *decision*: every tool here is read-only, a `save_path` (or a
  separate fetch tool) would have the reader writing files, and fetching is the caller's job.
  The tool description, the server `instructions` and both READMEs now say so, with the
  workaround spelled out: download the file first, pass the local path. No code path changed.

- **`summarize` ends with a `next` list — tool suggestions derived from its own observations
  (#24).** Tool descriptions say what each tool does; nothing said what to call *given what
  was just observed*, so a caller seeing `hasText: false` had to already know that
  `render_page` is the move. The rules: encrypted → decrypt first (and nothing else, because
  every other suggestion would under-deliver on ciphertext); `no_text_layer` /
  `not_extractable` → `render_page`, with the page numbers; tagged → `extract_structured_text`
  and `extract_tables`; over 50 pages → `search_text` before an unbounded `read_text`. Each
  line names the observation it follows from, so the premise can be checked rather than the
  advice trusted. An ordinary small document gets an empty list — advice that always appears
  is advice that stops being read. Deliberately NOT a workflow: nothing is enforced and no
  ordering is implied; orchestration stays with the Skill layer.

- **`read_text` and `read_images` say, in bold, that omitting `pages` means every page** —
  and what to do instead on a large document. The default itself is unchanged; what changed
  is that its cost is stated where the decision is made.

- **`render_page` rasterises pages to PNG/JPEG through PDFium-WASM (#23).** `summarize`
  answering `hasText: false` used to be a dead end — nothing in this server could read the
  document any further. Now the page itself can be handed to a vision model: the whole page,
  vector drawings, forms and handwriting included, where `read_images` only extracts embedded
  image XObjects. `pages` is required (rendering all pages of a scan should be a decision, not
  a default), and the #22 response budget applies, with omissions named.

  The renderer is `@hyzyla/pdfium` in `optionalDependencies` — PDFium compiled to a single
  WebAssembly binary, identical bytes on every platform, so the published package still
  behaves the same everywhere `npx` runs it. When it is not installed, `render_page` reports
  what to install; the other 18 tools are unaffected. Tool count: 18 → 19.

  pdf.js + `@napi-rs/canvas` was measured first and rejected: versions 1.0.7 and 0.1.80 both
  segfault the process — the whole MCP server — on any page that draws an image, which is
  exactly the class of page this tool exists for; and with `standardFontDataUrl` unset, text
  pages rendered as blank images that looked like success. The e2e suite therefore asserts on
  decoded pixels ("ink"), not on file headers.

- **`read_images` returns PNG or JPEG files, in MCP image content blocks (#22).** It used to
  base64 `imgData.data`, which is pdfjs's *decoded pixel array*: 192 bytes for an 8×8 RGB
  image, 256 for 8×8 RGBA, 8 for an 8×8 1 bpp greyscale — measured on `image-kinds.pdf`, with
  no PNG or JPEG signature in any of them. The response looked like an image and was not one,
  so no viewer could open it and no vision model could read it.

  Both encoders are written out in `src/services/image-encoder.ts`: PNG through
  `zlib.deflateSync`, and baseline JPEG per ISO/IEC 10918-1 with the example tables of its
  Annex K. No dependency is added — the standing reason (#21) is that a native addon ships
  per-platform binaries and breaks the post-release check of the published package.

  New arguments: `format` (`png` default, `jpeg`), `quality` (JPEG only), `max_width` and
  `max_height` (area-averaged downscale, never enlarges).

- **`read_images` has a response budget, and says what it left out.** `read_text` has had a
  character limit since the beginning; `read_images` had none, and a 200 dpi A4 scan is
  1654×2339×3 = 11.6 MB of pixels on its own. At most 4 MB of encoded image data is returned
  per call. Images past the budget, or over the 40 Mpx encoding limit, are listed in `omitted`
  with the reason and the argument that would fetch them — they are not dropped silently.

### Changed

- `ExtractedImage` gained `sourceWidth`, `sourceHeight`, `mimeType`, `encodedBytes` and
  `downscaled`; `ImageExtractionResult` gained `omitted` and `totalEncodedBytes`. `dataBase64`
  now holds a complete image file rather than raw samples.
- `skippedCount` keeps its meaning — detected but not decodable by pdf.js. "Decoded but not
  returned" is `omitted`, a separate count: folding the two would make a response the caller
  asked to bound look like a file that failed to decode.
- `PageText` gained an optional `extractability` record, `PdfSummary` gained
  `textExtractability` and `unreadablePages`, `SearchResult` gained `unsearchablePages`, and
  `StructuredTextResult` gained `extractability`. All are additive.
- `search_text` no longer reports zero hits over an unreadable page as a plain "no matches":
  the note now says the query was not found *in what could be read*.
- The server `instructions` say that OCR is not performed **and** that the need for it is
  detected and reported. Detecting an unreadable page is inside an observing server's remit;
  staying silent about it is not.
- No new dependency. The operator walk reuses the existing content-stream scanner; the font
  rules are read with pdf-lib. Tool count stays at 18.

## [0.11.2] - 2026-08-13

### Changed

- **`instructions` now open with the running build's name and version.** The text is returned
  from `initialize` and lands in the client's system context, so it is read before any tool is
  considered — which makes it the one place where a stale install can be noticed without
  spending a call. The line names the package and points at `npm view` for comparison.

  Why this matters more than it sounds: this server is installed through
  `npx -y @shuji-bonji/pdf-reader-mcp@latest`, and npx caches a resolved tree. A client can
  therefore run a build several releases behind while every document about it describes the
  newest one. Until now nothing in the protocol surface said which build was answering — and
  0.11.1 exists precisely because `instructions` had gone stale about this server's own
  capabilities, which is the same failure seen from the other side.

  pdf-verify-mcp did this in 0.15.0 and pdf-writer-mcp in 0.19.0; **this release and
  pdf-spec-mcp 0.4.6 complete the family**, which matters because a half-applied diagnostic is
  worse than none: a reader who sees no version line cannot tell "old build" from "build that
  never had the line".

  No tool, schema or behaviour changed.

### Build

- `scripts/sync-plugin-version.mjs` keeps `.claude-plugin/plugin.json` in step with
  `package.json`, wired to the `npm version` hook so the release commit — the tree the tag
  points at — carries the right plugin manifest, and to `prepublishOnly --check` as a
  backstop. Preventive: the drift has happened twice in pdf-verify-mcp and once in
  pdf-writer-mcp, never here, and in each case the fix landed in a commit *after* the tag,
  leaving the tagged tree wrong.

## [0.11.1] - 2026-07-27

### Fixed

- **`instructions` said this server cannot map objects to coordinates — it has been able to
  since v0.10.0.** The "what it does NOT do" list still read "no object-ID-to-coordinate
  mapping", a line that went stale the moment `locate_objects` shipped and stayed wrong through
  `include_bbox`.

  This is worse than a stale README. `instructions` is returned from `initialize` and lands in
  the client's system context **before any tool is considered** — which is exactly why the
  family adopted it (PDFfamily specs/06 §2.10). So the one text that is read first was telling
  every client that the two newest features do not exist, suppressing their use.

  Replaced with what is actually true: `locate_objects` turns an object number into a page and a
  rectangle, `extract_structured_text` with `include_bbox` does the same for a structure element,
  and both answer in the form `add_annotation` takes. The incremental-update line now points at
  `pdf-verify-mcp` `verify_integrity` rather than simply denying the capability exists anywhere.

  No API change; the published 0.11.0 behaves identically.

## [0.11.0] - 2026-07-27

### Added

- **`extract_structured_text` `include_bbox` — structure element → drawing rectangle**
  ([#20](https://github.com/shuji-bonji/pdf-reader-mcp/issues/20), stage 2). Stage 1
  (`locate_objects`) answered "where is object 27?", which is what a revision diff hands over.
  This answers the question the issue was actually filed for: **"where is this paragraph?"** —
  UC-7's step 4, annotating the element a report points at. Measured end to end: a rectangle from
  here goes into `add_annotation` unchanged and comes back out of `inspect_annotations` identical.

  Added to the existing tool rather than as a nineteenth: it already resolves MCID → text, so the
  extra cost is small, and "which element, what it says, where it is" arrives in one call.
  Off by default; it costs a second pass over every page.

  Each element gains `boxes` — **one rectangle per page**, because an element that spans pages has
  no single rectangle and merging them would place content on a page it is not on. Rectangles are
  in PDF default user space (origin bottom-left, pt, normalised), unaffected by `/Rotate` or by a
  `/CropBox` whose origin is not (0, 0).

  **Each names its `basis`, and the two are different kinds of claim:**

  | basis | what it is |
  | --- | --- |
  | `layout-attribute-bbox` | the `/BBox` the file **declares** (ISO 32000-2 Table 379), read through `/A` and through `/C` + `/ClassMap` (§14.7.6.2). A producer's statement about its own geometry — and the only source for content that has no text |
  | `text-extent` | **measured** from the element's text: the run's baseline origin (§9.4.4's Trm without the device transform) plus the font's ascent/descent. The line box, not the glyph outlines. Images and vector art contribute nothing |

  **A declaration is reported as-is, and cross-checked.** Files state nonsense: the cover `Figure`
  of *both* Well-Tagged PDF 1.0 and the Tagged PDF Best Practice Guide declares
  `/BBox [-32768 -32768 32767 32767]` — int16 sentinels where a rectangle should be — and
  PDF32000_2008 has 131 of its 545 declarations reaching past the page edge. Since the whole point
  of this output is that it goes straight into `add_annotation`, a declaration is checked against
  the page box (§7.7.3.3) and against the element's own text; either contradiction is reported in
  `boxNote`, with the rectangle still returned unaltered. An element with no rectangle says why
  instead of returning a zero-sized one — a `Figure` holding one image is the usual case
  (§14.8.4.8.5: such an element "should have a BBox attribute").

  Two things are deliberately not done, because getting them wrong yields a *plausible* rectangle
  rather than an error: text is measured along the **run's own axes**, not the page's (an
  axis-aligned `x + width` puts 20 pt text rotated 45° at x2 = 317.8 instead of 300.9); and an
  element containing **vertical writing** gets no rectangle at all, since pdfjs reports the advance
  in `height` for those and a box covering only the horizontal part would be wrong, not absent.

  Validated against independent ground truth rather than against fixtures: on *Well-Tagged PDF
  (WTPDF) 1.0*, the 166 `Link` structure elements were compared with the 173 `Link` **annotation**
  `/Rect` values the producer placed for the same links — median IoU **0.972**, none disjoint.
  The invariant "an element that has text has a rectangle" holds over 78,198 elements across
  WTPDF 1.0, the Tagged PDF Best Practice Guide, PDF32000_2008 and ISO 32000-2.

## [0.10.0] - 2026-07-27

### Added

- **`locate_objects` — object number → page and rectangle**
  ([#20](https://github.com/shuji-bonji/pdf-reader-mcp/issues/20)). The family could say *which*
  object changed (`verify_integrity`) and could *draw* on a rectangle (`add_annotation`), but had
  no way to get from one to the other: `add_annotation` requires a rect, and nothing in the family
  could produce it. That gap is why UC-10 — "point at the object that was tampered with" — was
  filed as undesigned rather than as work.

  The rectangle comes back in PDF user space, origin bottom-left, in points, normalised to
  `x1 < x2` and `y1 < y2` (ISO 32000-1 §7.9.5). That is not a formatting choice: it is the exact
  shape `add_annotation` accepts, so the result can be handed over without being reinterpreted —
  and reinterpretation is where coordinate systems go wrong.

  **Every location names the basis it rests on**, because they are not equally strong claims:

  | basis | what it means | how exact |
  | --- | --- | --- |
  | `annotation-rect` | the object's own `/Rect` | exact |
  | `page-box` | the object is a page; its crop/media box | exact |
  | `page-content-stream` | the object draws the page | **the whole page**, not the part that changed |
  | `page-resource` | a font, image or colour space the page uses | no rectangle exists |

  Collapsing those into one "rect" field would let a page-sized rectangle be read as "the region
  that changed". Narrowing a content stream to the paragraph that moved needs a content-stream
  walk carrying the graphics state — the structure-element→bbox half of #20, which stays open.

  Two distinctions kept deliberately: an object number with no object is `found: false`, not
  "found but unlocatable" (a diff hands over objects a later revision freed, and the two readings
  are opposite); and in an encrypted document coordinates and types are still reported — numbers
  and names are not encrypted, ISO 32000-1 §7.6.2 — while `/T` field names come back as `null`
  rather than as the ciphertext pdf-lib would hand over.

  Verified against 60 PDFs on hand: 0 errors. On a real sign-then-annotate specimen the tool turns
  verify's "object 27 was added after the signature" into page 1, rect (72, 700, 300, 720), which
  `add_annotation` takes as-is — UC-10 end to end.

## [0.9.2] - 2026-07-25

### Documentation

- **The server now sends `instructions` on `initialize`.** A client loads them into its system
  context before calling a single tool, which makes it the earliest point at which this server's
  scope can be stated — earlier than any tool description.

  What it states: **everything this server returns is an observation, not a verdict.** Extracted
  text, tables, the structure tree, fonts and the *structure* of signature fields are evidence.
  Whether a signature is mathematically valid, or whether a file conforms to anything, is
  pdf-verify-mcp's answer. Where an observation here disagrees with a verdict there, the verdict
  wins — this server reads the file, the validator applies the rules.

  Behaviour is unchanged; no tool was added, removed or altered.

## [0.9.1] - 2026-07-20

### Fixed

- **🔴 `read_text` / `search_text` が `/ActualText` を解決するように**
  ([#18](https://github.com/shuji-bonji/pdf-reader-mcp/issues/18))。0.9.0 は #15 を「明示」で閉じており、
  **同一サーバ内で「この PDF に Difficult と書いてあるか」の答えが Yes/No に割れた**ままでした
  （`extract_structured_text` は `Difficult`、`search_text("Difficult")` は 0 件）。本リリースで
  ISO 32000-2 §14.9.4 が定める**置換テキストの 2 経路をどちらも解決**します。
  - **経路 1 — 構造要素の `/ActualText`**（PDF 1.4）。`StructTreeRoot` を走査し、要素が持つ
    マーク付きコンテンツ参照（`/Pg` + `/MCID`）を pdfjs の MCID に対応づけて置換します。
    要素に `/ActualText` があればその**サブツリー全体**が置換対象なので、内側の `/ActualText` には
    降りません（§14.9.4「a character substitution for the content **enclosed by**…」）。
  - **経路 2 — マーク付きコンテンツの `/ActualText`**（PDF 1.5、`Span` の property list）。
    pdfjs の `getTextContent({ includeMarkedContent: true })` は property list を捨てて `/MCID` しか
    渡さないため、**コンテンツストリームを自前で走査**します（新規 `content-stream-service`）。
    この経路は**タグ無し文書にも現れる**ので、構造木経由では原理的に届きません。
  - **位置合わせは出現順インデックス**です。スキャナは `BMC`/`BDC`/`EMC` の順序だけを記録し、
    pdfjs が出すマーカーと 1:1 で対応させます（座標マッチ不要）。**数が食い違ったページは
    経路 2 を丸ごと諦めます** — 生グリフを返すのは 0.9.0 までの既知の挙動ですが、
    ズレた位置に置換テキストを差し込むのは新しい壊れ方なので。`/Contents` 配列の結合と
    Form XObject の `Do` 追跡は pdfjs と同じ順序に揃えてあります。
  - **R-14.9.4-3 に対応**: 「consecutive な `/ActualText` の間に語区切りを入れてはならない」。
    行グルーピングより優先されます（条文の EXAMPLE がまさに行跨ぎのハイフネーションのため）。
  - `search_text` の `note` は #15 の一律警告から、**実際に解決できなかったページ**を名指しし、
    さらに**理由**（`encrypted` / `unaligned`）を伝えるものに変わりました。暗号化が理由のときは
    「他のツールでも解決できない」と言い切ります（`extract_structured_text` も pdf-lib 経由なので）。
    内部 API では `searchText()` が `unresolvedReason` を返します。
  - 副次的な変更: 空文字の EOL 項目が行頭に余分な空白を生んでいたのを止めました
    （`"…\n This is…"` → `"…\nThis is…"`）。
  - **暗号化 PDF では両経路を無効化**します。§7.6.2 が暗号化するのは**文字列とストリームだけ**なので、
    構造木は普通に歩けてしまう一方、そこに入っている文字列は暗号文です。reader は pdf-lib を
    `ignoreEncryption` で読む（＝復号はしない）ため、`/ActualText` として返るのは RC4 の出力でした。
    実測: `PDF32000_2008.pdf`（オーナーパスワードのみ・ビューアでは普通に開く）は
    **18026 件**の `/ActualText` を持ち、その全てが `&)ð` のようなバイト列。#18 はこれを
    **本文の置換に使う**ので、1 ページ目の表題が
    `Document management&)ð — 6±o Portable document format` になっていました。
    `doc.isEncrypted` で `struct-tree-walker` の文字列読み取りと
    コンテンツストリーム走査の両方を止めます（`extract_structured_text` /
    `extract_tables` の `/ActualText`・`/Alt`・`/Lang` にも同じ穴があり、あわせて塞がります）。
  - 新フィクスチャ `actual-text-span.pdf`（**タグ無し**・§14.9.4 EXAMPLE の「Druk-/ker → Drucker」と
    連続 ActualText の「Bäcke-/rei → Bäckerei」）と `encrypted-actualtext.pdf`
    （RC4 40-bit・`/ActualText` が暗号文。pdf-lib では作れないので手書き）、
    ST-8・ST-10〜ST-15、`tests/tier1/actual-text-service.test.ts` を追加。
  - `searchText()` の戻り値が `SearchMatch[]` → `{ matches, unresolvedPages, unresolvedReason }`
    になりました（内部 API）。
  - 構造木の走査部分を `struct-tree-walker.ts` に分離（pdfjs に依存しない部分だけを切り出し、
    `actual-text-service` から循環インポートなしに使うため）。`struct-tree-service` は再エクスポートします。

## [0.9.0] - 2026-07-19

> spec ⇄ reader 相互チェック（2026-07-19。`Document-Note/mcps/PDFfamily/reviews/` の 2 レポート）で
> 発見された 4 件（Issue #14〜#17）の一括対応。

### Changed

- **🔴 `extract_tables` を StructTreeRoot 走査に載せ替え** ([#14](https://github.com/shuji-bonji/pdf-reader-mcp/issues/14)・破壊的変更)。
  従来はページごとの `page.getStructTree()` を併合していたため、**ページを跨ぐ Table 要素が
  ページ単位の断片に分裂**し、Figure しか載っていないページには「ヘッダ 1 セル・中身空」の
  **幻テーブル**が生まれていました（ISO 32000-2 EC3 の pp.383–388 で実測: 実体 4 表に対し 8 表を報告。
  0.8.0 の C-1 で `inspect_tags` から取り除いたのと同じ failure mode で、本ツールの主要ユースケース
  = 新旧対照表はほぼ確実にページを跨ぎます）。M-8 と同じ walker（`struct-tree-service`）に載せ替え、
  跨ぎ Table は `pages: [383, 384, 385, 386]` のような **1 つの表**として返します。
  - **出力が変わります**: `tables[].page`（数値）→ **`tables[].pages`（配列）**。`index` はページ内
    連番から**文書全体の論理順連番**に変更（`pages` フィルタに関わらず同じ表は同じ index）。
    Markdown の見出しも `## Page N — Table M` → `## Table M — Page(s) …`。
  - 副次的な改善: セルの `/ActualText` を解決するようになりました（§14.9.4。旧経路は生グリフ）。
  - 実測: ISO PDF pp.383–388 が 8 表 → **5 表**（幻 3 つが消え、Table 126 の跨ぎ断片が 1 表に）。
  - 回帰フィクスチャ `spanning-table.pdf`（ページ跨ぎ Table 単体）と ET-6〜ET-8 を追加。
    `create-e2e-fixtures.ts` は引数で単一フィクスチャのみ生成できるようにしました
    （既存フィクスチャの再生成・再コミットを避けるため）。

### Fixed

- **`search_text` / `read_text` の ActualText 非対応を明示し、空振り時に案内を返すように**
  ([#15](https://github.com/shuji-bonji/pdf-reader-mcp/issues/15))。両ツールは生グリフを見るため、
  `/ActualText` 置換（§14.9.4「shall be used as a replacement」）で運ばれる語は**ビューアに見えていても
  ヒットしません**（`extract_structured_text` は「Difficult」を返すのに `search_text("Difficult")` は
  0 件 — 同一サーバ内で答えが割れていました）。グリフ置換の解決は pdfjs の textContent が
  ActualText を公開しないため本リリースでは行わず、(1) 両 description に生グリフである旨と
  `extract_structured_text` への案内を明記し、(2) **タグ付き文書で 0 件のとき `note` を返す**ように
  しました（「無い」と「見えない」の区別を呼び出し側に渡す）。`isTaggedPdf()` を追加。
  read_text の description が M-8 登場前のまま `extract_tables` しか案内していなかった点も更新
  （Issue #15 同梱の R-6）。
- **`extract_structured_text` の Markdown で表セル内の `|` を GFM エスケープ**
  ([#16](https://github.com/shuji-bonji/pdf-reader-mcp/issues/16))。ISO PDF Table 126 の `−|𝑦|` などで
  列が壊れていました。`extract_tables` は抽出時にエスケープ済みで、同一リポジトリ内で挙動が
  割れていたもの。M-8 側は**表示時のみ**エスケープし、JSON は生テキストのまま（層の分離を保つ）。
- **`extract_structured_text` の Markdown の `pages` 表示を連続範囲に圧縮**
  ([#17](https://github.com/shuji-bonji/pdf-reader-mcp/issues/17))。`join('–')` で全列挙していたため、
  文書全域に跨る `Document` 要素が 1000 個超のページ番号を並べ、応答が数十 KB 膨張して
  truncate を圧迫していました。`1–3, 7, 9–10` 形式に変更（表示のみ。JSON の配列は不変）。
  副次効果として、構造木に載らないページが欠番として一目で見えます。

## [0.8.0] - 2026-07-18

### Added

- **`extract_structured_text`（新ツール・M-8）** — タグ付き PDF のテキストを**論理コンテンツ順**で、各断片に構造タイプ（`H1` / `P` / `Table` …）のラベルを付けて返します。「H1 の文字列は何か」に答えるツールで、これは `read_text`（座標順のフラット）・`inspect_tags`（構造のみ・テキストなし）・`extract_tables`（表のみ）のいずれも返せませんでした。仕様: `Document-Note/mcps/PDFfamily/specs/08` v0.2 ／ レビュー: `docs/m8-spec-review-2026-07-18.md`。
  - **走査はカタログの `StructTreeRoot` を深さ優先**で行います（ISO 32000-2 §14.8.2.5 の logical content order の定義そのもの）。**`page.getStructTree()` のページ単位併合ではありません** — §14.8.2.5 NOTE 2 が「A logical object can extend over more than one PDF page」と明示するとおり、併合方式は**ページを跨ぐ要素を分裂させる**（段落が改ページで 2 つに割れ、リフロー後の本文の途中に段落境界が生まれる）。構造は pdf-lib、テキストは pdfjs（MCR の `/Pg` + `/MCID` を pdfjs の marked-content id に変換）で解決します。
  - 出力は**フラット + `depth`**（深さ優先 pre-order + depth で木を一意に復元。Markdown 化が単純ループになり、truncate がどこで切っても壊れない）。**`Table` のみ `rows`** を持ちます（2 次元は `depth` で表せないため）。
  - **`ActualText` はグリフを置換**（§14.9.4「a replacement, not a description」）、**`Alt` は `alt` に分離**し本文に混ぜません（§14.9.3 = 内容ではなく説明）。**`Lbl`（箇条書き記号）は `label` に分離**。**Artifact は除外**（§14.8.2.5 NOTE 3）。
  - **日本語対応**: pdfjs は元レイアウトの改行を出しますが、日本語は単語間に空白が無いため（§14.8.2.6.2「a word is defined by script and context」）、**CJK 文字間の改行を空白にしません**。writer が 1 行 1 marked-content で出力する PDF では改行が要素の**境界**に落ちるため、改行の解決は id を結合した後に行います。引数 `pages` / `roles` で絞り込め（範囲にかかる要素は丸ごと返す）、全体に truncate を適用します。タグ無し文書は推測せず `isTagged: false` と理由を返します。

### Changed

- **🔴 `inspect_tags` を `StructTreeRoot` 走査に変更** (C-1・破壊的変更)。従来は `page.getStructTree()` をページ順に併合し、**疑似 `StructTreeRoot` ノードの下にページごとの木を並べて**いました。そのため 2 ページの文書で **`Root` と `Document` を 2 つずつ**返し、ページを跨ぐ要素を分裂させていました。これは併合の産物であって文書の構造ではありません。family の境界ルールで `inspect_tags` を残す根拠は「**構造ツリーの報告は事実であり reader の責務**」ですが、**報告する木が合成物では「事実」になりません**。M-8 と同じ walker に載せ替え、`Document` は 1 つ・ページを跨ぐ要素はまるごと報告します。
  - **出力が変わります**（疑似 `Root` が消え、`Document` が 1 つに、ページ跨ぎ要素が統合）。`inspect_tags` を消費する側は確認してください。
  - 副次的に、`StructElem` はあるが marked content の無い文書（構造だけの PDF）でも構造木を返せるようになりました（旧 pdfjs 経由は空を返していました）。

## [0.7.0] - 2026-07-18

> **仕様適合レビュー (`docs/spec-conformance-review-2026-07-17.md`) で挙がった逸脱の一括修正**。
> ISO 32000-2 / PDF/UA-1 の**原文と照合**して直しています (根拠は各項目に条項番号付きで併記)。
>
> **バグ修正のみで新ツール・API 変更はありませんが、出力は実質的に変わります** — `read_images` は
> 「常に 0 枚」から正常動作に、`inspect_fonts` は日本語 PDF での答えが反転し、`validate_metadata` は
> 今まで通していた不正な日付を warning にします。そのため patch ではなく minor としました。
>
> **共通の教訓**: High 3 件はいずれも「**そのケースを踏むフィクスチャが無かった**」ために
> 長期間検出されませんでした (既存フィクスチャは全て `StandardFonts` で Type0 の PDF が 1 つも無く、
> 画像テストは `if (extractedCount > 0)` で本体ごとスキップされていました)。テストは 250 件緑・
> `typecheck` も `check` も緑のまま、tier1 ツールが 1 枚も画像を返していませんでした。

### Fixed

- **`inspect_fonts` が Type0 (CID) フォントの埋め込みを常に `false` と誤判定していた問題を修正** (仕様適合レビュー High-1)。Type0 フォント辞書には `FontDescriptor` が存在せず (ISO 32000-2 Table 119)、実体は `DescendantFonts` の CIDFont 辞書側にあります (Table 115 で "Required; shall be an indirect reference")。にもかかわらず Type0 辞書自体を見ていたため、記述子が見つからず常に「非埋め込み」と報告していました。`Subtype == Type0` の場合は `DescendantFonts[0]` を解決してその CIDFont の `FontDescriptor` を参照するよう修正 (§9.7.6.2 「In PDF, the font number shall be 0」/ Table 119 「a one-element array」より、index 0 が唯一の descendant)。
  - **影響**: **日本語 PDF はほぼすべて Type0** であり、「PDF/A・PDF/X 向けの埋め込み確認」という本ツールの主要ユースケースで誤答していました。NotoSansJP を埋め込んだ PDF が `isEmbedded: false` を返していた実証済みのバグです。
  - 記述子に到達できない不正な Type0 フォント (`DescendantFonts` の欠落・空配列) は `false` を報告します。埋め込みを主張する根拠が無いためです。
- **🔴 `read_images` が画像を 1 枚も抽出できなかった問題を修正** (D-9・実機試用で発見)。**tier1 ツールが実質不動でした**。
  - **原因 (2 つ)**:
    1. 画像のデコード結果は worker から**非同期に**届くため、`getOperatorList()` 直後に同期形式の `page.objs.get(name)` を呼ぶと `Requesting object that isn't resolved yet` を投げます。これを `catch {}` が飲み込んで `skippedCount` に計上していたため、**すべての PDF で `extractedCount: 0`** になっていました。コールバック形式 `get(name, callback)` で解決を待つよう修正 (届かない画像に備えてタイムアウト 10 秒)。
    2. **ページ間で共有された画像は `page.objs` ではなく `page.commonObjs` に入ります**。pdfjs はそれを `g_` 接頭辞付きの名前で示します (例: `g_d0_img_p2_1`)。`objs` 側だけを見ていると**永久に解決せず**、①の修正だけではタイムアウトまで待って取りこぼしていました。pdfjs 自身の `getObject` と同じ規則 (`name.startsWith('g_') ? commonObjs : objs`) で分岐するよう修正。`comprehensive_1.pdf` の抽出は **10 秒 → 52ms**、取りこぼしていた 1 枚も回収して 2/2 になりました。
  - **あわせて誤ったエラーメッセージを是正**。「The images may use an encoding format that is not directly accessible」と**ファイル側の性質のように断言**していましたが、実際は本サーバのバグで、pdfjs が問題なくデコードできる通常の PNG でも同じ文言が出ていました。原因を推測で断定しない文言に変更しています。
  - **なぜ気付かれなかったか**: 唯一プロパティを検証する E2E テスト (IM-3) の本体が `if (result.extractedCount > 0)` で囲まれており、**0 件なので本体ごとスキップされ空振りで緑**でした。これが High-2 (下記) も同時に隠していました。ガードを外し、抽出できること自体を表明する形に変更しています。
  - 既存の `comprehensive_1.pdf` も 0 枚 → 1 枚に回復しました。
- **`read_images` の pdfjs `ImageKind` 誤マッピングを修正** (仕様適合レビュー High-2)。`1 = RGB / 2 = RGBA / それ以外 = Grayscale` としていましたが、正しくは **`1 = GRAYSCALE_1BPP` / `2 = RGB_24BPP` / `3 = RGBA_32BPP`** で、3 値すべてがずれていました。あわせて `bitsPerComponent: 8` の固定値も修正 — Grayscale (1bpp) では **1** を報告します。マジックナンバーの直書きをやめ `ImageKind` を pdfjs から import するようにしたため、同種の取り違えが再発しません。未知の kind は `colorSpace: 'Unknown'` を報告します。
  - `colorSpace` / `bitsPerComponent` は pdfjs が正規化した**デコード後バッファ**の性質であり、画像 XObject の生の `/ColorSpace` エントリではありません (型定義にも明記)。
  - 新フィクスチャ `image-kinds.pdf` (RGB / RGBA / 1bpp グレースケールを 1 枚ずつ) で 3 種すべてを実データ検証。1bpp の 8×8 画像がちょうど 8 バイトになることまで確認しています (IM-7)。

- **`isValidPdfDate` の PDF 日付判定を修正** (仕様適合レビュー Medium-1・D-3)。ISO 32000-2 §7.9.4 と照合し、**誤受理 10 件・誤拒否 2 件**を是正しました。
  - **バグ1: `[+-Z]` が文字クラスでなく範囲だった**。正規表現では `+`(U+002B)〜`Z`(U+005A) の範囲と解釈され、`,-./0-9:;<=>?@A-Z` をすべてタイムゾーン記号として受理していました (`D:20241231235959A09'00` が「有効な日付」)。§7.9.4 が許すのは PLUS SIGN / HYPHEN-MINUS / LATIN CAPITAL LETTER Z の 3 文字のみです。
  - **バグ2: オフセットの `HH` と `mm` が不可分だった**。`(\d{2}'\d{2}'?)?` としていたため、有効な `D:20241231235959-09'` (分の省略) を拒否していました。§7.9.4 は「The minute offset field (mm) shall only be present if the APOSTROPHE … is present」と規定しており、mm は独立して省略可能です。
  - **あわせて値域検査を追加**。旧実装は全フィールドが `\d{2}` で、**月13・日00・時24・分60・秒60 をすべて「有効」と報告**していました。§7.9.4 の各定義 (MM 01–12 / DD 01–31 / HH 00–23 / mm・SS 00–59) に従います。
  - **条文の EXAMPLE との不整合を発見し、EXAMPLE 側を採用**。§7.9.4 の `D:199812231952-08'00` (「December 23, 1998, at 7:52 PM」) は **SS を省略したままオフセットを付けており**、同じ項の「all other fields may be present but only if all of their preceding fields are also present」と矛盾します。ISO 32000-1:2008 §7.9.4 に**同一の規定文と同一の EXAMPLE** があることを確認したため版差ではなく長年の規格側の不備と判断し、**SS の省略のみ例外として受理**します (規格自身の EXAMPLE を warning にするのは不合理なため)。それ以外は規定文どおり。
  - 正規表現を条文のフィールド定義から組み立て直し、各行に根拠を併記しました。単体テスト 34 件を追加 (`tests/tier1/validation-service.test.ts`) — レビューの実証表・条文の EXAMPLE・NOTE 2 (1.7 の末尾 `'`)・NOTE 3 (`Z` + オフセット) を含みます。

- **`inspect_annotations` の markup 注釈の分類を修正** (仕様適合レビュー Medium-2・D-4)。ISO 32000-2 **Table 171 の "Markup" 列**（規定・全型を網羅）をそのまま転記する形に改めました。手で組んだ集合が 4 型を取り違えていました。
  - **`Popup` を markup から除外**。§12.5.6.2 は「The remaining annotation types are **not** considered markup annotations: • The popup annotation type shall not appear by itself; it shall be associated with a markup annotation…」と明示しています。popup は他の注釈のテキストを表示する**容器**であって markup ではありません。
  - **`FileAttachment` / `Sound` / `Projection` を追加**（Table 171 はいずれも "Yes"。旧実装では漏れており、これらだけを持つページが `hasMarkup: false` と報告されていました）。`Sound` は PDF 2.0 で deprecated、`Projection` は PDF 2.0 の新規ですが、どちらも markup です。
  - 単体テスト 33 件 — **Table 171 の全 28 型を網羅**し、型が増えたら気付けるガードを含みます。
- **`inspect_structure` の PDF 版数の判定を修正** (仕様適合レビュー Low-3・D-8)。カタログの `/Version` があれば無条件に採用していましたが、**ヘッダとカタログの後の版**を採るのが正です。
  - ISO 32000-2 **Table 29** は カタログの `Version` を条件付きと規定しています — 「the document conforms to … **if later than the version specified in the file's header**. **If the header specifies a later version, or if this entry is absent, the document shall conform to the version specified in the header.**」。このエントリは増分更新で版を**上げる**ためのもの (§7.5.6) で、下げるためのものではありません。
  - ヘッダが `%PDF-1.7` でカタログが `/1.4` の場合、旧実装は `1.4` と報告していました。同版の場合もヘッダに従います（カタログは "later" ではないため）。不正な値のカタログエントリは「後の版を指定している」と示せないためヘッダが優先されます。
  - minor は**数値比較**にしました（文字列比較では `1.10 < 1.7` となり誤ります）。単体テスト 8 件。

### Deprecated

- **`validate_tagged` / `validate_metadata` を非推奨化** (M-2)。description に予告を追記しました。**動作は変更しておらず、削除は次のメジャーで行います**。
  - **理由**: PDF family の責務境界は「**ISO 規格に照らした合否を返すなら pdf-verify-mcp、観測を返すだけなら pdf-reader-mcp**」。この 2 ツールは pdf-verify-mcp が存在しなかった時代の実装で、この規則の例外でした。pdf-verify-mcp **v0.6.0 (2026-07-16) で PDF/UA 判定が実装済み**です。
  - **移管先**: `validate_conformance` (`flavour: "pdfua-1"` / `"pdfua-2"`)。単なる移植ではなく**上位互換**です — Figure の `/Alt`・`/ActualText` を個数でなく実在で検証し、Link の `/Contents` を検証し、StructTreeRoot を catalog から直接検査し、ISO 14289 の条項を付し、veraPDF があれば委譲します。
  - **`inspect_tags` は残します**。構造ツリーの報告は「事実」であり reader の責務です。また pdf-verify-mcp は pdfjs を持たないため、構造ツリーそのものの調査は本サーバでしかできません。
  - あわせて `validate_metadata` の description から **誤った規格上の主張を除去**しました。「Title presence (required for PDF/UA, PDF/A)」としていましたが、PDF/UA-1 §7.1 が要求するのは **XMP の `dc:title`** であり、本ツールが見ている Info 辞書は根拠になりません (同項は適合リーダが Info 辞書を "shall ignore" と規定。ISO 32000-2 §14.3.3 も CreationDate/ModDate を除き Info 辞書を非推奨としています)。`DisplayDocTitle`・`Suspects` も未検査である旨を明記しました。**非推奨化により、これらは修正せず移管先に委ねます** (仕様適合レビュー Medium-3 / Low-1 / Low-2 に対する回答)。

### Documentation

- **README (en/ja) の設定例に `@latest` を付けました** (A-2)。`npx -y <pkg>` の `-y` は**インストール確認を省くだけで、更新確認はしません**。`@latest` が無いと npx は最初に取得した版をキャッシュから使い続けるため、**新版を publish しても利用者に届きません**。pdf-writer-mcp で実際に発生した問題で (npm に 0.5.0 があるのに npx は 0.4.0 を使い続けた)、`read_images` が直る今回は特に届かないと意味がないため対応しました。キャッシュの注意書き (`rm -rf ~/.npm/_npx`) も添えています。

### Build

- **biome を `2.5.4` に固定** (A-1)。`package.json` が `^2.3.14`・実体が `2.5.3`・`biome.json` の `$schema` が `2.3.14` と三者バラバラでした。biome は **minor 更新で整形結果が変わる**ため、キャレット指定だと手元の `npm install` が CI より先に進み、**誰も触っていないファイルに format 差分が出ます**。pdf-verify-mcp で実際に発生した問題です (2026-07-16)。これで pdf-writer-mcp / pdf-verify-mcp と揃い、PDF family 全体が 2.5.4 固定になりました。

## [0.6.3] - 2026-07-14

### Added

- **Claude Code plugin 対応** — `.claude-plugin/plugin.json` を追加。Claude Code の plugin として直接インストールできるようになりました。`mcpServers` エントリは `npx -y @shuji-bonji/pdf-reader-mcp@latest` を起動します。shuji 製 MCP 群 (epsg-mcp / houki-egov-mcp / pdf-spec-mcp / pdf-verify-mcp 等) の plugin.json と同じ構造に揃えてあります。
- **README に PDF family セクションを追加** (README.md / README.ja.md) — `pdf-spec-mcp` (仕様知識) / `pdf-reader-mcp` (構造の読取・検査) / `pdf-verify-mcp` (真正性検証) の役割分担を明示。`inspect_signatures` が署名の**構造**のみを検査し、**暗号学的**な署名検証・信頼/失効評価・PDF/A 準拠検証は `pdf-verify-mcp` の担当であることを追記しました。

### Fixed

- **`SERVER_VERSION` の version drift を解消**。0.6.2 リリース時に `src/constants.ts` の `SERVER_VERSION` が `0.6.1` のまま取り残されており、MCP handshake の `serverInfo.version` と `read_url` の `User-Agent` が実際のパッケージバージョンより古い値を報告していました。`createRequire` で `package.json` から動的に読むように変更し (shuji-mcp-patterns Pattern B: ESM での動的バージョン取得)、以後リリースのたびに手で同期する必要はありません。

## [0.6.2] - 2026-05-09

### Build

- **build script に `chmod +x dist/index.js` を追加**: local dev で `./dist/index.js` を直接実行した際の `permission denied` を回避。npm install / npx 経由の通常利用には影響なし (npm が install 時に bin を chmod するため)。shuji 製 MCP 全体で build script を統一。

## [0.6.1] - 2026-05-08

### Added

- **`read_url` の同時実行数制限 (concurrency limit)** — module-level の shared limiter を `src/services/url-fetcher.ts` に導入。LLM が複数 `read_url` を並列に呼んでも、リモートホストへの過剰負荷とレート制限の発火を防ぎます。
  - 新規 `src/utils/concurrency.ts`: 軽量な FIFO ベース limit ヘルパー (`createLimit`)。houki-egov-mcp v0.2.1 の同名実装を移植 (外部依存なし、約 30 行)。
  - 既定 4 並列。環境変数 `PDF_READER_CONCURRENCY` で上書き可。
  - `fetchPdfFromUrl(url)` は内部で limit を経由するように変更。limit を経由しない素の実装は `fetchPdfFromUrlUnlimited(url)` として再エクスポート (テスト・特殊用途用)。
- **`tests/tier1/concurrency.test.ts`**: limit が cap を超えないこと、戻り値・順序を保つこと、エラー伝播の単体テスト 5 件。

### Changed

- **`SERVER_VERSION` 定数を `0.6.0` → `0.6.1` へ同期**。`User-Agent` ヘッダで送信される値もこれに追従。

## [0.6.0] - 2026-05-07

### Added

- **houki-hub family-compatible 構造化エラー応答** (Issue #9): すべての tool がエラー時に `LawServiceError` を JSON 文字列化したものを `content[0].text` に入れ、`isError: true` を立てて返すように変更しました。`code` 文字列は houki-hub family (houki-egov-mcp / houki-nta-mcp) と語彙を共有するため、LLM や Skill 層が一貫した解釈ロジックでエラーを処理できます。
  - 新規 `src/errors.ts`: `LawErrorCode` / `LawServiceError` / `makeError` / `isLawServiceError` / `NEXT_ACTIONS` を定義 (houki-egov-mcp の `src/errors.ts` をリファレンスとし、`houki-abbreviations` 等への依存はなし)。
  - 新規 `handleStructuredError(error)`: `unknown` を `LawServiceError` に正規化。`PdfReaderError` の legacy `code` を family 語彙にマッピング、汎用 `Error` のメッセージから `DOC_NOT_FOUND` / `INVALID_PDF` / `ENCRYPTED_PDF` / `FILE_TOO_LARGE` / `SOURCE_*` を推定。
  - 採用 `code` 一覧: `INVALID_ARGUMENT` / `DOC_NOT_FOUND` / `INVALID_PDF` / `ENCRYPTED_PDF` / `UNSUPPORTED_PDF_FEATURE` / `FILE_TOO_LARGE` / `SOURCE_API_ERROR` / `SOURCE_TIMEOUT` / `SOURCE_UNAVAILABLE` / `INTERNAL_ERROR`。
  - `PdfReaderError` を拡張: 直接 `familyCode` / `nextActions` / `retryable` / `detail` を渡せる第 4〜7 引数を追加 (既存呼び出しは変更なし、後方互換)。
- **`tests/tier1/errors.test.ts`**: makeError / isLawServiceError / NEXT_ACTIONS / handleStructuredError の単体テストを追加 (28 ケース)。

### Changed

- **全 16 tool のエラーパス**: tier1 (7) / tier2 (6) / tier3 (3) すべてが `handleStructuredError(error)` を呼び、JSON 文字列 + `isError: true` を返す形に統一。`content[0].text` は人間可読文字列ではなく **JSON** になります。
- **README.md / README.ja.md** の Error Contract セクション: 「方針」記述を「v0.6.0 で実装済み」に更新し、`code` 一覧テーブル / 移行ノート (v0.5.x → v0.6.0) を追記。
- **`handleError(error)` (deprecated)**: 後方互換のため引き続き人間可読な文字列を返しますが、内部実装は `formatStructuredErrorForHumans(handleStructuredError(error))` に置き換わりました。新規 tool では `handleStructuredError()` を直接利用してください。

### Migration

LLM クライアントや Skill 層で `content[0].text` を文字列として解釈していた場合、v0.6.0 以降は `JSON.parse(content[0].text)` で `LawServiceError` として解釈してください。`isError: true` フラグで構造化エラーかどうかを判定できます。詳細は README の「Error Contract (houki-hub family)」セクションを参照。

## [0.5.0] - 2026-05-07

### Added

- **`compact_whitespace` parameter on `read_text` and `read_url`** (Issue #4): opt-in whitespace normalization that collapses runs of `\s` plus U+3000 (fullwidth space) to a single ASCII space, and trims every line. Designed for Japanese form-style PDFs (帳票・様式) where U+3000 is used as visual indentation, inflating token consumption without adding information.
  - Default `false` keeps the existing extraction byte-for-byte (regression-tested).
  - Combines orthogonally with `split_columns`: inter-column `\n\n` separators survive the compaction.
  - Per-cell CJK kerning ("消 費 税" → "消費税") is intentionally NOT touched here — that requires CJK-aware logic and remains the responsibility of `extract_tables`'s `compactCellText`.
  - Empirically reduces character count by ~40% on 国税庁 form PDFs (e.g. `jimu-unei/hojin/090401-2/pdf/01.pdf`) while preserving all content.
- **E2E tests** in `tests/e2e/02-tier1-text.test.ts`: 3 new cases (RT-CW-1..3) covering the regression guard, the line-trim + run-collapse invariants, and orthogonal combination with `split_columns`.

### Changed

- **`read_text` / `read_url` tool descriptions**: documented the new `compact_whitespace` parameter and added "Japanese form template" usage example.

## [0.4.0] - 2026-05-07

### Added

- **`split_columns` parameter on `read_text` and `read_url`** (Issue #3): opt-in column-aware reordering for **untagged** multi-column PDFs. When `split_columns: 2` (or `3`) is passed, text items are first bucketed by X-coordinate into N equal-width columns, then each bucket is Y-sorted independently and concatenated left-to-right with a blank-line separator. Designed for older 新旧対照表 PDFs and similar two-column documents that lack a structure tree (Tagged PDFs with proper `<Table>` markup should use `extract_tables` instead).
  - `splitColumns: 1` (default / undefined) is unchanged — existing single-column Y-sort behaviour is preserved as a regression-tested baseline.
  - `extractText` / `extractTextFromDoc` now accept an `ExtractTextOptions` object with `splitColumns?: number`. Internally, line-grouping logic is factored out into `itemsToText` so the column path reuses the same Y-sort.
- **Test fixture `tests/fixtures/two-column.pdf`**: 1-page A4 untagged PDF with `LEFT-1..4` and `RIGHT-1..4` placed at paired Y-coordinates so plain Y-sort interleaves them — the regression target for `split_columns`.
- **E2E tests** in `tests/e2e/02-tier1-text.test.ts`: 4 new cases (RT-SC-1..4) covering the failure mode without `split_columns`, the success mode with `split_columns: 2`, the `split_columns: 1` regression guard, and a sanity check that `split_columns: 2` on a single-column PDF preserves all content.

### Changed

- **`read_text` / `read_url` tool descriptions**: documented the new `split_columns` parameter with guidance to prefer `extract_tables` for Tagged PDFs.

## [0.3.0] - 2026-05-06

### Added

- **`extract_tables` (Tier 2)**: New tool that walks a Tagged PDF's structure tree and emits every `<Table>` subtree as a Markdown table or a JSON document. Designed for documents whose meaning depends on multi-column layout — e.g. 国税庁 新旧対照表 (kaisei tsutatsu) PDFs where reading-order extraction merges 改正後 / 改正前 columns into ambiguous text. Internals:
  - `extractTables(filePath, pages?)` / `extractTablesFromDoc(doc, pages?)` in `services/pdfjs-service.ts`. Walks the StructTree, identifies `<Table>` → `<THead> | <TBody> | <TFoot>` → `<TR>` → `<TH> | <TD>`, then resolves cell text by mapping each leaf node's marked-content `id` (e.g. `p715R_mc4`) to the corresponding `beginMarkedContentProps` boundary in `getTextContent({ includeMarkedContent: true })`.
  - Cell text post-processing: collapses whitespace runs (incl. U+3000), folds per-character kerning runs ("消 費 税 法" → "消費税法") while preserving natural inter-word spacing ("事業者 法人番号"), escapes Markdown table delimiters.
  - Untagged PDFs return `isTagged: false`, an empty `tables` array, and a `note` recommending column-aware extraction (planned in Issue #3) as the fallback.
  - colspan / rowspan and nested tables are skipped in this initial release; cells appear in source order.
- **Types**: `TableCell`, `TableRow`, `ExtractedTable`, `TablesExtractionResult` in `types.ts`.
- **Schema**: `ExtractTablesSchema` in `schemas/tier2.ts` (file_path + pages + response_format).
- **Markdown formatter**: `formatTablesMarkdown` in `utils/formatter.ts` renders results as `# Extracted Tables` summary block followed by `## Page N — Table M` GFM tables.
- **E2E tests**: 5 new tests in `tests/e2e/04-tier2-structure.test.ts` covering untagged → note path, tagged-but-empty path, formatter shape, and pages filter.

### Changed

- **Tool count**: 15 → 16 tools (Tier 2 now has 6).
- README / README.ja.md tool tables and architecture diagram updated accordingly.

## [0.2.3] - 2026-05-06

### Fixed

- **`inspect_structure` / `inspect_fonts`**: No longer throw `Expected instance of PDFDict, but got instance of undefined` on Linearized PDFs whose cross-reference cannot be fully resolved by pdf-lib. Public-sector publishers (e.g. Japanese government agencies) routinely emit Linearized PDFs from Microsoft Word; previously every such file produced a hard error. After the fix:
  - `analyzeStructure` returns a partial result. The page count is filled in via pdfjs-dist when pdf-lib's page-tree traversal fails, and a `note` field describes the fallback.
  - `analyzeFontsWithPdfLib` returns an empty font map with an explanatory `note` instead of throwing.
  - All pdf-lib call sites (`loadWithPdfLib`, `analyzeStructure`, `analyzeFontsWithPdfLib`, `analyzeSignatures`, `detectEncryption`) now run inside `withSuppressedPdfLibLogs`, preventing pdf-lib's `console.log`-based parse diagnostics from polluting the JSON-RPC stream when the server runs over stdio.
- **Types**: `StructureAnalysis` and `FontsAnalysis` gained an optional `note?: string` field. `FontAnalysisResult` (internal) gained the same field.
- **Markdown formatter**: `formatStructureMarkdown` and `formatFontsMarkdown` now render the `note` as a `> ...` blockquote when present.

### Added

- **Test fixture**: `tests/fixtures/linearized.pdf` (regenerated by `create-test-pdf.ts` via `qpdf --linearize`) and matching e2e regression tests in `tests/e2e/04-tier2-structure.test.ts`.

## [0.2.2] - 2026-04-18

### Fixed

- **README**: Fixed broken link to pdf-spec-mcp. The `nicholasgriffintn/pdf-spec-mcp` URL in previous versions was erroneous (that repository does not exist); now correctly points to [`shuji-bonji/pdf-spec-mcp`](https://github.com/shuji-bonji/pdf-spec-mcp) — the companion MCP server providing ISO 32000 PDF specification knowledge.
- Restored the "Pairing with pdf-spec-mcp" section in both `README.md` and `README.ja.md` with the corrected link.
- **`src/index.ts`**: Restored header comment describing pairing with pdf-spec-mcp.

## [0.2.1] - 2026-04-18

### Changed

- **CI/CD**: Migrated npm publish workflow to [Trusted Publishing (OIDC)](https://docs.npmjs.com/trusted-publishers). `NPM_TOKEN` is no longer required; provenance attestations are generated automatically.
- **Publish workflow**: Split into `test` / `build` / `publish` jobs with tag-vs-`package.json` version consistency check.
- **`package.json`**: Added `publishConfig.access: "public"`, `publishConfig.provenance: true`, and `prepublishOnly: "npm run build"` for publish safety.
- **README**: Synchronized `README.ja.md` with `README.md` (`npx`-based installation steps). Corrected test counts (unit: 39, E2E: 118, total: 157).

## [0.2.0] - 2026-02-08

### Added

- **Tier 3 tools**: `validate_tagged`, `validate_metadata`, `compare_structure`
- **E2E test suite**: 146 tests across 9 test suites with performance baseline tracking
- **CI/CD**: GitHub Actions workflow for automated testing (Node 18/20/22) and npm publishing
- **Batch processor utility**: `processInBatches()` and `processAndReduce()` for large PDF handling
- **`analyzeTagsFromDoc()`**: Pre-loaded document variant for shared document lifecycle

### Changed

- **Parallel page processing**: `extractTextFromDoc`, `searchText`, `countImagesFromDoc`, `extractImages`, `checkSignatures`, `analyzeAnnotations`, `analyzeTags` now use `Promise.all` for concurrent page access
- **`validateTagged()`**: Eliminated double document load — now loads once and runs `analyzeTagsFromDoc` + `countImagesFromDoc` in parallel via `Promise.all`
- **Test infrastructure**: Extracted constants (`constants.ts`), cached baseline reads, added `measureAndCheck()` helper for DRY performance tests
- **Test naming**: All test descriptions translated to English for international readability

### Performance

- `searchText`: ~68% faster (parallel text extraction across pages)
- `getMetadata`: ~27% faster (parallel signature check)
- `validateMetadata`: ~25% faster
- `analyzeFonts`: ~57% faster
- `getMetadata-all-7` (batch): ~17% faster

## [0.1.0] - 2026-02-07

### Added

- **Tier 1 tools** (7): `get_page_count`, `get_metadata`, `read_text`, `search_text`, `read_images`, `read_url`, `summarize`
- **Tier 2 tools** (5): `inspect_structure`, `inspect_tags`, `inspect_fonts`, `inspect_annotations`, `inspect_signatures`
- Input validation with Zod schemas and path security checks
- Y-coordinate-based text extraction preserving natural reading order
- Unit tests for core utilities and pdfjs-service

[0.5.0]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.2.3...v0.3.0
[0.2.3]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/shuji-bonji/pdf-reader-mcp/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/shuji-bonji/pdf-reader-mcp/releases/tag/v0.1.0
