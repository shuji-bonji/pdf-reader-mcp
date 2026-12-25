---
spec_id: READER
kind: tool
introduced_by: tags-unreadable-when-key-not-derived
---
# inspect-tags Specification

## Purpose
`inspect_tags` ツールが文書の構造木（ISO 32000-2 §14.7）を読み、役割の分布と深さを報告する振る舞いを定めます。この初版には、構造木を読めなかったことを「タグが無い」と答えない規則だけを書きます。

## Requirements

### Requirement: SPEC-READER-INSPECT-TAGS-001 鍵を導けない文書ではタグの有無を答えない

文書が暗号化されていて、空の利用者パスワードからファイルの暗号鍵を導けない（ISO 32000-2 §7.6.4.3.2）ときは、`isTagged` を `false` ではなく `null` にし、`maxDepth`・`totalElements`・`roleCounts` を 0 や空ではなく `null` にする（SHALL）。`note` に、鍵を導けないので構造木を読めなかったこと、タグの無い文書という意味ではないことを書く（SHALL）。markdown では「Tagged: No」と書かない（SHALL）。

#### Scenario: 鍵を導けない文書では isTagged が null

- **WHEN** タグ付きの文書を利用者パスワード付きで暗号化したファイルを渡す
- **THEN** `isTagged` は `null`、`totalElements` は `null`、`note` は構造木を読めなかったことを書いている

#### Scenario: markdown でもタグが無いとは書かない

- **WHEN** 同じファイルを markdown で求める
- **THEN** 本文に「not tagged」も「Tagged**: No」も無く、読めなかったことを書いている

#### Scenario: タグの無い暗号化されていない文書は今までどおり false

- **WHEN** タグの無い暗号化されていない文書を渡す
- **THEN** `isTagged` は `false`

### Requirement: SPEC-READER-INSPECT-TAGS-002 catalog を読めない文書ではタグの有無を答えない

trailer の `/Root` が指す catalog（ISO 32000-2 §7.7.2）を読めない（取り出すと例外になる、または辞書でない）ときは、`isTagged` を `false` ではなく `null` にし、数える項目を 0 や空ではなく `null` にする（SHALL）。`note` に、catalog を読めなかったこと、タグの無い文書という意味ではないことを書く（SHALL）。読めた catalog に `/MarkInfo` が無いときは、今までどおり `isTagged: false` を返す（SHALL）。

#### Scenario: Root が指すオブジェクトが無い

- **WHEN** `/Root` が存在しないオブジェクトを指す文書を渡す
- **THEN** `isTagged` は `null` で、`note` に `catalog` がある

#### Scenario: Root が辞書でないものを指す

- **WHEN** `/Root` が整数のオブジェクトを指す文書を渡す
- **THEN** `isTagged` は `null`

#### Scenario: 読めた catalog に MarkInfo が無い

- **WHEN** `/MarkInfo` の無い catalog を持つ文書を渡す
- **THEN** `isTagged` は `false`

### Requirement: SPEC-READER-INSPECT-TAGS-003 親ツリーを読むツールへの行き先を返す

`inspect_tags` は、構造木の根がある文書の応答に `next`（文字列の配列）を入れ、その中に `inspect_struct_parents` の名前で始まる 1 行を入れる（SHALL）。構造木の根が無い文書と、構造木を読めなかった文書では、その行を入れない（SHALL）。markdown の本文にも同じ行を書く（SHALL）。

#### Scenario: タグ付きの文書では next に行き先がある

- **WHEN** タグ付きの文書を `inspect_tags` に JSON で渡す
- **THEN** `next` に `inspect_struct_parents` で始まる文字列が 1 つある

#### Scenario: タグの無い文書では行き先が無い

- **WHEN** タグの無い文書を `inspect_tags` に渡す
- **THEN** `next` に `inspect_struct_parents` を含む文字列が無い

#### Scenario: markdown でも行き先を書く

- **WHEN** タグ付きの文書を `inspect_tags` に markdown で渡す
- **THEN** 本文に `inspect_struct_parents` がある

### Requirement: SPEC-READER-INSPECT-TAGS-004 構造木を読めたかを scope で返す

`inspect_tags` は応答に `scope` を置き、`scope.structureTree` に構造木の読み取りの結末（`{ status: "read" }`、または `{ status: "failed", code, reason }`）を書く（SHALL）。鍵を導けない文書・catalog を読めない文書（SPEC-READER-INSPECT-TAGS-001・002）では `failed` と理由を書く（SHALL）。

#### Scenario: タグ付きの文書

- **WHEN** タグ付きの文書に `inspect_tags` を呼ぶ
- **THEN** `scope.structureTree.status` は `read`

#### Scenario: 鍵を導けない文書

- **WHEN** 利用者パスワード付きの暗号化文書に、パスワードなしで `inspect_tags` を呼ぶ
- **THEN** `scope.structureTree.status` は `failed`

### Requirement: SPEC-READER-INSPECT-TAGS-005 構造木の参照先がファイルに無いときは、木と数を返さない

相互参照表を作り直して読んだファイルで、catalog の `/StructTreeRoot`、またはそこから `/K` で辿る参照の参照先がファイルに無いときは、`rootTag`・`maxDepth`・`totalElements`・`roleCounts` を `null` にし、`scope.structureTree` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。`isTagged` は catalog の `/MarkInfo` から読めた値のままにする（SHALL）。`note` に、構造要素が無い文書という意味ではないことを書く（SHALL）。参照先がすべてファイルにあるときは、今までどおり木を返し、`scope.structureTree.status` は `read` である（SHALL）。

#### Scenario: 構造木の根より前で切れたタグ付き文書

- **WHEN** タグ付き PDF を、catalog より後・構造木の根より前で切り、`startxref` の無いファイルを渡す
- **THEN** `isTagged` は `true`、`totalElements` と `rootTag` は `null`、`scope.structureTree.status` は `failed`、`scope.structureTree.code` は `INVALID_PDF`、`missingObjects` は 1 つ以上ある

#### Scenario: 構造木がすべてファイルにある切れた文書

- **WHEN** タグ付き PDF を、構造木のオブジェクトがすべて入る位置で切り、`startxref` の無いファイルを渡す
- **THEN** `scope.structureTree.status` は `read` で、`totalElements` は切る前のファイルと同じ
