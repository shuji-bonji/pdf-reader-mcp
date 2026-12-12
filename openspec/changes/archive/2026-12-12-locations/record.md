# record: locations

PDF family の OpenSpec + spec-ids 導入（pdf-agent-stack `docs/specs/31`）のもとでの記録です。書式は計画 §8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| きっかけ | `read_url` と pdf-writer-mcp `attach_file` の外部報告（2026-12-11）への対応で、別の変更として残した `file_path` の制限 |
| 版 | OpenSpec 1.14.1 / pdf-reader-mcp 0.34.1 → 0.35.0（提案）/ Claude（claude.ai、モデル claude-opus-5-5）/ 2026-12-12 |
| PR の切り方 | ブランチ `fix/allowed-dirs`（PR #89）。最初の commit は `allowedDirs` 1 つの規則（変更名 `allowed-dirs`）。同日の人の決定（第 2 版、s1000d-stack にそろえる）で、同じブランチに commit を重ねて目的別の場所に作り直し、変更名を `locations` に改めた。`approved`・`pr` の記入と archive は人が行う |
| 人が判断した箇所 | (1) 読める場所の設定を必須にする。(2) 設定ファイルと環境変数の名前を 3 サーバーで共有する。(3) 版を 0.35.0 にする。(4) 場所を入力の置き場所（`PDF_INPUT_DIRS`）と出力先（`PDF_OUTPUT_DIR`）に分け、相対パスはその 2 つを基準に解決し、0.34.0 の `allowedDirs` は読み替えない（第 2 版） |
| 仕様と実装のずれ | 0 件 |
| テスト | `tests/e2e/32-locations.test.ts` 18 件と `tests/e2e/18-common-errors.test.ts` の追加 2 件。絶対パスの場所の判定を外すと 7 件、入口の相対パスの解決を外すと 7 件が落ちた。既存のテストは、テストの準備で一時ディレクトリとリポジトリを入力の置き場所にした。`tests/tier1/utils.test.ts` の `/path/to/file.pdf` を一時ディレクトリの下に直した |
| ゲート | `npm run test:fixtures` の後、test（Node 22、707 件通過）と test:e2e（491 件通過）で 1 件だけ落ちる: `SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする`。この変更の前の main でも同じく落ちる（このコンテナで `localhost.` が名前解決できないため）。typecheck・check・build・check:engines・check:public-types・openspec validate --all・spec-ids check は終了コード 0 |
