# 記録: actual-text-parent-tree

- 版: 実装の時点で pdf-reader-mcp 0.40.0（main `7fb1f79`）。OpenSpec 1.14.1。pdfjs-dist 4.10.38。proposal の版の案は 0.41.0 だったが、0.41.0 は #116・#117 で先に公開されたので 0.42.0 になる（リリース時に決める）
- きっかけ: #77 の段 1。仕様 PR は #115（2026-12-19 承認・マージ）
- 人が判断した箇所（2026-12-19、#115 の承認）: proposal の「決めたこと」の 4 点（親ツリーを根拠にする・段 1 を先に・段 3 は段 2 の後・しきい値 100 ページ）
- 受入テスト: `tests/e2e/39-actual-text.test.ts`（13 件。Scenario 7 件と、003 の残りの理由 4 つ・フォーム XObject・search_text の pages・Markdown の行）。検体は `tests/e2e/actual-text-specimens.ts` でオブジェクトの本文から組み立てる（tasks は pdf-lib と書いていたが、親ツリーの配列から項目を抜く・/P を書かないなどの壊れた形を直接書けるので、34・38 と同じ作りにした）
- 実装を外して（`src/` を main に戻して）受入テストが落ちることを確かめた: 13 件すべて落ちる。ただし落ちる理由は `extractTextWithScope` が main に無いことで、振る舞いの違いで落ちることは確かめていない
- 返す文字が変わらないこと（tasks 4.1）: `scripts/golden.mjs` は `read_text` を `pages` なしでしか呼ばないので、この変更の経路を通らない。代わりに、`tests/fixtures` の 22 個と検体 3 個について、`read_text`（`extractText`）を `pages` なしと各ページ 1 つずつで呼び、main と出力を比べた（67 回、差 0）。そのうち親ツリーから作ったのは 9 ファイル、`encrypted-actualtext.pdf` は `/ParentTree` が無く `NO_PARENT_TREE`
- 実装の形: 範囲の各ページの内容ストリームを走査して MCID を集め（`content-stream-service` の `MarkedContentEvent` に `mcid` と `form` を足した）、003 の 2・6 をそこで見る。配列は `lookupNumberTree` で鍵ごとに引く。抽出の後、pdfjs が返した MCID が親ツリーで答えた集合に無ければ（003 の 3）、全体を歩いて作り直し、抽出をやり直す
- 確かめていないこと: tasks 4.2（S1000D Issue 4.2 での時間としきい値の測り直し）。検体が手元の Mac にしか無い
- 仕様と実装のずれ: 無し。読めない `/ParentTree` の配列や数の木の例外は `NO_PARENT_TREE` にまとめている（003 の 1「読めない」に当たる）
