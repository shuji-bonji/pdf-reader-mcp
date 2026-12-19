---
approved: 2026-12-19
pr: 109
implementation: required
targets: [render-page]
---

# Proposal

## Why

`render_page` は、フォームのウィジェット注釈（Widget）を描かずに、成功の応答（Pages rendered 1）を返します（shuji-bonji/pdf-reader-mcp#82）。README は「vector art and forms included」、説明文は「forms, handwriting, stamps. It draws the PAGE — everything on it」と書いており、利用者は描けたものとして読みます。

2026-12-19 に 0.39.0 で再現しました。pdf-lib で値を入れたテキストフィールドとチェックボックスを持つ 400×300 pt のページ（どちらも外観ストリームあり）を `render_page` に渡すと、白紙の PNG（1,060 バイト）が返ります。

原因: 描画の部品（`@hyzyla/pdfium` 3.0.1）の `page.render()` は、既定（`renderFormFields: false`）では `FPDF_RenderPageBitmap` だけを呼び、フォームの環境を作らないので、Widget を描きません。`renderFormFields: true` を渡すと、フォームの環境（`FPDFDOC_InitFormFillEnvironment`）を作って `FPDF_FFLDraw` で Widget を描きます。worker（`src/services/page-renderer.worker.mjs`）の `page.render({ scale, render: 'bitmap' })` にこの指定を足した版で、同じ検体の画像に「Taro Yamada」の枠とチェックが描かれることを確かめました（4,572 バイト）。

## What Changes

- render-page（ADDED 005）: `render_page` は、フォームの Widget の外観を描く。

## 人が判断すること

1. **Widget を描くか**（#82 の「期待すること」の 1）。案は「描く」です。部品に用意された指定を渡すだけで、README と説明文の「フォーム込み」が正しくなります。
2. **描けなかった注釈を応答で申告するか**（#82 の 2）。#82 は「描けない場合は」としているので、この変更では足さない案です。Widget 以外の注釈（ハイライト・付箋・スタンプ）は、今も `FPDF_ANNOT` の指定で描いています（外観ストリームのあるもの）。外観ストリームの無い注釈が描かれないことは、説明文に書きます。
3. **版**: 画像が変わるので minor の案です。

## Impact

- フォームのある PDF の画像に、フィールドの値とチェックが描かれる
- PDFium はフォームの環境を作るときに文書の JavaScript を動かさない（`FPDF_FFLDraw` は描画だけを行い、JavaScript の実行は別の入口 `FPDF_LoadXFA`・`FORM_DoDocumentJSAction` を呼んだときだけ）。この点は実装の PR で、JavaScript を持つ検体で確かめる
