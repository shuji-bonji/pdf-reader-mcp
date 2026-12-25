## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-003 PDF として読めないファイルは INVALID_PDF の所見として返す

ファイルが ISO 32000 の構造の条文に反していて書かれたとおりに読めないときは `code: "INVALID_PDF"` を返し、`INTERNAL_ERROR` で返さない（SHALL）。0 バイトのファイルと PDF でないファイル（§7.5.2、R-7.5.2-1）には、ファイルを受け取る 19 ツールのどれもこう返す。途中で切れたファイル（§7.5.5、R-7.5.5-2・R-7.5.5-3）のうち、相互参照表を作り直してもカタログを読めないものには、`inspect_form`・`inspect_struct_parents` を除く 17 ツールがこう返す（2 つは SPEC-READER-COMMON-ERRORS-017）。カタログを読めたときは、ツールは結果を返してよい。そのとき、参照先がファイルに無くて読めなかった項目を、`0`・`false`・空の配列で答えない（SHALL）。項目ごとの書き方は各ツールの仕様で決める。`hint` に "This is a finding about the file, not a failure of this server" を書く（SHALL）。暗号化で読めない文書は `ENCRYPTED_PDF` で、ここに入らない。

#### Scenario: 0 バイトのファイルは 17 ツールとも INVALID_PDF

- **WHEN** ファイルを受け取るツールのうち `inspect_form`・`inspect_struct_parents` を除く 17 ツールのそれぞれに 0 バイトのファイルを渡す
- **THEN** どのツールも `code` は `INVALID_PDF` で、`hint` は所見であることを書いている

#### Scenario: PDF でないファイルは 17 ツールとも INVALID_PDF

- **WHEN** 同じ 17 ツールのそれぞれに、中身が英文のテキストのファイルを渡す
- **THEN** どのツールも `code` は `INVALID_PDF`

#### Scenario: 途中で切れた PDF は 17 ツールとも INVALID_PDF

- **WHEN** 同じ 17 ツールのそれぞれに、正しい PDF の先頭 3 分の 1 だけで、カタログの辞書を含まないファイルを渡す
- **THEN** どのツールも `code` は `INVALID_PDF`

#### Scenario: 0 バイトと PDF でないファイルは inspect_form と inspect_struct_parents も INVALID_PDF

- **WHEN** `inspect_form` と `inspect_struct_parents` に、0 バイトのファイルと、中身が英文のテキストのファイルを渡す
- **THEN** どちらも `code` は `INVALID_PDF` で、`hint` は所見であることを書いている
