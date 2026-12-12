## MODIFIED Requirements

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
