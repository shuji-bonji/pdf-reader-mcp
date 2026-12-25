---
spec_id: READER
kind: tool
introduced_by: resolve-named-destinations
---
# inspect-catalog Specification

## Purpose

`inspect_catalog` が、目録（ISO 32000-2 §7.7.2）の下にあるしおり・`/OpenAction`・`/AA` の行き先をどう報告するかを定めます。名前付きの行き先（§12.3.2.4）をページ番号に解決し、解決できないときは、名前が定義されていないのか、ページを指していないのか、引けなかったのかを分けて返します。しおりを目次として使い、章のページを `pages` に渡して範囲だけを読めるようにすることが目的です。この capability は、名前付きの行き先の要求だけで起こしました。ほかの振る舞いは、別の初版起こしで足します。

## Requirements

### Requirement: SPEC-READER-INSPECT-CATALOG-001 名前付きの行き先を 2 つの場所で引き、ページ番号に解決する

しおりの項目・`/OpenAction`・`/AA` の GoTo アクションと行き先のうち、名前付きの行き先（ISO 32000-2 §12.3.2.4）を、目録の `/Dests` 辞書と、名前辞書（§7.7.4）の `/Dests` の名前木（§7.9.6）で引き、値（行き先の配列か、`/D` を持つ辞書）の先頭のページを `page` に 1 始まりの番号で書く（SHALL）。名前は目録の `/Dests` から、文字列は名前木から先に引き、見つからなければもう一方も引く（SHALL）。名前・文字列とキーは、エスケープ（文字列）と `#xx`（名前）を展開したバイト列の単純な比較で突き合わせる（SHALL。Annex J.3.3・J.3.4）。`named` には名前を残し、`namedResolution` に `{ status: "resolved", via }` を書く。`via` は引けた場所（`catalog-dests` か `name-tree`）（SHALL）。

#### Scenario: 名前木の文字列の名前をページ番号に解決する

- **WHEN** しおりの `/Dest` が文字列 `(chap1)` で、名前木（中間節点と葉 2 枚）の `chap1` が 2 ページ目を指す PDF を `inspect_catalog` に渡す
- **THEN** その項目の `page` は 2、`named` は `chap1`、`namedResolution` は `{ status: "resolved", via: "name-tree" }`

#### Scenario: 目録の /Dests の名前を、/D を持つ辞書の値からページ番号に解決する

- **WHEN** しおりの `/Dest` が名前 `/Chap2` で、目録の `/Dests` の `Chap2` が 3 ページ目を指す `/D` を持つ辞書の PDF を渡す
- **THEN** その項目の `page` は 3、`namedResolution` は `{ status: "resolved", via: "catalog-dests" }`

#### Scenario: エスケープを展開したバイト列で名前木のキーと比べる

- **WHEN** しおりの `/Dest` が 8 進のエスケープを含む文字列 `(\103hap5)` で、名前木のキーが 16 進文字列 `<4368617035>` の PDF を渡す
- **THEN** その項目の `page` は 5

#### Scenario: GoTo アクションと /OpenAction の名前付きの行き先も解決する

- **WHEN** `/OpenAction` が `/D (chap1)` の GoTo アクションの PDF を渡す
- **THEN** `openAction.page` は 2、`openAction.namedResolution` は `{ status: "resolved", via: "name-tree" }`

### Requirement: SPEC-READER-INSPECT-CATALOG-002 解決できない名前付きの行き先は、定義されていない・ページを指さない・引けなかったを分けて返す

名前付きの行き先を解決できないときは、`page` を `null` にし、`namedResolution` に `status` と `reason` を書く（SHALL）。`status` は、2 つの場所を読めてどちらにも名前が無いとき（どちらの場所も無い文書を含む）は `not_found`、名前は定義されているが値がこの文書のページ木のページを指していないときは `not_a_page`、引けなかったとき（`/Dests` の参照が解決できない・名前木の節点が読めない・ページ木が読めない）は `unreadable` にする（SHALL）。読めなかった場所があるのに `not_found` と書かない（SHALL）。Markdown の応答は、解決したページと名前、解決できなかった理由を書く（SHALL）。

#### Scenario: 定義されていない名前は not_found と理由を返す

- **WHEN** しおりの GoTo アクションの `/D` が、どちらの場所にも無い文字列 `(missing)` の PDF を渡す
- **THEN** その項目の `page` は `null`、`named` は `missing`、`namedResolution.status` は `not_found`

#### Scenario: 行き先がこの文書のページを指さない名前は not_a_page と理由を返す

- **WHEN** 名前木の値の先頭がページでないオブジェクトを指す名前を、しおりが使う PDF を渡す
- **THEN** その項目の `page` は `null`、`namedResolution.status` は `not_a_page`

#### Scenario: /Dests がどこにも無い文書では not_found と、定義が無いことを返す

- **WHEN** 目録の `/Dests` も名前木も無く、しおりが名前付きの行き先を使う PDF を渡す
- **THEN** その項目の `namedResolution.status` は `not_found` で、`reason` は文書が名前付きの行き先を定義していないことを書く

#### Scenario: 名前木が読めないときは not_found ではなく unreadable を返す

