## ADDED Requirements

### Requirement: SPEC-READER-RENDER-PAGE-005 フォームの Widget の外観を描く

`render_page` は、ページのフォームのウィジェット注釈（`/Subtype /Widget`）を、その外観ストリーム（`/AP`）で描く（SHALL）。PDFium のフォームの環境を作って描き、文書の JavaScript は動かさない（SHALL）。フォームの無いページの画像は変えない（SHALL）。

#### Scenario: 値を入れたフォーム

- **WHEN** 値を入れたテキストフィールドと、チェックを入れたチェックボックスを持つページ（どちらも外観ストリームあり）を `render_page` で描く
- **THEN** テキストフィールドの矩形の中に、白でない画素がある

#### Scenario: フォームの無いページ

- **WHEN** フォームの無いページを描く
- **THEN** 画像は変更の前と同じ
