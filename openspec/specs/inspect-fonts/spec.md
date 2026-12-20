---
spec_id: READER
kind: tool
introduced_by: missing-objects-not-absent
---
# inspect-fonts Specification

## Purpose
`inspect_fonts` ツールが、各ページの `/Resources` の `/Font` から文書のフォントを集めて報告するときの規則を定めます。この初版には、ページの木を辿れなかったことを「フォントが 0 個」と答えない振る舞いだけを書きます。フォントの一覧の中身（名前・種類・埋め込み・サブセット）は、既存のテストが固定しています。

## Requirements

### Requirement: SPEC-READER-INSPECT-FONTS-001 ページの木を辿れなかったときは、フォントの数を null にする

`inspect_fonts` は、カタログの `/Pages` からページの木（ISO 32000-2 §7.7.3）を辿れなかったときは、`fonts`・`totalFontCount`・`embeddedCount`・`subsetCount`・`pagesScanned` を `[]`・`0` ではなく `null` にし、`note` に、ページの木を辿れなかったのでフォントを数えられなかったことを書く（SHALL）。辿れたときは、今までどおり数を返す（SHALL）。

#### Scenario: ページの辞書の途中で切れたファイル

- **WHEN** カタログとページの木の辞書の後、ページの辞書の途中で切れていて `startxref` の無いファイルを渡す
- **THEN** `fonts`・`totalFontCount`・`embeddedCount`・`subsetCount`・`pagesScanned` は `null`、`note` に `page tree` がある

#### Scenario: フォントの無い壊れていない文書

- **WHEN** テキストを持たない、壊れていない 1 ページの文書を渡す
- **THEN** `totalFontCount` は `0`、`pagesScanned` は `1`
