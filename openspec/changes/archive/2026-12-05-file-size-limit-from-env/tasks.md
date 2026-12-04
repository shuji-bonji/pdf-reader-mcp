# Tasks

## 0. 前提

- [x] 0.1 進め方は #56 のコメント（2026-12-04）の提案に沿う: 案 1（環境変数）と案 3（案内の修正）を先に行い、上限を上げて測り、案 2（既定を上げる）は数字を見てから決める。ブランチは `feat/file-size-limit-from-env`
- [x] 0.2 pdf-spec-mcp で ISO 32000-2 Annex C（C.1・C.4）を引き、規格がファイルの大きさを制限していないことを確かめる

## 1. 受入テスト（先に落ちることを確かめる）

- [x] 1.1 `tests/e2e/26-file-size-limit.test.ts` に、上限を 1 MiB に下げて確かめる実物のテストを足す。名前を「SPEC-READER-COMMON-ERRORS-009 <Scenario 名>」「SPEC-READER-COMMON-ERRORS-005 <Scenario 名>」で始める
- [x] 1.2 `tests/tier1/common-errors.test.ts` に、既定と正の数でない値のテストを足す
- [x] 1.3 変更前の `src/` で落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/constants.ts`: 環境変数から上限を求める関数（`maxFileSizeBytes`・`maxDownloadSizeBytes`）
- [x] 2.2 `src/utils/error-handler.ts`: `fileTooLargeError`。`src/utils/pdf-helpers.ts` と `src/services/url-fetcher.ts` がそれを投げる
- [x] 2.3 `src/errors.ts`: `RETRYABLE.FILE_TOO_LARGE` を `true` に、`NEXT_ACTIONS.splitPdf` を `raiseSizeLimit` に、`detail` に `size_bytes`・`limit_bytes`・`env_var`
- [x] 2.4 `read_url` の説明文、README（英語・日本語）、CHANGELOG
- [x] 2.5 CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check`）が Node 22 と Node 20 で終了コード 0

## 3. 確認

- [x] 3.1 上限を上げて S1000D Issue 7（56,107,163 バイト）を測る。時間・プロセスのメモリーの最大（RSS）・60 秒を超えたか（record に書く）
- [x] 3.2 pdf-writer-mcp の `split_pdf`・`extract_pages` が同じファイルを開けるかを 1 回試す（結果だけ record に書く）
- [x] 3.3 `tools/list` の差を確かめる

## 4. 承認と取り込み（人が判断する）

- [x] 4.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [x] 4.2 マージの前に、同じ PR の中で `npx openspec archive file-size-limit-from-env --yes` を実行する
- [x] 4.3 `npx openspec validate --all && npx spec-ids check` が通る
