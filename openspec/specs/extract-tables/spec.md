---
spec_id: READER
kind: tool
introduced_by: tags-unreadable-when-key-not-derived
---
# extract-tables Specification

## Purpose
`extract_tables` ツールが構造木の `Table` 要素（ISO 32000-2 §14.8.4.8.3）を行と列に組み立てて返す振る舞いを定めます。この初版には、構造木を読めなかったことを「タグが無い」と答えない規則だけを書きます。

## Requirements

### Requirement: SPEC-READER-EXTRACT-TABLES-001 鍵を導けない文書ではタグの有無も表の数も答えない

文書が暗号化されていて、空の利用者パスワードからファイルの暗号鍵を導けない（ISO 32000-2 §7.6.4.3.2）ときは、`isTagged` を `false` ではなく `null` にし、`tables` と `totalTables` を空や 0 ではなく `null` にする（SHALL）。`note` に、鍵を導けないので構造木を読めなかったこと、タグの無い文書という意味ではないことを書き、タグの無い文書向けの案内（段組みを考えた読み方へ切り替える）を書かない（SHALL）。

#### Scenario: 鍵を導けない文書では isTagged と tables が null

- **WHEN** タグ付きの文書を利用者パスワード付きで暗号化したファイルを渡す
- **THEN** `isTagged` は `null`、`tables` は `null`、`totalTables` は `null`、`note` は構造木を読めなかったことを書いている

#### Scenario: タグの無い暗号化されていない文書は今までどおり false

- **WHEN** タグの無い暗号化されていない文書を渡す
- **THEN** `isTagged` は `false`、`tables` は空の配列

### Requirement: SPEC-READER-EXTRACT-TABLES-002 catalog を読めない文書ではタグの有無を答えない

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

### Requirement: SPEC-READER-EXTRACT-TABLES-003 pages を渡されたときは、返す表の文字が載っているページだけを読む

`pages` を渡されたときは、構造木（ISO 32000-2 §14.7）を歩いて返す表（範囲に触れる `Table` 要素）を先に決め、その表の子孫が持つ内容項目のページの和だけから文字を読む（SHALL）。範囲に触れる表は丸ごと返すので、読むページが範囲より広いことがある。返す結果は、全ページを読んで `pages` で絞った結果と、表の数・順・中身のすべてで同じにする（SHALL）。ページ木を歩き切れない文書と、ページの数が文字の抽出の側と食い違う文書では、全ページを読む（SHALL）。`pages` を渡されないときは、これまでどおり全ページを読む（SHALL）。

#### Scenario: pages を渡した結果は、全ページを読んで pages で絞った結果と同じ

- **WHEN** 表を持つタグ付きの検体（1 ページに収まる表・ページをまたぐ表）の各ページを `pages` に渡す
- **THEN** 結果は、全ページの文字を読んでから同じ `pages` で絞った結果と、すべての項目で同じ

#### Scenario: ページをまたぐ表は、範囲の外のページの文字も読む

- **WHEN** 1〜2 ページにまたがる表を持つ文書で、2 ページ目だけを `pages` に渡す
- **THEN** 読むページは 1 と 2 で、表のセルは 1 ページ目の行の文字も持つ

#### Scenario: 範囲に表が無いときは、どのページの文字も読まない

- **WHEN** 表が 2 ページ目だけにある文書で、1 ページ目だけを `pages` に渡す
- **THEN** 読むページは無く、`tables` は空の配列

#### Scenario: ページの数が食い違う文書では全ページを読む

- **WHEN** ページ木から数えたページの数と、文字の抽出の側のページの数が違う文書で `pages` を渡す
- **THEN** 全ページを読む

### Requirement: SPEC-READER-EXTRACT-TABLES-004 構造木の参照先がファイルに無いときは、表の数を答えない

相互参照表を作り直して読んだファイルで、catalog の `/StructTreeRoot`、またはそこから `/K` で辿る参照の参照先がファイルに無いときは、`isTagged: false` を返さず、`tables` と `totalTables` を `0`・空の配列ではなく `null` にする（SHALL）。`isTagged` は catalog の `/MarkInfo` から読めた値にする（SHALL）。`note` に、構造木を読み切れなかったことと、表の無い文書という意味ではないことを書く（SHALL）。ページの文字を読めないために表を作れないときは、今までどおり `code: "INVALID_PDF"` を返す（SHALL）。

#### Scenario: 構造木の根より前で切れたタグ付き文書

- **WHEN** 表を 1 つ持つタグ付き PDF を、catalog より後・構造木の根より前で切り、`startxref` の無いファイルを渡す
- **THEN** 応答に `isTagged: false` が無い（成功の応答なら `isTagged` は `true`・`totalTables` は `null`、エラー応答なら `code` は `INVALID_PDF`）
