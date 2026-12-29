---
spec_id: READER
kind: common
introduced_by: family-error-contract
---
# common-errors Specification

## Purpose

20 ツールに共通する、失敗の返し方を定めます。失敗したときの応答だけを読んで、利用者（LLM・Skill・人）が次に何をすればよいかを決められるようにすることが目的です。そのために、ツール結果 `isError: true` の本文を PDF family の規約（pdf-agent-stack `docs/specs/06` §2.3）の形にそろえ、状況ごとに 1 つの `code`（houki-hub family の共通語彙と、reader 固有の `RENDERER_NOT_AVAILABLE`・`RENDERER_LIMIT_EXCEEDED`）を返し、`code` ごとに決めた `retryable` を必ず書きます。`hint` と `next_actions` には、reader で実際に取れる手だけを英語で書きます。reader はパスワードを受け取らないので、暗号化文書には「パスワードを渡す」ではなく「復号したファイルを渡す」と案内します。
受け側は `code` で次の手を分けます。`INVALID_ARGUMENT` は引数を直して呼び直し、`RENDERER_NOT_AVAILABLE` は描画の部品を入れて呼び直します。`RENDERER_LIMIT_EXCEEDED` は描画の部品が扱えない大きさのファイルで、呼び直しても通りません。`INVALID_PDF` は文書についての所見なので、サーバーの故障としてではなく、読めなかった理由として利用者に伝えます。`DOC_NOT_FOUND` と `ENCRYPTED_PDF` は reader の中では解決できず、`INTERNAL_ERROR` だけがサーバーの故障です。`next_actions[].action` の値は受け側の分岐に使うので変えません。SDK がハンドラより前に拒む入力検証の失敗は、この capability の対象外です（§2.11）。

## Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-001 エラー応答の本文は family の平らな形にする

20 ツールのハンドラが返す失敗は、ツール結果の `isError: true` で返し、`content` の text を JSON のオブジェクトにする（SHALL）。最上位には `error`（空でない文字列）・`code`（文字列）・`retryable`（真偽値）を必ず書き、任意で `hint`（文字列）・`next_actions`（`{ action, reason, example? }` の配列）・`detail`（オブジェクト）を書く（SHALL）。最上位にこれ以外の項目を置かない（SHALL）。根拠は pdf-agent-stack `docs/specs/06` §2.3。

#### Scenario: 存在しないパスのエラーが形どおり

- **WHEN** `get_page_count` に存在しない絶対パスを渡す
- **THEN** `isError` が `true` で、本文の `error` は空でない文字列、`retryable` は真偽値、最上位の項目は `error`・`code`・`retryable`・`hint`・`next_actions`・`detail` のどれか

#### Scenario: 故障のエラーも形どおり

- **WHEN** 分類できない例外が投げられる
- **THEN** `code` は `INTERNAL_ERROR`、`error` は例外の文、`retryable` は `false`

#### Scenario: 描画の部品が無いときも JSON で返す

- **WHEN** 描画の部品が読み込めない状態で `render_page` を呼ぶ
- **THEN** 本文は JSON のオブジェクトで、最上位の項目は形どおり

### Requirement: SPEC-READER-COMMON-ERRORS-002 同じ状況には family の共通語彙の code を返す

ファイル・引数・取得の失敗には、houki-hub family の共通語彙の `code` を返す（SHALL）。渡したパスにファイルが無いときは `DOC_NOT_FOUND`、引数の誤り（パスが無い・`..` を含むパス・読んでよい場所の外・拡張子が `.pdf` でない・ページ指定の誤り・URL の誤り）は `INVALID_ARGUMENT`、サイズの上限を超えたときは `FILE_TOO_LARGE` にする（SHALL）。相対パスは 0.35.0 から読んでよい場所を基準に解決し（locations）、見つからなければ `DOC_NOT_FOUND`（`detail.reason: NOT_FOUND_IN_LOCATIONS`）とする（SHALL）。reader 固有のコードは、描画の部品が読み込めないときの `RENDERER_NOT_AVAILABLE` と、描画の部品が扱えない大きさのファイルを `render_page` に渡したときの `RENDERER_LIMIT_EXCEEDED`（SPEC-READER-RENDER-PAGE-003）の 2 つで、共通語彙と同じ意味の別名を返さない（SHALL）。

#### Scenario: 存在しないパスは DOC_NOT_FOUND

- **WHEN** 存在しない絶対パスを渡す
- **THEN** `code` は `DOC_NOT_FOUND`

