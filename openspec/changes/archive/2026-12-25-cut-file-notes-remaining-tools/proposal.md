---
approved: 2026-12-26
pr: 154
implementation: required
targets: [common-errors, inspect-struct-parents]
---

# Proposal

## Why

pdf-reader-mcp#148 の残りです。切れたファイルを読んだことを応答に書く項目は 2 つあり、どちらも一部のツールだけが返します。

- `scope.crossReference`（相互参照表を作り直して読んだ。SPEC-READER-COMMON-ERRORS-018、0.50.0）: 7 ツール。
- `scope.afterEof`（最後の `%%EOF` の後ろにバイトがある。SPEC-READER-COMMON-ERRORS-020・021、0.51.0・0.52.0）: 8 ツールと `compare_structure`。

同じファイルを渡しても、ツールによって、切れたことが応答に出たり出なかったりします。

### 測定（main 099bde4、0.52.0、2026-12-26 JST）

検体は 3 つです。どれも pdf-writer-mcp で作った 4 ページのタグ付き PDF（78,334 バイト）から作りました。

- 「表だけ壊れた」: 相互参照表の先頭の `xref` を `xxxx` に書き換えたファイル。recover の `scope.reconstructed` は `true` で、オブジェクトは全部そろっています。
- 「30% で切った」: 先頭の 23,500 バイト。`startxref` がありません。
- 「増分の途中」: 署名を足した増分の途中で切ったファイル（pdf-reader-mcp#151 の検体 3）。

ファイルを受け取る 19 ツールのうち、結果を返したのに項目を書かなかったものは次のとおりです。

| ツール | 「表だけ壊れた」で `scope.crossReference` | 「増分の途中」で `scope.afterEof` |
| --- | --- | --- |
| `get_page_count`（JSON） | 無い | 無い |
| `get_metadata` | 無い | 無い |
| `read_images` | 無い | 無い |
| `render_page` | 無い | 無い |
| `inspect_annotations` | 無い | 無い |
| `inspect_tags` | 無い | 無い |
| `inspect_struct_parents` | 無い | 無い |
| `inspect_form` | 無い | 無い |
| `extract_tables` | 無い | 無い |
| `extract_structured_text` | 無い | 無い |
| `inspect_signatures` | 無い | ある（020） |
| `compare_structure` | 無い | ある（021） |

018 の 7 ツールは、どちらの項目も返しました。「30% で切った」では、上の表のうち `inspect_tags`・`inspect_struct_parents`・`inspect_form`・`inspect_signatures`・`extract_tables`・`extract_structured_text` が結果を返し、`scope.crossReference` を書きませんでした。残りは `INVALID_PDF` で断りました。

### 事実と違う答えが 2 つ

「30% で切った」のカタログは `/StructTreeRoot 12 0 R` を持ち、12 番のオブジェクトは切れた位置より後ろにあります。

- `inspect_struct_parents` は `structTreeRoot: false`、`scope.structParents: { status: "read" }`、`note` は "The catalog has no /StructTreeRoot, so there is no structural parent tree to read." を返します。カタログに `/StructTreeRoot` はあります。同じファイルに `inspect_tags` は `scope.structureTree.status: "failed"` を返すので、2 つのツールの答えが食い違います。SPEC-READER-INSPECT-STRUCT-PARENTS-007 が挙げる参照（親ツリーの `/Kids` など）に、構造木の根そのものが入っていないためです。
- `summarize` は `scope.xmpDeclarations` に `{ status: "failed", code: "INTERNAL_ERROR", reason: "/Metadata could not be read: /Metadata is null, not a stream (ISO 32000-2 §14.3.2)" }` を返します（#148 に記載の点）。`/Metadata` は参照で、参照先がファイルにありません。null と書かれているのではなく、サーバーの不具合でもありません。同じファイルに `inspect_catalog` は `metadata` を `unreadable`・`missingObjects` つきで返します（SPEC-READER-INSPECT-CATALOG-005）。

## What Changes

