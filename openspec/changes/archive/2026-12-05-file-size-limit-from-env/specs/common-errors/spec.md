## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-004 retryable は code ごとに 1 つの値にする

`retryable` は、引数・フラグ・環境を変えれば同じ文書についての同じ読み取りが成功しうるかを表し、`code` ごとに 1 つの値に決める（SHALL）。`INVALID_ARGUMENT`・`SOURCE_TIMEOUT`・`SOURCE_UNAVAILABLE`・`RENDERER_NOT_AVAILABLE`・`FILE_TOO_LARGE` は `true`、`DOC_NOT_FOUND`・`INVALID_PDF`・`ENCRYPTED_PDF`・`UNSUPPORTED_PDF_FEATURE`・`SOURCE_API_ERROR`・`INTERNAL_ERROR` は `false` にする（SHALL）。`FILE_TOO_LARGE` が `true` なのは、上限を環境変数で変えられるためである（SPEC-READER-COMMON-ERRORS-009）。

#### Scenario: 引数の誤りは再試行できる

- **WHEN** 相対パスを渡す
- **THEN** `retryable` は `true`

#### Scenario: 存在しないパスは再試行できない

- **WHEN** 存在しない絶対パスを渡す
- **THEN** `retryable` は `false`

#### Scenario: 文書の所見は再試行できない

- **WHEN** PDF でないファイルを渡す
- **THEN** `retryable` は `false`

#### Scenario: 描画の部品が無いときは再試行できる

- **WHEN** 描画の部品が読み込めない状態で `render_page` を呼ぶ
- **THEN** `retryable` は `true`

#### Scenario: すべての code に値が決まっている

- **WHEN** サーバーが返しうる `code` を 1 つずつ確かめる
- **THEN** どの `code` にも `retryable` の値が 1 つ決まっている

### Requirement: SPEC-READER-COMMON-ERRORS-005 文の項目は英語で書き、分岐に使う値は変えない

エラーの本文の `error`・`hint`・`next_actions[].reason` は英語で書く（SHALL）。受け側が分岐と再試行に使う `next_actions[].action` の値と `example` のキーは、`verify_file_path`・`get_page_count`・`inspect_structure`・`raise_size_limit`・`retry_later`・`verify_url` から変えない（SHALL）。`next_actions[].action` に、このサーバーに無いツールの名前を書かない（SHALL）。HTTP が成功以外を返したとき（`SOURCE_API_ERROR`）の `next_actions` は `verify_url` にする（SHALL）。

#### Scenario: どの失敗の文も英語

- **WHEN** 存在しないパス・PDF でないファイル・0 バイトのファイル・相対パス・範囲外のページ・鍵を導けない暗号化文書のそれぞれを渡す
- **THEN** どの本文の `error`・`hint`・`next_actions[].reason` にも、かな・漢字が無い

#### Scenario: next_actions の action の値は変わらない

- **WHEN** 存在しないパスを渡す
- **THEN** `next_actions[0].action` は `verify_file_path`

#### Scenario: HTTP の失敗は verify_url を案内する

- **WHEN** URL の取得で HTTP が成功以外を返す
- **THEN** `code` は `SOURCE_API_ERROR`、`retryable` は `false`、`next_actions` の `action` は `verify_url` だけ

#### Scenario: next_actions はこのサーバーに無いツールを案内しない

- **WHEN** 上限を超えるファイルを渡す
- **THEN** `next_actions` の `action` に `split_pdf` が無く、`hint` と `next_actions[].reason` はファイルを分割してから渡す手を案内しない

## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-009 サイズの上限は環境変数で変えられ、FILE_TOO_LARGE は実際の上限と変え方を書く

ファイルを受け取る 17 ツールが開くローカルのファイルの大きさの上限は、環境変数 `PDF_READER_MAX_FILE_SIZE_MB` の値（単位は MiB = 1,048,576 バイト）にする（SHALL）。`read_url` がダウンロードする大きさの上限は、別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB`（同じ単位）の値にし、`PDF_READER_MAX_FILE_SIZE_MB` では変えない（SHALL）。どちらも、設定が無いとき・正の数でない値（数でない・0・負の数）のときは 50 MiB（52,428,800 バイト）にする（SHALL）。上限を超えたときの `FILE_TOO_LARGE` は、`error` にファイルの大きさとそのときの上限を書き、`hint` に上限を変える環境変数の名前を書き、`detail` に `size_bytes`・`limit_bytes`・`env_var` を書き、`next_actions` を `raise_size_limit`（`example.env` に、その環境変数と、このファイルが通る値）にする（SHALL）。上限はこのサーバーが決めた値で、PDF の形式の制限ではない（ISO 32000-2 Annex C の C.1・C.4 は、規格がファイルの大きさを制限しないことと、処理系に実際上の限界があることを書いている）。

#### Scenario: 上限を超えるファイルは実際の上限と大きさを書く

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `get_page_count` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limit_bytes` は 1048576、`detail.size_bytes` はファイルのバイト数、`detail.env_var` は `PDF_READER_MAX_FILE_SIZE_MB`、`error` は `1 MiB` を含み `50` を含まない

#### Scenario: 案内された値にすると同じファイルを読める

- **WHEN** 上のエラーの `next_actions[0].example.env` の値を `PDF_READER_MAX_FILE_SIZE_MB` に設定して、同じファイルを `get_page_count` に渡す
- **THEN** エラーにならず、ページ数が返る

#### Scenario: 設定が無いときの上限は 50 MiB

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` も `PDF_READER_MAX_DOWNLOAD_SIZE_MB` も設定しない
- **THEN** どちらの上限も 52428800 バイト

#### Scenario: 正の数でない値は 50 MiB として扱う

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `abc`・`0`・`-5`・空文字列のそれぞれにする
- **THEN** 上限は 52428800 バイト

#### Scenario: read_url の上限は別の環境変数で決まる

- **WHEN** `PDF_READER_MAX_DOWNLOAD_SIZE_MB` を `1`、`PDF_READER_MAX_FILE_SIZE_MB` を `100` にして、1 MiB を超える本文を返す 127.0.0.1 の URL を `read_url` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limit_bytes` は 1048576、`detail.env_var` は `PDF_READER_MAX_DOWNLOAD_SIZE_MB`