#### Scenario: 相対パスは INVALID_ARGUMENT

- **WHEN** `..` を含む相対パスを渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_LOCATIONS`（0.34.1 までは、相対パスはすべて `INVALID_ARGUMENT` で断っていた）

#### Scenario: 見つからない相対パスは DOC_NOT_FOUND

- **WHEN** 読んでよい場所のどこにも無い相対パスを渡す
- **THEN** `code` は `DOC_NOT_FOUND`、`detail.reason` は `NOT_FOUND_IN_LOCATIONS`

#### Scenario: 読んでよい場所の外は INVALID_ARGUMENT

- **WHEN** 読んでよい場所の外の絶対パスを渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_LOCATIONS`

#### Scenario: 範囲外のページは INVALID_ARGUMENT

- **WHEN** 1 ページの文書に `pages: "5"` を渡す
- **THEN** `code` は `INVALID_ARGUMENT`

#### Scenario: 描画の部品が無いときは RENDERER_NOT_AVAILABLE

- **WHEN** 描画の部品が読み込めない状態で `render_page` を呼ぶ
- **THEN** `code` は `RENDERER_NOT_AVAILABLE`、`error` は部品の名前と入れ方を含む

#### Scenario: 描画の部品が扱えない大きさのファイルは RENDERER_LIMIT_EXCEEDED

- **WHEN** 大きさの上限を 4 GiB より大きくして、4 GiB 以上のファイルを `render_page` に渡す
- **THEN** `code` は `RENDERER_LIMIT_EXCEEDED`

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

### Requirement: SPEC-READER-COMMON-ERRORS-004 retryable は code ごとに 1 つの値にする

`retryable` は、引数・フラグ・環境を変えれば同じ文書についての同じ読み取りが成功しうるかを表し、`code` ごとに 1 つの値に決める（SHALL）。`INVALID_ARGUMENT`・`SOURCE_TIMEOUT`・`SOURCE_UNAVAILABLE`・`RENDERER_NOT_AVAILABLE`・`FILE_TOO_LARGE` は `true`、`DOC_NOT_FOUND`・`INVALID_PDF`・`ENCRYPTED_PDF`・`UNSUPPORTED_PDF_FEATURE`・`RENDERER_LIMIT_EXCEEDED`・`SOURCE_API_ERROR`・`INTERNAL_ERROR` は `false` にする（SHALL）。`RENDERER_LIMIT_EXCEEDED` が `false` なのは、大きさの上限を上げても、描画の部品が扱える大きさは変わらないためである。`FILE_TOO_LARGE` が `true` なのは、上限を環境変数で変えられるためである（SPEC-READER-COMMON-ERRORS-009）。

#### Scenario: 引数の誤りは再試行できる

- **WHEN** 読んでよい場所の外の絶対パスを渡す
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

#### Scenario: 描画の部品の限界は再試行できない

- **WHEN** 大きさの上限を 4 GiB より大きくして、4 GiB 以上のファイルを `render_page` に渡す
- **THEN** `retryable` は `false`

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

### Requirement: SPEC-READER-COMMON-ERRORS-006 鍵を導けない暗号化文書には reader で取れる手だけを案内する

ファイル暗号鍵を導けない文書（ISO 32000-2 §7.6.4.3。空の利用者パスワードで鍵が導けない）について、エラーの `hint` と `locate_objects` の各オブジェクトの `reason` は、reader がパスワードを受け取らないためこの文書を読めないことと、利用者が取れる手（パスワードを持つツールで復号したファイルを渡す）を書く（SHALL）。reader にパスワードを渡せるかのような案内（"Supply the user password" など）を書かない（SHALL）。暗号化を扱えないかのような言い方もしない（空の利用者パスワードの文書は復号して読んでいる）（SHALL）。鍵の導出の条項は §7.6.4.3 と書き、暗号の改訂で分かれる下位の節（§7.6.4.3.2・§7.6.4.3.3）を名指ししない（SHALL）。

#### Scenario: 暗号化文書のエラーは reader が受け取らないことを書く

- **WHEN** 利用者パスワード付きの文書を `read_text` に渡す
- **THEN** `code` は `ENCRYPTED_PDF`、`hint` は `7.6.4.3` を含み、`7.6.4.3.2` を含まず、reader がパスワードを受け取らないことと、復号したファイルを渡す手を書いていて、"Supply the user password" を含まない

