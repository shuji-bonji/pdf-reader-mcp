# Tasks

## 0. 前提

- [x] 0.1 測定（main 099bde4）: 検体 3 つで 19 ツールの応答を確かめた

## 1. 承認（人が判断する）

- [ ] 1.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く

## 2. 受入テスト

- [ ] 2.1 `tests/e2e/`: COMMON-ERRORS-022〜025、INSPECT-STRUCT-PARENTS-009 の Scenario（ツールは `for` で回し、テスト名の先頭に仕様 ID を書く）
- [ ] 2.2 変更前の `src/` で落ちることを確かめる

## 3. 実装

- [ ] 3.1 11 ツールの応答に `scope.crossReference`、10 ツールに `scope.afterEof`
- [ ] 3.2 `compare_structure` の `scope.file1.crossReference`・`scope.file2.crossReference`
- [ ] 3.3 `summarize` の `scope.xmpDeclarations`、`inspect_struct_parents` の構造木の根
- [ ] 3.4 `src/types.ts`、ツールの説明文

## 4. 確かめる

- [ ] 4.1 公開版 0.52.0 とこの版で、切っていない検体の応答が同じ（19 ツール × 2 形式）
- [ ] 4.2 検体 3 つと pdf-reader-mcp#151 の検体で応答を確かめる
- [ ] 4.3 CI の一覧が終了コード 0
- [ ] 4.4 CHANGELOG（`[Unreleased]`）・README（英・日）

## 5. 取り込み

- [ ] 5.1 `openspec archive cut-file-notes-remaining-tools`
- [ ] 5.2 `record.md`
