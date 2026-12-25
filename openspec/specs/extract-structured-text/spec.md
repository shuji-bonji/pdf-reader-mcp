---
spec_id: READER
kind: tool
introduced_by: tags-unreadable-when-key-not-derived
---
# extract-structured-text Specification

## Purpose
`extract_structured_text` ツールが構造木を論理的な内容の順（ISO 32000-2 §14.8.2.5）にたどり、要素ごとの文字を返す振る舞いを定めます。この初版には、構造木を読めなかったことを読み取りの失敗として申告する規則だけを書きます。

## Requirements

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-001 鍵を導けない文書では構造木の読み取りを失敗として申告する

文書が暗号化されていて、空の利用者パスワードからファイルの暗号鍵を導けない（ISO 32000-2 §7.6.4.3.2）ときは、構造木の読み取りを失敗として扱い、`isTagged: false` と空の `elements` を返さない（SHALL）。文字の観測（§9.10.1）が成功していれば、成功応答の `scope.textExtraction` を `failed`（`code: "ENCRYPTED_PDF"`）にし、`isTagged` と `elements` を `null` にする（SHALL）。文字の観測も失敗していれば、`read_text` と同じく `isError: true` で `code: "ENCRYPTED_PDF"` を返す（SHALL）。

#### Scenario: 鍵を導けない文書では ENCRYPTED_PDF のエラーになる

- **WHEN** タグ付きの文書を利用者パスワード付きで暗号化したファイルを渡す
- **THEN** `isError` は `true`、`code` は `ENCRYPTED_PDF`

#### Scenario: 構造木だけが読めなかったときは isTagged が null

- **WHEN** 構造木の読み取りが鍵を導けずに失敗し、文字の観測は成功する
- **THEN** `scope.textExtraction.status` は `failed`、`code` は `ENCRYPTED_PDF`、`isTagged` と `elements` は `null`

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-002 catalog を読めない文書では構造木の読み取りを失敗として申告する

trailer の `/Root` が指す catalog（ISO 32000-2 §7.7.2）を読めないときは、構造木の読み取りを失敗（`code: "INVALID_PDF"`）として扱い、`isTagged: false` と空の `elements` を返さない（SHALL）。文字の観測が成功していれば成功の応答の `scope.textExtraction` を `failed` にし、`isTagged` と `elements` を `null` にする（SHALL）。

#### Scenario: Root が指すオブジェクトが無い

- **WHEN** `/Root` が存在しないオブジェクトを指す文書を渡す
- **THEN** 応答に `isTagged: false` が無い（成功の応答なら `isTagged` は `null` で `scope.textExtraction.status` は `failed`、エラー応答なら `code` は `INVALID_PDF`）

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-003 入れ子のリストは親の項目の text に混ぜず、要素として出す

`LI` の `text` は、`Lbl` 以外の子（`LBody`）の文字のうち、その下にある `L` の部分木を除いたものにする（SHALL）。`LI` の `Lbl` 以外の子の下にある `L`（`LBody` の子、または `LBody` の中の `Div` などの下）は、親の `LI` の直後に要素として出し、`depth` を `LI` の `depth + 1` にする（SHALL）。`LBody` は要素として出さず、`depth` にも数えない（SHALL）。親の `L` の直接の子にある `L` は、`L` の子として `depth + 1` で出す（SHALL）。どちらの形でも、入れ子の `LI` の記号は `label` に入り、親の `text` に入らない（SHALL）。入れ子の無いリストの出力は変えない（SHALL）。根拠は ISO 32000-1 §14.8.4.3.3 Table 336（LBody は入れ子のリストを子に持てる）と ISO 32000-2 §14.8.4.8.2（入れ子の `L` は親の `L` の直接の子、または親の `L` に属する `Div` の中に置く。NOTE: `LBody` の中にも置ける）。

#### Scenario: LBody の中の入れ子のリストを要素として出す

- **WHEN** `L > LI > (Lbl "•", LBody > ("Parent one", L > (LI "Nested one", LI "Nested two")))`、`LI "Parent two"` の構造木を持つ文書を渡す
- **THEN** 要素は `LI`（`depth` d、`text` は `Parent one`、`label` は `•`）・`L`（d+1）・`LI`（d+2、`Nested one`、`•`）・`LI`（d+2、`Nested two`、`•`）・`LI`（d、`Parent two`）の順に並ぶ

#### Scenario: 親の L の直接の子の入れ子のリストを要素として出す

