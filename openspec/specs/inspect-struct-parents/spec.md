---
spec_id: READER
kind: tool
introduced_by: inspect-struct-parents
---
# inspect-struct-parents Specification

## Purpose
`inspect_struct_parents` ツールが、構造の親ツリー（ISO 32000-2 §14.7.5.4）の形と、`StructParents`・`StructParent` を持つオブジェクトの数を数えて返す振る舞いを定めます。返すのは数と記録だけで、条文に照らした合否は pdf-verify-mcp が返します。

## Requirements

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-001 親ツリーの形を返す

`inspect_struct_parents` は、構造木の根の `/ParentTree`（ISO 32000-2 §14.7.5.4、§7.9.7）を読み、節の数・葉の数・深さ・項目の数・最小と最大の鍵・`/ParentTreeNextKey` を `parentTree` に返す（SHALL）。§7.9.7 と §14.7.5.4 に合わない箇所は `parentTree.anomalies` に記録として返し、補わない（SHALL）。

#### Scenario: Kids を持つ親ツリーの形を返す

- **WHEN** 親ツリーが `/Kids` に 2 つの葉を持ち、葉に合わせて 5 項目（鍵 0〜4）があり、`/ParentTreeNextKey` が 5 の文書を渡す
- **THEN** `parentTree.present` は `true`、`nodes` は 3、`leaves` は 2、`entries` は 5、`leastKey` は 0、`greatestKey` は 4、`nextKey` は 5

#### Scenario: 根に Nums が 1 項目だけの親ツリー

- **WHEN** 親ツリーの根が `/Nums [7 …]` の 1 項目だけの文書を渡す
- **THEN** `entries` は 1、`leastKey` と `greatestKey` は 7

#### Scenario: ParentTreeNextKey が無い

- **WHEN** 構造木の根に `/ParentTreeNextKey` が無い文書を渡す
- **THEN** `nextKey` は `null`

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-002 StructParents・StructParent を持つオブジェクトを種類ごとに数える

`inspect_struct_parents` は、ページ、ページの `/Annots` の注釈、ページのリソースから届く XObject（フォーム XObject の中のリソースも辿る）について、`StructParents` または `StructParent` を持つ数と、そのうち鍵が親ツリーに無い数を `holders` に返す（SHALL）。`StructParent` と `StructParents` の両方を持つオブジェクトの数を `holders.withBothEntries` に返す（SHALL）。鍵が親ツリーに無いオブジェクトは、先頭から決まった件数だけを `examples` に返す（SHALL）。

#### Scenario: 鍵がすべて親ツリーにある

- **WHEN** `StructParents` を持つページが 2 つ、`StructParent` を持つ注釈が 1 つあり、3 つの鍵がすべて親ツリーにある文書を渡す
- **THEN** `holders.pages.withStructParents` は 2、`holders.annotations.withStructParent` は 1、`keyNotInParentTree` はどちらも 0、`examples` は空

#### Scenario: 親ツリーの項目が消えている

- **WHEN** 同じ文書の親ツリーを、どの鍵とも違う 1 項目だけに置き換えたものを渡す
- **THEN** `holders.pages.keyNotInParentTree` は 2、`holders.annotations.keyNotInParentTree` は 1 で、`examples` に 3 件がある

#### Scenario: StructParents を持つフォーム XObject を数える

- **WHEN** ページのリソースの XObject に、`StructParents` を持つフォーム XObject がある文書を渡す
- **THEN** `holders.xobjects.withStructParents` は 1

#### Scenario: フォーム XObject の中のリソースの XObject も数える

- **WHEN** ページのフォーム XObject のリソースに、`StructParent` を持つ画像 XObject がある文書を渡す
- **THEN** `holders.xobjects.withStructParent` は 1

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-003 同じ鍵を持つオブジェクトを数える

`inspect_struct_parents` は、数えたオブジェクトのうち、2 つ以上のオブジェクトが持っている鍵の数を `keysHeldByMoreThanOneObject` に返す（SHALL）。

#### Scenario: 2 つの注釈が同じ鍵を持つ

- **WHEN** 2 つの注釈の `StructParent` がどちらも 3 の文書を渡す
- **THEN** `keysHeldByMoreThanOneObject` は 1

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-004 判定を返さない

