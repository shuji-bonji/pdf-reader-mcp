# Tasks

## 1. 受入テスト

- [x] 1.1 `tests/tier1/response-limit.test.ts`（切り方の単体）と `tests/e2e/28-response-limit.test.ts`（ツールを通した受入）を書く。検体は `tests/e2e/long-response-specimens.ts` がその場で組み立てる
- [x] 1.2 変更前の `src/` で、e2e の 6 件が落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/utils/response-limit.ts`（`formatJsonWithinLimit`・`truncateMarkdown`・ツールごとの案内）
- [x] 2.2 12 ツールの `truncateIfNeeded` を置き換え、`formatter.ts` の `truncateIfNeeded` を外す
- [x] 2.3 `tools/list` の応答が変わらないことを確かめる
- [ ] 2.4 README（英語・日本語）・CHANGELOG・版（0.30.0）

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive json-response-limit --yes`
- [ ] 3.3 `openspec/specs/response-limit/spec.md` に front matter と Purpose を書く
