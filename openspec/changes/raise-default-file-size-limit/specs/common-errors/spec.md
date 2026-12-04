## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-009 サイズの上限は環境変数で変えられ、FILE_TOO_LARGE は実際の上限と変え方を書く

ファイルを受け取る 17 ツールが開くローカルのファイルの大きさの上限は、環境変数 `PDF_READER_MAX_FILE_SIZE_MB` の値（単位は MiB = 1,048,576 バイト）にする（SHALL）。`read_url` がダウンロードする大きさの上限は、別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB`（同じ単位）の値にし、`PDF_READER_MAX_FILE_SIZE_MB` では変えない（SHALL）。設定が無いとき・正の数でない値（数でない・0・負の数）のときの上限は、`PDF_READER_MAX_FILE_SIZE_MB` が 200 MiB（209,715,200 バイト）、`PDF_READER_MAX_DOWNLOAD_SIZE_MB` が 50 MiB（52,428,800 バイト）にする（SHALL）。ローカルのファイルの既定は、要る範囲だけを読むツールと全体を読むツールのメモリーを測って決めた値である（#59。800 MiB の詰め物で、全体を読むツールはファイルの大きさの約 1.2〜2.2 倍）。`read_url` の既定は、ダウンロードする大きさが取得先しだいで決まるため上げない。上限を超えたときの `FILE_TOO_LARGE` は、`error` にファイルの大きさとそのときの上限を書き、`hint` に上限を変える環境変数の名前を書き、`detail` に `size_bytes`・`limit_bytes`・`env_var` を書き、`next_actions` を `raise_size_limit`（`example.env` に、その環境変数と、このファイルが通る値）にする（SHALL）。上限はこのサーバーが決めた値で、PDF の形式の制限ではない（ISO 32000-2 Annex C の C.1・C.4 は、規格がファイルの大きさを制限しないことと、処理系に実際上の限界があることを書いている）。

#### Scenario: 上限を超えるファイルは実際の上限と大きさを書く

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `get_page_count` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limit_bytes` は 1048576、`detail.size_bytes` はファイルのバイト数、`detail.env_var` は `PDF_READER_MAX_FILE_SIZE_MB`、`error` は `1 MiB` を含み `50` を含まない

#### Scenario: 案内された値にすると同じファイルを読める

- **WHEN** 上のエラーの `next_actions[0].example.env` の値を `PDF_READER_MAX_FILE_SIZE_MB` に設定して、同じファイルを `get_page_count` に渡す
- **THEN** エラーにならず、ページ数が返る

#### Scenario: 設定が無いときの上限は 50 MiB

- **WHEN** `PDF_READER_MAX_DOWNLOAD_SIZE_MB` を設定しない
- **THEN** `read_url` の上限は 52428800 バイト

#### Scenario: 正の数でない値は 50 MiB として扱う

- **WHEN** `PDF_READER_MAX_DOWNLOAD_SIZE_MB` を `abc`・`0`・`-5`・空文字列のそれぞれにする
- **THEN** `read_url` の上限は 52428800 バイト

#### Scenario: 設定が無いときのローカルのファイルの上限は 200 MiB

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を設定しない
- **THEN** ローカルのファイルの上限は 209715200 バイトで、`read_url` の上限（52428800 バイト）とは別の値

#### Scenario: ローカルのファイルの上限も正の数でない値は既定として扱う

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `abc`・`0`・`-5`・空文字列のそれぞれにする
- **THEN** ローカルのファイルの上限は 209715200 バイト

#### Scenario: read_url の上限は別の環境変数で決まる

- **WHEN** `PDF_READER_MAX_DOWNLOAD_SIZE_MB` を `1`、`PDF_READER_MAX_FILE_SIZE_MB` を `100` にして、1 MiB を超える本文を返す 127.0.0.1 の URL を `read_url` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limit_bytes` は 1048576、`detail.env_var` は `PDF_READER_MAX_DOWNLOAD_SIZE_MB`
