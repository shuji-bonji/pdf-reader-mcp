# Tasks

## 1. 受入テスト

- [x] 1.1 `tests/e2e/17-inspect-catalog.test.ts`（`outline_start`・`start`・範囲の外・Markdown の「… N more」）と `tests/e2e/28-response-limit.test.ts`（JSON の案内どおりに `outline_start` を渡すと続きが返る）を書く
- [x] 1.2 変更前の `src/` で、6 件が落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/schemas/tier2.ts` に `outline_start`、`src/services/catalog-service.ts` の `readOutlines`、`src/types.ts` の `OutlinesInfo.start`
- [x] 2.2 `src/utils/response-limit.ts` の `catalogHint`（`outline_start` を受け取る形に）と `CATALOG_MARKDOWN_HINT`、`src/utils/formatter.ts` の「… N more」
- [x] 2.3 ツールの説明文（`src/tools/tier2/inspect-catalog.ts`）
- [x] 2.4 S1000D Issue 4.2 で、案内どおりに `outline_start` を渡すと次の項目から返ることを確かめる
- [x] 2.5 README（英語・日本語）・CHANGELOG

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive inspect-catalog-outline-start --yes`
