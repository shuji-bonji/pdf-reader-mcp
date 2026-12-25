# Record

- 版: 0.49.0
- 見つけた経緯: 公開版 0.48.1 の試用（2026-12-25 JST）。0.47.1 でも同じ結果だった
- 本人の承認: 93e8901（2026-12-25 JST）。「人が判断すること」の 3 点はおすすめの案のまま
- 実装: `src/utils/response-limit.ts` の `pagesFor` が、返した要素のページを引かずに `omittedPages` を書き、返した要素もあるページを `partlyReturnedPages` に書く。案内（`pagesHint`）は、切った一覧のページの全体と `omittedPages` が同じときに、同じ範囲を渡す手を書かない。`extract_structured_text` は、`extractability` を外しても収まらないときは `elements` から切り（`first`）、`extractability` を返す要素のページの分にする（`amend`）。外せば収まるときは `extractability` だけを切り、`scope.notReturnedPages` を書かない（`scopePages`）
- 仕様の Scenario と検体: 005 の 2 つ目の Scenario は `pages: "1-12"` と書いているが、受入テストの検体（タグ付き PDF を直接組んだ 138 ページ・1,502 要素のもの）は 12 ページでは上限を超えないので、60 ページまでの範囲で、ページの途中で切れる呼び方を選んで確かめている
- 確認: 受入テスト 5 件（tests/e2e/48）は修正前のコードで 5 件とも落ち、修正後に通った。ユニット 919 件・e2e 673 件のうち、落ちたのは SPEC-READER-READ-URL-004 の 1 件だけ（サンドボックスで main でも落ちる）。試用の検体（pdf-writer-mcp で作った 60 個の表・17 ページ、138 ページの文書の `pages: "1-12"`）で `omittedPages` をたどり、表 60 個（8 回の呼び出し）、文字のある要素 120 個（4 回）が集まった。修正前は 56 個・111 個
