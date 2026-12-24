---
spec_id: READER
kind: common
introduced_by: read-struct-tree
---
# struct-tree Specification

## Purpose
`inspect_tags`・`extract_structured_text`・`extract_tables` と、`/ActualText` を読む `read_text`・`search_text`・`summarize` が、構造木（ISO 32000-2 §14.7）をどう読み、読んだ結果をどう取り置くかを定めます。`pages` に渡したページの分だけ構造木を読むこと（親ツリーから上向きに読む）は、ここでは定めません。

## Requirements

### Requirement: SPEC-READER-STRUCT-TREE-001 構造木は normativepdf の readStructTree で読み、reader の読み方を当てる

構造木（ISO 32000-2 §14.7）を読むツール（`inspect_tags`・`extract_structured_text`・`extract_tables`、`/ActualText` を読む `read_text`・`search_text`・`summarize`）は、normativepdf の `readStructTree` が返した要素の並びから要素の木を作る（SHALL）。そのとき、`/Pg` を持たない要素の内容項目は、最も近い祖先の `/Pg` のページに当てる（SHALL）。`/S` が名前でない辞書と、その下の要素は読まない（SHALL）。根から数えて深さ 200 より下の要素は読まない（SHALL）。オブジェクト参照（OBJR）は文字を持たないので、内容項目として数えない（SHALL）。

#### Scenario: 祖先の Pg のページに当てる

- **WHEN** `/Pg` を持つ `Sect` の下に、`/Pg` を持たず `/K` に整数の MCID を持つ `P` がある文書を `extract_structured_text` に渡す
- **THEN** `P` の `pages` は `Sect` の `/Pg` のページで、`text` はそのページの文字

#### Scenario: S の無い辞書とその下は読まない

- **WHEN** 根の `/K` に、`/S` を持たない辞書と、その下の `P` がある文書を `inspect_tags` に渡す
- **THEN** その辞書も、その下の `P` も数えない

#### Scenario: 深さ 200 より下は読まない

- **WHEN** 要素が 300 段入れ子になった文書を `inspect_tags` に渡す
- **THEN** 応答は返り、数える要素は深さ 200 までの分

### Requirement: SPEC-READER-STRUCT-TREE-002 同じ参照の構造要素が 2 か所に現れるときは、最初の 1 か所だけを読む

同じ間接参照の構造要素が、構造木の中で 2 度現れる（2 つの親が `/K` に持つ、または `/K` が祖先に戻る）ときは、文書の順で最初に現れた場所でだけ読み、2 度目からは読まない（SHALL）。`/K` が祖先に戻る文書でも、読み取りは終わる（SHALL）。

#### Scenario: 2 つの親が同じ要素を持つ

- **WHEN** 2 つの `Sect` が同じ参照の `P` を `/K` に持つ文書を `extract_structured_text` に渡す
- **THEN** `P` は 1 つ目の `Sect` の下に 1 度だけ現れる

#### Scenario: K が祖先に戻る

- **WHEN** `P` の `/K` が自分の親の `Sect` を指す文書を `inspect_tags` に渡す
- **THEN** 応答は返り、`Sect` と `P` を 1 度ずつ数える

### Requirement: SPEC-READER-STRUCT-TREE-003 同じファイルの構造木は、ファイルが変わらないあいだ 1 度だけ読む

同じプロセスの中で、実際のパス・大きさ・更新時刻がどれも同じファイルに、構造木を読むツールを続けて呼ぶときは、構造木を 2 度目から読み直さず、取り置いた要素の木を使う（SHALL）。大きさか更新時刻が変わったファイルは読み直す（SHALL）。取り置いた木から作る応答は、取り置かずに読んだ応答と同じにし、呼ぶ順と回数で変えない（SHALL）。

#### Scenario: 2 度目は構造木を読み直さない

- **WHEN** 同じタグ付きの文書に `inspect_tags`・`extract_structured_text`・`extract_tables` を続けて呼ぶ
- **THEN** 構造木を読むのは 1 度だけ

#### Scenario: 呼ぶ順と回数で応答が変わらない

- **WHEN** タグ付きの検体に、構造木を読むツールを順を変えて 3 回ずつ呼ぶ
- **THEN** どの応答も、取り置きを止めて 1 度だけ呼んだ応答と同じ

#### Scenario: 書き換えられたファイルは読み直す

- **WHEN** 文書を読んだ後、同じパスのファイルを見出しの違う文書に書き換えて、もう一度読む
- **THEN** 2 度目の応答は書き換えた後の文書のもの

### Requirement: SPEC-READER-STRUCT-TREE-004 取り置きには上限があり、環境変数で止められる

取り置く構造木は、最後に使った 2 ファイルまで、要素の合計 500,000 個までとする（SHALL）。上限を超えるときは、最後に使ったのが古い方から捨てる（SHALL）。1 ファイルで要素が 500,000 個を超える文書は取り置かない（SHALL）。環境変数 `PDF_READER_STRUCT_CACHE` が `off` のときは取り置かず、呼び出しのたびに読む（SHALL）。

#### Scenario: 3 つ目のファイルを読むと、いちばん古いファイルの分を捨てる

- **WHEN** タグ付きの文書 A・B・C を順に読んでから、A をもう一度読む
- **THEN** A の構造木は読み直す

#### Scenario: 環境変数で止める

- **WHEN** `PDF_READER_STRUCT_CACHE=off` で、同じ文書に `inspect_tags` を 2 度呼ぶ
- **THEN** 構造木を 2 度読む
