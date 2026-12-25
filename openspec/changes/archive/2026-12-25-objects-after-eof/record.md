# record: objects-after-eof

書式は PDF family の計画（pdf-agent-stack `docs/specs/31`）§8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| 版 | pdf-reader-mcp 0.50.0 → 版は人が決める（案 0.51.0）/ @normativepdf/recover ^0.2.3 → ^0.3.0 / normativepdf 0.15.0（変えない）/ Claude Code（モデル claude-fable-5-2）/ 2026-12-26 |
| きっかけ | #151。署名フィールドを足した増分の途中で切れたファイルに、0.49.0 の `inspect_signatures` が `totalFields: 0`・`No AcroForm found` と答え、読んだのが前の版であることが応答のどこにも出なかった |
| PR の切り方 | 1 本（#152）。提案 → 承認 → 実装 → archive。前段は recover#8（`scope.afterEof`）、並びは pdf-verify-mcp#93（判定） |
| 人が判断した箇所 | (1) 数は変えず、`scope` と `note` に書く。`N G obj` の無いバイトも返す（2026-12-26）。(2) 提案の 4 点（対象は 8 ツール・書く条件は `bytes` が 1 以上・`reason` を置く・版の案）は案のまま承認。(3) `approved`・`pr` の記入 |
| 仕様の確認 | Mac の pdf-spec-mcp 0.15.0 で ISO 32000-2 の §7.5.5・§7.5.6 を引いた。`%%EOF` の後ろにバイトがあるファイルを、読む側がどう扱うかを定めた文は無い。reader は観測を返し、「増分更新が途中で切れた」は `reason` に見立てとして書く |
| 仕様と実装のずれ | 0 件 |
| エージェントが仕様に無い振る舞いを実装した件数 | 0 件。値は、ツールのハンドラーで `openPdf`（読み込みは共有）から取り、結果の `scope` に足す。8 ツールの読みそのものは変えていない |
| テスト | e2e 701 → 731 件（`tests/e2e/51-objects-after-eof.test.ts` の 30 件）。recover 0.3.0 を入れた変更前の `src/` で 21 件が落ちた。落ちなかった 9 件は「壊れていないファイルでは書かない」の 8 件と「壊れていない無署名の文書は今までどおり」の 1 件 |
| 公開版との比較 | 0.50.0（npm）とこの版で、検体 33 個 × 8 ツール × 2 形式 = 528 応答を比べた。切っていない 29 個の 464 応答は同じ。違う 64 は、増分更新の途中で切った 4 個（相互参照表・相互参照ストリーム・暗号化・writer の出力）の全応答 |
| 🔴 分からないままのこと | 前の版の `%%EOF` ちょうどで切れたファイルは、後ろにバイトが無いので、完全なファイルと見分けられない。後ろのオブジェクトは数えるだけで、読んでいない |
| 対象の外に残したもの | 8 ツール以外（`inspect_form`・`inspect_annotations`・`inspect_tags`・`extract_tables` など）は `scope.afterEof` を返さない。#148 の残り（6 ツールへの `scope.crossReference`）と合わせて、後の変更 |
| CI の一覧 | check:engines・check・typecheck・build・check:public-types・`openspec validate --all`・`spec-ids check`・`spec-ids pr-scope` が終了コード 0。`npm test` と `npm run test:e2e` は、クラウドのプロキシーで落ちる `SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする` の 1 件を除いて通過（main でも同じ） |
| 確かめていないこと | Acrobat での表示 |
