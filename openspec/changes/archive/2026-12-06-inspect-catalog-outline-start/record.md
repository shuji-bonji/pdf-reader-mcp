# Record

## 版

0.32.0（案）。`tools/list` が変わる。

## 人が判断した箇所

- 2026-12-06、チャットで引数の名前 `outline_start` と 1 始まりを決めた。提案の承認（`approved`）はまだ。

## 実装で決めたこと（proposal から変えた・足した点）

- `outlines` の項目の並びは `count`・`maxDepth`・`start`・`items`・`truncated`（`start` を `items` の前に置いた）。
- JSON の `hint` は `outline_start` と `max_outline_items` の両方を書く。既存の受入テスト（`max_outline_items: <返した数>` を含む）を保つため。

## 確かめたこと

- e2e 6 件: 変更前の `src/` で落ち、変更後は通る
- S1000D Issue 4.2（しおり 329 項目）・`max_outline_items: 500`・JSON: 69 項目で切り、`hint` は `outline_start: 70`。`outline_start: 75` で呼ぶと `start` 75・255 項目中 66 項目を返し、`hint` は `outline_start: 141`。時間は 0.31.1 の 590 ms に対して 556 ms

## 確かめたこと（3 つの変更に共通）

- CI の一覧（Linux x64・Node 22.23.5）: `check:engines`・`lint`（既存の警告 2 件のまま）・`format`・`typecheck`・`build`・`check:public-types`・`test:fixtures`・`test`（676 passed / 2 skipped）・`test:e2e`（460 passed / 2 skipped）、`openspec validate --all`（15 件）・`spec-ids check`
- `tools/list`: 0.31.1 と比べて変わったのは `inspect_catalog` の入力（`outline_start`）と説明文、`extract_structured_text` の説明文だけ
- ゴールデン A/B（PR #80 の計器・23 呼び出し、2,946 検体、0.31.1 と比べた）
  - json の差 2,909 件: `inspect_catalog` に `outlines.start: 1` が増えただけ 2,903 件、切った `inspect_catalog` の応答で `start` と `hint` の文が変わった 5 件（返した項目は同じ）、`inspect_annotations` の t01（#79）1 件。帰属できない差は 0 件
  - markdown の差 5 件: 切った `inspect_catalog` の応答の注記の文だけ（注記より前の本文は同じ）
  - `extract_structured_text#pages`・`#bbox` の差は 0 件（`pages` と `include_bbox` を同時に渡す呼び出しは計器に無い。#76 は受入テストと S1000D Issue 4.2 で確かめた）
