---
spec_id: READER
kind: tool
introduced_by: camel-case-arguments
---
# argument-names Specification

## Purpose
すべてのツールの引数の名前の書き方（camelCase）と、0.38.0 までの名前（snake_case）から移るあいだの扱いを定めます。0.39.0・0.40.0 は旧名も受け付けて応答と stderr に印を出し、0.41.0 からは旧名を断って新しい名前を案内します。応答の項目の名前は、ここでは定めません。

## Requirements

### Requirement: SPEC-READER-ARGUMENT-NAMES-001 引数の名前は camelCase で書く

ツールの引数の名前は camelCase で書き、`tools/list` の `inputSchema` には新しい名前だけを出す（SHALL）。単語が 1 つの引数（`pages`・`password`・`query` など）は変えない（SHALL）。0.38.0 までの 15 の名前は、次の名前にする（SHALL）: `filePath`・`responseFormat`・`splitColumns`・`compactWhitespace`・`contextChars`・`maxResults`・`maxWidth`・`maxHeight`・`maxOutlineItems`・`outlineStart`・`includeXmp`・`includeBbox`・`objectNumbers`、`compare_structure` の `filePath1`・`filePath2`。

#### Scenario: tools/list に snake_case の引数が無い

- **WHEN** サーバーに `tools/list` を送る
- **THEN** どのツールの `inputSchema.properties` のキーにも `_` が無く、`read_text` には `filePath` と `responseFormat` があり、`compare_structure` には `filePath1` と `filePath2` がある

#### Scenario: 新しい名前で呼べる

- **WHEN** `get_page_count` を `filePath` と `responseFormat: "json"` で呼ぶ
- **THEN** エラーにならず、`{ pageCount, scope }` の JSON が返る

### Requirement: SPEC-READER-ARGUMENT-NAMES-004 エラーと案内の文は、旧名で呼ばれたときも新しい名前を書く

エラーの `detail.argument`、`next_actions[].example` のキー、`truncation.hint` と Markdown の応答の末尾の注記に書く引数の名前は、旧名で呼ばれたときも新しい名前にする（SHALL）。

#### Scenario: 旧名で呼んでも detail.argument は新しい名前

- **WHEN** 読んでよい場所の外の絶対パスを、`get_page_count` に `file_path` で渡す
- **THEN** 005 のとおり `detail.reason` は `RENAMED_ARGUMENT` で断られ、`detail.argument` は `filePath`

### Requirement: SPEC-READER-ARGUMENT-NAMES-005 0.38.0 までの名前を渡されたときは、ファイルを開かずに断り、新しい名前を案内する

0.38.0 までの名前（001 の表の元の名前）を 1 つでも渡されたときは、新しい名前を同じ値で一緒に渡されていても、ハンドラを呼ばずに（ファイルを開かずに）`INVALID_ARGUMENT`（`retryable: true`）で断る（SHALL）。`detail.reason` は `RENAMED_ARGUMENT`、`detail.argument` は新しい名前、`detail.legacyArgument` は旧名にする（SHALL）。旧名が 2 つ以上あるときは、`detail` には最初の 1 つを書き、`error` の文には旧名と新しい名前の組をすべて英語で書く（SHALL）。`next_actions[0].example` には、渡された引数のキーを新しい名前に置き換えたものを入れる（SHALL）。stderr に、ツール名と旧名を 1 行で書く（SHALL）。

#### Scenario: 旧名だけで呼ぶと RENAMED_ARGUMENT で断られる

- **WHEN** `get_page_count` を `file_path` と `response_format: "json"` で呼ぶ
- **THEN** `isError` は `true`、`code` は `INVALID_ARGUMENT`、`retryable` は `true`、`detail.reason` は `RENAMED_ARGUMENT`、`detail.argument` は `filePath`、`detail.legacyArgument` は `file_path`、`error` の文に `file_path`・`filePath`・`response_format`・`responseFormat` がある

#### Scenario: 新しい名前と旧名を同じ値で渡しても断られる

- **WHEN** `get_page_count` に、同じパスを `filePath` と `file_path` の両方で渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `RENAMED_ARGUMENT`、`detail.legacyArgument` は `file_path`

#### Scenario: next_actions の例は新しい名前でそのまま呼び直せる

- **WHEN** `get_page_count` を `file_path` と `response_format: "json"` で呼んで断られ、`next_actions[0].example` をそのまま `get_page_count` に渡す
- **THEN** 例のキーは `filePath` と `responseFormat` で、呼び直した応答はエラーにならず `{ pageCount, scope }` の JSON が返る

#### Scenario: 存在しないファイルを旧名で渡しても、ファイルの検査より先に断る

- **WHEN** 存在しないパスを `get_page_count` に `file_path` で渡す
- **THEN** `detail.reason` は `RENAMED_ARGUMENT` で、`FILE_NOT_FOUND` ではない
