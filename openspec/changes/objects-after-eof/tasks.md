# Tasks

## 0. 前提

- [x] 0.1 測定（pdf-reader-mcp#151）: 増分更新の途中で切れた検体で、0.49.0 の `inspect_signatures` の値を確かめた
- [x] 0.2 条文の確認（pdf-spec-mcp 0.15.0、ISO 32000-2 §7.5.5・§7.5.6）
- [ ] 0.3 recover の `afterEof` を返す版の公開（recover#8）

## 1. 承認（人が判断する）

- [ ] 1.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く

## 2. 受入テスト

- [ ] 2.1 `tests/e2e/`: COMMON-ERRORS-020 の Scenario 5 件（8 ツールは `for` で回し、テスト名の先頭に仕様 ID を書く）、INSPECT-SIGNATURES-006 の Scenario 3 件
- [ ] 2.2 変更前の `src/` で落ちることを確かめる

## 3. 実装

- [ ] 3.1 `package.json`: recover を上げる。`npm ls` で recover と normativepdf が 1 つずつ
- [ ] 3.2 `src/services/recover-service.ts`: `afterEofOf`・Markdown の行（`crossReferenceOf` の隣）
- [ ] 3.3 8 ツールの応答に `scope.afterEof` を足す。`inspect_signatures` の `note`
- [ ] 3.4 `src/types.ts`、ツールの説明文

## 4. 確かめる

- [ ] 4.1 公開版とこの版で、切っていない検体の応答が同じ（8 ツール × 2 形式）
- [ ] 4.2 pdf-reader-mcp#151 の検体 7 個で応答を確かめる
- [ ] 4.3 CI の一覧が終了コード 0
- [ ] 4.4 CHANGELOG（`[Unreleased]`）・README（英・日）

## 5. 取り込み

- [ ] 5.1 `openspec archive objects-after-eof`
- [ ] 5.2 `record.md`
