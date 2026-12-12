# record: allowed-dirs

PDF family の OpenSpec + spec-ids 導入（pdf-agent-stack `docs/specs/31`）のもとでの記録です。書式は計画 §8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| きっかけ | `read_url` と pdf-writer-mcp `attach_file` の外部報告（2026-12-11）への対応で、別の変更として残した `file_path` の制限 |
| 版 | OpenSpec 1.14.1 / pdf-reader-mcp 0.34.1 → 0.35.0（提案）/ Claude（claude.ai、モデル claude-opus-5-5）/ 2026-12-12 |
| PR の切り方 | ブランチ `fix/allowed-dirs` に 1 commit。提案は人の決定（2026-12-12 11:42、許可フォルダーは必須）の後に書き、実装まで進めた。`approved`・`pr` の記入と archive は人が行う |
| 人が判断した箇所 | (1) 許可フォルダーを必須にする。(2) 設定ファイルのキー `allowedDirs` を 3 サーバーで共有する。(3) 版を 0.35.0 にする |
| 仕様と実装のずれ | 0 件 |
| テスト | `tests/e2e/32-allowed-dirs.test.ts` 11 件。検査を外すと 6 件が落ちた。既存のテストは、テストの準備で一時ディレクトリとリポジトリを許可した。`tests/tier1/utils.test.ts` の `/path/to/file.pdf` を一時ディレクトリの下に直した |
| ゲート | `npm run test:fixtures` の後、test（Node 22）で 1 件だけ落ちる: `SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする`。この変更の前の main でも同じく落ちる（このコンテナで `localhost.` が名前解決できないため）。typecheck・check・openspec validate --all・spec-ids check は終了コード 0 |
