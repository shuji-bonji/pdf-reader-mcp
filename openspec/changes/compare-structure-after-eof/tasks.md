# Tasks

## 1. 承認（人が判断する）

- [ ] 1.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く

## 2. 受入テスト

- [ ] 2.1 `tests/e2e/` に COMMON-ERRORS-021 の Scenario を足し、いまの `src/` で落ちることを確かめる

## 3. 実装

- [ ] 3.1 `compareStructure` が 2 つのファイルの `afterEof` を取り、`scope.file1`・`scope.file2` に書く
- [ ] 3.2 `formatCompareStructureMarkdown` が、該当するファイルごとに 1 行書く
- [ ] 3.3 公開版 0.51.0 と、`%%EOF` の後ろが空白だけのファイルの組で応答が同じことを確かめる
- [ ] 3.4 README（英語・日本語）、ツールの説明、CHANGELOG の `[Unreleased]`

## 4. 取り込み

- [ ] 4.1 `record.md` を書き、`npx openspec archive compare-structure-after-eof -y`
- [ ] 4.2 `openspec validate --all`・`spec-ids check`・`spec-ids pr-scope`