- **SPEC-READER-COMMON-ERRORS-022**（ADDED）: 018 の 7 ツール以外で、ファイルを 1 つ受け取る 11 ツール（`get_page_count`・`get_metadata`・`read_images`・`render_page`・`inspect_annotations`・`inspect_tags`・`inspect_struct_parents`・`inspect_form`・`inspect_signatures`・`extract_tables`・`extract_structured_text`）も、相互参照表を作り直して読んだファイルの結果を返すときは、018 と同じ `scope.crossReference` と Markdown の 1 行を書く。
- **SPEC-READER-COMMON-ERRORS-023**（ADDED）: 020 の 8 ツール以外で、ファイルを 1 つ受け取る 10 ツール（上の 11 から `inspect_signatures` を除いたもの）も、020 と同じ `scope.afterEof` と Markdown の 1 行を書く。
- **SPEC-READER-COMMON-ERRORS-024**（ADDED）: `compare_structure` は、相互参照表を作り直して読んだファイルの分に `scope.file1.crossReference`・`scope.file2.crossReference` を書く（021 と同じ置き場）。
- **SPEC-READER-COMMON-ERRORS-025**（ADDED）: `summarize` は、相互参照表を作り直して読んだファイルで `/Metadata` の参照先がファイルに無いとき、`scope.xmpDeclarations` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }` にする。`INTERNAL_ERROR` と「null と書かれている」という理由を返さない。
- **SPEC-READER-INSPECT-STRUCT-PARENTS-009**（ADDED）: 相互参照表を作り直して読んだファイルで、カタログの `/StructTreeRoot` の参照先がファイルに無いとき、`inspect_struct_parents` は `structTreeRoot` を `null`、数を `null` にし、`scope.structParents` を `failed`・`missingObjects` つきにする。「`/StructTreeRoot` が無い」と書かない。

形の決まりは次のとおりです。

- JSON を返さないツール（`read_images`・`render_page`）は、本文の文字の部分に 1 行を書きます。`render_page` は `## Scope of this reading` の節の中に書きます。
- `get_page_count` は JSON のときだけ書きます。既定の応答と Markdown は、今までどおり数値だけです（SPEC-READER-GET-PAGE-COUNT-001）。
- `scope` を持たなかった応答（`get_metadata`・`extract_tables`）は、当たるときだけ `scope` が増えます。

### 変わらない振る舞い

- 相互参照表を書かれたとおりに読め、最後の `%%EOF` の後ろが空白だけのファイルの応答は、19 ツールとも 1 バイトも変わりません。
- 返す数と内容。2 つの項目は、読んだ範囲についての記載で、値を変えません（事実と違う答えの 2 点を除く）。
- 断る条件。カタログを読めないファイル、pdfjs が読めないファイルは、今までどおり `INVALID_PDF` です。
- 018〜021 の対象のツールの応答。

### 対象外

- 切れたファイルを `INVALID_PDF` で断っているツール（`get_page_count`・`get_metadata`・`inspect_annotations`・`read_images`・`render_page`・`compare_structure`、90% で切ったときの `extract_tables`）を、結果を返すように変えること。読み方（pdfjs か recover か）を変える変更になるので、別に測ってから提案します。
- `inspect_form`・`inspect_signatures` が「30% で切った」に返す "No AcroForm found"。このカタログには `/AcroForm` がありません。022 の `scope.crossReference` が付くことで、作り直した表で読んだ答えであることが分かるようになります。

## 人が判断すること

1. **1 本にまとめるか。** 案は 1 本（記載を広げる 3 つと、事実と違う答えの 2 つ）。分けるなら、022〜024 と、025・STRUCT-PARENTS-009 の 2 本にできます。
2. **`get_page_count` の既定の応答。** 案は数値だけのまま（001 を変えない）。数値の後ろに行を足す案は、数値だけを読む利用者の動きを変えます。切れたことは JSON、またはほかのツールで分かります。
3. **`read_images`・`render_page` に書くか。** 案は書く（文字の部分に 1 行）。画像だけを見る利用者には届きませんが、書かない理由もありません。
4. **`compare_structure` の `scope.crossReference` の置き場。** 案は 021 と同じ `scope.file1`・`scope.file2` の下。
5. **版。** 応答に項目が増えるので minor（0.53.0）の案です。

## Impact

- `openspec/specs/common-errors/spec.md` に要求が 4 つ、`openspec/specs/inspect-struct-parents/spec.md` に 1 つ増える。
- `src/tools/tier1/`・`src/tools/tier2/` の 11 ツール、`src/services/validation-service.ts`、`src/services/struct-parents-service.ts`、`src/services/xmp-service.ts`、`src/utils/formatter.ts`、`src/types.ts`、ツールの説明文。
- 受入テストを `tests/e2e/` に足す。README（英語・日本語）、`CHANGELOG.md` の `[Unreleased]`。
- pdf-trust-skill: 「2 つのファイルを比べる」に `scope.file1`・`scope.file2` の読み方を足します。`afterEof` の分は公開済みの 0.52.0 で書けるので、先に PR を出します。`crossReference` の分は、この変更の公開後に足します。
