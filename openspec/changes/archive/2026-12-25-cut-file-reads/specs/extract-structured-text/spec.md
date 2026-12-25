## ADDED Requirements

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-007 構造木の参照先がファイルに無いときは、構造木の読み取りを失敗として申告する

相互参照表を作り直して読んだファイルで、catalog の `/StructTreeRoot`、またはそこから `/K` で辿る参照の参照先がファイルに無いときは、構造木の読み取りを失敗（`code: "INVALID_PDF"`）として扱い、空の `elements` と、欠けた木の `elements` を返さない（SHALL）。成功の応答では `scope.textExtraction` を `failed` にし、`elements` を `null` にする（SHALL）。SPEC-READER-EXTRACT-STRUCTURED-TEXT-002 と同じ形である。

#### Scenario: 構造木の根より前で切れたタグ付き文書

- **WHEN** タグ付き PDF を、catalog より後・構造木の根より前で切り、`startxref` の無いファイルを渡す
- **THEN** 応答に空の配列の `elements` が無い（成功の応答なら `elements` は `null` で `scope.textExtraction.status` は `failed`、エラー応答なら `code` は `INVALID_PDF`）
