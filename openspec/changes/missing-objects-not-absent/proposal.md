---
approved: 2026-12-20
pr: 126
implementation: required
targets: [inspect-signatures, inspect-structure, inspect-fonts]
---

# Proposal

## Why

pdf-agent-stack#79 の reader の分です。途中で切れた PDF に対して、いくつかのツールが、読めなかったことを数の項目に表さず `0`・`[]` を返します。`scope` や `note` を読まないホストには、「署名フィールドが無い」「ページが無い」「フォントが無い」という答えに見えます。

方針は本人が決めています（2026-12-19）。文書のカタログまで辿れないときは断る（`INVALID_PDF`）、辿れたときは読めた範囲を返し、欠けていて確かめられなかった項目は `null` にして理由を書く、です。

### 今の公開版での測定（pdf-reader-mcp 0.43.0、2026-12-20 JST）

検体は 2 つです。署名付きの検体（オブジェクトの順はカタログ・ページの木・ページ・署名フィールド・署名辞書…、37,368 バイト）と、`tests/fixtures/tagged.pdf`（カタログが末尾にある、1,594 バイト）。それぞれを先頭 200 バイト・50%・90% で切りました。どれも `startxref` がありません。

| 検体 | 結果 |
| --- | --- |
| tagged の 50%・90% | 17 ツールすべてが `INVALID_PDF`（`detail.cause` に `no startxref keyword found (§7.5.5) (at byte 797)` のような位置）。方針の 1 はすでに満たしている |
| 署名付きの 200 バイト | カタログとページの木の辞書までは読める。ページの辞書は途中で切れ、署名フィールド（4 番）は無い |
| 署名付きの 50%・90% | 署名フィールドと署名辞書まで読める |

署名付きの 200 バイトでの応答:

| ツール | 応答 | 正しいか |
| --- | --- | --- |
| `inspect_signatures` | `totalFields: 0`・`fields: []`。カタログの `/AcroForm /Fields [4 0 R]` の 4 番がファイルに無いことは書かない | **直す** |
| `inspect_structure` | `pageTree.totalPages: 0`（`note` は「The page tree could not be resolved by either reader.」） | **直す**（`/Pages` の `/Count` は 1） |
| `inspect_fonts` | `fonts: []`・`totalFontCount: 0`・`pagesScanned: 0`（`note` に「The page tree could not be walked」） | **直す** |
| `inspect_tags`・`extract_tables`・`extract_structured_text` | `isTagged: false` | 正しい。読めたカタログに `/MarkInfo`・`/StructTreeRoot` が無い |
| `inspect_catalog` | 各項目 `absent` | 正しい。読めたカタログに無い |
| `inspect_struct_parents` | 数の項目はすでに `null`、`note` に「no /StructTreeRoot」 | 正しい |
| pdfjs を使う 9 ツール（`get_page_count`・`read_text` など） | `INVALID_PDF` | 断っているので変えない |

## What Changes

- inspect-signatures（ADDED 004・005）: ファイルに読める相互参照表が無く（§7.5.4・§7.5.5）、`/AcroForm` の `/Fields` か、そこから辿る `/Kids` が指すオブジェクトがファイルに無いときは、`totalFields`・`signedCount`・`unsignedCount`・`fields` を `null` にし、`scope.signatureFields` に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }` を書く。`note` に「署名の無い文書という意味ではない」と書く。探しきれたときは `scope.signatureFields.status` を `read` にする（005）。
- inspect-structure（ADDED 010）: ページの木を辿れなかったときは、`pageTree.totalPages` を `0` ではなく `null` にする。
- inspect-fonts（新しい capability、001）: ページの木を辿れなかったときは、`fonts`・`totalFontCount`・`embeddedCount`・`subsetCount`・`pagesScanned` を `null` にする。

変えないもの: 断る条件（カタログまで辿れないときの `INVALID_PDF` と `detail.cause`）、読めたカタログに項目が無いときの `false`・`absent`、pdfjs を使う 9 ツール、writer（3 つとも `INVALID_PDF` で断っている）。

版の案: 0.44.0（minor。項目が `null` になりうる）。

## 人が判断すること

1. **署名フィールドの `null` の条件。** ISO 32000-2 §7.3.10 は、定義されていないオブジェクトを指す参照を null オブジェクトとして扱うよう求めています（この文は手元の pdf-spec-mcp で確かめていません。クラウドから条文を引けないため、実装 PR の前に確かめます）。正しく書かれたファイルで、`/Fields` の参照先が無いことは「フィールドが無い」と同じです。このため、`null` にするのは「読める相互参照表が無い（作り直して読んだ）」ときに限る案です。
2. **同じファイルで、断るツールと返すツールが混ざること。** 署名付きの 200 バイトでは、pdfjs を使う 9 ツールは断り、pdf-lib で読む 8 ツールは読めた範囲を返します。#79 の受け入れ条件は「断るか、読めなかった範囲を書いて返すかのどちらかにそろう」です。どのツールも「無い」とは答えなくなるので、ツールごとに 2 つのどちらかであればよい、と読む案です（pdfjs の 9 ツールに読めた範囲を返させるのは、この変更に含めません）。
3. **ページの木の 2 項目は、相互参照表の有無に関係なく `null` にする。** 辿れなかったことは `note` にすでに書いていて、`0` は「0 ページの文書」と区別できないためです。
