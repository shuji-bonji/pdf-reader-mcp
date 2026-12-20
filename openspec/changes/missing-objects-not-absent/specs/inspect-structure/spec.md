## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-STRUCTURE-010 ページの木を辿れなかったときは、総ページ数を null にする

カタログの `/Pages` からページの木（ISO 32000-2 §7.7.3）を辿れなかったときは、`pageTree.totalPages` を `0` ではなく `null` にする（SHALL）。`note` には今までどおり、ページの木を辿れなかったことを書く（SHALL）。辿れたときは、今までどおり総ページ数を返す（SHALL）。

#### Scenario: ページの辞書の途中で切れたファイル

- **WHEN** カタログとページの木の辞書の後、ページの辞書の途中で切れていて `startxref` の無いファイルを渡す
- **THEN** `pageTree.totalPages` は `null`、`note` に `page tree` がある

#### Scenario: 壊れていない 1 ページの文書

- **WHEN** 壊れていない 1 ページの文書を渡す
- **THEN** `pageTree.totalPages` は `1`
