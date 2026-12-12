---
spec_id: READER
kind: tool
introduced_by: inspect-struct-parents
---

## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-TAGS-003 親ツリーを読むツールへの行き先を返す

`inspect_tags` は、構造木の根がある文書の応答に `next`（文字列の配列）を入れ、その中に `inspect_struct_parents` の名前で始まる 1 行を入れる（SHALL）。構造木の根が無い文書と、構造木を読めなかった文書では、その行を入れない（SHALL）。markdown の本文にも同じ行を書く（SHALL）。

#### Scenario: タグ付きの文書では next に行き先がある

- **WHEN** タグ付きの文書を `inspect_tags` に JSON で渡す
- **THEN** `next` に `inspect_struct_parents` で始まる文字列が 1 つある

#### Scenario: タグの無い文書では行き先が無い

- **WHEN** タグの無い文書を `inspect_tags` に渡す
- **THEN** `next` に `inspect_struct_parents` を含む文字列が無い

#### Scenario: markdown でも行き先を書く

- **WHEN** タグ付きの文書を `inspect_tags` に markdown で渡す
- **THEN** 本文に `inspect_struct_parents` がある
