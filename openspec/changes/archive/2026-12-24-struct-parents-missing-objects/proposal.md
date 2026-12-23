---
approved: 2026-12-24
pr: 139
implementation: required
targets: [inspect-struct-parents]
---

# Proposal

## Why

pdf-reader-mcp#138 です。`inspect_struct_parents` は、途中で切れたファイルを渡されると、相互参照表を作り直して読みます（SPEC-READER-COMMON-ERRORS-017）。そのとき、ページから辿る注釈などがファイルに無くても、数の項目を `0` のまま返し、欠けたことを `scope` にも `note` にも書きません。

### 0.46.1 での測定（2026-12-24 JST）

検体は、pdf-writer-mcp の `create_text_pdf`（`tagged: true`）に `add_annotation` で Square 注釈を 1 つ足した 4,547 バイトのタグ付き PDF です。オブジェクトの順は、カタログ・ページの木・ページ（4 番、`/Annots [15 0 R]`）・構造木の根・…・注釈（15 番、`/StructParent 1`）です。これを先頭から 30%〜95% で切りました。どれも `startxref` がありません。

| 検体 | `parentTree.entries` | `holders.annotations.withStructParent` | 応答に欠けたことが出るか |
| --- | --- | --- | --- |
| 元のファイル | 2 | 1 | — |
| 30%〜80% で切ったもの | 2 | **0** | 出ない |
| 90%・95% で切ったもの | 2 | 1 | — |

30%〜80% で切ったものでは、ページの `/Annots` が指す 15 番がファイルにありません。それでも「`StructParent` を持つ注釈は 0 個」と答えるので、利用者には「注釈が親ツリーにつながっていない文書」と区別できません。

`inspect_form`（SPEC-READER-INSPECT-FORM-005）と `inspect_signatures`（SPEC-READER-INSPECT-SIGNATURES-004）は、同じ形のファイルで、数の項目を `null` にし、`scope` の項目に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }` を書きます。`inspect_struct_parents` だけが、この形に揃っていません。

## What Changes

- inspect-struct-parents（ADDED 007）: 相互参照表を作り直して読み、数えるときに辿る参照（親ツリーの `/Kids`、ページの木の `/Kids`、ページの `/Annots` とその要素、ページのリソースの `/XObject` の値）の参照先がファイルに無いときは、`parentTree` と `holders` の数の項目・`keysHeldByMoreThanOneObject` を `null` にし、`examples` を `[]` にする。`scope.structParents` に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }` を書き、`note` に「親ツリーへのつながりが無い文書という意味ではない」と書く。
- inspect-struct-parents（ADDED 008）: 欠けた参照先が無いときは、`scope.structParents` を `{ status: "read" }` にする。005 で構造木を読めなかったときと、構造木の根が無いときも、同じ項目を返す。

変えないもの: 断る条件（カタログを読めないときの `INVALID_PDF`、SPEC-READER-COMMON-ERRORS-017）、相互参照表が読めるファイルでの数え方、`scope.walked`・`notWalked`・`pagesWalked`。

版の案: 0.47.0（minor。数の項目が `null` になりうる。応答に `scope.structParents` が増える）。reader#137 はリリースせず、この変更と一緒に 0.47.0 で公開します（本人、2026-12-24）。#137 の archive にある「版の案: 0.46.2」は、この版に含まれます。

## 人が判断すること

本人はまだ次の 2 点を選んでいません。おすすめの案で書きました。

1. **応答に何を足すか。** おすすめ: `scope.structParents`（`inspect_form` の `scope.formFields`、`inspect_signatures` の `scope.signatureFields` と同じ形）。
   - 別案 A: 項目の形は同じで、作り直して読んだことも、欠けた参照先が無いときに `scope.reconstructed: true` で書く。`inspect_form`・`inspect_signatures` は、欠けた参照先が無ければ作り直したことを書かないので、揃わなくなる。
   - 別案 B: verify の `scope` と同じ `reconstructed`・`missingObjects` を `scope` の直下に置く。reader の他のツールと形が変わる。
2. **欠けた参照先があるときの数をどうするか。** おすすめ: 数の項目をすべて `null` にする（`inspect_form`・`inspect_signatures` と同じ）。欠けたのが注釈だけでも、親ツリーの数まで `null` になる。
   - 別案 C: 欠けた参照先の種類（ページ・注釈・XObject・親ツリーの節）ごとに、その種類の数だけ `null` にする。情報は多く残るが、`keysHeldByMoreThanOneObject` のように種類をまたぐ数をどうするかを、別に決める必要がある。
   - 別案 D: 数は返し、`missingObjects` を書き添える。数は下限の意味になるが、`scope` を読まない利用者には `0` が「無い」に見えたままになる（#79 で直した問題と同じ）。

親ツリーの `/Nums` の値（構造要素への参照）が欠けていても、数の項目は変わらないので、欠けた参照先として扱いません（写像しない）。

1 本の PR で、仕様 → 承認 → 実装 → archive の順に進めます（AGENTS.md）。
