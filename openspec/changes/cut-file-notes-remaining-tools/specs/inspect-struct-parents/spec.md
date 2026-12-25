## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-009 構造木の根がファイルに無いときは、無いと答えない

相互参照表を作り直して読んだファイルで、カタログが `/StructTreeRoot` を参照で持ち、その参照先がファイルに無いときは、`structTreeRoot` を `false` ではなく `null` にし、`parentTree` の数の項目、`holders` の数の項目、`keysHeldByMoreThanOneObject` を `null` にする（SHALL）。`scope.structParents` に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` はその参照先のオブジェクト番号を含む）を書く（SHALL）。`note` に、カタログに `/StructTreeRoot` が無いとは書かず、構造木の根を読めなかったこと、親ツリーの無い文書という意味ではないことを書く（SHALL）。カタログに `/StructTreeRoot` のキーが無いファイルでは、今までどおり `structTreeRoot: false`・`scope.structParents: { status: "read" }` を返す（SHALL）。

#### Scenario: 構造木の根より前で切れたタグ付き PDF

- **WHEN** カタログが `/StructTreeRoot 12 0 R` を持つタグ付き PDF を、カタログより後ろ、12 番より前で切り、`startxref` の無いファイルを渡す
- **THEN** `structTreeRoot` は `null`、`scope.structParents.status` は `failed`、`scope.structParents.missingObjects` に `12` があり、`note` は `no /StructTreeRoot` を含まない

#### Scenario: StructTreeRoot のキーが無い、切れたファイル

- **WHEN** カタログに `/StructTreeRoot` の無い PDF を、カタログより後ろで切り、`startxref` の無いファイルを渡す
- **THEN** `structTreeRoot` は `false`、`scope.structParents.status` は `read`
