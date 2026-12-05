# Record

## 版

0.31.0（案。#67・#68 と同じ PR）。

## 人が判断した箇所

- 2026-12-05、チャットで「reader・writer の残りの Issue に対応してほしい」。提案の承認（`approved`）はまだ。

## 実装で決めたこと（proposal から変えた・足した点）

- **切る前に、値だけの配列を 1 行に書く。** 最初の実装では、S1000D Issue 4.2 の `extract_structured_text`（`pages: "1"`）が `Document` 1 要素しか返さなかった。`Document` の `pages`（3,407 ページの番号）が 1 要素 1 行で約 34,000 文字あり、`elements` を 1 要素に減らしても収まらず、その `pages` を切っていた。1 行に書くと 51 要素中 47 要素を返す。
- **入れ子の配列は、1 要素に減らした後に中の配列を切る**（`nestedCuts`）。`inspect_tags` の木のように、外側の要素が少なく 1 つが大きい応答のため。
- **`omittedPages` は、読んだページごとの中身を返すツールだけ**（`pageKeyed`）。しおりの `page` は行き先で、読んだページではないので書かない。
- **返していない要素が、返した要素と同じページにしか無いとき**、狭い `pages` では届かないと案内する。`extract_structured_text` は `roles` を案内する。

## 確かめたこと

- e2e（`28-response-limit`）: 変更前の `src/` で 6 件が落ち、変更後は通る
- `tools/list`: この変更では変わらない（`inspect_catalog` の説明文は #68 で変わる）
- Issue 4.2 の `inspect_catalog`（`max_outline_items: 500`、JSON）: 24,893 文字・`JSON.parse` できる・333 項目中 74 項目を返す。Markdown は 169 項目（Issue 4.2）・205 項目（Issue 7）を返して切れる

## 確かめていないこと

- 12 ツールのうち、上限を超える応答を実際に作って確かめたのは `read_text`・`inspect_catalog`・`extract_structured_text`。ほかは切り方の単体テストだけ
- markdown のゴールデン A/B
