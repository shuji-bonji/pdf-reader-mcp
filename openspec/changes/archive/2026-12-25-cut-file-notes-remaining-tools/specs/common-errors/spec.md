## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-022 残りの 11 ツールも、作り直した相互参照表で読んだことを書く

`get_page_count`・`get_metadata`・`read_images`・`render_page`・`inspect_annotations`・`inspect_tags`・`inspect_struct_parents`・`inspect_form`・`inspect_signatures`・`extract_tables`・`extract_structured_text` は、相互参照表を作り直して読んだファイルの結果を返すとき、JSON の `scope.crossReference` に、SPEC-READER-COMMON-ERRORS-018 が同じファイルに書く `{ status: "rebuilt", reason }` を書く（SHALL）。Markdown の応答には、018 と同じ 1 行を書く（SHALL）。

JSON を返さない `read_images`・`render_page` は、本文の文字の部分にその行を書く（SHALL）。`get_page_count` は JSON のときだけ書き、数値だけの応答は変えない（SHALL）。相互参照表を書かれたとおりに読めたファイルでは、`scope.crossReference` も行も書かない（SHALL）。返す数と内容は、この項目によって変えない（SHALL）。

#### Scenario: 相互参照表だけが壊れたファイルの JSON

- **WHEN** 相互参照表の先頭の `xref` を別の文字に書き換えた、オブジェクトのそろったファイルを、JSON を返す 9 ツールのそれぞれに JSON で渡す
- **THEN** どれも `isError` は `true` でなく、`scope.crossReference.status` は `rebuilt`、`scope.crossReference.reason` は空でない文字列

#### Scenario: Markdown と文字の部分にも書く

- **WHEN** 同じファイルを、`get_page_count` を除く 10 ツールのそれぞれに、Markdown または既定の形で渡す
- **THEN** どれも本文に、相互参照表を作り直して読んだことを書いた行がある

#### Scenario: get_page_count の数値だけの応答は変えない

- **WHEN** 同じファイルを `get_page_count` に `responseFormat` 無しで渡す
- **THEN** 本文はページ数の数値だけ

#### Scenario: 途中で切れたファイルの結果

- **WHEN** カタログより後ろで切った、`startxref` の無いファイルを `inspect_form`・`inspect_signatures`・`inspect_tags` に JSON で渡す
- **THEN** どれも `scope.crossReference.status` は `rebuilt`

#### Scenario: 壊れていないファイルでは書かない

- **WHEN** 書き換える前のファイルを 11 ツールのそれぞれに渡す
- **THEN** どの応答にも `scope.crossReference` が無く、相互参照表を作り直したことを書いた行が無い

### Requirement: SPEC-READER-COMMON-ERRORS-023 残りの 10 ツールも、最後の %%EOF の後ろにバイトがあることを書く

`get_page_count`・`get_metadata`・`read_images`・`render_page`・`inspect_annotations`・`inspect_tags`・`inspect_struct_parents`・`inspect_form`・`extract_tables`・`extract_structured_text` は、SPEC-READER-COMMON-ERRORS-020 の条件（最後の `%%EOF` の後ろに空白でないバイトがある）に当たるファイルの結果を返すとき、JSON の `scope.afterEof` に、020 が同じファイルに書く `{ bytes, objects, reason }` を書く（SHALL）。Markdown の応答には、020 と同じ 1 行を書く（SHALL）。

JSON を返さない `read_images`・`render_page` は、本文の文字の部分にその行を書く（SHALL）。`get_page_count` は JSON のときだけ書き、数値だけの応答は変えない（SHALL）。条件に当たらないファイルでは、`scope.afterEof` も行も書かない（SHALL）。返す数と内容は、この項目によって変えない（SHALL）。

#### Scenario: 増分更新の途中で切れたファイルの JSON

