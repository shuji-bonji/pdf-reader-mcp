---
spec_id: READER
kind: common
introduced_by: locations
---
# locations Specification

## Purpose
ファイルのパスを取るツール（`file_path`、`compare_structure` の `file_path_1`・`file_path_2`）に共通する、読んでよい場所の決め方を定めます。どこを読むかは利用者が起動時に目的ごとに決めるもので、LLM が引数に書いたパスで決まってはいけません。場所は「入力の置き場所」（`PDF_INPUT_DIRS`・`inputDirs`、読むだけ）と「出力先」（`PDF_OUTPUT_DIR`・`outputDir`、pdf-writer-mcp が書く）の 2 つで、設定ファイル `~/.config/pdf-agent-stack/config.json` を pdf-verify-mcp・pdf-writer-mcp と共有します。s1000d-stack（core 0.32.0）と同じ考え方です。`read_url` はパスを取らないので対象外です。

## Requirements

### Requirement: SPEC-READER-LOCATIONS-001 読んでよい場所の外のファイルを読まない

パスが絶対パスのとき、シンボリックリンクを解いた実際のパスが、入力の置き場所か出力先（どちらも実際のパス）と同じか、その下にあるときだけ読む（SHALL）。そうでなければ、ファイルを開かず、有無も確かめずに `INVALID_ARGUMENT`（`detail.reason: OUTSIDE_LOCATIONS`）を返す（SHALL）。名前の前半だけが同じ隣のフォルダーは外とする（SHALL）。

#### Scenario: 外のファイルを読まずに断る

- **WHEN** `PDF_INPUT_DIRS` を `<tmp>/work` にして、`<tmp>/work-other/simple.pdf` を `get_page_count` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_LOCATIONS`、`detail.argument` は `file_path` である

#### Scenario: 外の存在しないパスも有無を明かさない

- **WHEN** 外の存在しないパスを `read_text` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` で、`code` は `DOC_NOT_FOUND` ではない

#### Scenario: 中のシンボリックリンクが外を指していれば断る

- **WHEN** 入力の置き場所に、外のファイルを指すシンボリックリンクを置き、そのパスを `get_metadata` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` で、本文にリンクの先のパスが無い

#### Scenario: compare_structure は断った引数の名前を返す

- **WHEN** `compare_structure` の `file_path_1` に中、`file_path_2` に外のパスを渡す
- **THEN** `detail.argument` は `file_path_2` である

#### Scenario: 中のファイルは今までどおり読む

- **WHEN** 入力の置き場所の中の PDF を `get_page_count` に渡す
- **THEN** isError ではない

#### Scenario: 出力先の中のファイルも読む

- **WHEN** `PDF_INPUT_DIRS` を設定せず、`PDF_OUTPUT_DIR` を `<tmp>/work-other` にして、その中の PDF を渡す
- **THEN** isError ではない

### Requirement: SPEC-READER-LOCATIONS-002 相対パスは入力の置き場所と出力先を基準に解決する

パスが相対パスのとき、入力の置き場所と出力先のそれぞれを基準に解決し、ファイルがある場所が 1 つだけならそのファイルを読む（SHALL）。2 つ以上で見つかったら `INVALID_ARGUMENT`（`detail.reason: AMBIGUOUS_PATH`、`detail.candidates` に絶対パスの候補）で断る（SHALL）。どこにも無く、どれかの場所で場所の中のシンボリックリンクを通って外に出たなら、`INVALID_ARGUMENT`（`detail.reason: OUTSIDE_LOCATIONS`）で断る（SHALL）。このとき、リンクの先が存在するかは確かめず、リンクの先のパスは本文に書かない（SHALL）。それ以外でどこにも無ければ `DOC_NOT_FOUND`（`detail.reason: NOT_FOUND_IN_LOCATIONS`）を返す（SHALL）。`..` を含む相対パスは `OUTSIDE_LOCATIONS` で断る（SHALL）。

#### Scenario: 相対パスは入力の置き場所と出力先を基準に解決する

- **WHEN** `PDF_INPUT_DIRS` を `<tmp>/work` にして、`simple.pdf` を `get_page_count` に渡す
- **THEN** isError ではない

#### Scenario: compare_structure の 2 つの引数も相対パスで渡せる

- **WHEN** `compare_structure` の `file_path_1` と `file_path_2` に、入力の置き場所からの相対パスを渡す
- **THEN** isError ではない

#### Scenario: 2 か所で見つかる相対パスは候補を示して断る

- **WHEN** 2 つの入力の置き場所に同じ名前のファイルがあり、その名前を渡す
- **THEN** `detail.reason` は `AMBIGUOUS_PATH` で、`detail.candidates` は 2 件である

#### Scenario: 見つからない相対パスは DOC_NOT_FOUND

- **WHEN** どこにも無い名前を渡す
- **THEN** `code` は `DOC_NOT_FOUND`、`detail.reason` は `NOT_FOUND_IN_LOCATIONS` である

#### Scenario: .. を含む相対パスは断る

- **WHEN** `../work-other/simple.pdf` を渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` である

