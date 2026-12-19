# 記録: consistent-truncation-scope

- 版: 提案の時点で pdf-reader-mcp 0.39.0（main `8db0408`）。応答に項目が増え、値が変わるので minor の案
- きっかけ: shuji-bonji/pdf-reader-mcp#85（G-05・G-34・G-35・G-36）
- 人が判断した箇所（2026-12-19、仕様 PR #110 のマージ）: 「人が判断すること」の 1〜4 を案のとおり。`scope` は既存の `extract_structured_text` の形に揃え、読み取りの名前だけを変える（`annotations`・`structureTree`）。`omittedPages` は、返さなかった要素のページのうち、返した要素のページに含まれないもの。横断テストを足す。版は minor
- 受入テスト: `tests/e2e/37-consistent-truncation-scope.test.ts`（19 件）と `tests/tier1/response-limit.test.ts` に 1 件。検体は `tests/e2e/consistent-truncation-specimens.ts` がその場で組む（40 ページのタグ付き文書、注釈 800 の文書）。実装を戻すと 37 の 10 件と単体の 1 件が落ちる。落ちない 9 件は、0.39.0 でも揃っていた組み合わせ（`read_text`・`inspect_annotations` の `omittedPages`、`roles` ありの `extract_structured_text`、`extract_tables`）と `search_text`
- 実装:
  - `response-limit.ts`: 深さ（`depth`）で平らに並べた一覧では、次の要素が深い要素（入れ物）のページを「返した」に数えない。0.39.0 は根の `Document`（全ページを持つ）を返した側に数えていたため、何を切っても `omittedPages` が出なかった。切った応答を書く前に値を直す `adjust` を足した
  - `inspect-catalog.ts`: `truncation.path` が `outlines.items` のとき、`adjust` で `outlines.truncated` を `true`、`outlines.nextOutlineStart` を `start + returned` にする
  - `pdfjs-service.ts`（`analyzeAnnotations`）と `struct-tree-service.ts`（`analyzeTags`）が `scope` を組む。markdown にも「Scope of this reading」の節
- 公開版との比較（stdio、2026-12-19）: 1,500 段落・46 ページのタグ付き文書の `extract_structured_text`（`roles` なし）は、0.39.0 では `truncation.returned` 105 で `omittedPages` なし、この版では `omittedPages: "5-46"` と `scope.notReturnedPages: "5-46"`
- 仕様と実装のずれ:
  - `outlines.nextOutlineStart` は、仕様が求める「応答の上限で切ったとき」に加えて、`maxOutlineItems` で切ったときにも書く（続きの取り方が同じため）
  - 横断テストのうち `search_text` と `read_images` は応答の上限で切らない（`maxResults` と画像のバイト数の上限で止まり、`truncated`・`totalMatches` と返さなかった画像の一覧で言う）。`omittedPages` を持たないので、横断の 5 通り（`read_text`・`inspect_annotations`・`extract_structured_text` の `roles` あり・なし・`extract_tables`）× `pages` あり・なしで確かめ、`search_text` は `maxResults` の振る舞いを確かめた
  - `extract_tables` には `scope` が無い（今回の範囲外）
- 確かめていないこと: 実在の大きなタグ付き文書（仕様書など）での `omittedPages` の値
