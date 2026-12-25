## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-TAGS-005 構造木の参照先がファイルに無いときは、木と数を返さない

相互参照表を作り直して読んだファイルで、catalog の `/StructTreeRoot`、またはそこから `/K` で辿る参照の参照先がファイルに無いときは、`rootTag`・`maxDepth`・`totalElements`・`roleCounts` を `null` にし、`scope.structureTree` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。`isTagged` は catalog の `/MarkInfo` から読めた値のままにする（SHALL）。`note` に、構造要素が無い文書という意味ではないことを書く（SHALL）。参照先がすべてファイルにあるときは、今までどおり木を返し、`scope.structureTree.status` は `read` である（SHALL）。

#### Scenario: 構造木の根より前で切れたタグ付き文書

- **WHEN** タグ付き PDF を、catalog より後・構造木の根より前で切り、`startxref` の無いファイルを渡す
- **THEN** `isTagged` は `true`、`totalElements` と `rootTag` は `null`、`scope.structureTree.status` は `failed`、`scope.structureTree.code` は `INVALID_PDF`、`missingObjects` は 1 つ以上ある

#### Scenario: 構造木がすべてファイルにある切れた文書

- **WHEN** タグ付き PDF を、構造木のオブジェクトがすべて入る位置で切り、`startxref` の無いファイルを渡す
- **THEN** `scope.structureTree.status` は `read` で、`totalElements` は切る前のファイルと同じ
