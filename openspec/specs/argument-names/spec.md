---
spec_id: READER
kind: tool
introduced_by: camel-case-arguments
---
# argument-names Specification

## Purpose
すべてのツールの引数の名前の書き方（camelCase）と、0.38.0 までの名前（snake_case）から移るあいだの扱いを定めます。0.39.0 は旧名も受け付けて応答と stderr に印を出し、0.40.0 で旧名を断ります。応答の項目の名前は、ここでは定めません。

## Requirements

### Requirement: SPEC-READER-ARGUMENT-NAMES-001 引数の名前は camelCase で書く

ツールの引数の名前は camelCase で書き、`tools/list` の `inputSchema` には新しい名前だけを出す（SHALL）。単語が 1 つの引数（`pages`・`password`・`query` など）は変えない（SHALL）。0.38.0 までの 15 の名前は、次の名前にする（SHALL）: `filePath`・`responseFormat`・`splitColumns`・`compactWhitespace`・`contextChars`・`maxResults`・`maxWidth`・`maxHeight`・`maxOutlineItems`・`outlineStart`・`includeXmp`・`includeBbox`・`objectNumbers`、`compare_structure` の `filePath1`・`filePath2`。

#### Scenario: tools/list に snake_case の引数が無い

- **WHEN** サーバーに `tools/list` を送る
- **THEN** どのツールの `inputSchema.properties` のキーにも `_` が無く、`read_text` には `filePath` と `responseFormat` があり、`compare_structure` には `filePath1` と `filePath2` がある

#### Scenario: 新しい名前で呼べる

- **WHEN** `get_page_count` を `filePath` と `responseFormat: "json"` で呼ぶ
- **THEN** エラーにならず、`{ pageCount, scope }` の JSON が返る

### Requirement: SPEC-READER-ARGUMENT-NAMES-002 0.38.0 までの名前だけを渡されたときは、新しい名前として受け付けて印を出す

0.38.0 までの名前（001 の表の元の名前）だけを渡されたときは、新しい名前に渡されたものとして扱う（SHALL）。応答の `content` の最後に text の項目を 1 つ足し、旧名と新しい名前と、次の minor の版から旧名を受け付けないことを英語で書く（SHALL）。最初の項目（本文）は変えない（SHALL）。stderr に、ツール名と旧名を 1 行で書く（SHALL）。

#### Scenario: 旧名で呼ぶと結果は同じで、最後の項目に新しい名前がある

- **WHEN** `get_page_count` を `file_path` と `response_format: "json"` で呼ぶ
- **THEN** 最初の項目は新しい名前で呼んだときと同じ JSON で、最後の text の項目に `file_path`・`filePath`・`response_format`・`responseFormat` がある

#### Scenario: 新しい名前で呼んだときは項目を足さない

- **WHEN** `get_page_count` を `filePath` で呼ぶ
- **THEN** `content` は 1 項目だけ

### Requirement: SPEC-READER-ARGUMENT-NAMES-003 新しい名前と旧名を両方渡されたときは、値が同じなら受け付け、違えば断る

新しい名前と旧名を両方渡され、値が同じときは、002 と同じく受け付けて印を出す（SHALL）。値が違うときは、ファイルを開かずに `INVALID_ARGUMENT`（`retryable: true`）で断り、`detail.reason` に `CONFLICTING_ARGUMENTS`、`detail.argument` に新しい名前、`detail.legacyArgument` に旧名を書く（SHALL）。

#### Scenario: 値が違えば CONFLICTING_ARGUMENTS で断る

- **WHEN** `get_page_count` に `filePath` と、別のファイルを指す `file_path` を渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `CONFLICTING_ARGUMENTS`、`detail.argument` は `filePath`、`detail.legacyArgument` は `file_path`

#### Scenario: 値が同じなら受け付ける

- **WHEN** `get_page_count` に、同じパスを `filePath` と `file_path` の両方で渡す
- **THEN** エラーにならず、最後の text の項目に `file_path` と `filePath` がある

### Requirement: SPEC-READER-ARGUMENT-NAMES-004 エラーと案内の文は、旧名で呼ばれたときも新しい名前を書く

エラーの `detail.argument`、`next_actions[].example` のキー、`truncation.hint` と Markdown の応答の末尾の注記に書く引数の名前は、旧名で呼ばれたときも新しい名前にする（SHALL）。

#### Scenario: 旧名で呼んでも detail.argument は新しい名前

- **WHEN** 読んでよい場所の外の絶対パスを、`get_page_count` に `file_path` で渡す
- **THEN** `detail.reason` は `OUTSIDE_LOCATIONS`、`detail.argument` は `filePath`
