# Tasks

## 1. 受入テスト

- [x] 1.1 `tests/e2e/29-named-destinations.test.ts`。検体は `tests/e2e/named-destinations-specimens.ts` がその場で組み立てる
- [x] 1.2 変更前の `src/` で 9 件が落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/services/named-destinations.ts`（2 つの場所を 1 回ずつ読み、バイト列で引く）
- [x] 2.2 `catalog-service.ts` のしおり・`/OpenAction`・`/AA` から使う。`types.ts` に `namedResolution`
- [x] 2.3 Markdown・ツールの説明
- [x] 2.4 S1000D Issue 4.2 / 7 で、しおりの `page` が埋まることを測る（329 項目・333 項目のすべてが `resolved`）
- [x] 2.5 README（英語・日本語）・CHANGELOG・版（0.31.0）

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive resolve-named-destinations --yes`
- [ ] 3.3 `openspec/specs/inspect-catalog/spec.md` に front matter（`spec_id: READER`・`kind: tool`）と Purpose を書く
