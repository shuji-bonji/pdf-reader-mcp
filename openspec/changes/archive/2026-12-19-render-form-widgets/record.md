# 記録: render-form-widgets

- 版: 実装の時点で pdf-reader-mcp 0.39.0（main `c0aebbe`）。OpenSpec 1.14.1。`@hyzyla/pdfium` 3.0.1。版は proposal の案どおり minor（リリース時に決める）
- きっかけ: #82。仕様 PR は #109（2026-12-19 承認・マージ）
- 人が判断した箇所（2026-12-19、#109 の承認）: Widget を描く。描けなかった注釈の申告は足さず、外観ストリームの無い注釈が描かれないことを説明文に書く。版は minor の案
- 受入テスト: `tests/e2e/36-render-form-widgets.test.ts`（3 件）。fixture は pdf-lib でその場で作る（400×300 pt、値を入れたテキストフィールドとチェックしたチェックボックス）
  - 値を入れたフォーム: `render_page`（72 dpi）の画像で、フィールドとチェックボックスの矩形の中に暗い画素がある
  - フォームの無いページ（e2e の `simple`）: 部品を直接呼び、フォームの環境を作って描いた画素と、作らずに描いた画素が同じバイト列
  - JavaScript: 開いたときと表示の書式でフィールドの値を書き換える JavaScript を持つ文書と、持たない文書の画素が同じバイト列（tasks.md に無かった受入テスト。proposal の Impact の「実装の PR で確かめる」に当たる）
- 実装を外して（`src/` を main に戻して）受入テストが落ちることを確かめた: 3 件のうち 2 件（値を入れたフォーム・JavaScript の検体の描画）が落ちる。フォームの無いページの 1 件は部品を直接呼ぶので、元の実装でも通る
- 再現（tasks.md の 4.2・#82 の手順）: pdf-writer-mcp 0.37.1 の `fill_form`（`name` に「山田 Taro」、`agree` に true、Noto Sans JP）の出力を、npm の 0.39.0 とこのブランチの dist の `render_page`（72 dpi）で描いた
  - 0.39.0: 白紙の PNG（1,060 バイト）
  - このブランチ: 枠の中に「山田 Taro」、チェックボックスに印が描かれた PNG（3,249 バイト。画像を目で確かめた）
- 確かめていないこと: JavaScript の検体は「JavaScript が動けば画像が変わる」ことを示せていない（この部品の WASM には JavaScript の実行系が無いとみられ、動く場合の画像を作れない）。動かないことの根拠は、部品が渡す `FPDF_FORMFILLINFO`（版 2、`m_pJsPlatform` を含めてすべて 0）
- テスト: `npm test`・`npm run test:e2e` で `tests/e2e/31-read-url-destination.test.ts` の 1 件（大文字と末尾の点の違いは同じホストとする）がこの環境で落ちる。main でも同じく落ちるので、この変更とは関係しない
- 仕様と実装のずれ: 無し
