# Tasks

## 0. 前提

- [x] 0.1 reader 0.26.0 の公開版で、上限 50 MiB のまま 4 GiB のファイルを `render_page` に渡し、`FILE_TOO_LARGE` が上限を 4096 以上にするよう案内することを確かめた（2026-12-05）。進めることはチャットで決定

## 1. 受入テスト

- [x] 1.1 `tests/e2e/27-read-once.test.ts` の RENDER-PAGE-003 の Scenario を書き換え・足す
- [x] 1.2 `tests/tier1/common-errors.test.ts` に hint の文のテスト
- [x] 1.3 変更前の `src/` で落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/services/pdf-file-source.ts`: `openPdfFile` に `beforeSizeLimit`
- [x] 2.2 `src/services/page-renderer.ts`: 描画の部品の限界を上限より先に確かめる
- [x] 2.3 `src/utils/error-handler.ts`: `FILE_TOO_LARGE` の `hint` の一文
- [x] 2.4 CHANGELOG
- [x] 2.5 CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check`）が Node 22 と Node 24 で終了コード 0

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive render-page-limit-before-size-limit`
