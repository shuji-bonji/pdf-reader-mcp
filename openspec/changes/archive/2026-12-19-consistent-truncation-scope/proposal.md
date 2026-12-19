---
approved: 2026-12-19
pr: 110
implementation: required
targets: [response-limit, inspect-catalog, inspect-annotations, inspect-tags]
---

# Proposal

## Why

「どこまで返したか」「どこまで読んだか」の伝え方が、ツールと引数によって違います（shuji-bonji/pdf-reader-mcp#85。G-05・G-34・G-35・G-36）。

1. `inspect_catalog`: 文字数の上限でしおりを切った応答で、トップの `truncation.truncated` は `true`、`outlines.truncated` は `false` になる。`outlines.truncated` はしおりの項目を数で切ったか（`maxOutlineItems`）だけを見ていて、応答の上限で切られたことを知らない。
2. `inspect_annotations`: 上限で切ると `truncation.omittedPages` は書くが、`scope` が無いので `scope.notReturnedPages` が無い（`withTruncation` は `scope` があるときだけ書く。`src/utils/response-limit.ts`）。
3. `extract_structured_text`: `roles` を渡さないと、切るのは要素の木（`elements`）の外側の配列で、要素が `page` を持たず、`pageKeyed` が効かないので `omittedPages` が出ない。`roles` を渡すと平らな一覧になり、`omittedPages` と `scope.notReturnedPages` が出る。
4. `inspect_tags`: `scope` が無い。同じ文書の `extract_structured_text` にはある。

## What Changes

- response-limit（ADDED 005）: 切った配列の要素が `pages`（要素の子孫を含めて文字が載っているページ）を持つなら、その木の要素でも `omittedPages` と `scope.notReturnedPages` を書く。
- inspect-catalog（ADDED 004）: 応答の上限でしおりの項目を切ったときも、`outlines.truncated` を `true` にし、`outlines` に次に渡す `outlineStart` を書く。
- inspect-annotations（ADDED 003）: 応答に `scope` を置く。`scope.annotations` は注釈の読み取りの結末（`{ status: "read" }` か `{ status: "failed", code, reason }`）、`scope.pagesRead` は読んだページの範囲。上限で切ったときは response-limit の規則で `scope.notReturnedPages` が付く。
- inspect-tags（ADDED 004）: 応答に `scope` を置く。`scope.structureTree` は構造木の読み取りの結末。鍵を導けない・catalog を読めないとき（INSPECT-TAGS-001・002）は `failed` と理由。

## 人が判断すること

1. **`scope` の形**。案は、既存の `extract_structured_text` の `scope`（読み取りごとに `{ status, code?, reason? }`）に揃え、読み取りの名前だけをツールごとに変える形です（`annotations`・`structureTree`）。
2. **`extract_structured_text` の `omittedPages` の数え方**。案は「返さなかった外側の要素の、子孫を含めたページのうち、返した要素のページに含まれないもの」です。ページを跨ぐ要素は、返した側に数えます（返した要素の文字がそのページにある）。
3. **ツールを横断するテスト**（#85 の「期待すること」の 5）。案は、ページごとの内容を返す 6 ツール（`read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`・`extract_tables`）を、`pages` あり・なし、`roles` あり・なしで大きな合成 PDF に当て、切ったときに `truncation.omittedPages` と `scope.notReturnedPages` が揃って出ることを確かめる形です。
4. **版**: 応答に項目が増える・値が変わるので minor の案です。

## Impact

- `outlines.truncated` を見て「しおりは全部返った」と読んでいた受け側が、切れたことに気づく
- `inspect_annotations`・`inspect_tags` の JSON の先頭に `scope` が増える（markdown にも「Scope of this reading」の節が増える）
