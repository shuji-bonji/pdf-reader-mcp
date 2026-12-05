# Record

## 版

0.32.0（案。reader #75・#76 と同じ PR）。

## 人が判断した箇所

- 2026-12-06、チャットで直し方を「キーで切る＋短い項目を残す」に決めた。提案の承認（`approved`）はまだ。

## 実装で決めたこと（proposal から変えた・足した点）

- 切る対象に足すのは「キーがすべて整数で 2 つ以上のキーを持つオブジェクト」だけ。0.31.1 のゴールデン（2,946 検体 × 23 呼び出し、json）の全出力で、この形は `inspect_annotations` の `byPage` だけだった。
- 段 3 で `cutStrings` も残す（段 2 で文字列を短くした記録を消さない）。

## 確かめたこと

- 単体 4 件・e2e 2 件: 変更前の `src/` で落ち、変更後は通る
- veraPDF `isartor-6-1-12-t01-fail-a.pdf`（10,000 ページ）: 0.31.1 は 218 字・`truncation` だけ。変更後は 25,000 字で、`byPage` の 1〜1712、ほかの全項目、`omittedPages: "1713-10000"`、`hint` はその範囲を `pages` に渡す手

## 確かめたこと（3 つの変更に共通）

- CI の一覧（Linux x64・Node 22.23.5）: `check:engines`・`lint`（既存の警告 2 件のまま）・`format`・`typecheck`・`build`・`check:public-types`・`test:fixtures`・`test`（676 passed / 2 skipped）・`test:e2e`（460 passed / 2 skipped）、`openspec validate --all`（15 件）・`spec-ids check`
- `tools/list`: 0.31.1 と比べて変わったのは `inspect_catalog` の入力（`outline_start`）と説明文、`extract_structured_text` の説明文だけ
- ゴールデン A/B（PR #80 の計器・23 呼び出し、2,946 検体、0.31.1 と比べた）
  - json の差 2,909 件: `inspect_catalog` に `outlines.start: 1` が増えただけ 2,903 件、切った `inspect_catalog` の応答で `start` と `hint` の文が変わった 5 件（返した項目は同じ）、`inspect_annotations` の t01（#79）1 件。帰属できない差は 0 件
  - markdown の差 5 件: 切った `inspect_catalog` の応答の注記の文だけ（注記より前の本文は同じ）
  - `extract_structured_text#pages`・`#bbox` の差は 0 件（`pages` と `include_bbox` を同時に渡す呼び出しは計器に無い。#76 は受入テストと S1000D Issue 4.2 で確かめた）
