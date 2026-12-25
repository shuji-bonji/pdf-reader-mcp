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

### Requirement: SPEC-READER-INSPECT-FONTS-002 フォントの参照先がファイルに無いときは、一覧と数を返さない

相互参照表を作り直して読んだファイルで、フォントを数えるときに辿る参照（ページの `/Resources`、その `/Font` と各フォント、`/DescendantFonts` とその要素、`/FontDescriptor`、`/FontFile`・`/FontFile2`・`/FontFile3`）の参照先がファイルに無いときは、`fonts`・`totalFontCount`・`embeddedCount`・`subsetCount` を `null` にし、`scope.fonts` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。`note` に、フォントが無い文書という意味ではないことを書く（SHALL）。参照先がすべてファイルにあるときは、今までどおり一覧と数を返す（SHALL）。

#### Scenario: フォント辞書より前で切れた文書

- **WHEN** フォントを 2 つ以上使う PDF を、どれかのフォント辞書より前で切り、`startxref` の無いファイルを渡す
- **THEN** `fonts` と `totalFontCount` は `null`、`scope.fonts.status` は `failed`、`scope.fonts.code` は `INVALID_PDF`、`missingObjects` は 1 つ以上ある

#### Scenario: フォントがすべてファイルにある切れた文書

- **WHEN** 同じ PDF を、フォントのオブジェクトがすべて入る位置で切り、`startxref` の無いファイルを渡す
- **THEN** `totalFontCount` は切る前のファイルと同じで、`scope.fonts` は `failed` でない