`inspect_struct_parents` の応答は、数と記録だけを返し、条文に照らした合否を書かない（SHALL）。鍵が親ツリーに無い数が 0 でないとき、`note` に、これは観測であること、判定は pdf-verify-mcp が行うことを書く（SHALL）。

#### Scenario: 項目が消えていても合否の語を書かない

- **WHEN** 親ツリーの項目が消えている文書を、JSON と markdown で求める
- **THEN** どちらの本文にも `invalid`・`broken`・`non-compliant`・`violation` の語が無く、`note` に `pdf-verify-mcp` がある

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-005 読めなかったことと、無いことを分けて返す

構造木を読めなかったとき（空の利用者パスワードから鍵を導けない、catalog を読めない）は、`structTreeRoot` を `null` にし、`parentTree` と `holders` の数を 0 ではなく `null` にして、`note` に読めなかった理由を書く（SHALL）。構造木の根が無い文書では `structTreeRoot` を `false` にする（SHALL）。構造木の根があり `/ParentTree` が無い文書では、`parentTree.present` を `false` にし、`holders` は数える（SHALL）。

#### Scenario: 鍵を導けない文書

- **WHEN** タグ付きの文書を利用者パスワード付きで暗号化したファイルを渡す
- **THEN** `structTreeRoot` は `null`、`parentTree.entries` は `null`、`holders.pages.withStructParents` は `null`

#### Scenario: タグの無い文書

- **WHEN** 構造木の根の無い文書を渡す
- **THEN** `structTreeRoot` は `false`

#### Scenario: 根に ParentTree が無い

- **WHEN** 構造木の根に `/ParentTree` が無く、`StructParents` を持つページが 1 つある文書を渡す
- **THEN** `parentTree.present` は `false`、`holders.pages.withStructParents` は 1、`holders.pages.keyNotInParentTree` は 1

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-006 辿った範囲を返す

`inspect_struct_parents` は、数えるときに辿った範囲（ページ、`/Annots` の注釈、ページのリソースの XObject）と、辿っていない範囲を `scope` に返す（SHALL）。どのページからも届かないオブジェクトは数えない（SHALL）。

#### Scenario: どのページの Annots にも無い注釈は数えない

- **WHEN** `StructParent` を持つ注釈辞書が 2 つあり、そのうち 1 つだけがページの `/Annots` に載っている文書を渡す
- **THEN** `holders.annotations.withStructParent` は 1 で、`scope.notWalked` に、ページから届かないオブジェクトを数えていないことが書いてある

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

### Requirement: SPEC-READER-INSPECT-STRUCT-PARENTS-009 構造木の根がファイルに無いときは、無いと答えない

相互参照表を作り直して読んだファイルで、カタログが `/StructTreeRoot` を参照で持ち、その参照先がファイルに無いときは、`structTreeRoot` を `false` ではなく `null` にし、`parentTree` の数の項目、`holders` の数の項目、`keysHeldByMoreThanOneObject` を `null` にする（SHALL）。`scope.structParents` に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` はその参照先のオブジェクト番号を含む）を書く（SHALL）。`note` に、カタログに `/StructTreeRoot` が無いとは書かず、構造木の根を読めなかったこと、親ツリーの無い文書という意味ではないことを書く（SHALL）。カタログに `/StructTreeRoot` のキーが無いファイルでは、今までどおり `structTreeRoot: false`・`scope.structParents: { status: "read" }` を返す（SHALL）。

#### Scenario: 構造木の根より前で切れたタグ付き PDF

- **WHEN** カタログが `/StructTreeRoot 12 0 R` を持つタグ付き PDF を、カタログより後ろ、12 番より前で切り、`startxref` の無いファイルを渡す
- **THEN** `structTreeRoot` は `null`、`scope.structParents.status` は `failed`、`scope.structParents.missingObjects` に `12` があり、`note` は `no /StructTreeRoot` を含まない

#### Scenario: StructTreeRoot のキーが無い、切れたファイル

- **WHEN** カタログに `/StructTreeRoot` の無い PDF を、カタログより後ろで切り、`startxref` の無いファイルを渡す
- **THEN** `structTreeRoot` は `false`、`scope.structParents.status` は `read`
