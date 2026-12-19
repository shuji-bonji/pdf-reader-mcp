# 記録: annotation-rect-from-file

- 版: 実装の時点で pdf-reader-mcp 0.40.0（main `5319565`）。OpenSpec 1.14.1。pdfjs-dist 4.10.38
- きっかけ: #107。仕様 PR は #114（2026-12-19 承認・マージ）
- 人が判断した箇所（2026-12-19）: Issue の案 (a)。rect はファイルの /Rect を左下・右上に並べ直したもの、無ければ null
- 受入テスト: `tests/e2e/38-annotation-rect.test.ts`（8 件。Scenario 3 件と、tasks 2.2 で見つけた置き換えなど 5 件）。検体は `tests/e2e/annotation-rect-specimens.ts` でオブジェクトの本文から組み立てる（34 の検体と同じ作り）
- tasks 2.2（pdfjs が矩形を置き換えるか）の実測: /AP の無い検体で、pdfjs の rect は Text が [50,298,72,320]（/Rect [50 300 70 320]）、Line が [99,99,301,301]（/Rect [100 100 300 300]）、/Rect の無い Square と数が 3 つの /Rect が [0,0,0,0]。Square・Ink・FreeText は /Rect のまま（並べ直しはする）
- 実装の形: pdfjs の注釈の `id`（`"12R"`）でファイルの注釈辞書を引き、/Annots に直接書かれた注釈は /Annots の中の順で引く。/Rect は normativepdf（recover の読み口）で読む
- 読む回数（`tests/e2e/27`）: /Rect を読むために範囲ごとの読み口を 1 回多く開く（pages なし 1/0 → 1/1、pages あり 0/1 → 0/2）。pdfjs に渡したバイト列は pdfjs が使えなくするので、同じバイト列は使い回せない
- 実装を外して（`src/` を main に戻して）受入テストが落ちることを確かめた: 8 件のうち 6 件が落ちる。Square の並べ直しと Ink・FreeText の 2 件は pdfjs も同じ値を返すので通る
- テスト: `npm test`・`npm run test:e2e` で `tests/e2e/31-read-url-destination.test.ts` の 1 件（大文字と末尾の点の違いは同じホストとする）がこの環境で落ちる。main でも同じく落ちるので、この変更とは関係しない
- 仕様と実装のずれ: 無し。/Annots に直接書かれた注釈のうち pdfjs が読めずに落としたものがあると、順で引く対応がずれうる（検体では起きない。確かめていない）
