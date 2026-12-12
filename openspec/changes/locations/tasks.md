# Tasks

## 0. 前提

- [x] 0.1 方針は人が決めている（2026-12-12。読める場所の設定は必須、設定ファイルのキーは 3 サーバーで共有、版は 0.35.0）。ブランチは `fix/allowed-dirs`（PR #89）
- [x] 0.2 同日、人が場所の決め方を改めた（第 2 版。s1000d-stack にそろえ、`allowedDirs` をやめて入力の置き場所 `PDF_INPUT_DIRS`・`inputDirs` と出力先 `PDF_OUTPUT_DIR`・`outputDir` に分ける。相対パスはこの 2 つを基準に解決する。pdf-writer-mcp 0.34.0 の `allowedDirs` は読み替えず警告だけ出す）。変更名を `allowed-dirs` から `locations` に改めた

## 1. 受入テスト

- [x] 1.1 `tests/e2e/32-locations.test.ts` を足す。名前を「SPEC-READER-LOCATIONS-<3 桁> <Scenario 名>」で始める。`tests/e2e/18-common-errors.test.ts` の相対パスのテストを直し、2 件足す
- [x] 1.2 検査を外した `src/` で落ちることを確かめる（絶対パスの判定を外すと 7 件、入口の解決を外すと 7 件が落ちた）

## 2. 実装

- [x] 2.1 `src/services/locations.ts`（verify・writer と同じファイル）を足す。`tools/index.ts` の `resolvingPaths` で、ハンドラを呼ぶ前に `file_path`・`file_path_1`・`file_path_2` を解決する。`validatePdfPath` の最後でも確かめる。`handleStructuredError` で `detail` のキーを snake_case（`input_dirs`・`output_dir`・`candidates`・`config_path`）にする
- [x] 2.2 `instructions` の先頭と起動時の標準エラーで知らせる。`file_path` の説明に相対パスを書く
- [x] 2.3 テストの準備（`tests/helpers/locations-setup.ts`。`vitest.config.ts` と `tests/e2e/vitest.config.ts`）で一時ディレクトリとリポジトリを入力の置き場所にする。`tests/tier1/utils.test.ts` の `/path/to/file.pdf` を一時ディレクトリの下のパスに直す
- [x] 2.4 README（英語・日本語）、`SECURITY.md`、CHANGELOG

## 3. 確認

- [x] 3.1 CI の一覧と `openspec validate --all`・`spec-ids check` が終了コード 0（`SPEC-READER-READ-URL-004` の「大文字と末尾の点」の 1 件は、この変更の前からこのコンテナで落ちる。`localhost.` の名前解決による）
- [ ] 3.2 人が proposal.md に `approved` と `pr` を書き、`openspec archive locations` の commit を足す
- [ ] 3.3 `npm version minor`（0.35.0）、署名、push、タグ、公開は人が行う
