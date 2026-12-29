# PDF Reader MCP Server

[![npm version](https://img.shields.io/npm/v/@shuji-bonji/pdf-reader-mcp)](https://www.npmjs.com/package/@shuji-bonji/pdf-reader-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Built with Claude Code](https://img.shields.io/badge/Built%20with-Claude%20Code-blueviolet?logo=anthropic)](https://claude.ai/code)

**English** | [日本語](./README.ja.md)

An MCP (Model Context Protocol) server specialized in **deciphering PDF internal structures**.

While typical PDF MCP servers are thin wrappers for text extraction, this project focuses on **reading and analyzing the internal structure** of PDF documents. Pair it with [pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) for specification-aware structural analysis and validation.

### PDF family

| Server | Role |
|--------|------|
| [pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) | PDF specification knowledge (ISO 32000, PDF/A, PDF/UA) |
| **pdf-reader-mcp** (this) | Read and inspect PDF internal structure — *what is in* a PDF |
| [pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp) | Authenticity verification — *whether it is genuine*: cryptographic signature verification, tamper detection, PAdES level, PDF/A validation, encrypted-PDF decryption |

`pdf-reader-mcp` inspects signature **structure** (`inspect_signatures`); for **cryptographic** signature verification, trust/revocation evaluation, and PDF/A conformance validation, use `pdf-verify-mcp`.

## Features

**20 tools** organized into three tiers:

### Tier 1: Basic Operations

| Tool             | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `get_page_count` | Lightweight page count retrieval                         |
| `get_metadata`   | Full metadata extraction (title, author, PDF version...) |
| `read_text`      | Text extraction with Y-coordinate reading order (opt-in `splitColumns: 2 \| 3` for untagged multi-column PDFs, `compactWhitespace` for Japanese forms). Resolves `/ActualText` replacements (§14.9.4, both the structure-element and the `Span` marked-content path). With `pages`, structure-element replacements are looked up through the parent tree (§14.7.5.4) for those pages only, and `scope.actualText` says whether that or a walk of the whole structure tree was used (since 0.42.0). Reports **text extractability** per page (§9.10.1) so an empty result is never mistaken for an empty page. For **logical** order in tagged PDFs, prefer `extract_structured_text` |
| `search_text`    | Full-text search with surrounding context. Searches the same text `read_text` returns, `/ActualText` included, so a hit means what a reader sees (a `note` names any page whose marked content could not be aligned) |
| `read_images`    | Embedded image XObjects as **PNG or JPEG files**, returned as MCP image content blocks so a vision model can read them. `maxWidth` / `maxHeight` downscale by area average; the response has a byte budget and names anything it leaves out |
| `read_url`       | Fetch a remote PDF and extract its **text** — nothing more. The bytes are not saved; to use the other 19 tools on a URL's PDF, download it first and pass the local path (see "read_url and the read-only boundary") |
| `render_page`    | Rasterise pages to **PNG/JPEG** via PDFium-WASM (optional dependency `@hyzyla/pdfium`). The next step when text extractability says `no_text_layer` / `not_extractable` — draws the whole page, vector art and forms included |
| `summarize`      | Quick overview report (metadata + text + image count + per-document text extractability) |

### Tier 2: Structure Inspection

| Tool                  | Description                                                         |
| --------------------- | ------------------------------------------------------------------- |
| `inspect_structure`   | Object tree and catalog dictionary analysis                         |
| `inspect_catalog`     | Document-level inventory from the catalog (ISO 32000-2 §7.7.2): bookmarks (`/Outlines`), layers (`/OCProperties`), attachments (`/EmbeddedFiles`, with `/AFRelationship`), the **XMP packet** with its declared `pdfaid` / `pdfuaid` / W3C **TDMRep** (`tdm:reservation`) values, and what runs on open (`/OpenAction`, `/AA`, document-level JavaScript). Each entry says `absent` or `unreadable` — never one for the other. Bookmarks that use named destinations (§12.3.2.4) are resolved to their page, so the bookmarks can serve as a table of contents for `pages`. `outlineStart` lists the bookmarks from a later item. Declarations are reported as written, not verified |
| `inspect_tags`        | Tagged PDF structure tree visualization                             |
| `inspect_struct_parents` | The structural parent tree (`/ParentTree`, ISO 32000-2 §14.7.5.4): its shape, how many pages, annotations and XObjects carry a `StructParents` / `StructParent` key, and how many of those keys are not in the tree. Counts only, no verdict. Use it after editing a tagged PDF: `inspect_tags` walks the tree from the top, so its counts do not change when these entries are lost. Objects that no page refers to are not counted (reported in `scope`). In a file cut short, when an object to be walked is not in the file, the counts are `null` and `scope.structParents` names the missing objects |
| `inspect_fonts`       | Font inventory (embedded/subset/type detection)                     |
| `inspect_annotations` | Annotation listing (categorized by subtype), with each annotation's flags (`annotationFlags`, `annotationFlagNames`). Annotations hidden from the screen by their flags are listed too. `rect` is the annotation dictionary's `/Rect` as written in the file, ordered lower-left then upper-right (since 0.41.0; earlier versions returned the box pdf.js draws, e.g. 22×22 for a Text annotation without an appearance stream). `appearance` reports the shape of the file's `/AP` (`normal` / `rollover` / `down`: `stream`, `subdict`, `absent` — a missing R or D means N is used — or `unreadable`; `states`, the keys of N's subdictionary; `sameAsNormal`), and `appearanceState` the `/AS` name. Whether `/AS` matches a state is not judged |
| `inspect_signatures`  | Digital signature field structure analysis, and signature widgets outside the form tree |
| `inspect_form`        | Form field names, kinds, and values (in the shape a form-filling tool takes), with each widget's page and `/AS` |
| `extract_structured_text` | Tagged PDF text in **logical content order** (ISO 32000-2 §14.8.2.5), each piece labelled with its structure type (`H1` / `P` / `Table` …). Resolves `/ActualText`, separates `/Alt` and list labels, keeps page-spanning elements whole. `includeBbox: true` adds **where each element is drawn** — one rectangle per page, in the form `add_annotation` takes |
| `extract_tables`      | Tagged PDF `<Table>` subtree → Markdown table (preserves columns). A table continuing across a page break is ONE table (`pages` array) |
| `locate_objects`      | Object number → page and rectangle, in the coordinate form [pdf-writer-mcp](https://github.com/shuji-bonji/pdf-writer-mcp) `add_annotation` takes. Bridges [pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp) `verify_integrity`'s "which objects changed" to "where they are". Each location names its `basis`: an annotation's own `/Rect` is exact, a content stream can only say "the whole page" |

### Tier 3: Comparison

| Tool                | Description                                          |
| ------------------- | ---------------------------------------------------- |
| `compare_structure` | Structural diff between two PDFs (properties + fonts)|

`validate_tagged` and `validate_metadata` were removed (deprecated since 0.7.0). This server
reports what a PDF contains and does not return pass/fail against a standard. For PDF/UA or
PDF/A conformance, use [pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp)
`validate_conformance` (`flavour: "pdfua-1"`, `"pdfa-*"`, …). For the facts those tools used
to look at, use `inspect_tags` (structure tree) and `get_metadata` (metadata fields) here.

### read_url and the read-only boundary (#25)

`read_url` returns text, and only text. This is a decision, now stated rather than implied:
the fetched bytes are discarded after extraction, because saving them would make a reader
tool write to the file system, and every tool of this server is read-only
(`readOnlyHint: true` — all 19 of them).

To run `search_text`, `inspect_structure`, `extract_tables`, `render_page` or anything else
against a PDF that lives at a URL, download the file first — with whatever fetch capability
the calling environment has — and pass the local path. Fetching is the caller's
responsibility, deliberately: an agent environment always has a way to download a file, and a
reader that also writes files has stopped being a pure observer.

`read_url` remains the right tool for the one-shot question: *what does the document at this
URL say?*

### Destinations read_url connects to (0.34.0)

`read_url` connects only to public addresses. Before connecting, it checks the address of the
host against the IANA IPv4 / IPv6 Special-Purpose Address Registries: loopback (`127.0.0.0/8`,
`::1`), private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), link-local
(`169.254.0.0/16` — including the cloud metadata address `169.254.169.254` — and `fe80::/10`),
shared, documentation, benchmarking, reserved and multicast blocks are refused with
`INVALID_ARGUMENT` (`detail.reason: "DESTINATION_NOT_PUBLIC"`), and nothing is sent to the host.

- A host name is resolved once, every address it resolves to is checked, and the connection is
  made only to the checked address (a DNS answer that changes between check and connect cannot
  slip through).
- IPv4 written in other forms (`2130706433`, `0x7f.1`) and IPv4 inside IPv6 (`::ffff:127.0.0.1`,
  NAT64, 6to4) are judged by the IPv4 address.
- Redirects are followed one at a time (up to 20), and each target is checked the same way.
- The response does not include the addresses a host resolved to.

To read PDFs from hosts on your own network, list them in `PDF_READER_PRIVATE_HOSTS`
(comma-separated host names or IP addresses, compared case-insensitively and without a trailing
dot), or in `privateHosts` in the config file `~/.config/pdf-agent-stack/config.json`
(`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`; `PDF_AGENT_STACK_CONFIG` points elsewhere). The
environment variable wins when both are set. Use the config file when the server is installed
as a plugin: plugin hosts do not pass environment variables to the server.

```json
{ "privateHosts": ["intranet.example.co.jp", "192.168.1.20"] }
```

What this does not prevent:

- Sending to a public host. A URL on a public host that carries text in its query is fetched as
  usual; only an allow-list of hosts could stop that.
- HTTP proxies. `read_url` connects directly and does not use `HTTP_PROXY` / `HTTPS_PROXY`
  (or `NODE_USE_ENV_PROXY`). In an environment that can reach the internet only through a proxy,
  `read_url` cannot fetch.
- Authentication. This server speaks stdio only. If you expose it over HTTP (with a gateway such
  as `supergateway`), put your own authentication in front of it.

### Pages can be rendered when text cannot be read (#23)

`summarize` reporting `hasText: false` used to be a dead end: nothing in this server could
read the document any further. `render_page` closes that — it rasterises pages to PNG or JPEG
and returns them as MCP image content blocks, so a vision model can read a scan, a diagram, a
filled form, or handwriting.

Form fields and other annotations are drawn from their appearance streams (`/AP`); an
annotation without an appearance stream is not drawn. Document JavaScript is never run.

```
render_page({ filePath: "/path/to/scan.pdf", pages: "1-3", format: "jpeg" })
```

`pages` is required: rendering is the most expensive operation here, and "all pages" of a
500-page scan should be a decision, not a default. The same 4 MB response budget as
`read_images` applies, with omissions named.

Rendering runs on **PDFium compiled to WebAssembly** (`@hyzyla/pdfium`, an optional
dependency). A WASM binary is the same bytes on every platform, so the published package still
behaves identically wherever `npx` runs it — the reason native addons are not used here.
Without the dependency installed, `render_page` reports what to install and every other tool
works normally. PDFium (BSD-3-Clause) is a different engine from the pdf.js this server reads
text with; the tool description says so, because a rendering difference between engines must
not be attributed to the file.

> Measured before choosing this: pdf.js + `@napi-rs/canvas` (1.0.7 and 0.1.80) segfaults the
> whole process on pages that draw images — exactly the pages this tool exists for — and
> renders blank pages when `standardFontDataUrl` is not configured.

### Images come back as image files (#22)

`read_images` used to base64 `imgData.data` — pdfjs's *decoded pixels*. An 8×8 RGB image was
192 bytes with no PNG or JPEG signature anywhere in it, so the result could not be opened by
any viewer and could not be read by a vision model, which is the reason to extract an image in
the first place.

Images are now encoded (PNG by default, lossless; `format: "jpeg"` with `quality` when smaller
matters) and returned as MCP `image` content blocks, with the metadata alongside in a text
block. Both encoders are written out here — no native addon, no per-platform binary.

The response is bounded at 4 MB of encoded image data. A 200 dpi A4 scan is ~11.6 MB of pixels
on its own, so images past the budget are **named with the reason** rather than dropped:

```
read_images({ filePath: "/path/to/scan.pdf", pages: "1", maxWidth: 1200, format: "jpeg" })
```

`read_images` returns the image XObjects a page draws. It is not a picture of the page — vector
drawings and text are not covered by it.

### Text extractability — three states, not two (#21)

`read_text` used to answer with text or with nothing, and nothing meant three different things.
ISO 32000-2 §9.10.1 separates them, so this server does too. Every text-returning tool —
`read_text`, `read_url`, `search_text`, `extract_structured_text`, `summarize` — reports, per
page:

| State | Condition | What to do next |
| --- | --- | --- |
| `extracted` | Every font used has a route to Unicode under §9.10.2 | Use the text |
| `no_text_layer` | No text-showing operator (`Tj` `TJ` `'` `"`), image content present | The page is pixels. OCR or a rendered image is needed; this server does neither |
| `not_extractable` | A font used has no `/ToUnicode`, no standard encoding and no known CID collection | Text is missing or wrong. The report names the fonts and the clause |
| `not_observed` | Encrypted, or the content stream could not be read | Nothing was measured. Not the same as "nothing is there" |

`not_extractable` is reported **per font**, so a page that mixes a readable font with an
unreadable one is a partial loss and says so, rather than passing as complete.

The observation is made from the file, not from pdf.js's output: pdf.js synthesises a
`toUnicode` map for every font it loads, so asking it whether a font has a `/ToUnicode` CMap
answers yes for fonts whose dictionary has none.

### A file cut short is not reported as empty (0.44.0, pdf-agent-stack#79)

When a file has no readable cross-reference table (for example it was cut short and has no
`startxref`), this server rebuilds the table from the objects it finds. If the catalog cannot be
reached, every tool refuses with `INVALID_PDF` and `detail.cause` names where reading stopped.
If the catalog can be reached but objects after it are missing, the tools return what they could
read, and the counts that depended on the missing objects are `null`, not `0`:

| Tool | Becomes `null` | When |
| --- | --- | --- |
| `inspect_signatures` | `totalFields`, `signedCount`, `unsignedCount`, `fields` | The table was rebuilt and `/AcroForm /Fields` or `/Kids` points to an object not in the file. `scope.signatureFields` is `failed` with `missingObjects`. Also when the key cannot be derived or the catalog cannot be read (until 0.53.x these two returned `0` and `[]`) |
| `inspect_form` | `totalFields`, `fields` | Same as `inspect_signatures`, and also when the key cannot be derived or the catalog cannot be read. `scope.formFields` is `failed` |
| `inspect_tags` | `rootTag`, `maxDepth`, `totalElements`, `roleCounts` | The table was rebuilt and `/StructTreeRoot`, or an object reached from it through `/K`, is not in the file. `scope.structureTree` is `failed` with `missingObjects`; `isTagged` stays what the catalog says (0.49.0, #148) |
| `extract_tables` | `tables`, `totalTables` | Same condition as `inspect_tags`. The `note` says the structure tree could not be read to the end (0.49.0) |
| `extract_structured_text` | `isTagged`, `elements` | Same condition as `inspect_tags`. `scope.textExtraction` is `failed` (0.49.0) |
| `inspect_structure` | `pageTree.totalPages` | The page tree could not be walked by either reader |
| `inspect_fonts` | `fonts`, `totalFontCount`, `embeddedCount`, `subsetCount`, `pagesScanned` | The page tree could not be walked |
| `inspect_fonts` | `fonts`, `totalFontCount`, `embeddedCount`, `subsetCount` | The table was rebuilt and an object the font resources refer to (`/Resources`, `/Font` and each font, `/DescendantFonts`, `/FontDescriptor`, `/FontFile*`) is not in the file. `scope.fonts` is `failed` with `missingObjects` (0.50.0, #148) |
| `inspect_catalog` | `names.dests`, `names.javaScript` | The table was rebuilt and a node of the name tree is not in the file. An entry whose target is not in the file (`outlines`, `metadata`, `embeddedFiles`, …) is `{ status: "unreadable", reason, missingObjects }` (0.50.0) |

The table above is about the tools that read the file with the rebuilt table. A tool that needs
pdf.js to open the file does not read a file that pdf.js cannot open, even when the catalog was
reached (#155). `read_images`, `inspect_annotations`, `extract_tables` and `compare_structure` can
refuse such a file with `INVALID_PDF`, and `detail.cause` then carries the pdf.js message (for
example `Invalid Root reference.`). `read_text`, `search_text`, `summarize` and
`extract_structured_text` return a success response whose `scope.textExtraction` is `failed`.

`get_page_count` and `get_metadata` no longer refuse such a file when the catalog can be read
without pdf.js. `get_page_count` walks the page tree and returns the number of leaves it reached,
with `scope.pageCountSource: "page-tree"` (`"pdfjs"` otherwise); when the tree cannot be walked to
the end, `pageCount` is `null`. `get_metadata` reads the document information dictionary, the
catalog and the XMP stream directly, sets `scope.documentOpen` to `{ status: "failed", code,
reason }`, and returns `isLinearized` and `hasSignatures` as `null` because it did not read them.

pdf.js was seen to give up on files whose catalog is inside an object stream and whose last
`startxref` cannot be used (the value is wrong, or the end of the file is cut off). A file with a
classic cross-reference table and the same damage was opened by pdf.js. Other conditions may exist.
`inspect_structure` on the same file tells whether the catalog was reached and how many pages the
page tree has.

Since 0.50.0, `inspect_structure`, `inspect_catalog`, `inspect_fonts`, `locate_objects`,
`read_text`, `search_text` and `summarize` say when they read a rebuilt table:
`scope.crossReference` is `{ status: "rebuilt", reason }` (one line in Markdown), and the result
covers only the objects that are in the file — `inspect_structure`'s `objectStats`, for example,
counts those objects. The item is absent for a file read as written. `locate_objects` reports a
number not found in such a file with a reason that says the file may be cut short, not that the
object was freed by a later revision. A file whose last incremental update is cut short, but
whose earlier `startxref` is intact, is read as its earlier revision; `scope.crossReference` is
absent for it, because its table was read as written.

That case shows in `scope.afterEof` instead (#151). The same seven tools and `inspect_signatures`
return `scope.afterEof: { bytes, objects, reason }` (one line in Markdown) when bytes other than
white space follow the `%%EOF` after the last `startxref`: `bytes` is the length from the first
such byte to the end of the file, `objects` the number of `N G obj` found there. `objects` of 1 or
more means an incremental update was probably cut short, and the result is the revision before
it. Counts and content are not changed: `inspect_signatures` still returns the counts of the
revision it read, and its `note` says that signature fields in the objects after the marker are
not counted. The item is absent when only white space follows. ISO 32000-2 §7.5.5 requires the
last line of a file to contain only `%%EOF`; this is an observation, not a verdict. A file cut
exactly at the end of an earlier revision has nothing after `%%EOF` and cannot be told from a
complete one.

`compare_structure` reads two files, so it puts the same item under `scope.file1.afterEof` /
`scope.file2.afterEof`, for the file it applies to only (one line per such file in Markdown). The
compared values, such as `Has Signatures`, stay those of the revision that was read.

Every tool that takes a file now writes both items whenever it returns a result (#148). The
eleven remaining single-file tools (`get_page_count`, `get_metadata`, `read_images`,
`render_page`, `inspect_annotations`, `inspect_tags`, `inspect_struct_parents`, `inspect_form`,
`inspect_signatures`, `extract_tables`, `extract_structured_text`) return `scope.crossReference`
and `scope.afterEof` with the same values, and `compare_structure` returns
`scope.file1.crossReference` / `scope.file2.crossReference`. `read_images` and `render_page`
have no JSON response, so they write one line in the text part. `get_page_count` writes them in
JSON only: its default response stays the bare number. The values a tool returns are not changed
by these items, and a file read as written gets neither.

A missing reference counts only when the table was rebuilt: in a correctly written file, a
reference to an object that is not defined is the null object (ISO 32000-2 §7.3.10), which is
not a loss. Values read from an intact catalog stay as they are: `isTagged: false` means the
catalog has no `/MarkInfo` / `/StructTreeRoot`.

## Reading form fields (`inspect_form`, #83)

`inspect_form` lists the terminal fields of the interactive form (ISO 32000-2 §12.7.4): the fully qualified name, the kind, the value, the default value, the options, the flags (`readOnly`, `required`, `noExport`), `/TU`, and each widget's page, object number and appearance state (`/AS`). Values have the shape a form-filling tool takes, so a value written by `pdf-writer-mcp`'s `fill_form` reads back the same: text as a string, a checkbox as `true` / `false`, a radio button as its `/Opt` export value (or the state name when there is no `/Opt`), and a choice field as an array of strings. Signature and push-button fields carry no value.

This tool does not judge whether a field's value and its widgets' appearance states agree (ISO 32000-2 §12.7.5.2.3); it reports both. When the fields could not be looked for, `totalFields` and `fields` are `null` with the reason in `scope.formFields`. XFA data (`hasXfa: true`) is not read.

## Readable folders (required since 0.35.0)

This server reads **only local PDFs inside the folders you set**. Since 0.35.0 this setting is **required**. The folders are set by purpose, and the same settings are shared by pdf-reader-mcp, pdf-verify-mcp and pdf-writer-mcp:

- **Input folders** (`PDF_INPUT_DIRS` / `inputDirs`): where the PDFs you want to read are. The servers only read them. Several can be set.
- **Output folder** (`PDF_OUTPUT_DIR` / `outputDir`): where pdf-writer-mcp writes its results. This server can read it too, so a PDF that pdf-writer-mcp just made can be read back by name.

`filePath` (and `filePath1` / `filePath2` of `compare_structure`) may be absolute or relative:

- **Absolute:** the real path (symbolic links resolved) must be inside one of the folders above. Otherwise the call is refused with `INVALID_ARGUMENT` (`detail.reason: "OUTSIDE_LOCATIONS"`) before the file is opened (its existence is not checked either). A sibling folder that only shares a name prefix (`/work-other` for `/work`) is outside.
- **Relative** (for example `contracts/2026/report.pdf`): it is looked up in each input folder and in the output folder. One match is read. Several matches are refused with `detail.reason: "AMBIGUOUS_PATH"` and the absolute candidates in `detail.candidates`. No match returns `DOC_NOT_FOUND` (`detail.reason: "NOT_FOUND_IN_LOCATIONS"`). A relative path with `..` is refused.

A refusal's `detail` carries the argument name (`argument`), the path received (`path`), the input folders (`inputDirs`) and the output folder (`outputDir`). The snake_case names of 0.36.x and earlier (`input_dirs`, `output_dir`, `config_path`) are no longer returned since 0.37.0. The target of a symbolic link is never written into the response.

Set the folders in either place:

- `PDF_INPUT_DIRS` (absolute folders separated by `:`, or `;` on Windows) and `PDF_OUTPUT_DIR` (one absolute folder) in the server's `env`.
- `inputDirs` and `outputDir` in the config file `~/.config/pdf-agent-stack/config.json` (`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`; `PDF_AGENT_STACK_CONFIG` points elsewhere). **Use the config file when the server is installed as a plugin** (plugin hosts do not pass environment variables). The file is shared by the three servers, so one entry covers all of them. The environment variable wins when both are set; the file is read on every call.

```json
{ "inputDirs": ["/Users/me/Documents/pdf-in"], "outputDir": "/Users/me/Documents/pdf-out" }
```

- **When neither folder is set:** the server starts, prints a prominent notice on stderr, puts `IMPORTANT — NOT CONFIGURED` at the top of `instructions`, and refuses every call that takes a file path (`detail.reason: "LOCATIONS_NOT_SET"`). `read_url` is not affected.
- **`allowedDirs` of pdf-writer-mcp 0.34.0 is not read.** Move its folders to `inputDirs` and `outputDir`. While it is still set, the server prints a warning on stderr.
- Out of scope: swapping a symbolic link between the check and the read (an attacker who can run processes on the same machine).

Why: tools are called by an LLM, and instructions inside a document it reads can steer the arguments. Up to 0.34.1, any `.pdf` the server process could read was returned to the LLM, and `DOC_NOT_FOUND` told whether a file existed.

## Argument names (camelCase since 0.39.0)

Since 0.39.0 every argument name is camelCase, the same as pdf-writer-mcp: `filePath`, `responseFormat`, `splitColumns`, `compactWhitespace`, `contextChars`, `maxResults`, `maxWidth`, `maxHeight`, `maxOutlineItems`, `outlineStart`, `includeXmp`, `includeBbox`, `objectNumbers`, and `filePath1` / `filePath2` of `compare_structure`. One-word arguments (`pages`, `query`, `format` …) are unchanged. `tools/list` shows only the new names.

| Up to 0.38.0 | Since 0.39.0 |
|---|---|
| `file_path` / `file_path_1` / `file_path_2` | `filePath` / `filePath1` / `filePath2` |
| `response_format` | `responseFormat` |
| `split_columns` / `compact_whitespace` | `splitColumns` / `compactWhitespace` |
| `context_chars` / `max_results` | `contextChars` / `maxResults` |
| `max_width` / `max_height` | `maxWidth` / `maxHeight` |
| `max_outline_items` / `outline_start` | `maxOutlineItems` / `outlineStart` |
| `include_xmp` / `include_bbox` / `object_numbers` | `includeXmp` / `includeBbox` / `objectNumbers` |

**Since 0.41.0 the old names are rejected.** 0.39.0 and 0.40.0 still accepted them.

- A call that uses any old name is refused before the file is opened, also when the new name is given with the same value: `INVALID_ARGUMENT` (`retryable: true`) with `detail.reason: "RENAMED_ARGUMENT"`, `detail.argument` (the new name) and `detail.legacyArgument` (the old name; the first one when there are several). The `error` text lists every old name with its new name.
- `next_actions[0].example` holds the same arguments with the new names, so the call can be repeated as it is.
- The server writes one line to stderr with the tool name and the old names.
- Error details (`detail.argument`), the keys of `next_actions[].example`, `truncation.hint` and the note at the end of a cut Markdown response always use the new names.

## Installation

Requires Node.js 22 or later (0.25.0 and later; earlier versions also ran on Node 20).

### npx (recommended)

```bash
npx @shuji-bonji/pdf-reader-mcp@latest
```

### Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "pdf-reader-mcp": {
      "command": "npx",
      "args": ["-y", "@shuji-bonji/pdf-reader-mcp@latest"],
      "env": { "PDF_INPUT_DIRS": "/absolute/folder", "PDF_OUTPUT_DIR": "/absolute/output-folder" }
    }
  }
}
```

> **Use `@latest`.** The `-y` flag in `npx -y <pkg>` only skips the install
> prompt — it does **not** check for updates. Without `@latest`, npx keeps
> running whichever version it cached the first time, so new releases never
> reach you. If you suspect you are on a stale version, run
> `rm -rf ~/.npm/_npx` and restart your client.

### Claude Code

```bash
claude mcp add pdf-reader-mcp -e PDF_INPUT_DIRS=/absolute/folder -e PDF_OUTPUT_DIR=/absolute/output-folder -- npx -y @shuji-bonji/pdf-reader-mcp@latest
```

### Environment variables

| Variable | What it sets | Default |
|---|---|---|
| `PDF_INPUT_DIRS` | Input folders whose PDFs the tools may read, separated by `:` (`;` on Windows). Shared with pdf-verify-mcp and pdf-writer-mcp. **This or `PDF_OUTPUT_DIR` is required since 0.35.0** (see [Readable folders](#readable-folders-required-since-0350)). Also `inputDirs` in the config file | none |
| `PDF_OUTPUT_DIR` | The folder pdf-writer-mcp writes to; this server reads it too. Also `outputDir` in the config file | none (when neither is set, every call that takes a file path is refused) |
| `PDF_READER_MAX_FILE_SIZE_MB` | Size limit, in MiB (1 MiB = 1,048,576 bytes), of a local PDF file that a tool reads whole. Since 0.29.0 it applies only to reads whose memory grows with the file: the tools that go through every page, `inspect_structure` / `compare_structure`, and rebuilding a damaged cross-reference table. Tools that read only the ranges they need are not limited | `200` (`50` up to 0.26.1) |
| `PDF_READER_MAX_FILE_SIZE_CEILING_MB` | Ceiling, in MiB, of a local PDF file read with `allowLargeFile: true` (0.43.0). A file over `PDF_READER_MAX_FILE_SIZE_MB` and up to this ceiling is read when a call passes `allowLargeFile: true`; the consent applies to that call only and the response says so (a first line in markdown, `largeFile` at the top of JSON). A value below `PDF_READER_MAX_FILE_SIZE_MB` is raised to it. The 2 GiB limit of reading a file whole still applies | `1024` |
| `PDF_READER_MAX_DOWNLOAD_SIZE_MB` | Size limit of a `read_url` download, in MiB. Separate from the limit above: raising the local limit does not raise this one | `50` |
| `PDF_READER_CONCURRENCY` | How many `read_url` downloads run at once | `4` |
| `PDF_READER_PRIVATE_HOSTS` | Hosts on a non-public address that `read_url` may connect to, comma-separated (see [Destinations read_url connects to](#destinations-read_url-connects-to-0330)). Also `privateHosts` in the config file | none: non-public addresses are refused |
| `PDF_READER_RENDER_TIMEOUT_MS` | Time limit, in milliseconds, for rendering one page in `render_page` | `20000` |
| `PDF_READER_STRUCT_CACHE` | `off` stops keeping the structure tree of the last files read (up to 2 files and 500,000 structure elements, about 350 bytes an element), so every call reads it again. A kept tree is used again only while the file's real path, size and modification time are all unchanged; a file rewritten in place with the same size and the same modification time is answered from the kept tree | kept |

A value that is not a positive number (not a number, `0`, negative, empty) is ignored and the default is used. The size limits accept decimals (`53.6`).

```json
{
  "mcpServers": {
    "pdf-reader-mcp": {
      "command": "npx",
      "args": ["-y", "@shuji-bonji/pdf-reader-mcp@latest"],
      "env": { "PDF_INPUT_DIRS": "/absolute/folder", "PDF_READER_MAX_FILE_SIZE_MB": "400" }
    }
  }
}
```

#### What raising the size limit costs (#56)

The limit is this server's own setting; ISO 32000-2 does not limit the size of a PDF file (Annex C). The default is 200 MiB since 0.27.0 (50 MiB until 0.26.1). It was chosen from a measurement with an 800 MiB file of filler data on 0.25.0: a tool that reads the whole file used about 1.2 to 2.2 times the file size. It has not been measured on a real document of about 200 MiB. Tools that go through every page (`search_text`, `summarize`) depend more on the number of pages and their content than on the size of the file, as the table below shows. Since 0.25.0, `get_page_count`, `render_page`, and `read_images` / `inspect_annotations` given `pages` read only the byte ranges they need. Since 0.28.0, so do the tools that read the PDF's object structure (`inspect_catalog`, `inspect_tags`, `inspect_fonts`, `inspect_signatures`, `locate_objects`, and the structural part of every other tool): an intact file is read from its end, and only the cross-reference sections and the objects a tool asks for are read. The tools that go through every page (`read_text`, `search_text`, `extract_structured_text`, `read_images` and `inspect_annotations` without `pages`, and `extract_tables` and `summarize`) still read the whole file, and so does `inspect_structure`, which counts every object. Since 0.29.0 the size limit applies only to those whole-file reads (and to rebuilding a damaged cross-reference table, which reads the whole file, ISO 32000-2 Annex C.4); on 0.28.0, with files of 1 GiB and 2.5 GiB of filler data, the tools that read only the ranges they need peaked at about 150 MiB at both sizes, a whole-file read at about 1.1 times the file, and `inspect_structure` at about 2.1 times. A file that changes while a tool is reading it is refused with `INVALID_ARGUMENT` and `detail.reason: "FILE_CHANGED"` rather than read half before and half after the change. The table below was measured with 0.24.0, before that change, on 2026-12-05 with two specifications of about 3,600 pages each, in a Linux arm64 VM with 4 cores and 3.9 GiB of memory, Node 22.23.5, one call per fresh server process, one run each:

| Tool | 44.7 MiB, 3,547 pages, tagged | 53.5 MiB, 3,700 pages, untagged (limit raised to 54) |
|---|---|---|
| `get_page_count` | 0.2 s, 193 MiB | 0.1 s, 217 MiB |
| `get_metadata` | 0.6 s, 418 MiB | 0.3 s, 301 MiB |
| `read_text`, 5 pages | 1.5 s, 502 MiB | 0.4 s, 373 MiB |
| `render_page`, 1 page | 0.3 s, 333 MiB | 0.3 s, 377 MiB |
| `inspect_structure` | 1.3 s, 566 MiB | 0.5 s, 371 MiB |
| `search_text`, whole document | 12.6 s, 786 MiB | 6.1 s, 423 MiB |
| `summarize` | 10.0 s, 1,245 MiB | 8.3 s, 891 MiB |

Each cell is the time of the call and the peak memory of the server process (RSS). Tools that read a few pages take 1.5 s or less and under 600 MiB at both sizes; `search_text` and `summarize` look at every page and take 6 to 13 s. The tagged document costs more than the untagged one although it is smaller: time and memory follow what a tool has to read (every page, the structure tree), not the size of the file. Until 0.23.0 `summarize` used 3.0 GiB on the first document and was killed by the operating system at 3.7 GiB on the second (#58). Since 0.31.0, `extract_structured_text` given `pages` reads the text of only the pages its returned elements are on: on the tagged document, `pages: "1"` went from 20.0 s and 800 MiB to 6.5 s and 533 MiB (Linux x64, 8 GB, Node 22.23.5, one run each), with the same result. Walking the structure tree is still done for the whole document (about 2.4 s there). `inspect_catalog` returns the bookmarks with each item's page; since 0.31.0 that includes bookmarks that point at named destinations, which is how both documents write theirs (329 and 333 items, every one resolved).

### Long responses

A response is at most 25,000 characters. A longer Markdown response is cut at that length, with a note at the end naming what the tool can do about it (pass `pages`, a smaller `maxOutlineItems`, fewer `objectNumbers`, or that the tool has no argument that narrows its output). Since 0.31.0 a JSON response (`responseFormat: "json"`) is never cut mid-value: the longest list is cut at an element boundary, and a `truncation` object at the top says which list (`path`), how many items were returned of how many (`returned`, `total`), and what to do next (`hint`). Tools that return content per page also list the pages read but not returned in `truncation.omittedPages` and `scope.notReturnedPages`, in the form `pages` takes. Since 0.32.0 an object keyed by page number (`inspect_annotations`' `byPage`) is cut at a key boundary like a list, a response that still does not fit keeps its short fields and names the fields it dropped in `truncation.droppedKeys`, and `inspect_catalog`'s `hint` names the `outlineStart` that continues the bookmark list. Since 0.49.0 `omittedPages` lists every page that has an item not returned, including a page some of whose items are returned (those pages are also in `truncation.partlyReturnedPages`, and calling again returns their items a second time), so following `omittedPages` reaches every remaining table or element; when the pages read are the same as `omittedPages`, the `hint` names a narrower call instead of the same one. `extract_structured_text` cuts `elements` first and returns `extractability` only for the pages of the returned elements; when all elements fit and only `extractability` is cut, the `hint` says so and `scope.notReturnedPages` is not written. A response without `truncation` was not cut. The same rules hold across tools (#85): `extract_structured_text` without `roles` also lists the pages it did not return (a container element such as `Document` is not counted as returning its descendants' pages), `inspect_annotations` and `inspect_tags` have a `scope` (`scope.annotations` with `scope.pagesRead`, and `scope.structureTree`), and `inspect_catalog` sets `outlines.truncated` to `true` and gives `outlines.nextOutlineStart` whenever bookmark items were left out, by `maxOutlineItems` or by the length limit.

### From Source

```bash
git clone https://github.com/shuji-bonji/pdf-reader-mcp.git
cd pdf-reader-mcp
npm install
npm run build
```

## Usage Examples

### Get Page Count

```
get_page_count({ filePath: "/path/to/document.pdf" })
→ 42

get_page_count({ filePath: "/path/to/document.pdf", responseFormat: "json" })
→ { "pageCount": 42,
    "scope": { "declaredCount": 42, "pagesReached": 42, "pageTree": { "status": "read" } } }
```

`declaredCount` is the `/Count` the page tree declares (ISO 32000-2 §7.7.3.2) and `pagesReached`
is how many pages walking the tree actually reached. They differ only when the writer got
`/Count` wrong; both are reported and neither is judged.

### Metadata from both sources

`get_metadata` reads the eight document-level fields (title, author, subject, keywords, creator,
producer, creation and modification dates) from the document information dictionary (§14.3.3)
**and** the XMP metadata stream (§14.3.2). When both hold a value, PDF 2.0 and later use XMP
(§14.3.3 deprecates the dictionary for this in PDF 2.0) and earlier versions use the dictionary.
The two dates are the exception: they use the dictionary in every version, because §14.3.3 does
not deprecate `CreationDate` and `ModDate`, and §14.5 compares `PieceInfo`'s `LastModified` with
the dictionary's `ModDate`.
`metadataSources` names the source of each field, and `metadataConflicts` lists the fields whose
two values differ (dates compared as instants). Values are returned as written — a dictionary
date looks like `D:20260915100000+09'00'`, an XMP date like `2026-09-15T10:00:00+09:00`.

### Search Text

```
search_text({
  filePath: "/path/to/spec.pdf",
  query: "digital signature",
  pages: "1-20",
  maxResults: 10
})
→ Found 5 matches (page 3, 7, 12, 15, 18)
```

### Summarize

```
summarize({ filePath: "/path/to/document.pdf" })
→ | Pages | 42 |
  | PDF Version | 2.0 |
  | Tagged | Yes |
  | Signatures | No |
  | Images | 15 |
```

### Compare Structure

```
compare_structure({
  filePath1: "/path/to/v1.pdf",
  filePath2: "/path/to/v2.pdf"
})
→ | Page Count  | 10 | 12 | ❌ |
  | PDF Version | 1.7 | 2.0 | ❌ |
  | Tagged      | true | true | ✅ |
```

### Extract Structured Text (Tagged PDF, logical order)

```
extract_structured_text({ filePath: "/path/to/report.pdf", pages: "1-2" })
→ # Structured Text
  - **Tagged**: Yes / **Language**: en-US / **Elements**: 7

  ## Logical Content Order

  - **Document** (pages 1–2)
    - **H1** (page 1) — Quarterly Report
    - **P** (pages 1–2) — This paragraph begins on page one and continues on page two.
    - **Table** (page 1)
      | Item | Amount |
      |---|---|
      | Sales | 100 |
    - **Figure** (page 2) — *alt:* A bar chart of sales
```

This answers "what is the text of the H1?" — which `read_text` (flat,
coordinate order) cannot. Order is a depth-first traversal of the structure
tree (ISO 32000-2 §14.8.2.5). `/ActualText` replaces the glyphs (§14.9.4),
`/Alt` stays out of the body text (§14.9.3), list labels are reported
separately, a list nested in an item comes back as its own `L` / `LI`
elements after the item (not folded into the item's text, pages or boxes —
the nested `L`'s own boxes cover the nested items), and an element
spanning a page break stays ONE element. Use
`roles: ["H1", "H2"]` to pull an outline. Untagged PDFs return
`isTagged: false` with a reason — nothing is guessed from coordinates.

#### `includeBbox`: where the element is drawn

```
extract_structured_text({ filePath: "/doc.pdf", roles: ["P"], includeBbox: true })
→ - **P** (page 1) — Measured paragraph
    - *bbox* p1 `(50.0, 297.5, 161.4, 308.6)` — text-extent
  - **Figure** (page 1)
    - *bbox* p1 `(50.0, 150.0, 110.0, 190.0)` — layout-attribute-bbox
```

Rectangles are in PDF default user space (origin bottom-left, pt, normalised) —
exactly what [pdf-writer-mcp](https://github.com/shuji-bonji/pdf-writer-mcp)
`add_annotation` takes, so "annotate this paragraph" needs no coordinate
conversion in between. `/Rotate` and a shifted `/CropBox` do not move them.

`basis` says how strong the claim is, and the two are different in kind:

| `basis` | What it is |
| --- | --- |
| `layout-attribute-bbox` | The `/BBox` the file **declares** (ISO 32000-2 Table 379), read through `/A` or `/C` + `/ClassMap`. A statement by the producer, reported as-is — and the only source for content that has no text |
| `text-extent` | **Measured** from the element's text: baseline origin plus the font's ascent/descent. The line box, not the glyph outlines. Images and vector art contribute nothing |

An element spanning pages gets ONE RECTANGLE PER PAGE — merging them would put
content on a page it is not on. An element with no rectangle says why in
`boxNote` rather than returning a zero-sized one.

With `pages` as well, rectangles cover the pages of the range only, measured from
the content on those pages (since 0.32.0). An element that reaches past the range —
a `Document` or `Sect` spanning the whole document, a paragraph continuing on the
next page — lists the pages it was not measured on in `boxesOmittedPages`, in the
form `pages` takes. On S1000D Issue 4.2 (3,547 tagged pages), `pages: "1500-1502"`
with `includeBbox` went from 35.4 s and 1,372 MiB to 6.2 s and 562 MiB (Linux x64,
8 GB, Node 22.23.5, one run each); the elements and the rectangles on those pages
are the same.

**A declaration is reported as-is, and cross-checked.** Files state nonsense:
the cover `Figure` of *both* Well-Tagged PDF 1.0 and the Tagged PDF Best Practice
Guide declares `/BBox [-32768 -32768 32767 32767]` — int16 sentinels where a
rectangle should be — and PDF32000_2008 has 131 of its 545 declarations reaching
past the page edge. Since this output is meant to go straight into
`add_annotation`, a declaration is checked against the page box (§7.7.3.3) and
against the element's own text; either contradiction is reported in `boxNote`,
with the rectangle still returned unaltered.

Measured against independent ground truth: on *Well-Tagged PDF (WTPDF) 1.0*, the
166 `Link` structure elements were compared with the 173 `Link` **annotation**
`/Rect` values the producer placed for the same links — median IoU **0.972**,
none disjoint.

### Extract Tables (Tagged PDF)

```
extract_tables({ filePath: "/path/to/kaisei-tsutatsu.pdf", pages: "1" })
→ # Extracted Tables
  - **Tagged**: Yes / **Pages Scanned**: 1 / **Tables Found**: 1

  ## Table 1 — Page 1

  | 改正後 | 改正前 |
  | --- | --- |
  | …第２条第 16 項《定義》… | …第２条第 15 項《定義》… |
```

A table that continues across a page break is reported as ONE table —
`pages` is an array (e.g. `## Table 3 — Pages 5–7`), and a table touching
the requested `pages` range is returned whole. Cell text honours
`/ActualText` replacements (as do `read_text` and `search_text` since #18).
Untagged PDFs return an empty result with a
`note` recommending the column-aware fallback below.

### Read Untagged Multi-Column PDF

```
read_text({ filePath: "/path/to/older-shinkyu.pdf", splitColumns: 2 })
→ // Plain Y-sort would interleave columns:
//   "改正後セル1   改正前セル1\n 改正後セル2   改正前セル2..."
//
// With splitColumns: 2 the left column is emitted first, then the right:
//   "改正後セル1\n改正後セル2\n…\n\n改正前セル1\n改正前セル2\n…"
```

Use `splitColumns: 2 | 3` for **untagged** multi-column PDFs. For Tagged
PDFs with proper `<Table>` markup, `extract_tables` (above) is preferred.

### Compact Whitespace (Japanese Forms)

```
read_text({ filePath: "/path/to/form.pdf", compactWhitespace: true })
→ // Original PDF uses U+3000 fullwidth space as visual indentation:
//   " (   )   自   年   月   日   法   有 （   年   月   日）   有   有"
//
// With compactWhitespace: true:
//   "( ) 自 年 月 日 法 有 （ 年 月 日） 有 有"
//
// Empirically reduces character count by ~40% on form PDFs.
```

`compactWhitespace` is orthogonal to `splitColumns` — both can be combined.

## Tech Stack

- **TypeScript** + MCP TypeScript SDK
- **pdfjs-dist** (Mozilla) — text/image extraction, tag tree, annotations
- **normativepdf** + **@normativepdf/recover** — COS object access, read from
  files whose cross-reference table does not follow ISO 32000-2 §7.5
- **Vitest** — unit + E2E testing (483 tests)
- **Biome** — linting + formatting
- **Zod** — input validation

## Testing

```bash
npm test              # Run all tests (unit + E2E: 483 tests)
npm run test:e2e      # E2E tests only (283 tests)
npm run test:watch    # Watch mode
```

## Architecture

```
pdf-reader-mcp/
├── src/
│   ├── index.ts              # MCP Server entry point
│   ├── constants.ts          # Shared constants
│   ├── types.ts              # Type definitions
│   ├── tools/
│   │   ├── tier1/            # Basic tools (7)
│   │   ├── tier2/            # Structure inspection (6)
│   │   ├── tier3/            # Validation & analysis (3)
│   │   └── index.ts          # Tool registration
│   ├── services/
│   │   ├── pdfjs-service.ts        # pdfjs-dist wrapper (parallel page processing)
│   │   ├── recover-service.ts      # @normativepdf/recover — opening a document,
│   │   │                           #   and how far it could be read (DocumentScope)
│   │   ├── structure-service.ts    # Catalog, page tree, object statistics
│   │   ├── font-service.ts         # Fonts named in each page's /Resources
│   │   ├── signature-service.ts    # Signature fields of the AcroForm (structure only)
│   │   ├── content-stream-service.ts  # Marked-content operators, text-showing tally
│   │   ├── struct-tree-service.ts  # Logical structure (tags, structured text)
│   │   ├── validation-service.ts   # Validation & comparison logic
│   │   └── url-fetcher.ts          # URL fetching
│   ├── schemas/              # Zod validation schemas
│   └── utils/
│       ├── pdf-helpers.ts    # PDF utilities (page range parsing, file I/O)
│       ├── batch-processor.ts # Batch processing for large PDFs
│       ├── formatter.ts      # Output formatting
│       └── error-handler.ts  # Error handling
└── tests/
    ├── tier1/                # Unit tests
    └── e2e/                  # E2E tests (16 suites, 283 tests)
```

## Error Contract (houki-hub family)

Since **v0.6.0**, this MCP returns structured errors that follow the **houki-hub family error contract**, sharing a unified `code` vocabulary across the family. Combined with `houki-egov-mcp` / `houki-nta-mcp`, an LLM or Skill layer can interpret errors with consistent logic.

- [`docs/ERROR-CODES.md`](https://github.com/shuji-bonji/houki-research-skill/blob/main/docs/ERROR-CODES.md) — error code vocabulary (houki-research-skill)
- [`docs/ERROR-HANDLING.md`](https://github.com/shuji-bonji/houki-research-skill/blob/main/docs/ERROR-HANDLING.md) — handling policy / next_actions templates

Implementation is **independent** — no dependency on `houki-abbreviations` or other family packages. The reference implementation is [`houki-egov-mcp/src/errors.ts`](https://github.com/shuji-bonji/houki-egov-mcp/blob/main/src/errors.ts); pdf-reader-mcp's local definition is in [`src/errors.ts`](./src/errors.ts).

On error, every tool returns `isError: true` and the JSON-stringified `LawServiceError` in `content[0].text`:

```json
{
  "error": "The file does not appear to be a valid PDF.",
  "code": "INVALID_PDF",
  "retryable": false,
  "hint": "The file breaks a structural rule of ISO 32000 (for example, it does not begin with %PDF- (§7.5.2), or it does not end with startxref and %%EOF (§7.5.5)), so it cannot be read as written. This is a finding about the file, not a failure of this server.",
  "next_actions": [
    {
      "action": "inspect_structure",
      "reason": "Look at the catalog and the page tree to see where the file stops following the specification."
    }
  ],
  "detail": { "cause": "The PDF file is empty, i.e. its size is zero bytes." }
}
```

Every error carries `error` (an English sentence), `code` and `retryable`; `hint`, `next_actions` and `detail` are optional, and nothing else appears at the top level (PDF family contract, pdf-agent-stack `docs/specs/06` §2.3, since v0.19.0). `retryable` is fixed per code: it says whether changing the arguments, flags or environment could make the same reading of the same document succeed. The values of `next_actions[].action` are stable — a Skill may branch on them.

### Codes used by pdf-reader-mcp

| code | When | `retryable` |
|---|---|---|
| `INVALID_ARGUMENT` | A path, URL or page range the caller passed is wrong (including a URL on a port the Fetch Standard blocks, such as 9), or the input file changed while it was being read (`detail.reason: "FILE_CHANGED"`, since 0.28.0) | `true` |
| `DOC_NOT_FOUND` | No file at the path (ENOENT) | `false` |
| `INVALID_PDF` | The file breaks a structural rule of ISO 32000 — empty, not a PDF, or cut short. A finding about the file, not a failure of this server | `false` |
| `ENCRYPTED_PDF` | The file encryption key cannot be derived from the empty user password. This server takes no password; pass a decrypted copy | `false` |
| `UNSUPPORTED_PDF_FEATURE` | A PDF feature this server does not handle | `false` |
| `FILE_TOO_LARGE` | Over the size limit: 200 MiB for a local file that a tool reads whole and 50 MiB for `read_url` unless `PDF_READER_MAX_FILE_SIZE_MB` (local files) or `PDF_READER_MAX_DOWNLOAD_SIZE_MB` (`read_url`) says otherwise. `detail` carries `sizeBytes`, `limitBytes` and `envVar`; For a local file `detail` also carries `ceilingBytes`, and `next_actions` is, in order, the same tool with `pages` (when `read_text`, `search_text`, `read_images`, `inspect_annotations` or `extract_structured_text` was called without `pages`), `allow_large_file` (call again with `allowLargeFile: true`, since 0.43.0) and `raise_size_limit` with a value that is enough for this file. A file over the ceiling (`PDF_READER_MAX_FILE_SIZE_CEILING_MB`) with `allowLargeFile: true` gets `detail.reason: "OVER_CEILING"`, `ceilingBytes` and `ceilingEnvVar`, and `next_actions` `raise_size_ceiling`, after the `pages` call where one applies. A file over 2 GiB cannot be read whole whatever the limit (a limit of the runtime): `detail` has no `envVar` and `next_actions` has no `raise_size_limit`, only a call with `pages` | `true` |
| `SOURCE_API_ERROR` | `read_url`: the HTTP response was not a success (4xx/5xx), or the TLS connection failed (certificate expired, name mismatch, missing intermediate, untrusted or self-signed CA, no TLS version or cipher in common, or a wrong clock on this machine) | `false` |
| `SOURCE_TIMEOUT` | `read_url`: the request timed out | `true` |
| `SOURCE_UNAVAILABLE` | `read_url`: the host refused or closed the connection, or its name could not be resolved | `true` |
| `RENDERER_NOT_AVAILABLE` | `render_page`: the optional `@hyzyla/pdfium` is not installed. Install it and call again; no restart is needed | `true` |
| `RENDERER_LIMIT_EXCEEDED` | `render_page`: the file is 4 GiB or larger, which the renderer cannot address (its file offsets are 32-bit). Raising the size limit does not help; the other tools are not affected. `detail` carries `sizeBytes` and `limitBytes` | `false` |
| `INTERNAL_ERROR` | A failure inside this server | `false` |

### Migration note (v0.5.x → v0.6.0)

旧 v0.5.x までは `content[0].text` に `Error: ...\n\nSuggestion: ...` という人間可読文字列を入れていました。v0.6.0 では同じ場所に **JSON 文字列** が入ります。LLM 側でテキスト解釈に依存していた場合は、`JSON.parse(content[0].text)` での解釈に切り替えてください。`isError: true` フラグで構造化エラーかどうかを判定できます。

## Pairing with pdf-spec-mcp

[pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) provides PDF specification knowledge (ISO 32000-2, etc.). With both servers enabled, an LLM can perform specification-aware workflows:

1. `summarize` — get a PDF overview
2. `inspect_tags` — examine the tag structure
3. pdf-spec-mcp `get_requirements` — fetch PDF/UA requirements
4. pdf-verify-mcp `validate_conformance` — check conformance (`flavour: "pdfua-1"`)
5. `compare_structure` — diff before/after fixes

## License

MIT
