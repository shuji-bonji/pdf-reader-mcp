## ADDED Requirements

### Requirement: SPEC-READER-GET-METADATA-004 pdf.js が開けないファイルは、読めた項目を返し、読んでいない項目を null にする

pdf.js がファイルを開けず、相互参照表を作り直した読みでカタログを読めたときは、`INVALID_PDF` で断らず、文書情報辞書（ISO 32000-2 §14.3.3）とメタデータストリームから読めた項目を、001〜003 と同じ決め方で返す（SHALL）。`pageCount` は SPEC-READER-GET-PAGE-COUNT-003 と同じ数にする（SHALL）。この読み方で読んでいない項目（`isLinearized`・`hasSignatures`）は、`false` ではなく `null` にする（SHALL）。応答の `scope.documentOpen` を `{ status: "failed", code, reason }` にし、pdf.js が開けなかったことを書く（SHALL）。カタログを読めないときは、今までどおり `INVALID_PDF` を返す（SHALL）。

#### Scenario: pdf.js が開けず、カタログと文書情報辞書は読める

- **WHEN** pdf.js が開けず、作り直した表からカタログと、`/Title` を持つ文書情報辞書を読めるファイルを、`responseFormat: "json"` で渡す
- **THEN** `isError` は無く、`title` はその値、`pageCount` は `1`、`hasSignatures` と `isLinearized` は `null`、`scope.documentOpen.status` は `failed`、`scope.crossReference.status` は `rebuilt`

#### Scenario: pdf.js が開けるファイルは今までどおり

- **WHEN** 書かれたとおりに読める文書を渡す
- **THEN** `hasSignatures` と `isLinearized` は真偽値で、`scope.documentOpen` が無い

#### Scenario: カタログを読めないファイルは INVALID_PDF

- **WHEN** 正しい PDF の先頭 3 分の 1 だけで、カタログの辞書を含まないファイルを渡す
- **THEN** `code` は `INVALID_PDF`
