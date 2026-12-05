## MODIFIED Requirements

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-005 pages を渡されたときは、返す要素の文字が載っているページだけを読む

`pages` を渡されたときは、構造木（ISO 32000-2 §14.7）を歩いて返す要素（範囲に触れる要素。`roles` を渡されたときはその役割の要素）を先に決め、そのうち文字を持つ要素（`Document`・`Part`・`Art`・`Sect`・`Div`・`L`・`TR` 以外）の `pages` の和のページだけから文字を読む（SHALL）。`include_bbox` のときは、これに、返す要素の `pages` のうち範囲の中のページを足す（SHALL）。矩形は範囲のページの分だけを測るので（006）、入れ物の要素の範囲の外のページは読まない（SHALL）。範囲に触れる要素は丸ごと返すので、読むページが範囲より広いことがある。返す結果は、全ページを読んで `pages` で絞った結果と、要素の数・順・中身のすべてで同じにする（SHALL）。ただし `include_bbox` のときの `boxes`・`boxesOmittedPages`・宣言された `/BBox` についての `boxNote` は 006 に従う。ページ木を歩き切れない文書と、ページの数が文字の抽出の側と食い違う文書では、全ページを読む（SHALL）。

#### Scenario: pages を渡した結果は、全ページを読んで pages で絞った結果と同じ

- **WHEN** タグ付きの検体（ページをまたぐ段落・表・入れ子のリスト・矩形の検体）の各ページを、`include_bbox` の有無・`roles` の有無の組み合わせで `pages` に渡す
- **THEN** 結果の `elements` は、`pages` を渡さずに読んだ `elements` を、範囲に触れる要素（`pages` が空の要素を含む）に絞ったものと同じ。`include_bbox` のときは、矩形を範囲のページの分に絞り、範囲の外のページを `boxesOmittedPages` に書いたものと同じ

#### Scenario: ページをまたぐ要素は、範囲の外のページの文字も読む

- **WHEN** 1〜2 ページにまたがる段落を持つ文書で、2 ページ目だけを `pages` に渡す
- **THEN** 読むページは 1 と 2

#### Scenario: 文字を持たない入れ物の要素のページは読まない

- **WHEN** 1 ページ目と `roles: ["H1"]` を渡す
- **THEN** 読むページは H1 のある 1 ページだけで、`Document` などの入れ物のページを足さない

#### Scenario: include_bbox のときも、入れ物の範囲の外のページは読まない

- **WHEN** タグ付きの検体の各ページを、`include_bbox: true` で `pages` に渡す
- **THEN** 読むページは、`include_bbox` 無しで読むページに範囲のページを足したもので、入れ物の範囲の外のページを足さない

## ADDED Requirements

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-006 pages と include_bbox を渡されたときは、範囲のページの矩形だけを返す

`pages` と `include_bbox` を渡されたときは、要素の `boxes` に範囲のページの矩形だけを返す（SHALL）。範囲のページの矩形は、そのページにある内容だけから測る（SHALL）。全ページを読んだときの同じページの矩形と同じ値になる。要素の `pages` に範囲の外のページがあるときは、そのページを `boxesOmittedPages` に `pages` の引数の形（`"1-3,7"`）で書く（SHALL）。宣言された `/BBox`（`layout-attribute-bbox`）は要素の最初のページの矩形なので、そのページが範囲の外のときは返さず、宣言についての `boxNote` も書かない（SHALL）。範囲のページで文字を測れず範囲の外のページがある要素には、測れなかったという `boxNote` を書かない（SHALL）。`pages` を渡さないときは `boxesOmittedPages` を書かない（SHALL）。

#### Scenario: 範囲の外のページの矩形は返さず、そのページを boxesOmittedPages に書く

- **WHEN** 2 ページにまたがる要素を持つタグ付きの検体を、1 ページ目と `include_bbox: true` で渡す
- **THEN** その要素の `boxes` は 1 ページ目の矩形だけで、全ページを読んだときの 1 ページ目の矩形と同じ。`boxesOmittedPages` は `"2"`

#### Scenario: pages を渡さないときは boxesOmittedPages を書かない

- **WHEN** 同じ検体を `pages` 無しと `include_bbox: true` で渡す
- **THEN** どの要素にも `boxesOmittedPages` が無い
