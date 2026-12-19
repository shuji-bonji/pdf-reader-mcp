## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）。「人が判断すること」の 1〜3

## 2. 受入テストを先に書く

- [x] 2.1 値を入れたテキストフィールドとチェックボックスを持つページを描き、フィールドの矩形の中に白でない画素があることを確かめる（今は落ちる）
- [x] 2.2 フォームの無いページの画像が、変更の前後で同じバイト列であることを確かめる

## 3. 実装

- [x] 3.1 `page-renderer.worker.mjs` の `page.render` に `renderFormFields: true` を渡す
- [x] 3.2 説明文と README（英・日）に、外観ストリームの無い注釈は描かれないことを書く。CHANGELOG
- [x] 3.3 実装を戻して 2.1 のテストが落ちることを確かめる

## 4. 確かめる

- [x] 4.1 `npm test`・`npm run test:e2e`・`npm run check`・`npm run typecheck`、`openspec validate --all`、`spec-ids check`
- [x] 4.2 #82 の手順（pdf-writer-mcp の `fill_form` の出力）を公開版と同じ形で描き、値が見えることを画像で確かめる