#### Scenario: locate_objects の reason もパスワードを求めない

- **WHEN** 利用者パスワード付きの文書の、相互参照表に載っているオブジェクトを `locate_objects` で探す
- **THEN** そのオブジェクトの `reason` は "Supply the user password" を含まず、reader がパスワードを受け取らないことを書いている

### Requirement: SPEC-READER-COMMON-ERRORS-007 外部からの取得の失敗は例外の名前と理由のコードで分ける

`read_url` の取得がネットワークの段階で失敗したときは、例外の文ではなく、例外の名前と、その例外が持つ理由のコードで `code` を決める（SHALL）。時間切れは `SOURCE_TIMEOUT`、接続を拒まれた・ホスト名を引けない・接続が切れたなど相手に届かなかった失敗は `SOURCE_UNAVAILABLE`、TLS の失敗（証明書を検証できない・期限切れ・名前が合わない・ハンドシェイクの失敗）は `SOURCE_API_ERROR`、Fetch Standard が接続を断るポート（bad port）を指す URL は `INVALID_ARGUMENT` にし、どれも `INTERNAL_ERROR` で返さない（SHALL）。元の文と理由のコードは `detail.cause` に残す（SHALL）。受入テストは、作った文ではなく実際の取得の失敗で確かめる。

#### Scenario: 接続を拒まれると SOURCE_UNAVAILABLE

- **WHEN** 使われていない 127.0.0.1 のポートを指す URL を `read_url` に渡す
- **THEN** `code` は `SOURCE_UNAVAILABLE`、`retryable` は `true`、`detail.cause` は `ECONNREFUSED` を含む

#### Scenario: 名前を引けないと SOURCE_UNAVAILABLE

- **WHEN** 存在しないホスト名（`.invalid`）の URL を `read_url` に渡す
- **THEN** `code` は `SOURCE_UNAVAILABLE`、`retryable` は `true`

#### Scenario: 応答が来ないまま時間切れになると SOURCE_TIMEOUT

- **WHEN** 接続を受けて応答を返さない 127.0.0.1 のサーバーへ、短い時間切れで取得する
- **THEN** `code` は `SOURCE_TIMEOUT`、`retryable` は `true`

#### Scenario: 証明書を検証できないと SOURCE_API_ERROR

- **WHEN** 自己署名の証明書を出す 127.0.0.1 の HTTPS サーバーの URL を `read_url` に渡す
- **THEN** `code` は `SOURCE_API_ERROR`、`retryable` は `false`

#### Scenario: 証明書の期限が切れていると SOURCE_API_ERROR

- **WHEN** 期限の切れた証明書を出す 127.0.0.1 の HTTPS サーバーの URL を `read_url` に渡す
- **THEN** `code` は `SOURCE_API_ERROR`、`detail.cause` は `CERT_HAS_EXPIRED` を含む

#### Scenario: 証明書の名前が合わないと SOURCE_API_ERROR

- **WHEN** 別の名前で発行した証明書を出す 127.0.0.1 の HTTPS サーバーの URL を `read_url` に渡す
- **THEN** `code` は `SOURCE_API_ERROR`

#### Scenario: fetch が断るポートは INVALID_ARGUMENT

- **WHEN** Fetch Standard が接続を断るポート（9）を指す URL を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`retryable` は `true`

### Requirement: SPEC-READER-COMMON-ERRORS-008 入力を読めないファイルシステムのエラーは INVALID_ARGUMENT にする

入力のファイルを読めないファイルシステムのエラー（Node の例外の `code` が `EACCES`・`EPERM`・`EISDIR`・`ENOTDIR` など）は、`INTERNAL_ERROR` ではなく `INVALID_ARGUMENT`（`retryable: true`）で返す（SHALL）。`error` は入力のパスを名指し、`detail` に `reason`（`PERMISSION_DENIED`・`NOT_A_DIRECTORY`・`IS_A_DIRECTORY`・`READ_ONLY_FILESYSTEM`・`NO_SPACE`・`FILESYSTEM_ERROR` のどれか。pdf-writer-mcp と同じ値）・`path`・`cause`（元の例外の文）を書く（SHALL）。`ENOENT` は今までどおり `DOC_NOT_FOUND` にする（SHALL）。権限が無いことはサーバーの故障ではなく、パスか権限を変えれば同じ読み取りが成功しうるためである（pdf-agent-stack `docs/specs/06` §2.3）。

