---
approved: 2026-12-25
pr: 149
implementation: required
targets: [common-errors, inspect-tags, extract-tables, extract-structured-text]
---

# Proposal

## Why

pdf-reader-mcp#148 です。途中で切れたファイル（`startxref` が無く、recover が相互参照表を作り直して読むファイル）について、仕様と実際が食い違っています。

- SPEC-READER-COMMON-ERRORS-003 は「途中で切れたファイルには、`inspect_form`・`inspect_struct_parents` を除く 17 ツールが `INVALID_PDF` を返す」と決めています。受入テストの検体は、カタログより前で切れたファイル 1 つだけです。
- カタログが先頭の近くにあるファイル（pdf-writer-mcp の出力など）を切ると、測った 14 ツールのうち 11 ツールが、どれかの検体で結果を返します（測定の表は #148）。
- SPEC-READER-INSPECT-SIGNATURES-004 は、同じ形のファイルで `inspect_signatures` が結果を返すことを決めていて、003 と食い違います。
- 30% で切った検体で、`inspect_tags` は `scope.structureTree.status: "read"`・`totalElements: 0` を返し、`extract_tables` は `isTagged: false`・"Document is not tagged." を返します。タグ付き文書です。読めなかったことと、無いことを同じ値で返しています（#39・#50・#79 と同じ形）。

## What Changes

この変更は、方針（案 A）を 003 に書き、事実と違う答えを返す 3 ツールを直します。

- common-errors（MODIFIED 003）: 途中で切れたファイルに `INVALID_PDF` を返す条件を、「相互参照表を作り直してもカタログを読めないとき」にする。カタログを読めたときにツールが結果を返してよいこと、そのとき、参照先がファイルに無くて読めなかった項目を `0`・`false`・`[]` で答えないことを書く。
- inspect-tags（ADDED 005）: 相互参照表を作り直して読んだファイルで、構造木の根、またはそこから辿る参照の参照先がファイルに無いときは、`rootTag`・`maxDepth`・`totalElements`・`roleCounts` を `null` にし、`scope.structureTree` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }` にする。
- extract-tables（ADDED 004）: 同じときに、`isTagged: false` を返さず、`tables`・`totalTables` を `null` にし、`note` に読めなかったことを書く。
- extract-structured-text（ADDED 007）: 同じときに、構造木の読み取りを失敗として扱い、`elements` を `null` にする（SPEC-READER-EXTRACT-STRUCTURED-TEXT-002 と同じ形）。

変えないもの: 0 バイトのファイルと PDF でないファイルの扱い（19 ツールとも `INVALID_PDF`）、カタログより前で切れたファイルの扱い（今も `INVALID_PDF`）、`inspect_form`・`inspect_signatures`・`inspect_struct_parents` の応答、相互参照表を読めるファイルでの応答。

この変更に入れないもの: `inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize` が、作り直した表で読んだことを応答にどう書くか。`summarize` の `scope.xmpDeclarations` が `INTERNAL_ERROR` になる点。どちらも、この変更の後に、ツールごとに測ってから別の変更にします。

版の案: 0.49.0（minor。`truncation-follow-up-pages` と同じ版に入れる想定）。

## 人が判断すること

本人はまだ方針を選んでいません。コーディネーターの判断で、おすすめの案 A で書きました。承認のときに選び直せます。

- **案 A（この提案）: カタログを読めたら結果を返し、読めなかった項目を必ず書く。**
  - 理由 1: recover を入れた目的（読める範囲まで読み、どこまで読んだかを返す）に合う。
  - 理由 2: `inspect_form`・`inspect_signatures`・`inspect_struct_parents` がすでにこの形で、仕様（017、INSPECT-SIGNATURES-004）もある。そろえる向きが 1 つになる。
  - 理由 3: 相互参照表だけが壊れていて中身はそろっているファイルを、今までどおり読める。
  - 欠点: ツールごとに「読めなかった項目」の書き方を決める必要があり、変更が数回に分かれる。全部のツールがそろうまで、作り直した表で読んだことを書かないツールが残る。
- **案 B: 003 のとおり、17 ツールは断る。** 相互参照表を作り直したときは `INVALID_PDF` を返す。直す量は少なく、規則は 1 行で言える。今は読めているファイル（相互参照表だけが壊れたもの）も断ることになり、INSPECT-SIGNATURES-004 を外す必要がある。
- **案 C: 事実と違う答えだけを直す。** この提案の ADDED 3 つだけを入れ、003 は変えない。003 と実際の食い違い、003 と INSPECT-SIGNATURES-004 の食い違いが残る。

案 B にする場合は、この提案の差分仕様を書き直します。案 C にする場合は、common-errors の MODIFIED を外します。

もう 1 点: **構造木の一部だけが欠けたときに、読めた部分を返すか。** おすすめ: 返さない（数と木を `null` にする）。`inspect_form`・`inspect_signatures`・`inspect_struct_parents` と同じで、欠けた木を全体として読まれることを防ぐ。別案は、読めた部分を返して `missingObjects` を書き添える形で、`scope` を読まない利用者には欠けた木が全体に見える。

1 本の PR（reader#149）で、`truncation-follow-up-pages` と一緒に、仕様 → 承認 → 実装 → archive の順に進めます。片方だけを先に進める場合は、PR を分けます。
