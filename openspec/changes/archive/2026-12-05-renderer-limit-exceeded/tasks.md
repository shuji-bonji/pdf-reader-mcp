# Tasks

## 0. 前提

- [x] 0.1 #59 の段階 3（ブランチ `perf/render-page-range-read`）の上で行う。案 B は 2026-12-05 にチャットで決定
- [x] 0.2 pdf-spec-mcp で ISO 32000-2 Annex C（C.1・C.4）を確かめる（`2026-12-05-file-size-limit-from-env` の record と同じ）

## 1. 受入テスト

- [x] 1.1 `tests/e2e/27-read-once.test.ts` に、RENDER-PAGE-003 の 2 件と、COMMON-ERRORS-002・004 の追加の Scenario を足す
- [x] 1.2 `tests/tier1/common-errors.test.ts` の `ALL_CODES` に `RENDERER_LIMIT_EXCEEDED: false`
- [x] 1.3 変更前の `src/` で落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/errors.ts`: `LawErrorCode` と `RETRYABLE` に `RENDERER_LIMIT_EXCEEDED`
- [x] 2.2 `src/services/page-renderer.ts`: 4 GiB 以上を `RENDERER_LIMIT_EXCEEDED` で断る
- [x] 2.3 README（英語・日本語）のエラーの表、CHANGELOG
- [x] 2.4 CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check`）が Node 22 と Node 24 で終了コード 0

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive renderer-limit-exceeded`。common-errors の Purpose の「reader 固有の `RENDERER_NOT_AVAILABLE`」に `RENDERER_LIMIT_EXCEEDED` を足す
- [ ] 3.3 pdf-agent-stack 側の追随（proposal の「対象外」の 4 か所）