#### Scenario: 読み取り権限の無いファイル

- **WHEN** `chmod 000` したファイルを `get_page_count` に渡す（root で走るときは飛ばす）
- **THEN** `code` は `INVALID_ARGUMENT`、`retryable` は `true`、`detail.reason` は `PERMISSION_DENIED`、`detail.path` と `error` に渡したパスがある

#### Scenario: EACCES の例外の分類

- **WHEN** `code: "EACCES"` と `path` を持つ例外を `handleStructuredError` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `PERMISSION_DENIED`、`detail.cause` は元の例外の文

#### Scenario: 存在しないパスは今までどおり DOC_NOT_FOUND

- **WHEN** `code: "ENOENT"` を持つ例外を `handleStructuredError` に渡す
- **THEN** `code` は `DOC_NOT_FOUND`

### Requirement: SPEC-READER-COMMON-ERRORS-009 サイズの上限は環境変数で変えられ、FILE_TOO_LARGE は実際の上限と変え方を書く

ローカルのファイルの大きさの上限は、環境変数 `PDF_READER_MAX_FILE_SIZE_MB` の値（単位は MiB = 1,048,576 バイト）にする（SHALL）。`read_url` がダウンロードする大きさの上限は、別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB`（同じ単位）の値にし、`PDF_READER_MAX_FILE_SIZE_MB` では変えない（SHALL）。設定が無いとき・正の数でない値（数でない・0・負の数）のときの上限は、`PDF_READER_MAX_FILE_SIZE_MB` が 200 MiB（209,715,200 バイト）、`PDF_READER_MAX_DOWNLOAD_SIZE_MB` が 50 MiB（52,428,800 バイト）にする（SHALL）。`read_url` の既定は、ダウンロードする大きさが取得先しだいで決まるため上げない。

ローカルのファイルの上限は、メモリーがファイルの大きさとともに増える次の読みにだけ当てる（SHALL）。

1. ファイル全体をメモリーに読む読み。文字の抽出の部品を `pages` 無しで呼ぶ `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text` と、`pages` の有無にかかわらず全体を読む `summarize`・`extract_tables`。ファイルを読む前に当てる。
2. 全オブジェクトを解析する `inspect_structure` と `compare_structure`（2 つのファイルのそれぞれ）。ファイルを開く前に当てる。
3. 範囲ごとに読む読みのうち、相互参照表を組み直すためにファイル全体を読むとき。文字の抽出の部品が文書を開く間に、1 つのファイルから上限を超える量を求めたとき（部品は求めた範囲を文書を閉じるまでメモリーに持つ）と、`@normativepdf/recover` が 1 回に上限を超える範囲を読もうとしたとき。求められた時点で当てる。

これ以外の、範囲ごとに読む読み（`get_page_count`・`get_metadata`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`render_page`、`pages` を渡した `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）には上限を当てない（SHALL）。これらのツールのメモリーは、ファイルの大きさにかかわらず変わらない（#59。1 GiB と 2.5 GiB の詰め物で、どちらも約 150 MiB）。`pages` に多くのページを渡したときは、文字の抽出の部品が読んだ範囲の合計だけメモリーを使うが、上限は当てない（利用者が明示した読みであるため）。全体を読む読みはファイルの約 1.1 倍、全オブジェクトを解析する読みは約 2.1 倍を使う。

上限を超えたときの `FILE_TOO_LARGE` は、`error` にファイルの大きさとそのときの上限を書き、`hint` に上限を変える環境変数の名前と、上限が当たるのはファイル全体を読む読みだけであることを書き、`detail` に `sizeBytes`・`limitBytes`・`envVar` を書く（SHALL）。`error` に書く大きさと上限は、`detail.sizeBytes`・`detail.limitBytes` と同じバイト数（3 桁ごとにコンマで区切る）で書き、MiB に直した概数は括弧に入れて添える（SHALL）。概数だけを書くと、限界をわずかに超えたファイルで大きさと限界が同じ数になり、超えていることが文から読めない。`next_actions` は `raise_size_limit`（`example.env` に、その環境変数と、このファイルが通る値）にする（SHALL）。`pages` を渡せば全体を読まずに済むツール（`read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）を `pages` 無しで呼んで断るときは、`raise_size_limit` の前に、同じツールの名前を `action` にし、`example` に `filePath` と `pages`（`"1"`）を書いた手を置く（SHALL）。上限はこのサーバーが決めた値で、PDF の形式の制限ではない（ISO 32000-2 Annex C の C.1 は、規格がファイルの大きさを制限しないことと、処理系に実際上の限界があることを書いている。C.4 は、相互参照表が壊れた文書を、ファイルの全オブジェクトを走査して組み直せることを書いている）。

#### Scenario: 上限を超えるファイルは実際の上限と大きさを書く

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`、`retryable` は `true`、`detail.limitBytes` は 1048576、`detail.sizeBytes` はファイルのバイト数、`detail.envVar` は `PDF_READER_MAX_FILE_SIZE_MB`、`error` は `1,048,576 bytes (1 MiB)` と、ファイルのバイト数をコンマで区切った数を含み、`50 MiB` を含まない

