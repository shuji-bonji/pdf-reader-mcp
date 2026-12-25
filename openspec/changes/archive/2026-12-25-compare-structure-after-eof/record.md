# record: compare-structure-after-eof

書式は PDF family の計画（pdf-agent-stack `docs/specs/31`）§8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| 版 | pdf-reader-mcp 0.51.0 → 版は人が決める（案 0.52.0）/ @normativepdf/recover 0.3.0（変えない）/ Claude Code（モデル claude-fable-5-2）/ 2026-12-26 |
| きっかけ | 公開版（pdf-trust-skill 0.12.1・pdf-verify-mcp 0.48.0・pdf-reader-mcp 0.51.0）で、増分更新の途中で切れた PDF を pdf-trust の手順どおりに監査した。「2 つのファイルを比べる」で使う `compare_structure` が `Has Signatures: true / false` だけを返し、片方が前の版として読まれたことが応答に出なかった |
| PR の切り方 | 1 本（#153）。提案 → 承認 → 受入テスト → 実装 → archive |
| 人が判断した箇所 | (1) 見つけた 5 点を reader も含めて直す。(2) 提案の 3 点（`scope.file1`・`scope.file2` の下に置く・要求は `common-errors` に足す・版の案）は案のまま承認。(3) `approved`・`pr` の記入 |
| 仕様と実装のずれ | 0 件 |
| エージェントが仕様に無い振る舞いを実装した件数 | 0 件。値は `afterEofOfFile`（020 の 8 ツールと同じ関数）から取り、結果の `scope` に足す。比べる処理は変えていない。JSON の鍵の順は `file1`・`file2`・`scope`・`diffs`…（`scope` が無いときは今までの並び） |
| テスト | `tests/e2e/52-compare-structure-after-eof.test.ts` の 6 件。変更前の `src/` で 4 件が落ちた。落ちなかった 2 件は「比べた値は変えない」と「どちらも当たらない」 |
| 公開版との比較 | 0.51.0（npm）とこの版で、切っていない検体 5 個の組 25 通り × 2 形式 = 50 応答が同じ。切っていない 2 個 × 切った 4 個（相互参照表・相互参照ストリーム・2 つ目の署名の途中・`%%EOF` の後ろが 4 バイト）の 8 応答は、`scope.file2` が増えたほかは同じ |
| 対象の外に残したもの | 相互参照表を作り直して読んだファイル（`scope.crossReference`）を `compare_structure` がどう書くか。020 の 8 ツールと `compare_structure` 以外への `scope.afterEof`。どちらも #148 の残り |
| CI の一覧 | check・typecheck・build・`openspec validate --all`・`spec-ids check`・`spec-ids pr-scope` が終了コード 0。`npm test` と `npm run test:e2e` は、クラウドのプロキシーで落ちる `SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする` の 1 件を除いて通過（main でも同じ） |
