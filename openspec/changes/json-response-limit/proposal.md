---
approved: 2026-12-05
pr: 73
implementation: required
targets: [response-limit]
---

# Proposal

## Why

12 ツール（`read_text`・`read_url`・`inspect_annotations`・`extract_structured_text`・`extract_tables`・`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`compare_structure`）は、応答が 25,000 文字（`CHARACTER_LIMIT`）を超えると、先頭から 25,000 文字で切って末尾に Markdown の注記（`⚠️ Response truncated. Use page range parameters to retrieve specific sections.`）を足しています（#69）。`response_format: "json"` を渡しても同じで、切られた応答は `JSON.parse` が失敗します。

測定（0.26.1 の公開版、2026-12-05）: S1000D Issue 4.2（3,547 ページ）に `inspect_catalog`（`max_outline_items: 500`、JSON）を呼ぶと、しおり 329 項目の途中で切られ、応答は 25,085 文字でした。同じ文書の `extract_structured_text`（`pages: "1"`、JSON）も 25,085 文字で切られていました。

問題は 3 つです。

1. JSON を頼む利用者（Skill・スクリプト）は構造を読むために JSON を選んでいるので、切られた時点で何も読めない。
2. 注記の「Use page range parameters」は、`pages` を持たない 7 ツール（`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`compare_structure`）では取れない手である。
3. `read_text` などの JSON は先頭に射程（`scope`）を書く。切り詰めは後ろの本文を落とすので、射程は「読んだ」と言っているのに、そのページの文字が応答に無い。

## What Changes

- 新しい共通の capability `response-limit` を起こす（12 ツールに共通の、応答の長さの上限の扱い）。
- JSON の応答が上限を超えるときは、まず値（数・文字列・真偽値・null）だけの配列を 1 行に書いた形に直す（`JSON.parse` の結果は同じ）。`extract_structured_text` の `Document` の `pages`（3,407 ページの番号）のように、1 要素 1 行だと上限の大半を使う配列がある。それで収まれば何も切らない。
- それでも上限を超えるときは、値の中でいちばん大きな配列を要素の境目で切り、上限に収まる最大の数の要素を返す。応答の先頭に `truncation`（`truncated`・`limitChars`・`path`・`returned`・`total`・`hint`）を書く。応答は必ず `JSON.parse` できる。
- 要素 1 つでも上限に収まらないとき（1 ページの本文が上限より長いなど）は、その 1 つを残し、いちばん長い文字列を上限に収まる長さで切って、`truncation.cutStrings`（位置・返した文字数・元の文字数）に書く。1 要素に減らしても収まらない入れ子の木は、残した要素の中の配列を続けて切り、`truncation.nestedCuts` に書く。
- 読んだページごとの中身を返すツール（`read_text`・`read_url`・`inspect_annotations`・`extract_structured_text`・`extract_tables`）では、返していないページを `truncation.omittedPages`（`pages` の引数にそのまま渡せる形）に書き、射程（`scope`）を持つ応答では `scope.notReturnedPages` にも同じ範囲を書く。`hint` は同じ範囲を `pages` に渡す手にする。
- 切ったときの案内（JSON の `hint`・Markdown の注記）を、ツールごとにそのツールで取れる手にする。`pages` を持つツールは `pages`、`inspect_catalog` は `max_outline_items` と Markdown、`locate_objects` は `object_numbers` を減らすこと、絞る引数を持たないツールは「取る手が無い」と書く。
- Markdown の応答は、これまでどおり上限の位置で切る。注記の文だけを変える。

### 変わる振る舞い

- 上限を超える JSON の応答の形（切った位置・先頭の `truncation`・`scope.notReturnedPages`）。Markdown の注記の文。
- 上限に収まる応答は変わらない（`truncation` を書かない）。

### 変わらない振る舞い

- 上限の値（25,000 文字）。
- `tools/list` の応答（ツールの説明文・入力の形）。
- `search_text`（一致の件数の上限で切り、`truncated` を書く。この経路を通らない）・`summarize`・`get_metadata`・`get_page_count`・`read_images`・`render_page`。
- エラー応答（`isError: true`）。

### 対象外

- しおりを途中から取る引数（`inspect_catalog` の offset のようなもの）。いまは `max_outline_items` を減らすか、1 行 1 項目の Markdown を選ぶことしか案内できない。
- 上限の値を変えること・環境変数で変えられるようにすること。
- 上限に収まる応答を小さくすること（JSON の字下げを無くす、など）。

## Capabilities

- `response-limit`（新設。ADDED: 001・002）

## 人が判断すること

- **新しい共通の capability を起こすこと。** 失敗の返し方ではないので `common-errors` には入れなかった。archive の後、`openspec/specs/response-limit/spec.md` に front matter（`spec_id: READER`・`kind: common`・`approved`・`pr`）と Purpose を書く必要がある（archive が作る Purpose は仮の文）。
- **`truncation` を応答の先頭に置くこと。** キーの並びを変えるのは切ったときだけで、切らないときの応答は 1 バイトも変えない。
- **版。** 案は 0.31.0（reader #67・#68 と同じ版）。上限を超えたときの応答の形が変わるので minor。
