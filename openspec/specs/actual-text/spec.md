---
spec_id: READER
kind: common
introduced_by: actual-text-parent-tree
---
# actual-text Specification

## Purpose
`read_text` と `search_text` が、構造要素の `/ActualText`（ISO 32000-2 §14.9.4）をどう当て、その対応表をどう作るかを定めます。`pages` を渡したときは範囲のページの分だけ親ツリー（§14.7.5.4）から作り、全体を歩いた結果と違う恐れがあるときは全体を歩きます。どちらで作ったかは `scope.actualText` に書きます。`Span` の marked-content の `/ActualText` と、`extract_structured_text`・`extract_tables` は、ここでは定めません。

## Requirements

### Requirement: SPEC-READER-ACTUAL-TEXT-001 構造要素の /ActualText は、子孫の内容をまとめて置き換え、入れ子では最も外側を使う

`read_text` と `search_text` は、構造要素の `ActualText`（ISO 32000-2 §14.9.4）を、その要素の子孫の marked-content の内容の文字の置き換えとして使う（SHALL）。`ActualText` を持つ要素の子孫にも `ActualText` があるときは、最も外側の要素のものを使う（SHALL）。

#### Scenario: 外側の要素の ActualText が内側より優先される

- **WHEN** `ActualText` が `outer` の構造要素の子に、`ActualText` が `inner` の構造要素があり、その子の MCID 0 の内容が `abc` の文書を `read_text` に渡す
- **THEN** 返る文字に `outer` があり、`inner` と `abc` は無い

### Requirement: SPEC-READER-ACTUAL-TEXT-002 pages を渡したときは、範囲のページの分だけ親ツリーから対応表を作る

`pages` を渡した `read_text`・`search_text` は、003 の条件に当たらない限り、範囲の各ページの `StructParents` を鍵に親ツリー（構造木の根の `ParentTree`。§14.7.5.4）から MCID ごとの親の構造要素を引き、`P`（§14.7.2 Table 355）を辿って祖先の `ActualText` を見つけ、001 と同じ置き換えを当てる（SHALL）。範囲の外のページの構造要素は読まない（SHALL）。返す文字は、構造木を全体にわたって歩いたときと同じにする（SHALL）。

#### Scenario: 範囲のページだけを親ツリーから引いても、返す文字は全体を歩いたときと同じ

- **WHEN** 3 ページの文書で、各ページの MCID 0 の内容に `ActualText` を持つ構造要素があり、親ツリーが §14.7.5.4 のとおり全ページの項目を持つ文書を、`read_text` に `pages: "2"` で渡す
- **THEN** 返る文字は 2 ページ目の要素の `ActualText` で、`scope.actualText.method` は `parentTree`

### Requirement: SPEC-READER-ACTUAL-TEXT-003 親ツリーから作った表が全体を歩いた結果と違う恐れがあるときは、全体を歩く

次のどれかに当たるときは、親ツリーから作らず、構造木を全体にわたって歩いて対応表を作る（SHALL）。

1. 構造木の根に `ParentTree` が無い、または読めない
2. 範囲のページのうち、MCID を持つ marked-content があるのに `StructParents` が無いページがある
3. pdfjs が範囲のページで返した MCID のうち、親ツリーの配列に親の構造要素が無いものがある
4. 親の構造要素から `P` を辿って構造木の根に着かない（`P` が無い、同じ要素に戻る）
5. 範囲のページ数が 100 を超える
6. 範囲のページのリソースから届くフォーム XObject が、MCID を持つ marked-content を持つのに `StructParents` を持たない

#### Scenario: 親ツリーの配列に MCID の項目が無いページがあると、全体を歩く

- **WHEN** 2 ページ目の MCID 1 の内容に `ActualText` を持つ構造要素があるが、2 ページ目の親ツリーの配列が 1 要素（MCID 0 の分）しか持たない文書を、`read_text` に `pages: "2"` で渡す
- **THEN** 返る文字は全体を歩いたときと同じで、`scope.actualText.method` は `fullWalk`、`scope.actualText.reason` は `MCID_NOT_IN_PARENT_TREE`

#### Scenario: 範囲が 100 ページを超えると全体を歩く

- **WHEN** 101 ページ以上の構造化された文書を `read_text` に `pages: "1-101"` で渡す
- **THEN** `scope.actualText.method` は `fullWalk`、`scope.actualText.reason` は `RANGE_TOO_WIDE`

### Requirement: SPEC-READER-ACTUAL-TEXT-004 /ActualText の表をどう作ったかを scope.actualText に書く

`read_text`・`search_text` の応答の `scope` に `actualText` を返す（SHALL）。`method` は、親ツリーから作ったとき `parentTree`、全体を歩いたとき `fullWalk`、構造木の根が無い・暗号化で読めないなどで表を作らなかったとき `none` にする（SHALL）。`pages` を渡したのに `fullWalk` になったときは、`reason` に 003 のどの条件に当たったかを、`NO_PARENT_TREE`・`PAGE_WITHOUT_STRUCT_PARENTS`・`MCID_NOT_IN_PARENT_TREE`・`PARENT_CHAIN_BROKEN`・`RANGE_TOO_WIDE`・`XOBJECT_WITHOUT_STRUCT_PARENTS` のどれかで書く（SHALL）。Markdown の応答の「Scope of this reading」にも同じことを 1 行で書く（SHALL）。

#### Scenario: pages を渡さないときは fullWalk で reason が無い

- **WHEN** 構造化された文書を `read_text` に `pages` なしで渡す
- **THEN** `scope.actualText.method` は `fullWalk` で、`scope.actualText` に `reason` が無い

#### Scenario: 構造木の根が無い文書は none

- **WHEN** 構造木の根を持たない文書を `search_text` に渡す
- **THEN** `scope.actualText.method` は `none`
