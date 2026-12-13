## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-012 detail の項目名は camelCase で書き、移行の版では旧名でも返す

エラー応答の `detail` の中の項目名は camelCase で書く（SHALL）。pdf-verify-mcp・pdf-writer-mcp と同じ意味の項目には同じ名前を使う（`inputDirs`・`outputDir`・`configPath`・`sizeBytes`・`limitBytes`・`envVar`）（SHALL）。移行の版（0.36.x）のあいだは、名前を変えた 6 項目を、旧名（`input_dirs`・`output_dir`・`config_path`・`size_bytes`・`limit_bytes`・`env_var`）でも同じ値で返す（SHALL）。最上位の項目（`next_actions` を含む）と `next_actions[].example` のキーは変えない（SHALL）。旧名は次の minor で外す。

#### Scenario: FILE_TOO_LARGE は新しい名前と旧名の両方を同じ値で返す

- **WHEN** `PDF_READER_MAX_FILE_SIZE_MB` を `1` にして、1 MiB を超える PDF を `pages` 無しで `read_text` に渡す
- **THEN** `detail.sizeBytes` と `detail.size_bytes` は同じ値、`detail.limitBytes` と `detail.limit_bytes` はどちらも 1048576、`detail.envVar` と `detail.env_var` はどちらも `PDF_READER_MAX_FILE_SIZE_MB`

#### Scenario: 読んでよい場所の外のパスは、場所を新しい名前と旧名の両方で返す

- **WHEN** 読んでよい場所の外の絶対パスを `get_page_count` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS`、`detail.inputDirs` と `detail.input_dirs` は同じ配列、`detail.outputDir` と `detail.output_dir` は同じ値

#### Scenario: 設定が無いときは、設定ファイルの場所を新しい名前と旧名の両方で返す

- **WHEN** 読むフォルダーを 1 つも設定せずに、`get_page_count` を呼ぶ
- **THEN** `detail.reason` は `LOCATIONS_NOT_SET`、`detail.configPath` と `detail.config_path` は同じ値

#### Scenario: example のキーは引数の名前のまま

- **WHEN** 上の `FILE_TOO_LARGE` の `next_actions` を読む
- **THEN** 1 つ目の `example` のキーは `file_path` と `pages` で、`filePath` は無い
