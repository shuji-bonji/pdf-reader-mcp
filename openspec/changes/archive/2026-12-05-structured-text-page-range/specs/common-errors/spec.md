## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-009 サイズの上限は環境変数で変えられ、FILE_TOO_LARGE は実際の上限と変え方を書く

ローカルのファイルの大きさの上限は、環境変数 `PDF_READER_MAX_FILE_SIZE_MB` の値（単位は MiB = 1,048,576 バイト）にする（SHALL）。`read_url` がダウンロードする大きさの上限は、別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB`（同じ単位）の値にし、`PDF_READER_MAX_FILE_SIZE_MB` では変えない（SHALL）。設定が無いとき・正の数でない値（数でない・0・負の数）のときの上限は、`PDF_READER_MAX_FILE_SIZE_MB` が 200 MiB（209,715,200 バイト）、`PDF_READER_MAX_DOWNLOAD_SIZE_MB` が 50 MiB（52,428,800 バイト）にする（SHALL）。`read_url` の既定は、ダウンロードする大きさが取得先しだいで決まるため上げない。

ローカルのファイルの上限は、メモリーがファイルの大きさとともに増える次の読みにだけ当てる（SHALL）。

1. ファイル全体をメモリーに読む読み。文字の抽出の部品を `pages` 無しで呼ぶ `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text` と、`pages` の有無にかかわらず全体を読む `summarize`・`extract_tables`。ファイルを読む前に当てる。
2. 全オブジェクトを解析する `inspect_structure` と `compare_structure`（2 つのファイルのそれぞれ）。ファイルを開く前に当てる。
3. 範囲ごとに読む読みのうち、相互参照表を組み直すためにファイル全体を読むとき。文字の抽出の部品が文書を開く間に、1 つのファイルから上限を超える量を求めたとき（部品は求めた範囲を文書を閉じるまでメモリーに持つ）と、`@normativepdf/recover` が 1 回に上限を超える範囲を読もうとしたとき。求められた時点で当てる。

これ以外の、範囲ごとに読む読み（`get_page_count`・`get_metadata`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`render_page`、`pages` を渡した `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）には上限を当てない（SHALL）。これらのツールのメモリーは、ファイルの大きさにかかわらず変わらない（#59。1 GiB と 2.5 GiB の詰め物で、どちらも約 150 MiB）。`pages` に多くのページを渡したときは、文字の抽出の部品が読んだ範囲の合計だけメモリーを使うが、上限は当てない（利用者が明示した読みであるため）。全体を読む読みはファイルの約 1.1 倍、全オブジェクトを解析する読みは約 2.1 倍を使う。

上限を超えたときの `FILE_TOO_LARGE` は、`error` にファイルの大きさとそのときの上限を書き、`hint` に上限を変える環境変数の名前と、上限が当たるのはファイル全体を読む読みだけであることを書き、`detail` に `size_bytes`・`limit_bytes`・`env_var` を書く（SHALL）。`next_actions` は `raise_size_limit`（`example.env` に、その環境変数と、このファイルが通る値）にする（SHALL）。`pages` を渡せば全体を読まずに済むツール（`read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）を `pages` 無しで呼んで断るときは、`raise_size_limit` の前に、同じツールの名前を `action` にし、`example` に `file_path` と `pages`（`"1"`）を書いた手を置く（SHALL）。上限はこのサーバーが決めた値で、PDF の形式の制限ではない（ISO 32000-2 Annex C の C.1 は、規格がファイルの大きさを制限しないことと、処理系に実際上の限界があることを書いている。C.4 は、相互参照表が壊れた文書を、ファイルの全オブジェクトを走査して組み直せることを書いている）。

#### Scenario: 上限を超えるファイルは実際の上限と大きさを書く

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limit_bytes` は 1048576、`detail.size_bytes` はファイルのバイト数、`detail.env_var` は `PDF_READER_MAX_FILE_SIZE_MB`、`error` は `1 MiB` を含み `50` を含まない

#### Scenario: 案内された値にすると同じファイルを読める

- **WHEN** 上のエラーの `raise_size_limit` の `example.env` の値を `PDF_READER_MAX_FILE_SIZE_MB` に設定して、同じファイルを `pages` 無しで `read_text` に渡す
- **THEN** エラーにならず、文字が返る

#### Scenario: pages を渡せば全体を読まずに済むツールは pages を渡す手を先に案内する

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`（タグ付きの PDF）のそれぞれに渡す
- **THEN** `next_actions` は 2 つで、1 つ目の `action` はそのツールの名前、`example` は `file_path` とその PDF のパス・`pages` と `"1"` を含み、2 つ目の `action` は `raise_size_limit`

#### Scenario: 案内された pages を渡すと同じ上限のまま読める

- **WHEN** 上のエラーの 1 つ目の `next_actions` の `example` を、上限を `1` のまま同じツールに渡す
- **THEN** エラーにならない

#### Scenario: pages を渡しても全体を読むツールは pages を渡す手を案内しない

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `summarize`・`extract_tables` のそれぞれに渡す
- **THEN** `code` は `FILE_TOO_LARGE` で、`next_actions` は `raise_size_limit` の 1 つだけ

#### Scenario: 全オブジェクトを解析するツールには上限を当てる

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `inspect_structure` に渡し、同じ PDF を `compare_structure` の 2 つ目のファイルに渡す
- **THEN** どちらも `code` は `FILE_TOO_LARGE`

#### Scenario: 範囲だけを読むツールには上限を当てない

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `get_page_count`・`get_metadata`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`render_page` と、`pages` を渡した `read_text`・`search_text`・`read_images`・`inspect_annotations` のそれぞれに渡す
- **THEN** どれもエラーにならない

#### Scenario: 相互参照表を組み直すために全体を読むときは上限を当てる

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、`startxref` が相互参照表を指していない 1 MiB を超える PDF を `get_page_count` と `inspect_catalog` のそれぞれに渡す
- **THEN** どちらも `code` は `FILE_TOO_LARGE`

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
