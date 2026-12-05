# Tasks

## 1. 受入テスト

- [x] 1.1 `tests/tier1/response-limit.test.ts`（キーが整数のオブジェクト・切れない項目・案内）と `tests/e2e/28-response-limit.test.ts`（注釈の無い 3,000 ページの検体を `inspect_annotations` に渡す。検体は `long-response-specimens.ts` の `manyEmptyPages`）を書く
- [x] 1.2 変更前の `src/` で、単体 4 件・e2e 2 件が落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/utils/response-limit.ts`: キーがすべて整数のオブジェクトを切る対象に足す（`findCuttables`）。段 3 で短い項目を残し `droppedKeys` を書く。`pagesHint` は何も返せなかったときに狭い `pages` を案内する
- [x] 2.2 実検体（veraPDF `isartor-6-1-12-t01-fail-a.pdf`、10,000 ページ）で確かめる
- [x] 2.3 README（英語・日本語）・CHANGELOG

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive response-limit-keyed-objects --yes`
