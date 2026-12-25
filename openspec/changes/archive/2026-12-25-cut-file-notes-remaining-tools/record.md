# record: cut-file-notes-remaining-tools

書式は PDF family の計画（pdf-agent-stack `docs/specs/31`）§8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| 版 | pdf-reader-mcp 0.52.0 → 版は人が決める（案 0.53.0）/ @normativepdf/recover 0.3.0（変えない）/ Claude Code（モデル claude-fable-5-2）/ 2026-12-26 |
| きっかけ | #148 の残り。`scope.crossReference` は 7 ツール、`scope.afterEof` は 8 ツールと `compare_structure` だけが返していた。main（099bde4）で 19 ツールを測ると、相互参照表の `xref` だけを壊したファイルには 19 ツール全部が結果を返し、12 ツールが作り直したことを書かなかった |
| PR の切り方 | 1 本（#154）。提案 → 承認 → 受入テスト → 実装 → archive |
| 人が判断した箇所 | (1) 次の作業としてこの変更を選んだ。(2) 提案の 5 点（1 本にまとめる・`get_page_count` は JSON だけ・`read_images` と `render_page` は文字の部分に 1 行・`compare_structure` は `scope.file1`・`scope.file2` の下・版の案）は案のまま承認。(3) `approved`・`pr` の記入 |
| 仕様と実装のずれ | 0 件 |
| エージェントが仕様に無い振る舞いを実装した件数 | 0 件。2 つの項目は `fileNotesOf`（`crossReferenceOf`・`afterEofOf` を 1 回の読みで呼ぶ）から取り、結果の `scope` に足す。ツールの読みそのものは変えていない |
| 既存のテストを変えた箇所 | `tests/e2e/27-read-once.test.ts` の期待値 3 行。`read_images` と `render_page` は recover の読み口を使っていなかったので、項目を書くために、範囲ごとの読み口を 1 回多く開く（ファイル全体は読まない）。ほかのツールは、同じ呼び出しの中で読み口を共有するので回数は変わらない |
| テスト | `tests/e2e/53-cut-file-notes-remaining-tools.test.ts` の 75 件。変更前の `src/` で 46 件が落ちた。落ちなかった 29 件は「壊れていないファイルでは書かない」「数値だけの応答は変えない」「返す内容は前の版のまま」「どちらも当たらない」など、今までどおりであることを確かめるもの |
| 公開版との比較 | 0.52.0（npm）とこの版を stdio で起動して比べた。切っていない検体 27 個（`tests/fixtures`、署名つき 3 個、暗号化 1 個）× 19 ツール × 2 形式 = 972 応答はすべて同じ。切った検体 6 個（30%・60%・90% で切ったもの、`xref` を壊したもの、増分の途中で切ったもの 2 個）の 216 応答のうち、違うのは 91。どれも、この変更の対象の 11 ツールと `compare_structure`、`summarize`（30% の検体の `xmpDeclarations`）である |
| 対象の外に残したもの | 切れたファイルを `INVALID_PDF` で断っているツール（pdfjs で読むツールと `compare_structure`、90% で切ったときの `extract_tables`）を、結果を返すように変えること |
| CI の一覧 | check・typecheck・build・`openspec validate --all`・`spec-ids check`・`spec-ids pr-scope` が終了コード 0。`npm test` と `npm run test:e2e` は、クラウドのプロキシーで落ちる `SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする` の 1 件を除いて通過（main でも同じ） |
