## MODIFIED Requirements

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