#### Scenario: 案内された値にすると同じファイルを読める

- **WHEN** 上のエラーの `raise_size_limit` の `example.env` の値を `PDF_READER_MAX_FILE_SIZE_MB` に設定して、同じファイルを `pages` 無しで `read_text` に渡す
- **THEN** エラーにならず、文字が返る

#### Scenario: pages を渡せば全体を読まずに済むツールは pages を渡す手を先に案内する

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`（タグ付きの PDF）のそれぞれに渡す
- **THEN** `next_actions` は 2 つで、1 つ目の `action` はそのツールの名前、`example` は `filePath` とその PDF のパス・`pages` と `"1"` を含み、2 つ目の `action` は `raise_size_limit`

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

### Requirement: SPEC-READER-COMMON-ERRORS-010 読んでいる途中でファイルが書き換わったら FILE_CHANGED で返す

ファイルを範囲ごとに読むとき、開いたときのファイルの大きさと更新時刻を記録し、塊を読む前にもう一度確かめる（SHALL）。大きさか更新時刻が変わっていたとき、または読もうとした範囲がファイルの終わりを越えて短く読めたときは、`code` を `INVALID_ARGUMENT`、`retryable` を `true` にし、`error` に入力のパスを書き、`detail` に `reason: "FILE_CHANGED"`・`path`・`cause`（何が変わったか）を書く（SHALL）。`INTERNAL_ERROR` にしない（SHALL）。前半と後半が別のファイルから読まれた答えを返さないためである。ファイル全体を最初に読む読み方では、答えは読んだ瞬間のファイルに対するもので、この確認は要らない。

#### Scenario: 開いた後で中身が書き換わったら FILE_CHANGED

- **WHEN** ファイルを読み口で開き、1 つ目の塊を読んだ後で、長さを変えずに中身と更新時刻を書き換え、別の塊を読む
- **THEN** `code` は `INVALID_ARGUMENT`、`retryable` は `true`、`detail.reason` は `FILE_CHANGED`、`detail.path` と `error` に入力のパスがある

#### Scenario: 開いた後で短くなったら FILE_CHANGED

- **WHEN** ファイルを読み口で開いた後でファイルを短くし、終わりの近くの塊を読む
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `FILE_CHANGED`

#### Scenario: 文字の抽出の部品へ渡す口でも同じ

- **WHEN** 文字の抽出の部品へ範囲を渡す口を開いた後でファイルを書き換え、範囲を求める
- **THEN** 読み込みは `INVALID_ARGUMENT`・`FILE_CHANGED` で終わる

#### Scenario: 描画の口でも同じ

- **WHEN** 描画の口で読んでいる途中のファイルが短くなる
- **THEN** `render_page` は `INVALID_ARGUMENT`・`FILE_CHANGED` を返す

#### Scenario: 書き換わらなければ答えは変わらない

- **WHEN** 書き換えないファイルを、読み口で開いた場合とファイル全体を渡した場合で読む
- **THEN** どちらも同じ答えになる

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

### Requirement: SPEC-READER-COMMON-ERRORS-013 detail の項目名は camelCase だけで書く

エラー応答の `detail` の中の項目名は camelCase で書く（SHALL）。pdf-verify-mcp・pdf-writer-mcp と同じ意味の項目には同じ名前を使う（`inputDirs`・`outputDir`・`configPath`・`sizeBytes`・`limitBytes`・`envVar`）（SHALL）。0.36.x で新しい名前と並べて返していた旧名（`input_dirs`・`output_dir`・`config_path`・`size_bytes`・`limit_bytes`・`env_var`・`redirected_from`）は返さない（SHALL）。最上位の項目（`next_actions` を含む）は変えない（SHALL）。`next_actions[].example` のキーは、そのツールの `tools/list` の `inputSchema` に出ている引数の名前と同じにする（SHALL。SPEC-READER-ARGUMENT-NAMES-001）。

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
- **THEN** 1 つ目の `example` のキーは `filePath` と `pages` で、`file_path` は無い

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

### Requirement: SPEC-READER-COMMON-ERRORS-017 途中で切れたファイルを読む 2 つのツール

`inspect_form` と `inspect_struct_parents` は、途中で切れたファイルを渡されると、相互参照表を作り直して読む。作り直した表からカタログを読めたときは、`isError: true` ではなく結果を返す（SHALL）。カタログを読めないときは、SPEC-READER-COMMON-ERRORS-003 と同じく `code: "INVALID_PDF"` を返す（SHALL）。`inspect_form` が読めた範囲の書き方は SPEC-READER-INSPECT-FORM-005・006 で決める。`inspect_struct_parents` が、作り直した表で読んだことを応答にどう書くかは、この要求では決めない。

#### Scenario: カタログより前で切れた PDF

- **WHEN** 正しい PDF の先頭 3 分の 1 だけで、カタログの辞書を含まないファイルを `inspect_form` と `inspect_struct_parents` に渡す
- **THEN** どちらも `code` は `INVALID_PDF`

#### Scenario: カタログより後で切れた PDF

- **WHEN** カタログ・ページツリー・ページの辞書の後で切れていて、相互参照表もトレーラーも `startxref` も無いファイルを `inspect_form` と `inspect_struct_parents` に渡す
- **THEN** どちらも `isError` は `true` でなく、`inspect_form` の `scope.formFields.status` は `read`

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

### Requirement: SPEC-READER-COMMON-ERRORS-020 最後の %%EOF の後ろにバイトがあるファイルの結果には、そのことを書く

`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize`・`inspect_signatures` は、ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` より後ろに、空白でないバイトがあるファイルの結果を返すとき、JSON の `scope.afterEof` に `{ bytes, objects, reason }` を書く（SHALL）。`bytes` は最初の空白でないバイトからファイルの末尾までの長さ、`objects` はそこにある `N G obj` の数で、どちらも `@normativepdf/recover` の `openDocument` が返した値である（SHALL）。`objects` が 1 以上のときの `reason` は、最後の `%%EOF` の後ろにオブジェクトの定義があること、増分更新が途中で切れた見込みがあること、結果はその前の版を読んだものであることを書く（SHALL）。`objects` が 0 のときの `reason` は、最後の `%%EOF` の後ろにバイトがあることを書き、増分更新のことは書かない（SHALL）。Markdown の応答には、同じことを 1 行書く（SHALL）。後ろが空白だけのファイルと、起点が無いファイルでは、`scope.afterEof` も Markdown の行も書かない（SHALL）。返す数と内容は、この項目によって変えない（SHALL）。根拠は ISO 32000-2 §7.5.5（ファイルの最後の行は `%%EOF` だけ）。これは観測で、合否ではない。

