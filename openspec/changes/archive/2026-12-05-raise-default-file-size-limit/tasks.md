# Tasks

## 0. 前提

- [x] 0.1 既定の上限を 200 MiB にすること（#59 の段階 5・#56 の案 2 の案 A）と、`read_url` を 50 MiB のまま残すことを 2026-12-05 に決定

## 1. 受入テスト

- [x] 1.1 `tests/tier1/common-errors.test.ts` の COMMON-ERRORS-009 の既定値のテストを書き替え、hint の文のテストを足す
- [x] 1.2 `tests/e2e/27-read-once.test.ts` の RENDER-PAGE-003「上限を上げていなければ FILE_TOO_LARGE」のファイルを 256 MiB にする
- [x] 1.3 変更前の `src/` で 1.1 の足した 3 件が落ちることを確かめる。1.2 は変更前後とも通る形で、64 MiB のままなら変更後に落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/constants.ts`: 既定を `DEFAULT_MAX_FILE_SIZE_MIB`（200）と `DEFAULT_MAX_DOWNLOAD_SIZE_MIB`（50）に分ける
- [x] 2.2 `src/utils/error-handler.ts`: 文の照合で来る `FILE_TOO_LARGE` の `hint` に 2 つの既定を別々に書く
- [x] 2.3 README（英語・日本語）の環境変数の表・設定例・`FILE_TOO_LARGE` の行
- [x] 2.4 CHANGELOG・版（0.27.0 案）
- [x] 2.5 変更前後の `tools/list` を比べ、18 ツールとも同じであることを確かめる
- [x] 2.6 CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check`）が Node 22 で終了コード 0（Node 24 は PR の CI で確かめる）

## 3. 承認と取り込み（人が判断する）

- [x] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [x] 3.2 `openspec archive raise-default-file-size-limit`
- [ ] 3.3 サイト（pdf-agent-stack）の `reference/error-codes.md` と reader のページを追随する
