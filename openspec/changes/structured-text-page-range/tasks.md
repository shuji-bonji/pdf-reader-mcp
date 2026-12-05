# Tasks

## 1. 受入テスト

- [x] 1.1 `tests/e2e/30-structured-text-page-range.test.ts`（タグ付きの 5 検体 × 各ページ × `include_bbox` × `roles` で、全ページを読んで絞った結果と同じ。読むページの決め方）
- [x] 1.2 `tests/e2e/26-file-size-limit.test.ts` の `extract_structured_text` を、`pages` を渡す手を案内する側に移す
- [x] 1.3 変更前の `src/` で落ちることを確かめる（26 の 2 件と、`pagesNeededForText` の 2 件。結果が同じことの 20 件は、変更前も通る）

## 2. 実装

- [x] 2.1 `pagesNeededForText`（`struct-tree-service.ts`）と、`buildDocumentIdToTextMap`・`buildDocumentIdToBoxMap` のページの指定
- [x] 2.2 `pages` があれば範囲ごとに読む。ページ木を歩き切れない・ページの数が食い違うときは全ページ
- [x] 2.3 `whole-read-guard` と `PAGE_RANGE_TOOLS`
- [x] 2.4 S1000D Issue 4.2 で、変更前後の結果が同じことと、時間・メモリーを測る（record.md）
- [ ] 2.5 README（英語・日本語）・CHANGELOG・版（0.30.0）

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive structured-text-page-range --yes`
