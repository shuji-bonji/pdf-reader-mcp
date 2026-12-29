## ADDED Requirements

### Requirement: SPEC-READER-GET-PAGE-COUNT-003 pdf.js が開けないファイルは、ページの木をたどった数を返す

pdf.js がファイルを開けず、pdf.js を使わない読み（`@normativepdf/recover`）でページの木（ISO 32000-2 §7.7.3）を最後までたどれたときは、`INVALID_PDF` で断らず、たどって届いた葉の数をページ数として返す（SHALL）。JSON では `scope.pageCountSource` を `"page-tree"` にし、pdf.js が開けたときは `"pdfjs"` にする（SHALL）。ページの木を最後までたどれなかったときは、成功の応答のまま `pageCount` を `null` にする（SHALL）。カタログを読めないときは、今までどおり `INVALID_PDF` を返す（SHALL）。この要求の場合は、001 の「ほかのツールが検査に使う数と同じ」の対象にしない。

#### Scenario: pdf.js が開けず、ページの木はたどれる

- **WHEN** カタログがオブジェクトストリームの中にあり、最後の `startxref` の値が 0 の 1 ページのファイル（pdf.js は開けない）を、`responseFormat: "json"` で渡す
- **THEN** `isError` は無く、`pageCount` は `1`、`scope.pageCountSource` は `page-tree`、`scope.pagesReached` は `1`

#### Scenario: ページの木を最後までたどれない

- **WHEN** 同じ壊れ方で、ページの木の `/Kids` の 1 つがファイルに無いオブジェクトを指すファイルを、`responseFormat: "json"` で渡す
- **THEN** `isError` は無く、`pageCount` は `null`、`scope.pageCountSource` は `page-tree`

#### Scenario: 既定の応答は数値だけ

- **WHEN** 同じファイルを `responseFormat` 無しで渡す
- **THEN** 本文は `1`

#### Scenario: pdf.js が開けるファイルは今までどおり

- **WHEN** 書かれたとおりに読める 1 ページの文書を `responseFormat: "json"` で渡す
- **THEN** `pageCount` は `1`、`scope.pageCountSource` は `pdfjs`

#### Scenario: カタログを読めないファイルは INVALID_PDF

- **WHEN** 正しい PDF の先頭 3 分の 1 だけで、カタログの辞書を含まないファイルを渡す
- **THEN** `code` は `INVALID_PDF`