- **WHEN** `L > (LI "Alpha", L > (LI "Alpha one", LI "Alpha two"), LI "Beta")` の構造木（ISO 32000-2 H.8.3 の形）を持つ文書を渡す
- **THEN** 要素は `LI`（`depth` d、`Alpha`）・`L`（d）・`LI`（d+1、`Alpha one`）・`LI`（d+1、`Alpha two`）・`LI`（d、`Beta`）の順に並び、どの `text` にも記号が入らない

#### Scenario: 入れ子の無いリストは変わらない

- **WHEN** 入れ子の無いリストを持つ既存のフィクスチャ（`structured.pdf`）を渡す
- **THEN** `L` と `LI` の要素は変更前と同じ（`LI` が 2 件、`text` は `First item`・`Second item`）

#### Scenario: Markdown でも入れ子の項目を親より深く字下げする

- **WHEN** LBody の中の入れ子のリストを持つ文書を `responseFormat: "markdown"` で読む
- **THEN** `Nested one` の行は `Parent one` の行より深く字下げされ、`Parent one` の行に `Nested` が入らない

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-004 項目の pages と boxes は、入れ子のリストを含まない

`LI` の `pages` と、`includeBbox: true` のときの `boxes`（`basis: "text-extent"`）は、その `LI` の下にある `L` の部分木を除いた内容（`Lbl` と、`LBody` のうち入れ子の `L` の外の部分）から求める（SHALL）。入れ子の項目の範囲は、入れ子の `L` 自身の `pages`・`boxes` で返す（SHALL）。`LI` 以外の要素の `pages`・`boxes` は、子孫すべての内容から求めるまま変えない（SHALL）。根拠は ISO 32000-2 §14.8.4.8.2 NOTE（`LBody` の中のリストは階層の一部と見なさない）。003 で `text` から除いた範囲と同じ範囲を除くので、`text`・`pages`・`boxes` は同じものを指し、入れ子の `L` を親の `L` の直接の子に置く形（§14.8.4.8.2、例 H.8.3）と同じ範囲になる。

#### Scenario: LBody の中の入れ子のリストを持つ項目の boxes は、入れ子の項目を覆わない

- **WHEN** `L > LI > (Lbl "•", LBody > ("Parent one", L > (LI "Nested one", LI "Nested two")))` の構造木を持つ文書を `includeBbox: true` で読む
- **THEN** `Parent one` の `LI` の箱は、直後の入れ子の `L` の箱より上にあって重ならず、記号の位置（x = 60）を含む

#### Scenario: 入れ子のリストの置き場所が違っても、項目の範囲の高さは同じ

- **WHEN** 上の文書と同じ文書の、`L > (LI "Alpha", L > (LI "Alpha one", LI "Alpha two"), LI "Beta")` の部分を読む
- **THEN** `Alpha` の `LI` の箱の高さは `Parent one` の `LI` の箱の高さと同じで、`Alpha` の箱は直後の入れ子の `L` の箱と重ならない

#### Scenario: 入れ子の項目が次のページにあっても、親の項目の pages に入らない

- **WHEN** 1 ページ目に `Parent one` と `Nested one`、2 ページ目に `Nested two` があり、入れ子の `L` が `Parent one` の `LBody` の子にある文書を `includeBbox: true` で読む
- **THEN** `Parent one` の `LI` の `pages` は `[1]`、箱は 1 ページ目だけで、入れ子の `L` の `pages` は `[1, 2]`、箱は 1 ページ目と 2 ページ目

#### Scenario: 入れ子の L の範囲は下位項目を含む

- **WHEN** 最初の文書を `includeBbox: true` で読む
- **THEN** 入れ子の `L` の箱は `Nested one`・`Nested two` の `LI` の箱をどちらも含む

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-005 pages を渡されたときは、返す要素の文字が載っているページだけを読む

`pages` を渡されたときは、構造木（ISO 32000-2 §14.7）を歩いて返す要素（範囲に触れる要素。`roles` を渡されたときはその役割の要素）を先に決め、そのうち文字を持つ要素（`Document`・`Part`・`Art`・`Sect`・`Div`・`L`・`TR` 以外）の `pages` の和のページだけから文字を読む（SHALL）。`includeBbox` のときは、これに、返す要素の `pages` のうち範囲の中のページを足す（SHALL）。矩形は範囲のページの分だけを測るので（006）、入れ物の要素の範囲の外のページは読まない（SHALL）。範囲に触れる要素は丸ごと返すので、読むページが範囲より広いことがある。返す結果は、全ページを読んで `pages` で絞った結果と、要素の数・順・中身のすべてで同じにする（SHALL）。ただし `includeBbox` のときの `boxes`・`boxesOmittedPages`・宣言された `/BBox` についての `boxNote` は 006 に従う。ページ木を歩き切れない文書と、ページの数が文字の抽出の側と食い違う文書では、全ページを読む（SHALL）。

