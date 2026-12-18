## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-009 サイズの上限は環境変数で変えられ、FILE_TOO_LARGE は実際の上限と変え方を書く

ローカルのファイルの大きさの上限は、環境変数 `PDF_READER_MAX_FILE_SIZE_MB` の値（単位は MiB = 1,048,576 バイト）にする（SHALL）。`read_url` がダウンロードする大きさの上限は、別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB`（同じ単位）の値にし、`PDF_READER_MAX_FILE_SIZE_MB` では変えない（SHALL）。設定が無いとき・正の数でない値（数でない・0・負の数）のときの上限は、`PDF_READER_MAX_FILE_SIZE_MB` が 200 MiB（209,715,200 バイト）、`PDF_READER_MAX_DOWNLOAD_SIZE_MB` が 50 MiB（52,428,800 バイト）にする（SHALL）。`read_url` の既定は、ダウンロードする大きさが取得先しだいで決まるため上げない。

ローカルのファイルの上限は、メモリーがファイルの大きさとともに増える次の読みにだけ当てる（SHALL）。

1. ファイル全体をメモリーに読む読み。文字の抽出の部品を `pages` 無しで呼ぶ `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text` と、`pages` の有無にかかわらず全体を読む `summarize`・`extract_tables`。ファイルを読む前に当てる。
2. 全オブジェクトを解析する `inspect_structure` と `compare_structure`（2 つのファイルのそれぞれ）。ファイルを開く前に当てる。
3. 範囲ごとに読む読みのうち、相互参照表を組み直すためにファイル全体を読むとき。文字の抽出の部品が文書を開く間に、1 つのファイルから上限を超える量を求めたとき（部品は求めた範囲を文書を閉じるまでメモリーに持つ）と、`@normativepdf/recover` が 1 回に上限を超える範囲を読もうとしたとき。求められた時点で当てる。

これ以外の、範囲ごとに読む読み（`get_page_count`・`get_metadata`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`render_page`、`pages` を渡した `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）には上限を当てない（SHALL）。これらのツールのメモリーは、ファイルの大きさにかかわらず変わらない（#59。1 GiB と 2.5 GiB の詰め物で、どちらも約 150 MiB）。`pages` に多くのページを渡したときは、文字の抽出の部品が読んだ範囲の合計だけメモリーを使うが、上限は当てない（利用者が明示した読みであるため）。全体を読む読みはファイルの約 1.1 倍、全オブジェクトを解析する読みは約 2.1 倍を使う。

上限を超えたときの `FILE_TOO_LARGE` は、`error` にファイルの大きさとそのときの上限を書き、`hint` に上限を変える環境変数の名前と、上限が当たるのはファイル全体を読む読みだけであることを書き、`detail` に `sizeBytes`・`limitBytes`・`envVar` を書く（SHALL）。`error` に書く大きさと上限は、`detail.sizeBytes`・`detail.limitBytes` と同じバイト数（3 桁ごとにコンマで区切る）で書き、MiB に直した概数は括弧に入れて添える（SHALL）。概数だけを書くと、限界をわずかに超えたファイルで大きさと限界が同じ数になり、超えていることが文から読めない。`next_actions` は `raise_size_limit`（`example.env` に、その環境変数と、このファイルが通る値）にする（SHALL）。`pages` を渡せば全体を読まずに済むツール（`read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）を `pages` 無しで呼んで断るときは、`raise_size_limit` の前に、同じツールの名前を `action` にし、`example` に `file_path` と `pages`（`"1"`）を書いた手を置く（SHALL）。上限はこのサーバーが決めた値で、PDF の形式の制限ではない（ISO 32000-2 Annex C の C.1 は、規格がファイルの大きさを制限しないことと、処理系に実際上の限界があることを書いている。C.4 は、相互参照表が壊れた文書を、ファイルの全オブジェクトを走査して組み直せることを書いている）。

#### Scenario: 上限を超えるファイルは実際の上限と大きさを書く

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limitBytes` は 1048576、`detail.sizeBytes` はファイルのバイト数、`detail.envVar` は `PDF_READER_MAX_FILE_SIZE_MB`、`error` は `1,048,576 bytes (1 MiB)` と、ファイルのバイト数をコンマで区切った数を含み、`50 MiB` を含まない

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
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limitBytes` は 1048576、`detail.envVar` は `PDF_READER_MAX_DOWNLOAD_SIZE_MB`

#### Scenario: 上限を 1 バイトだけ超えるファイルでも、文の中の大きさと上限は別の数になる

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1,048,577 バイトの PDF を `pages` 無しで `read_text` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`error` は `1,048,577 bytes` と `1,048,576 bytes` の両方を含み、`raise_size_limit` の `example.env` の値は `2`

### Requirement: SPEC-READER-COMMON-ERRORS-011 2 GiB を超えるファイルを全体を読む読みに渡したときは、上限を上げる手を案内せずに FILE_TOO_LARGE で断る

ファイル全体をメモリーに読む読み（SPEC-READER-COMMON-ERRORS-009 の 1）は、2,147,483,647 バイト（2 GiB − 1）を超えるファイルを、`PDF_READER_MAX_FILE_SIZE_MB` の値にかかわらず、読む前に `code` `FILE_TOO_LARGE` で断る（SHALL）。この大きさはこのサーバーが動く Node の、1 回に読めるファイルの大きさの限界で、PDF の形式の制限でもこのサーバーの設定でもない。`error` にファイルの大きさと全体を読める大きさの最大を書き、`hint` に、この限界は上限を上げても変わらないことと、範囲ごとに読むツールでは読めることを書き、`detail` に `sizeBytes` と `limitBytes`（2,147,483,647）を書き、`envVar` を書かない（SHALL）。`error` に書く大きさと上限は、`detail.sizeBytes`・`detail.limitBytes` と同じバイト数（3 桁ごとにコンマで区切る）で書き、MiB に直した概数は括弧に入れて添える（SHALL）。概数だけを書くと、限界をわずかに超えたファイルで大きさと限界が同じ数になり、超えていることが文から読めない。`next_actions` に `raise_size_limit` を置かない（SHALL）。`pages` を渡せば全体を読まずに済むツールでは、同じツールに `pages`（`"1"`）を渡す手を置き、それ以外のツールでは `read_text` に `pages`（`"1"`）を渡す手を置く（SHALL）。`INTERNAL_ERROR` にしない（SHALL）。

#### Scenario: 上限を上げていても 2 GiB を超えるファイルは全体を読まずに断る

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `4096` にして、2 GiB を超える PDF を `pages` 無しで `read_text` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.sizeBytes` はファイルの大きさ、`detail.limitBytes` は 2147483647 で `detail.envVar` は無く、`next_actions` に `raise_size_limit` が無く、1 つ目の `action` は `read_text` で `example.pages` は `"1"`。`error` は、ファイルのバイト数をコンマで区切った数と `2,147,483,647 bytes` を含む

