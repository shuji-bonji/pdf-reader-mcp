# Tasks

## 0. 前提

- [x] 0.1 案 C を採ること・既定を 200 MiB のままにすること・2 GiB 超を `FILE_TOO_LARGE` にすることを 2026-12-05 にチャットで決定
- [x] 0.2 0.28.0 の dist で、1 GiB・2.5 GiB の詰め物のメモリーを測る（proposal の表）

## 1. 受入テスト

- [x] 1.1 `tests/e2e/26-file-size-limit.test.ts` に COMMON-ERRORS-009 の Scenario を足し、既存の Scenario のツールを `read_text`（`pages` 無し）に書き替える
- [x] 1.2 同じファイルに COMMON-ERRORS-011 の Scenario を足す（sparse な 2 GiB 超の文書）
- [x] 1.3 `tests/e2e/27-read-once.test.ts` の RENDER-PAGE-003 のテストを 004 に替え、Scenario を書き替える。`src/` の注釈の 003 も 004 に替える
- [x] 1.4 変更前の `src/` で、足した・書き替えたテストが落ちることを確かめる

## 2. 実装

- [x] 2.1 `openPdfFile` から上限の検査を外す
- [x] 2.2 `readPdfFile` に 2 GiB の判定を足す（上限より先）
- [x] 2.3 `analyzeStructure` の開く前に上限を当てる
- [x] 2.4 `FileRangeTransport` で求められた量の合計に、`FileByteSource.read` で 1 回の長さに上限を当てる
- [x] 2.5 `CallStore` にツールの名前と引数を入れ、`fileTooLargeError` の `next_actions` を組む
- [x] 2.6 `summarize` の最初に全体を読む読みの検査を置く
- [x] 2.7 `FILE_TOO_LARGE` の `hint`、README（英語・日本語）、CHANGELOG・版（0.29.0）
- [x] 2.8 変更前後の `tools/list` を比べ、同じであることを確かめる（0.28.0 の公開版と 51,892 バイトが一致）
- [x] 2.9 CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check`）が Node 22 で終了コード 0。`spec-ids check` だけは、archive するまで `SPEC-READER-RENDER-PAGE-003`（REMOVED）が正本に残り「テストに無い ID」として落ちる。archive した複製では通ることを確かめた
- [x] 2.10 変更後の dist で 1 GiB・2.5 GiB の詰め物を測る

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive size-limit-for-whole-reads`
- [ ] 3.3 サイト（pdf-agent-stack）の `reference/error-codes.md` と reader のページを追随する
