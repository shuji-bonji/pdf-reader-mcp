# Tasks

## 0. 前提

- [x] 0.1 方針は人が決めている（2026-12-12。許可フォルダーは必須、設定ファイルのキーは 3 サーバーで共有、版は 0.35.0）。ブランチは `fix/allowed-dirs`

## 1. 受入テスト

- [x] 1.1 `tests/e2e/32-allowed-dirs.test.ts` を足す。名前を「SPEC-READER-ALLOWED-DIRS-<3 桁> <Scenario 名>」で始める
- [x] 1.2 検査を外した `src/` で落ちることを確かめる（11 件中 6 件が落ちた）

## 2. 実装

- [x] 2.1 `src/services/allowed-dirs.ts`（writer 0.34.0・verify 0.36.0 と同じ規則）を足し、`validatePdfPath` の最後で呼ぶ。`compare_structure` は引数の名前を渡して先に確かめる
- [x] 2.2 `instructions` の先頭と起動時の標準エラーで知らせる
- [x] 2.3 テストの準備（`tests/helpers/allowed-dirs-setup.ts`。`vitest.config.ts` と `tests/e2e/vitest.config.ts`）で一時ディレクトリとリポジトリを許可する。`tests/tier1/utils.test.ts` の `/path/to/file.pdf` を一時ディレクトリの下のパスに直す
- [x] 2.4 README（英語・日本語）、`SECURITY.md`、CHANGELOG

## 3. 確認

- [x] 3.1 CI の一覧と `openspec validate --all`・`spec-ids check` が終了コード 0（`SPEC-READER-READ-URL-004` の「大文字と末尾の点」の 1 件は、この変更の前からこのコンテナで落ちる。`localhost.` の名前解決による）
- [ ] 3.2 人が proposal.md に `approved` と `pr` を書き、`openspec archive allowed-dirs` の commit を足す
- [ ] 3.3 `npm version minor`（0.35.0）、署名、push、タグ、公開は人が行う
