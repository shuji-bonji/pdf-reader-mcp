# Record

- 版の案: 0.46.2
- 見つけた経緯: plugin 経由の試用（2026-12-21）で、reader の説明のツール数が古いことに気づいた。数え直すと、common-errors 003 の「17 ツール」は、0.36.0 と 0.45.0 で増えた 2 つを含んでいなかった（2026-12-24）
- 人が判断した箇所: 古いツール数を直す PR を作ること（本人、2026-12-24 01:31 JST）。2 つのツールの扱いは「例外として 2 つを名指しする」（本人、2026-12-24 01:35 JST）。承認コミット 4a6cb68
- 仕様と実装のずれ: 003 は「ファイルを受け取るツール」の数を 17 と書いたまま、ツールが 19 に増えていた。増えた 2 つは途中で切れたファイルに結果を返す
- 仕様を書く途中で分かったこと: 2 つのツールが切れたファイルに結果を返すのは、作り直した相互参照表からカタログを読めたときだけ。tests/e2e の truncated（simple.pdf の先頭 3 分の 1）ではカタログが読めず、2 つとも INVALID_PDF を返す。カードを出した時点ではこれを区別していなかった
- 確認: `npx vitest run --config tests/e2e/vitest.config.ts tests/e2e/18-common-errors.test.ts` 20 件通過、`npx vitest run tests/tier1/tools-list.test.ts` 3 件通過、`npx openspec validate file-tools-invalid-pdf --strict`・`npx spec-ids check` 通過
