## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-003 PDF として読めないファイルは INVALID_PDF の所見として返す

ファイルが ISO 32000 の構造の条文に反していて書かれたとおりに読めないときは `code: "INVALID_PDF"` を返し、`INTERNAL_ERROR` で返さない（SHALL）。0 バイトのファイルと PDF でないファイル（§7.5.2、R-7.5.2-1）には、ファイルを受け取る 19 ツールのどれもこう返す。途中で切れたファイル（§7.5.5、R-7.5.5-2・R-7.5.5-3）には、`inspect_form`・`inspect_struct_parents` を除く 17 ツールがこう返す（2 つは SPEC-READER-COMMON-ERRORS-017）。`hint` に "This is a finding about the file, not a failure of this server" を書く（SHALL）。暗号化で読めない文書は `ENCRYPTED_PDF` で、ここに入らない。

#### Scenario: 0 バイトのファイルは 17 ツールとも INVALID_PDF

- **WHEN** ファイルを受け取るツールのうち `inspect_form`・`inspect_struct_parents` を除く 17 ツールのそれぞれに 0 バイトのファイルを渡す
- **THEN** どのツールも `code` は `INVALID_PDF` で、`hint` は所見であることを書いている

#### Scenario: PDF でないファイルは 17 ツールとも INVALID_PDF

- **WHEN** 同じ 17 ツールのそれぞれに、中身が英文のテキストのファイルを渡す
- **THEN** どのツールも `code` は `INVALID_PDF`

#### Scenario: 途中で切れた PDF は 17 ツールとも INVALID_PDF

- **WHEN** 同じ 17 ツールのそれぞれに、正しい PDF の先頭 3 分の 1 だけのファイルを渡す
- **THEN** どのツールも `code` は `INVALID_PDF`

#### Scenario: 0 バイトと PDF でないファイルは inspect_form と inspect_struct_parents も INVALID_PDF

- **WHEN** `inspect_form` と `inspect_struct_parents` に、0 バイトのファイルと、中身が英文のテキストのファイルを渡す
- **THEN** どちらも `code` は `INVALID_PDF` で、`hint` は所見であることを書いている

## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-017 途中で切れたファイルを読む 2 つのツール

`inspect_form` と `inspect_struct_parents` は、途中で切れたファイルを渡されると、相互参照表を作り直して読む。作り直した表からカタログを読めたときは、`isError: true` ではなく結果を返す（SHALL）。カタログを読めないときは、SPEC-READER-COMMON-ERRORS-003 と同じく `code: "INVALID_PDF"` を返す（SHALL）。`inspect_form` が読めた範囲の書き方は SPEC-READER-INSPECT-FORM-005・006 で決める。`inspect_struct_parents` が、作り直した表で読んだことを応答にどう書くかは、この要求では決めない。

#### Scenario: カタログより前で切れた PDF

- **WHEN** 正しい PDF の先頭 3 分の 1 だけで、カタログの辞書を含まないファイルを `inspect_form` と `inspect_struct_parents` に渡す
- **THEN** どちらも `code` は `INVALID_PDF`

#### Scenario: カタログより後で切れた PDF

- **WHEN** カタログ・ページツリー・ページの辞書の後で切れていて、相互参照表もトレーラーも `startxref` も無いファイルを `inspect_form` と `inspect_struct_parents` に渡す
- **THEN** どちらも `isError` は `true` でなく、`inspect_form` の `scope.formFields.status` は `read`
