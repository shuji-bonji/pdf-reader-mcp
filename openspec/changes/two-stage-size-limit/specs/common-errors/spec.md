## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-014 基準を超えるファイルは allowLargeFile で 1 回ごとに承諾して読む

SPEC-READER-COMMON-ERRORS-009 の 1〜3 の読みをするツール（`read_url` を除くローカルのファイルを読むツール）は、引数 `allowLargeFile`（真偽値、既定 `false`）を受け取る（SHALL）。基準を超えるファイルを、`allowLargeFile: true` の呼び出しに限り、SPEC-READER-COMMON-ERRORS-015 の天井まで読む（SHALL）。そのときの応答は、本文の先頭に、基準を超えるファイルを承諾のうえで読んだことを 1 行で書き、JSON の応答では最上位に `largeFile: { sizeBytes, limitBytes, ceilingBytes, consent: "argument" }` を置く（SHALL）。承諾はその 1 回の呼び出しだけに当て、サーバーは覚えない（SHALL）。

#### Scenario: allowLargeFile を付けると基準を超えるファイルを読む

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `allowLargeFile: true` で `summarize` に渡す
- **THEN** `FILE_TOO_LARGE` にならず、本文の先頭の 1 行に基準を超えるファイルを承諾のうえで読んだことが書かれ、そのほかは基準を上げて渡した場合と同じ

#### Scenario: 承諾は次の呼び出しに持ち越さない

- **WHEN** `allowLargeFile: true` で読んだ後に、同じ PDF を `allowLargeFile` 無しで同じツールに渡す
- **THEN** `code` は `FILE_TOO_LARGE`

### Requirement: SPEC-READER-COMMON-ERRORS-016 allowLargeFile が無いときの FILE_TOO_LARGE は、呼び直す手を pages の手の次に案内する

基準を超えるファイルを `allowLargeFile` 無しで渡されたときの `FILE_TOO_LARGE` は、`next_actions` を、SPEC-READER-COMMON-ERRORS-009 の `pages` を渡す手（`pages` を渡せるツールだけ）、`allow_large_file`（同じツールを `allowLargeFile: true` で呼び直す手。`example.arguments` は `{ "allowLargeFile": true }`）、`raise_size_limit` の順にし、`detail` に `ceilingBytes` を足す（SHALL）。

#### Scenario: pages を渡せるツールは pages の手を先に案内する

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages`・`allowLargeFile` 無しで `read_text` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`next_actions` の `action` は順に `read_text`（`example.pages` は `"1"`）・`allow_large_file`（`example.arguments` は `{ "allowLargeFile": true }`）・`raise_size_limit`、`detail.ceilingBytes` は 1073741824

### Requirement: SPEC-READER-COMMON-ERRORS-015 天井は環境変数で決め、allowLargeFile でも超えない

天井は、環境変数 `PDF_READER_MAX_FILE_SIZE_CEILING_MB`（単位は MiB）の値にし、設定が無いとき・正の数でない値のときは 1,024 MiB（1,073,741,824 バイト）にする（SHALL）。値が基準より小さいときは、基準を天井とする（SHALL）。天井を超えるファイルは、`allowLargeFile: true` でも読む前に `FILE_TOO_LARGE` で断り、`detail` に `reason: "OVER_CEILING"`・`ceilingBytes`・`ceilingEnvVar` を書き、`next_actions` は 009 の `pages` を渡す手（対象のツールだけ）と `raise_size_ceiling`（`example.env` に、このファイルが通る天井の値）にする（SHALL）。全体を読む読みの 2,147,483,647 バイトの限界（SPEC-READER-COMMON-ERRORS-011）は、天井の値にかかわらず当てる（SHALL）。

#### Scenario: 天井を超えるファイルは allowLargeFile でも断る

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1`、`PDF_READER_MAX_FILE_SIZE_CEILING_MB` を `1` にして、1 MiB を超える PDF を `allowLargeFile: true` で `summarize` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`detail.reason` は `OVER_CEILING`、`detail.ceilingBytes` は 1048576、`detail.ceilingEnvVar` は `PDF_READER_MAX_FILE_SIZE_CEILING_MB`、`next_actions` は `raise_size_ceiling` の 1 つだけ

#### Scenario: 設定が無いときの天井は 1 GiB

- **WHEN** `PDF_READER_MAX_FILE_SIZE_CEILING_MB` を設定しない
- **THEN** 天井は 1073741824 バイト

#### Scenario: 基準より小さい天井は基準にそろえる

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `300`、`PDF_READER_MAX_FILE_SIZE_CEILING_MB` を `100` にする
- **THEN** 天井は 314572800 バイト