#### Scenario: 外を指すシンボリックリンクの相対パスは OUTSIDE_LOCATIONS で断る

- **WHEN** 入力の置き場所に、外のファイルを指すシンボリックリンク `innocent-link.pdf` を置き、`get_page_count` の `file_path` に `innocent-link.pdf` を渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_LOCATIONS`、`detail.argument` は `file_path` で、本文にリンクの先のフォルダーの名前が無い

#### Scenario: 外を指すフォルダーのリンクの下は、ファイルが無くても OUTSIDE_LOCATIONS で断る

- **WHEN** 入力の置き場所に、外のフォルダーを指すシンボリックリンク `linked-folder` を置き、`linked-folder/no-such.pdf` を `get_page_count` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` で、本文にリンクの先のフォルダーの名前が無い

### Requirement: SPEC-READER-LOCATIONS-003 断るときは、引数とパスと場所を返す

001・002・004 で断るときの本文は、`detail.argument` に引数の名前、`detail.path` に渡された文字列、`detail.input_dirs` に使える入力の置き場所（出力先があれば `detail.output_dir`）を書き、`hint` に `PDF_INPUT_DIRS` を書く（SHALL）。シンボリックリンクを解いた先のパスは書かない（SHALL）。`retryable` は `true` とする（SHALL）。

#### Scenario: 断った本文に引数・パス・場所と環境変数の名前がある

- **WHEN** 外のパスを `get_page_count` に渡す
- **THEN** `hint` に `PDF_INPUT_DIRS` があり、`detail.path` は渡した文字列、`detail.input_dirs` は 1 件、`retryable` は `true` である

### Requirement: SPEC-READER-LOCATIONS-004 設定は必須とし、無いことを知らせる

入力の置き場所は環境変数 `PDF_INPUT_DIRS`（OS のパスの区切り文字で区切る）か設定ファイルの `inputDirs`、出力先は `PDF_OUTPUT_DIR` か `outputDir` から読む（SHALL）。どちらも使える項目が無いときは、ファイルのパスを取る呼び出しをすべて `INVALID_ARGUMENT`（`detail.reason: LOCATIONS_NOT_SET`）で断る（SHALL）。`read_url` は断らない（SHALL）。サーバーは起動を止めず、起動時の標準エラーと `instructions` の先頭（`IMPORTANT — NOT CONFIGURED`）で知らせる（SHALL）。

#### Scenario: 設定が無ければ断る

- **WHEN** 設定が無いまま `get_page_count` を呼ぶ
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `LOCATIONS_NOT_SET`、`detail.input_dirs` は空の配列である

#### Scenario: 設定ファイルの inputDirs を読む

- **WHEN** 設定ファイルに `{"inputDirs": ["<tmp>/work"]}` を書いて、中の PDF を渡す
- **THEN** isError ではない

#### Scenario: 設定が無くても read_url は断らない

- **WHEN** 設定が無いまま `read_url` に `http://127.0.0.1:9/a.pdf` を渡す
- **THEN** `detail.reason` は `DESTINATION_NOT_PUBLIC` である（場所の規則では断らない）

#### Scenario: 設定が無いとき instructions の先頭で知らせる

- **WHEN** 設定が無いまま知らせる文を作る
- **THEN** `IMPORTANT — NOT CONFIGURED` で始まる

#### Scenario: 設定があれば知らせる文は無い

- **WHEN** 入力の置き場所を設定して知らせる文を作る
- **THEN** 空の文字列である

### Requirement: SPEC-READER-LOCATIONS-005 pdf-writer-mcp 0.34.0 の allowedDirs は読み替えない

`PDF_WRITER_ALLOWED_DIRS` と設定ファイルの `allowedDirs` は、読んでよい場所として扱わない（SHALL）。書かれていたら、起動時の標準エラーに、使わないことと移す先（`inputDirs`・`outputDir`）を書く（SHALL）。

#### Scenario: 0.34.0 の allowedDirs は読み替えない

- **WHEN** 設定ファイルに `allowedDirs` だけを書いて、その中の PDF を渡す
- **THEN** `detail.reason` は `LOCATIONS_NOT_SET` で、起動時の文に `no longer read` がある
