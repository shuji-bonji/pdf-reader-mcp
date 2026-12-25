## ADDED Requirements

### Requirement: SPEC-READER-EXTRACT-TABLES-004 構造木の参照先がファイルに無いときは、表の数を答えない

相互参照表を作り直して読んだファイルで、catalog の `/StructTreeRoot`、またはそこから `/K` で辿る参照の参照先がファイルに無いときは、`isTagged: false` を返さず、`tables` と `totalTables` を `0`・空の配列ではなく `null` にする（SHALL）。`isTagged` は catalog の `/MarkInfo` から読めた値にする（SHALL）。`note` に、構造木を読み切れなかったことと、表の無い文書という意味ではないことを書く（SHALL）。ページの文字を読めないために表を作れないときは、今までどおり `code: "INVALID_PDF"` を返す（SHALL）。

#### Scenario: 構造木の根より前で切れたタグ付き文書

- **WHEN** 表を 1 つ持つタグ付き PDF を、catalog より後・構造木の根より前で切り、`startxref` の無いファイルを渡す
- **THEN** 応答に `isTagged: false` が無い（成功の応答なら `isTagged` は `true`・`totalTables` は `null`、エラー応答なら `code` は `INVALID_PDF`）