#### Scenario: pages を渡した結果は、全ページを読んで pages で絞った結果と同じ

- **WHEN** タグ付きの検体（ページをまたぐ段落・表・入れ子のリスト・矩形の検体）の各ページを、`includeBbox` の有無・`roles` の有無の組み合わせで `pages` に渡す
- **THEN** 結果の `elements` は、`pages` を渡さずに読んだ `elements` を、範囲に触れる要素（`pages` が空の要素を含む）に絞ったものと同じ。`includeBbox` のときは、矩形を範囲のページの分に絞り、範囲の外のページを `boxesOmittedPages` に書いたものと同じ

#### Scenario: ページをまたぐ要素は、範囲の外のページの文字も読む

- **WHEN** 1〜2 ページにまたがる段落を持つ文書で、2 ページ目だけを `pages` に渡す
- **THEN** 読むページは 1 と 2

#### Scenario: 文字を持たない入れ物の要素のページは読まない

- **WHEN** 1 ページ目と `roles: ["H1"]` を渡す
- **THEN** 読むページは H1 のある 1 ページだけで、`Document` などの入れ物のページを足さない

#### Scenario: include_bbox のときも、入れ物の範囲の外のページは読まない

- **WHEN** タグ付きの検体の各ページを、`includeBbox: true` で `pages` に渡す
- **THEN** 読むページは、`includeBbox` 無しで読むページに範囲のページを足したもので、入れ物の範囲の外のページを足さない

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-006 pages と include_bbox を渡されたときは、範囲のページの矩形だけを返す

`pages` と `includeBbox` を渡されたときは、要素の `boxes` に範囲のページの矩形だけを返す（SHALL）。範囲のページの矩形は、そのページにある内容だけから測る（SHALL）。全ページを読んだときの同じページの矩形と同じ値になる。要素の `pages` に範囲の外のページがあるときは、そのページを `boxesOmittedPages` に `pages` の引数の形（`"1-3,7"`）で書く（SHALL）。宣言された `/BBox`（`layout-attribute-bbox`）は要素の最初のページの矩形なので、そのページが範囲の外のときは返さず、宣言についての `boxNote` も書かない（SHALL）。範囲のページで文字を測れず範囲の外のページがある要素には、測れなかったという `boxNote` を書かない（SHALL）。`pages` を渡さないときは `boxesOmittedPages` を書かない（SHALL）。

#### Scenario: 範囲の外のページの矩形は返さず、そのページを boxesOmittedPages に書く

- **WHEN** 2 ページにまたがる要素を持つタグ付きの検体を、1 ページ目と `includeBbox: true` で渡す
- **THEN** その要素の `boxes` は 1 ページ目の矩形だけで、全ページを読んだときの 1 ページ目の矩形と同じ。`boxesOmittedPages` は `"2"`

#### Scenario: pages を渡さないときは boxesOmittedPages を書かない

- **WHEN** 同じ検体を `pages` 無しと `includeBbox: true` で渡す
- **THEN** どの要素にも `boxesOmittedPages` が無い

### Requirement: SPEC-READER-EXTRACT-STRUCTURED-TEXT-007 構造木の参照先がファイルに無いときは、構造木の読み取りを失敗として申告する

相互参照表を作り直して読んだファイルで、catalog の `/StructTreeRoot`、またはそこから `/K` で辿る参照の参照先がファイルに無いときは、構造木の読み取りを失敗（`code: "INVALID_PDF"`）として扱い、空の `elements` と、欠けた木の `elements` を返さない（SHALL）。成功の応答では `scope.textExtraction` を `failed` にし、`elements` を `null` にする（SHALL）。SPEC-READER-EXTRACT-STRUCTURED-TEXT-002 と同じ形である。

#### Scenario: 構造木の根より前で切れたタグ付き文書

- **WHEN** タグ付き PDF を、catalog より後・構造木の根より前で切り、`startxref` の無いファイルを渡す
- **THEN** 応答に空の配列の `elements` が無い（成功の応答なら `elements` は `null` で `scope.textExtraction.status` は `failed`、エラー応答なら `code` は `INVALID_PDF`）