- **WHEN** 名前辞書の `/Dests` が存在しないオブジェクトを指す PDF を渡す
- **THEN** その項目の `page` は `null`、`namedResolution.status` は `unreadable`

#### Scenario: Markdown は解決したページと、解決できなかった理由を書く

- **WHEN** 上の PDF を Markdown で `inspect_catalog` に渡す
- **THEN** 解決した項目は `→ p.2 (named "chap1")` の形で、解決できなかった項目は `— not found:` に続けて理由を書く

### Requirement: SPEC-READER-INSPECT-CATALOG-003 しおりを途中の項目から返す

`inspect_catalog` は引数 `outlineStart`（整数、1 以上 10,000 以下、既定 1）を受け取り、しおりを `/First`・`/Next` の深さ優先（文書順）で数えた `outlineStart` 番目（1 始まり）から、`maxOutlineItems` 件までを `outlines.items` に返す（SHALL）。応答の `outlines.start` に `items[0]` の番号（1 始まり）を書く（SHALL）。`outlineStart` を渡さないときも `start` を書く（SHALL）。

`outlines.count` と `outlines.maxDepth` は、`outlineStart` にかかわらず木全体で数える（SHALL）。`outlines.truncated` は、返した最後の項目より後ろに項目が残っているときに `true` にする（SHALL）。`outlineStart` がしおりの数より大きいときは、`items` を空にし、`truncated` を `false` にする（SHALL）。エラーにはしない。

Markdown の応答で後ろに項目が残っているときは、残りの数と、続きを取るために渡す `outlineStart` の値を書く（SHALL）。

#### Scenario: outline_start の番目から返し、count と深さは木全体で数える

- **WHEN** しおり 3 項目の PDF を `outlineStart: 2`・`maxOutlineItems: 1` で渡す
- **THEN** `outlines.items` は文書順で 2 番目の項目 1 つで、`outlines.start` は 2、`outlines.count` は 3、`outlines.truncated` は `true`

#### Scenario: outline_start を渡さないときは 1 番目から返し、start に 1 を書く

- **WHEN** しおり 3 項目の PDF を `outlineStart` 無しで渡す
- **THEN** `outlines.start` は 1、`outlines.items` は 3 項目、`outlines.truncated` は `false`

#### Scenario: しおりの数より大きい outline_start は、空の items を返す

- **WHEN** しおり 3 項目の PDF を `outlineStart: 4` で渡す
- **THEN** 応答はエラーでなく、`outlines.items` は空、`outlines.start` は 4、`outlines.count` は 3、`outlines.truncated` は `false`

#### Scenario: Markdown は続きを取る outline_start を書く

- **WHEN** しおり 3 項目の PDF を `maxOutlineItems: 1`・Markdown で渡す
- **THEN** 応答は残りの数 2 と `outlineStart: 2` を書く

### Requirement: SPEC-READER-INSPECT-CATALOG-004 応答の上限でしおりを切ったときも outlines.truncated を true にする

応答の上限でしおりの項目（`outlines.items`）を切ったときは、`maxOutlineItems` で切ったときと同じく `outlines.truncated` を `true` にし、続きを読むために次に渡す `outlineStart` を `outlines` に書く（SHALL）。トップの `truncation.truncated` と `outlines.truncated` が食い違う応答を返さない（SHALL）。

#### Scenario: 文字数で切れたしおり

- **WHEN** しおりの項目が多く、`maxOutlineItems: 500` でも応答の上限を超える文書に `inspect_catalog` を呼ぶ
- **THEN** `truncation.truncated` と `outlines.truncated` がどちらも `true` で、`outlines` に次の `outlineStart` がある

### Requirement: SPEC-READER-INSPECT-CATALOG-005 参照先がファイルに無い項目は、読めなかったと書く

相互参照表を作り直して読んだファイルで、項目を読むときに辿る参照の参照先がファイルに無いときは、その項目を `{ status: "unreadable", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。この `reason` は、参照先のオブジェクトがファイルに無いことを書き、値が null と書かれているとは書かない（SHALL）。数を返す項目（`names.dests`・`names.javaScript`・`associatedFiles`・`embeddedFiles.count`）は、数えるための参照先が無いときに `0` を返さず、`null` にするか、項目を `unreadable` にする（SHALL）。参照先がファイルにある項目は、今までどおり返す（SHALL）。

#### Scenario: しおりの根より前で切れた文書

- **WHEN** しおりのある PDF を、catalog より後・`/Outlines` の参照先より前で切り、`startxref` の無いファイルを渡す
- **THEN** `outlines.status` は `unreadable`、`outlines.missingObjects` は `/Outlines` の参照先の番号を含み、`outlines.reason` は `is null` を含まない

#### Scenario: 名前の木の参照先が無い文書

- **WHEN** 名前付きの行き先のある PDF を、名前の木の参照先より前で切り、`startxref` の無いファイルを渡す
- **THEN** `names.dests` は `0` でない（`null`、または `names.status` が `unreadable`）

#### Scenario: 項目がすべてファイルにある切れた文書

- **WHEN** 同じ PDF を、catalog から辿るオブジェクトがすべて入る位置で切り、`startxref` の無いファイルを渡す
- **THEN** `outlines.count` は切る前のファイルと同じである