- **WHEN** 増分更新を足した文書を、足した分の 2 つ目の `startxref` より前で切って、JSON を返す 8 ツールのそれぞれに JSON で渡す
- **THEN** どれも `scope.afterEof.objects` は 1 以上、`scope.afterEof.reason` に `%%EOF` と `incremental update` がある

#### Scenario: Markdown と文字の部分にも書く

- **WHEN** 同じファイルを、`get_page_count` を除く 9 ツールのそれぞれに、Markdown または既定の形で渡す
- **THEN** どれも本文に `%%EOF` を含む行がある

#### Scenario: 返す内容は前の版のまま

- **WHEN** 同じファイルと、切る前の 1 つ目の版だけのファイルを `inspect_tags` と `inspect_form` に JSON で渡す
- **THEN** `scope.afterEof` を除いた応答は 2 つのファイルで同じ

#### Scenario: 壊れていないファイルでは書かない

- **WHEN** 壊れていない文書と、増分更新が完結している文書を 10 ツールに渡す
- **THEN** どの応答にも `scope.afterEof` が無く、本文に `%%EOF` を含む行が無い

### Requirement: SPEC-READER-COMMON-ERRORS-024 compare_structure は、作り直した相互参照表で読んだファイルを、ファイルごとに書く

`compare_structure` は、2 つのファイルのどちらかを、相互参照表を作り直して読んだとき、JSON の `scope.file1.crossReference`・`scope.file2.crossReference` のうち、当たるファイルの分に、SPEC-READER-COMMON-ERRORS-018 がそのファイルに書く `{ status: "rebuilt", reason }` を書く（SHALL）。Markdown の応答には、当たるファイルごとに、ファイル名と同じことを 1 行書く（SHALL）。当たらないファイルには書かず、`afterEof`（SPEC-READER-COMMON-ERRORS-021）にも当たらないファイルの鍵は書かない（SHALL）。`diffs`・`fontComparison`・`summary` は、この項目によって変えない（SHALL）。

#### Scenario: 片方の相互参照表が壊れたファイル

- **WHEN** 壊れていない文書を `filePath1` に、同じ文書の相互参照表の先頭の `xref` を別の文字に書き換えたファイルを `filePath2` に、JSON で渡す
- **THEN** `scope.file2.crossReference.status` は `rebuilt` で、`scope.file1` は無い

#### Scenario: Markdown の応答にも書く

- **WHEN** 同じ 2 つのファイルを Markdown で渡す
- **THEN** 本文に、2 つ目のファイルの名前と、相互参照表を作り直して読んだことを書いた行がある

#### Scenario: どちらも当たらない

- **WHEN** 壊れていない 2 つの文書を JSON で渡す
- **THEN** 応答に `scope` が無い

### Requirement: SPEC-READER-COMMON-ERRORS-025 summarize は、Metadata の参照先がファイルに無いことを INTERNAL_ERROR で返さない

`summarize` は、相互参照表を作り直して読んだファイルで、カタログの `/Metadata` の参照先がファイルに無いとき、`scope.xmpDeclarations` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。`code` を `INTERNAL_ERROR` にせず、`reason` に `/Metadata` が null と書かれているとは書かない（SHALL）。`declaredConformance` は `null` のままにする（SHALL）。相互参照表を書かれたとおりに読めたファイルでの `scope.xmpDeclarations` は変えない（SHALL）。

#### Scenario: Metadata のストリームより前で切れたファイル

- **WHEN** カタログが `/Metadata` を参照で持つ文書を、カタログより後ろ、その参照先より前で切り、`startxref` の無いファイルを JSON で渡す
- **THEN** `scope.xmpDeclarations.status` は `failed`、`code` は `INVALID_PDF`、`missingObjects` に参照先のオブジェクト番号があり、`reason` は `null` を含まない

#### Scenario: Metadata のストリームより後ろで切れたファイル

- **WHEN** 同じ文書を `/Metadata` の参照先より後ろで切り、`startxref` の無いファイルを JSON で渡す
- **THEN** `scope.xmpDeclarations.status` は `read`
