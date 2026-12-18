## MODIFIED Requirements

### Requirement: SPEC-READER-LOCATIONS-003 断るときは、引数とパスと場所を返す

001・002・004 で断るときの本文は、`detail.argument` に引数の名前、`detail.path` に渡された文字列、`detail.inputDirs` に使える入力の置き場所（出力先があれば `detail.outputDir`）を書き、`hint` に `PDF_INPUT_DIRS` を書く（SHALL）。シンボリックリンクを解いた先のパスは書かない（SHALL）。`retryable` は `true` とする（SHALL）。

#### Scenario: 断った本文に引数・パス・場所と環境変数の名前がある

- **WHEN** 外のパスを `get_page_count` に渡す
- **THEN** `hint` に `PDF_INPUT_DIRS` があり、`detail.path` は渡した文字列、`detail.inputDirs` は 1 件、`retryable` は `true` である

### Requirement: SPEC-READER-LOCATIONS-004 設定は必須とし、無いことを知らせる

入力の置き場所は環境変数 `PDF_INPUT_DIRS`（OS のパスの区切り文字で区切る）か設定ファイルの `inputDirs`、出力先は `PDF_OUTPUT_DIR` か `outputDir` から読む（SHALL）。どちらも使える項目が無いときは、ファイルのパスを取る呼び出しをすべて `INVALID_ARGUMENT`（`detail.reason: LOCATIONS_NOT_SET`）で断る（SHALL）。`read_url` は断らない（SHALL）。サーバーは起動を止めず、起動時の標準エラーと `instructions` の先頭（`IMPORTANT — NOT CONFIGURED`）で知らせる（SHALL）。

#### Scenario: 設定が無ければ断る

- **WHEN** 設定が無いまま `get_page_count` を呼ぶ
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `LOCATIONS_NOT_SET`、`detail.inputDirs` は空の配列である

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

