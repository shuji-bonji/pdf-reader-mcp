# 記録: camel-case-arguments

- 版: 提案の時点で pdf-reader-mcp 0.38.0（main `5743fc2`）。実装は 0.39.0 の案。旧名を断るのは 0.40.0
- きっかけ: pdf-agent-stack#75（family の引数の名前の書き方がサーバーごとに違う）
- 人が判断した箇所（2026-12-19）: 1 語の引数はそのまま。`compare_structure` は `filePath1`・`filePath2`。#74 より #75 を先にする。旧名を使ったときの印は `content` の最後の text の項目と stderr の 1 行。新しい名前と旧名を両方渡されたら、値が同じなら受け付け、違えば `INVALID_ARGUMENT`（`CONFLICTING_ARGUMENTS`）。0.39.0 で受け付け、次の minor で断る
- 受入テスト（`tests/e2e/35-argument-names.test.ts`）を先に書き、実装の前に 7 件すべてが落ちることを確かめた。旧名の層だけを外すと 002〜004 の 4 件が落ちる（001 の 2 件と「新しい名前で呼んだときは項目を足さない」は名前の置き換えだけで通る）
- 実装: zod スキーマは `.strict()` で、SDK はハンドラより先に `~standard.validate` で引数を検査する。そのため旧名の層は `registerTool` に渡すスキーマの `~standard.validate` を包み、検査の前に旧名を新しい名前に移す（`src/tools/legacy-arguments.ts`）。`~standard.jsonSchema` は元のものを使うので、`tools/list` には旧名が出ない。旧名の扱いは検査の結果のオブジェクトをキーにした WeakMap でハンドラの包みに渡す。包みはパスの解決より先に動く
- `scripts/golden.mjs`（tests/fixtures の 22 件、`--format json` と `markdown`）で 0.38.0 と比べた。違いは `corrupted.pdf` の `compare_structure#self`・`#ref` の `error` の文の引数名（`file_path_1` → `filePath1`）だけ
- 仕様と実装のずれ: 無し
- 確かめていないこと: veraPDF コーパスでの golden の A/B。応答の項目名（verify の `file_path` など）は命名規則の側で扱う
