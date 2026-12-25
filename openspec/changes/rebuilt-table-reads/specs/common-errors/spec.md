## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-018 作り直した相互参照表で読んだ結果には、そのことを書く

`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize` は、相互参照表を作り直して読んだファイルの結果を返すとき、JSON の `scope.crossReference` に `{ status: "rebuilt", reason }` を書く（SHALL）。`reason` は相互参照表を読めなかった理由の文である（SHALL）。Markdown の応答には、相互参照表を作り直して読んだことを 1 行書く（SHALL）。相互参照表を書かれたとおりに読めたファイルでは、`scope.crossReference` も Markdown の行も書かない（SHALL）。

#### Scenario: 途中で切れたファイルの結果

- **WHEN** カタログより後ろで切った、`startxref` の無いファイルを、7 ツールのそれぞれに JSON で渡す
- **THEN** `isError` は `true` でなく、`scope.crossReference.status` は `rebuilt`、`scope.crossReference.reason` は空でない文字列

#### Scenario: Markdown の応答

- **WHEN** 同じファイルを `inspect_structure` に Markdown で渡す
- **THEN** 本文に、相互参照表を作り直して読んだことを書いた行がある

#### Scenario: 切っていないファイル

- **WHEN** 切る前のファイルを 7 ツールのそれぞれに JSON で渡す
- **THEN** 応答に `scope.crossReference` が無い

### Requirement: SPEC-READER-COMMON-ERRORS-019 locate_objects は、切れたファイルに無い番号を「解放された」と書かない

`locate_objects` は、相互参照表を作り直して読んだファイルで、指定した番号のオブジェクトが見つからないとき、`found` を `false` にし、`reason` に、ファイルが途中で切れていて、その番号のオブジェクトが読めた範囲に無いことを書く（SHALL）。この `reason` に、後の版で解放されたオブジェクトの説明を書かない（SHALL）。相互参照表を書かれたとおりに読めたファイルでの `reason` は変えない（SHALL）。

#### Scenario: 切れた位置より後ろにあった番号

- **WHEN** 途中で切れたファイルと、切る前のファイルにはあって切れたファイルには無いオブジェクト番号を渡す
- **THEN** その番号の `found` は `false` で、`reason` は `freed` を含まず、ファイルが切れていることを書いている

#### Scenario: 切っていないファイルに無い番号

- **WHEN** 切る前のファイルと、どこにも無いオブジェクト番号を渡す
- **THEN** `reason` は今までと同じ文である