#### Scenario: 増分更新の途中で切れたファイルの結果

- **WHEN** 増分更新を足した文書を、足した分の 2 つ目の `startxref` より前で切って、8 ツールのそれぞれに JSON で渡す
- **THEN** どれも `scope.afterEof.objects` は 1 以上、`scope.afterEof.reason` に `%%EOF` と `incremental update` がある。`scope.crossReference` は無い

#### Scenario: Markdown の応答にも書く

- **WHEN** 同じファイルを 8 ツールのそれぞれに Markdown で渡す
- **THEN** どれも本文に `%%EOF` を含む行がある

#### Scenario: 返す内容は前の版のまま

- **WHEN** 同じファイルと、切る前の 1 つ目の版だけのファイルを `inspect_structure` と `read_text` に渡す
- **THEN** `scope.afterEof` を除いた応答は 2 つのファイルで同じ

#### Scenario: オブジェクトでないバイトが後ろにあるファイル

- **WHEN** 壊れていない文書の末尾に `SomeData` を足して `inspect_structure` に渡す
- **THEN** `scope.afterEof` は `bytes: 8`・`objects: 0` で、`reason` に `incremental update` が無い

#### Scenario: 壊れていないファイルでは書かない

- **WHEN** 壊れていない文書と、増分更新が完結している文書を 8 ツールに渡す
- **THEN** どれも `scope.afterEof` が無く、Markdown の本文に `%%EOF` を含む行が無い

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
