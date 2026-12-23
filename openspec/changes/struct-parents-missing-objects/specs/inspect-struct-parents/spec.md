## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-007 辿る先がファイルに無いときは数を null にする

相互参照表を作り直して読んだファイルで、数えるときに辿る参照（親ツリーの `/Kids`、ページの木の `/Kids`、ページの `/Annots` とその要素、ページのリソースの `/XObject` の値）の参照先がファイルに無いときは、`parentTree` の数の項目、`holders` の数の項目、`keysHeldByMoreThanOneObject` を `0` ではなく `null` にし、`examples` を `[]` にする（SHALL）。`scope.structParents` に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）を書き、`note` に、親ツリーへのつながりが無い文書という意味ではないことを書く（SHALL）。

#### Scenario: ページの Annots が指す注釈の前で切れたファイル

- **WHEN** `/Annots [15 0 R]` を持つページと `/StructParent 1` を持つ注釈（15 番）があるタグ付き PDF を、15 番より前で切り、`startxref` の無いファイルを渡す
- **THEN** `holders.annotations.withStructParent` は `null`、`parentTree.entries` は `null`、`scope.structParents.status` は `failed`、`scope.structParents.missingObjects` は `[15]`

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-008 欠けた参照先が無ければ読めたと返す

欠けた参照先が無いときは `scope.structParents` を `{ status: "read" }` にする（SHALL）。構造木を読めなかったとき（SPEC-READER-INSPECT-STRUCT-PARENTS-005）は `{ status: "failed", code, reason }`（`code` は `ENCRYPTED_PDF` か `INVALID_PDF`）、構造木の根が無いときは `{ status: "read" }` にする（SHALL）。

#### Scenario: 相互参照表の読めるタグ付き PDF

- **WHEN** 相互参照表の読めるタグ付き PDF を渡す
- **THEN** `scope.structParents.status` は `read`

#### Scenario: 欠けた参照先の無い、切れたファイル

- **WHEN** 上の検体を、15 番の注釈より後ろで切り、`startxref` の無いファイルを渡す
- **THEN** `scope.structParents.status` は `read`、`holders.annotations.withStructParent` は 1

#### Scenario: 鍵を導けない文書

- **WHEN** タグ付きの文書を利用者パスワード付きで暗号化したファイルを渡す
- **THEN** `scope.structParents.status` は `failed`、`scope.structParents.code` は `ENCRYPTED_PDF`
