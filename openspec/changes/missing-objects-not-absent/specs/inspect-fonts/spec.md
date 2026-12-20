## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-FONTS-001 ページの木を辿れなかったときは、フォントの数を null にする

`inspect_fonts` は、カタログの `/Pages` からページの木（ISO 32000-2 §7.7.3）を辿れなかったときは、`fonts`・`totalFontCount`・`embeddedCount`・`subsetCount`・`pagesScanned` を `[]`・`0` ではなく `null` にし、`note` に、ページの木を辿れなかったのでフォントを数えられなかったことを書く（SHALL）。辿れたときは、今までどおり数を返す（SHALL）。

#### Scenario: ページの辞書の途中で切れたファイル

- **WHEN** カタログとページの木の辞書の後、ページの辞書の途中で切れていて `startxref` の無いファイルを渡す
- **THEN** `fonts`・`totalFontCount`・`embeddedCount`・`subsetCount`・`pagesScanned` は `null`、`note` に `page tree` がある

#### Scenario: フォントの無い壊れていない文書

- **WHEN** テキストを持たない、壊れていない 1 ページの文書を渡す
- **THEN** `totalFontCount` は `0`、`pagesScanned` は `1`
