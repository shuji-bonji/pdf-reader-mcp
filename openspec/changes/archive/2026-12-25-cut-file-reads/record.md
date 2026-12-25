# Record

- 版: 0.49.0
- 見つけた経緯: 公開版 0.48.1 の試用（2026-12-25 JST）。Issue #148
- 人が判断した箇所: 案 A（カタログを読めたら結果を返し、読めなかった項目を必ず書く）。提案の時点ではコーディネーターの判断で、本人が 93e8901（2026-12-25 JST）で承認した。構造木の一部だけが欠けたときに読めた部分を返さない点も、おすすめの案のまま
- 実装: `src/services/struct-tree-walker.ts` の `missingStructObjects` が、作り直した相互参照表のときだけ、`/StructTreeRoot` から `/K` で辿る参照の参照先を確かめる（`/Type /MCR`・`/Type /OBJR` の先は辿らない）。`analyzeTags`・`extractTables`・`extractStructuredText` が、欠けた参照先があれば木と数を返さない
- この変更に入れなかったもの: `inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize` が、作り直した表で読んだことを応答にどう書くか。`summarize` の `scope.xmpDeclarations` が `INTERNAL_ERROR` になる点
- 確認: 受入テスト 5 件（tests/e2e/49）のうち 4 件は修正前のコードで落ち、修正後に 5 件とも通った（残る 1 件は、構造木がすべてファイルにあるときに今までどおり読めることの確認）。pdf-writer-mcp で作ったタグ付き PDF（12,086 バイト）を 30%・60% で切った検体で、`inspect_tags` は `scope.structureTree.status: "failed"`、`extract_tables` は `isTagged: true`・`tables: null`、90% で切った検体と、署名つきの検体を 90%・99% で切ったものは、今までどおり木と表を返した
