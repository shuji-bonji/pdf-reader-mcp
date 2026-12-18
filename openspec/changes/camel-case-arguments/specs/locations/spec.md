## MODIFIED Requirements

### Requirement: SPEC-READER-LOCATIONS-001 読んでよい場所の外のファイルを読まない

パスが絶対パスのとき、シンボリックリンクを解いた実際のパスが、入力の置き場所か出力先（どちらも実際のパス）と同じか、その下にあるときだけ読む（SHALL）。そうでなければ、ファイルを開かず、有無も確かめずに `INVALID_ARGUMENT`（`detail.reason: OUTSIDE_LOCATIONS`）を返す（SHALL）。名前の前半だけが同じ隣のフォルダーは外とする（SHALL）。

#### Scenario: 外のファイルを読まずに断る

- **WHEN** `PDF_INPUT_DIRS` を `<tmp>/work` にして、`<tmp>/work-other/simple.pdf` を `get_page_count` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_LOCATIONS`、`detail.argument` は `filePath` である

#### Scenario: 外の存在しないパスも有無を明かさない

- **WHEN** 外の存在しないパスを `read_text` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` で、`code` は `DOC_NOT_FOUND` ではない

#### Scenario: 中のシンボリックリンクが外を指していれば断る

- **WHEN** 入力の置き場所に、外のファイルを指すシンボリックリンクを置き、そのパスを `get_metadata` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` で、本文にリンクの先のパスが無い

#### Scenario: compare_structure は断った引数の名前を返す

- **WHEN** `compare_structure` の `filePath1` に中、`filePath2` に外のパスを渡す
- **THEN** `detail.argument` は `filePath2` である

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

- **WHEN** `compare_structure` の `filePath1` と `filePath2` に、入力の置き場所からの相対パスを渡す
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

- **WHEN** 入力の置き場所に、外のファイルを指すシンボリックリンク `innocent-link.pdf` を置き、`get_page_count` の `filePath` に `innocent-link.pdf` を渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `OUTSIDE_LOCATIONS`、`detail.argument` は `filePath` で、本文にリンクの先のフォルダーの名前が無い

#### Scenario: 外を指すフォルダーのリンクの下は、ファイルが無くても OUTSIDE_LOCATIONS で断る

- **WHEN** 入力の置き場所に、外のフォルダーを指すシンボリックリンク `linked-folder` を置き、`linked-folder/no-such.pdf` を `get_page_count` に渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS` で、本文にリンクの先のフォルダーの名前が無い
