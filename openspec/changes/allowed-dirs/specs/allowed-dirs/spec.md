---
spec_id: READER
kind: common
introduced_by: allowed-dirs
---
# allowed-dirs Specification

## Purpose

ファイルのパスを取るツールに共通する、読んでよいフォルダーの決め方を定めます。どこを読むかは利用者が起動時に決めるもので、LLM が引数に書いたパスで決まってはいけません。pdf-writer-mcp 0.34.0 と pdf-verify-mcp 0.36.0 の allowed-dirs と同じ規則です。

## ADDED Requirements

### Requirement: SPEC-READER-ALLOWED-DIRS-001 許可したフォルダーの外のファイルを読まない

許可するフォルダーに使える項目が 1 つ以上あるとき、`file_path`・`file_path_1`・`file_path_2` は、シンボリックリンクを解いた実際のパスが、一覧のどれかのフォルダー（これも実際のパス）と同じか、その下にあるときだけ読む（SHALL）。そうでなければ、ファイルを開かず、有無も確かめずに `INVALID_ARGUMENT`（`detail.reason: OUTSIDE_ALLOWED_DIRS`、`detail.argument` は引数の名前）を返す（SHALL）。

#### Scenario: 外のファイルを読まずに断る

- **WHEN** `PDF_READER_ALLOWED_DIRS` を `<tmp>/work` にして、`<tmp>/work-other/simple.pdf` を `get_page_count` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_ALLOWED_DIRS`、`detail.argument` は `file_path` である

#### Scenario: 外の存在しないパスも有無を明かさない

- **WHEN** 外の存在しないパスを `read_text` に渡す
- **THEN** `detail.reason` は `OUTSIDE_ALLOWED_DIRS` で、`code` は `DOC_NOT_FOUND` ではない

#### Scenario: 中のシンボリックリンクが外を指していれば断る

- **WHEN** 中に外のファイルを指すシンボリックリンクを置き、そのパスを `get_metadata` に渡す
- **THEN** `detail.reason` は `OUTSIDE_ALLOWED_DIRS` で、本文にリンクの先のパスが無い

#### Scenario: compare_structure は断った引数の名前を返す

- **WHEN** `compare_structure` の `file_path_2` に外のパスを渡す
- **THEN** `detail.argument` は `file_path_2` である

#### Scenario: 中のファイルは今までどおり読む

- **WHEN** 中の PDF を `get_page_count` に渡す
- **THEN** isError ではない

### Requirement: SPEC-READER-ALLOWED-DIRS-002 断るときは、引数とパスと許可したフォルダーを返す

001・003 で断るときの本文は、`detail.argument` に引数の名前、`detail.path` に渡された文字列、`detail.allowed_dirs` に使える項目の一覧、`detail.env_var` に `PDF_READER_ALLOWED_DIRS` を書き、`hint` に `PDF_READER_ALLOWED_DIRS` を書く（SHALL）。`retryable` は `true` とする（SHALL）。

#### Scenario: 本文に引数・パス・許可したフォルダー・環境変数の名前がある

- **WHEN** 外のパスを `get_page_count` に渡す
- **THEN** `detail.path` は渡した文字列、`detail.allowed_dirs` は 1 件、`detail.env_var` と `hint` に `PDF_READER_ALLOWED_DIRS` があり、`retryable` は `true` である

### Requirement: SPEC-READER-ALLOWED-DIRS-003 設定は必須とし、設定ファイルからも読む

許可するフォルダーは、環境変数 `PDF_READER_ALLOWED_DIRS`（OS のパスの区切り文字で区切る）か、それが無いか空のときは設定ファイル（`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`。`PDF_AGENT_STACK_CONFIG` で場所を変えられる）の `allowedDirs` から読む（SHALL）。どちらにも無いときは、ファイルのパスを取る呼び出しを `INVALID_ARGUMENT`（`detail.reason: ALLOWED_DIRS_NOT_SET`、`detail.allowed_dirs` は空の配列）で断る（SHALL）。`read_url` はこの検査を受けない（SHALL）。

#### Scenario: 設定が無ければ断る

- **WHEN** 環境変数も設定ファイルも無いまま `get_page_count` を呼ぶ
- **THEN** `detail.reason` は `ALLOWED_DIRS_NOT_SET`、`detail.allowed_dirs` は空の配列である

#### Scenario: 設定ファイルの allowedDirs を読む

- **WHEN** 環境変数を設定せず、設定ファイルに `{"allowedDirs": ["<tmp>/work"]}` を書いて、中の PDF を `get_page_count` に渡す
- **THEN** isError ではない

#### Scenario: 設定が無くても read_url は断らない

- **WHEN** 設定が無いまま `read_url` に `http://127.0.0.1:9/a.pdf` を渡す
- **THEN** `detail.reason` は `DESTINATION_NOT_PUBLIC`（接続先の検査）であり、`ALLOWED_DIRS_NOT_SET` ではない

### Requirement: SPEC-READER-ALLOWED-DIRS-004 設定が無いことを、起動時とクライアントへの説明で知らせる

使える項目が 1 つも無いとき、サーバーは起動を止めず（SHALL）、起動時に標準エラーへ断ることと設定の方法を書き（SHALL）、`initialize` の応答の `instructions` の先頭に `IMPORTANT — NOT CONFIGURED` で始まる文を置く（SHALL）。使える項目があるときは、この文を置かない（SHALL）。

#### Scenario: 設定が無いとき instructions の先頭で知らせる

- **WHEN** 設定が無いまま `instructions` の先頭に置く文を作る
- **THEN** `IMPORTANT — NOT CONFIGURED` で始まる

#### Scenario: 設定があれば知らせる文は無い

- **WHEN** `PDF_READER_ALLOWED_DIRS` を設定して作る
- **THEN** 空の文字列である
