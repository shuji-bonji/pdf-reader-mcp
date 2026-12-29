---
spec_id: READER
kind: tool
introduced_by: page-count-and-render-scope
---
# get-page-count Specification

## Purpose
`get_page_count` ツールが文書のページ数を返す振る舞いを定めます。この初版には、応答の形（既定の数値と JSON）と、ページ数の宣言とページ木をたどった結果を射程として返す規則を書きます。

## Requirements

### Requirement: SPEC-READER-GET-PAGE-COUNT-001 既定の応答は数値だけにする

`responseFormat` を渡さないとき、または `markdown` を渡したときは、本文にページ数の数値だけを書く（SHALL）。この数は、ほかのツールが `pages` の範囲を検査するのに使う数と同じにする（SHALL）。

#### Scenario: 引数無しでは数値だけ

- **WHEN** 1 ページの文書を `responseFormat` 無しで渡す
- **THEN** 本文は `1`

### Requirement: SPEC-READER-GET-PAGE-COUNT-002 JSON ではページ数の宣言とたどった結果を射程として返す

`responseFormat: "json"` のときは、`{ pageCount, scope }` のオブジェクトを返す（SHALL）。`scope` には、catalog の `/Pages` の `/Count`（ISO 32000-2 §7.7.3.2）の値を `declaredCount` に、ページ木をたどって届いた葉の数を `pagesReached` に、ページ木をたどれたかを `pageTree`（`{ status: "read" }` か `{ status: "failed", code, reason }`）に書く（SHALL）。読めなかった値は 0 ではなく `null` にする（SHALL）。2 つの数が違っても、どちらが正しいかは判定しない。

#### Scenario: JSON では pageCount と scope を返す

- **WHEN** 1 ページの文書を `responseFormat: "json"` で渡す
- **THEN** `pageCount` は `1`、`scope.declaredCount` は `1`、`scope.pagesReached` は `1`、`scope.pageTree.status` は `read`

#### Scenario: /Count が葉の数と違えば両方を返す

- **WHEN** ページ木の葉が 2 つで、`/Pages` の `/Count` が 3 の文書を `responseFormat: "json"` で渡す
- **THEN** `scope.declaredCount` は `3`、`scope.pagesReached` は `2`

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
