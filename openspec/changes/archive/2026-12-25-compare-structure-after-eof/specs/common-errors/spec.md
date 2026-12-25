## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-021 compare_structure は、最後の %%EOF の後ろにバイトがあるファイルを、ファイルごとに書く

`compare_structure` は、2 つのファイルのどちらかが SPEC-READER-COMMON-ERRORS-020 の条件（最後の `%%EOF` の後ろに空白でないバイトがある）に当たるとき、JSON の `scope.file1.afterEof`・`scope.file2.afterEof` のうち、当たるファイルの分に `{ bytes, objects, reason }` を書く（SHALL）。3 つの値は、020 がそのファイルに書く値と同じにする（SHALL）。Markdown の応答には、当たるファイルごとに、ファイル名と同じことを 1 行書く（SHALL）。当たらないファイルの鍵は書かず、どちらも当たらないときは `scope` も Markdown の行も書かない（SHALL）。`diffs`・`fontComparison`・`summary` は、この項目によって変えない（SHALL）。

#### Scenario: 片方が増分更新の途中で切れたファイル

- **WHEN** 増分更新を足した文書を `filePath1` に、同じ文書を足した分の 2 つ目の `startxref` より前で切ったファイルを `filePath2` に、JSON で渡す
- **THEN** `scope.file2.afterEof.objects` は 1 以上、`scope.file2.afterEof.reason` に `%%EOF` と `incremental update` があり、`scope.file1` は無い

#### Scenario: Markdown の応答にも書く

- **WHEN** 同じ 2 つのファイルを Markdown で渡す
- **THEN** 本文に、2 つ目のファイルの名前と `%%EOF` を含む行がある

#### Scenario: 比べた値は変えない

- **WHEN** 切ったファイルと、切る前の 1 つ目の版だけのファイルを、それぞれ同じ相手と比べる
- **THEN** `scope` を除いた応答は、ファイル名と `File Size` の行のほかは同じ

#### Scenario: どちらも当たらない

- **WHEN** 壊れていない 2 つの文書を JSON で渡す
- **THEN** 応答に `scope` が無い
