# Record

## 版

0.32.0（案）。

## 人が判断した箇所

- 2026-12-06、チャットで「範囲のページだけで測る」を選んだ。#77（`/ParentTree` で構造木を範囲だけ歩く）は、全体を歩いた結果と一致しないので見送った。提案の承認（`approved`）はまだ。

## 実装で決めたこと（proposal から変えた・足した点）

- 範囲のページの矩形を測るときも、範囲の外のページの内容を見ない（`measureText` に範囲を渡す）。縦書きの内容が範囲の外にだけある要素で、範囲のページの矩形が「測れない」にならないため。範囲のページの矩形は、全ページを読んだときの同じページの矩形と同じ値になる。
- 範囲のページで測れず範囲の外のページがある要素には、注記を書かない（`boxesOmittedPages` だけ）。

## 確かめたこと

- e2e 7 件: 変更前の `src/` で落ち、変更後は通る。受入テスト 30 番の比較（5 検体 × 各ページ × `include_bbox` × `roles`）は、全ページを読んだ結果の矩形を範囲のページに絞った形と一致する
- S1000D Issue 4.2（3,547 ページ・タグ付き。Linux x64・8 GB・Node 22.23.5、各 1 回）

| 呼び出し | 0.31.1 | 変更後 |
| --- | --- | --- |
| `pages: "1500-1502"`・`include_bbox` | 35.4 秒・1,372 MiB | 6.2 秒・562 MiB |
| `pages: "1"`・`include_bbox` | 30.9 秒・1,259 MiB | 6.3 秒・553 MiB |
| `pages: "1500-1502"`（`include_bbox` 無し） | 5.6 秒・537 MiB | 5.4 秒・538 MiB |

- 同じ文書でサービスの層を直接呼び、0.31.1 と比べた: `"1500-1502"` は 55 要素、`"1"` は 51 要素で、矩形以外の項目がすべて同じ。範囲のページの矩形も全要素で同じ。`boxesOmittedPages` が付いたのは 5 要素と 3 要素（`Document` など）

## 確かめていないこと

- 縦書きの内容を持つ検体での `pages` と `include_bbox`（fixtures に無い）

## 確かめたこと（3 つの変更に共通）

- CI の一覧（Linux x64・Node 22.23.5）: `check:engines`・`lint`（既存の警告 2 件のまま）・`format`・`typecheck`・`build`・`check:public-types`・`test:fixtures`・`test`（676 passed / 2 skipped）・`test:e2e`（460 passed / 2 skipped）、`openspec validate --all`（15 件）・`spec-ids check`
- `tools/list`: 0.31.1 と比べて変わったのは `inspect_catalog` の入力（`outline_start`）と説明文、`extract_structured_text` の説明文だけ
- ゴールデン A/B（PR #80 の計器・23 呼び出し、2,946 検体、0.31.1 と比べた）
  - json の差 2,909 件: `inspect_catalog` に `outlines.start: 1` が増えただけ 2,903 件、切った `inspect_catalog` の応答で `start` と `hint` の文が変わった 5 件（返した項目は同じ）、`inspect_annotations` の t01（#79）1 件。帰属できない差は 0 件
  - markdown の差 5 件: 切った `inspect_catalog` の応答の注記の文だけ（注記より前の本文は同じ）
  - `extract_structured_text#pages`・`#bbox` の差は 0 件（`pages` と `include_bbox` を同時に渡す呼び出しは計器に無い。#76 は受入テストと S1000D Issue 4.2 で確かめた）