#### Scenario: 2 GiB を超えるファイルでも pages を渡せば読める

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `4096` にして、上の 1 つ目の `next_actions` の `example` を `read_text` に渡す
- **THEN** エラーにならない

#### Scenario: summarize は 2 GiB を超えるファイルを射程の INTERNAL_ERROR にしない

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `4096` にして、2 GiB を超える PDF を `summarize` に渡す
- **THEN** `code` は `FILE_TOO_LARGE` で、本文に `INTERNAL_ERROR` を含まず、`next_actions` の `action` は `read_text`

## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-013 detail の項目名は camelCase だけで書く

エラー応答の `detail` の中の項目名は camelCase で書く（SHALL）。pdf-verify-mcp・pdf-writer-mcp と同じ意味の項目には同じ名前を使う（`inputDirs`・`outputDir`・`configPath`・`sizeBytes`・`limitBytes`・`envVar`）（SHALL）。0.36.x で新しい名前と並べて返していた旧名（`input_dirs`・`output_dir`・`config_path`・`size_bytes`・`limit_bytes`・`env_var`・`redirected_from`）は返さない（SHALL）。最上位の項目（`next_actions` を含む）と `next_actions[].example` のキーは変えない（SHALL）。

#### Scenario: FILE_TOO_LARGE は新しい名前だけを返す

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text` に渡す
- **THEN** `detail.sizeBytes` はファイルのバイト数、`detail.limitBytes` は 1048576、`detail.envVar` は `PDF_READER_MAX_FILE_SIZE_MB` で、`detail.size_bytes`・`detail.limit_bytes`・`detail.env_var` は無い

#### Scenario: 読んでよい場所の外のパスは、場所を新しい名前だけで返す

- **WHEN** 読んでよい場所の外の絶対パスを `get_page_count` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS`、`detail.inputDirs` は配列で、`detail.input_dirs`・`detail.output_dir` は無い

#### Scenario: 設定が無いときは、設定ファイルの場所を新しい名前だけで返す

- **WHEN** 読むフォルダーを 1 つも設定せずに、`get_page_count` を呼ぶ
- **THEN** `detail.reason` は `LOCATIONS_NOT_SET`、`detail.configPath` は文字列で、`detail.config_path` は無い

#### Scenario: example のキーは引数の名前のまま

- **WHEN** 上の `FILE_TOO_LARGE` の `next_actions` を読む
- **THEN** 1 つ目の `example` のキーは `file_path` と `pages` で、`filePath` は無い

## REMOVED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-012 detail の項目名は camelCase で書き、移行の版では旧名でも返す

**Reason**: 移行の版（0.36.x）のための要求で、旧名を外したので役目を終えた。
**Migration**: SPEC-READER-COMMON-ERRORS-013 に移す。`detail` は camelCase の名前だけで読む。
