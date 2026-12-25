# 記録

## 承認

本人が 2026-12-25 に承認した（`approved: 2026-12-25`・`pr: 150`）。「人が判断すること」の 4 点は、
提案のおすすめのまま進めた。

## 確かめたこと（2026-12-25）

- 受入テスト `tests/e2e/50-rebuilt-table-reads.test.ts` の 28 件。修正前の `src` では 19 件が落ちる。
  残りの 9 件は「切っていないファイルの応答は変わらない」を確かめるテストで、修正前も通る。
- 公開版 0.49.0 と、この変更の `dist` を stdio で起動し、切っていないファイル 28 個
  （`tests/fixtures` の 23 個、署名つき 2 個、暗号化 1 個、古い `startxref` から読めるファイル 1 個、
  増分更新の途中で切れたファイル 1 個）に 7 ツールを JSON と Markdown で呼んだ。
  392 個の応答はすべて同じ文字列だった。
- pdf-writer-mcp で作った 4 ページのタグ付き PDF を 30% で切った検体:
  `inspect_fonts` は `fonts`・数が `null`、`scope.fonts.missingObjects` は `[127]`。
  `inspect_catalog` は `outlines`・`metadata` が `unreadable` で `missingObjects` は `[116]`・`[111]`。
  `locate_objects` は、無い番号の理由に `freed` と書かない。
- `npm test`: 944 件通過・2 件スキップ・1 件失敗。`npm run test:e2e`: 698 件通過・2 件スキップ・1 件失敗。
  失敗は `SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする` で、クラウドの
  プロキシーが原因である（main でも同じ。CI では通る）。

## 実装で決めたこと

- `scope.crossReference` を書く条件は、recover の `DocumentScope.reconstructed` が `true` のとき。
  `recovered` が `true` でも `reconstructed` が `false` のファイル（古い `startxref` から読めたもの）には書かない。
- `reason` は recover の `refusal`（相互参照表を読めなかった理由の文）をそのまま使う。
- `read_text`・`search_text`・`summarize` は pdfjs で読むので、`scope.crossReference` のために
  recover でもう一度ファイルを開く。開けなかったときは項目を書かない（理由はほかの項目が返す）。
- `inspect_catalog` で `missingObjects` を書く範囲: catalog の `/Outlines`・`/OCProperties`・`/Names`・
  `/Metadata`・`/OpenAction`・`/AA` の参照先、`/Names` の `/EmbeddedFiles`・`/Dests`・`/JavaScript` の
  参照先、名前の木の `/Names`・`/Kids` とその要素、しおりの `/First`・`/Next`。
  しおりの項目や名前の木の節が 1 つでも無いときは、途中までの数を返さない
  （`outlines`・`embeddedFiles` は `unreadable`、`names.dests`・`names.javaScript` は `null`）。
- 書かない範囲: アクション辞書の中の参照（`/Next` の連なり、行き先の配列）、添付のファイル指定辞書の中の参照
  （`/EF` のストリーム）。これらは今までどおり、読めなかった値を `null` で返す
  （添付の葉が無いときは `embeddedFiles.unreadable` に数える）。`0` や「null と書かれている」という理由は返さない。
- 理由の文は「ファイルが途中で切れている」と断定しない。相互参照表を作り直したことは分かるが、
  切れたのか、表だけが壊れていて参照が宙に浮いているのかは、ファイルからは分からない
  （"the file may be cut short"）。

## 残したこと

- 0.49.0 までに直した 6 ツールには `scope.crossReference` を書いていない（提案の判断 2）。
- 増分更新の途中で切れ、前の版の `startxref` が残るファイルは pdf-reader-mcp#151。
- `summarize` の `scope.xmpDeclarations` が `INTERNAL_ERROR` になる点（#148）。
