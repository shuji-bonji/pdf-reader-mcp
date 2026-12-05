# Tasks

## 0. 前提

- [x] 0.1 normativepdf 0.10.0・@normativepdf/recover 0.2.0 の公開（読み口 `ByteSource`）
- [x] 0.2 塊の保存（最近の 64 個）、書き換えの検出を `INVALID_ARGUMENT`・`FILE_CHANGED` にすること、3 つの読み口すべてに入れること、版 0.28.0 を 2026-12-05 に決定

## 1. 受入テスト

- [x] 1.1 `tests/tier1/common-errors.test.ts` か新しいファイルに COMMON-ERRORS-010 の 5 件
- [x] 1.2 `tests/e2e/27-read-once.test.ts`: 表の更新と、大きな文書で全体を読まないこと
- [x] 1.3 変更前の `src/` で 1.1・1.2 が落ちることを確かめる

## 2. 実装

- [x] 2.1 `package.json`: normativepdf 0.10.0・@normativepdf/recover 0.2.0
- [x] 2.2 `src/services/file-byte-source.ts`
- [x] 2.3 `src/utils/pdf-helpers.ts`（`withSharedReads` の入れ物と閉じる処理）・`src/services/recover-service.ts`（`openPdf`）
- [x] 2.4 `src/services/pdf-file-source.ts`・`src/services/page-renderer.worker.mjs`・`src/services/page-renderer.ts`: 書き換えの確認
- [x] 2.5 `src/utils/error-handler.ts`: `fileChangedError` と分類
- [x] 2.6 README（英・日）の `FILE_TOO_LARGE` の節の「ファイル全体を読むツール」の説明、エラーの表に `FILE_CHANGED`、CHANGELOG・版 0.28.0

## 3. 確かめる

- [x] 3.1 CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check`）が Node 22 で終了コード 0
- [x] 3.2 `tools/list` が 0.27.0 と同じ
- [x] 3.3 ゴールデンの A/B（0.27.0 と変更後を同じ集合で採り直し、json・markdown とも差 0 件）
- [x] 3.4 測定（800 MiB の詰め物。クラウド側。S1000D の 2 文書は接続されたフォルダーの外にあり未測定）

## 4. 承認と取り込み（人が判断する）

- [x] 4.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [x] 4.2 `openspec archive range-read-recover`
- [ ] 4.3 サイト（pdf-agent-stack）の reader のページ・`reference/error-codes.md` に `FILE_CHANGED` を追随
