---
spec_id: READER
kind: common
introduced_by: line-end-text
---
# line-end-text Specification

## Purpose
`read_text`・`search_text`・`extract_structured_text`・`extract_tables` が、pdf.js の `getTextContent()` が行の最後として返す項目（`hasEOL: true`）をどう読むかを定めます。この項目は行の最後の文字列を持つので、文字を返し、矩形にも含めます。行をまたぐ句の検索と、行末のハイフンで分けた語をつなぐことは、ここでは定めません。

## Requirements

### Requirement: SPEC-READER-LINE-END-TEXT-001 read_text と search_text は、行の最後の項目の文字も返す

`read_text` は、pdf.js の `getTextContent()` が `hasEOL: true` を付けて返した項目の文字も返す（SHALL）。`search_text` は、その文字も検索の対象にする（SHALL）。行と行の間の改行は 1 つにする（SHALL）。

#### Scenario: 1 つの BT の中で行を変える 4 行の文書は、4 行すべてを返す

- **WHEN** タグも `/ActualText` も無く、1 つの `BT` … `ET` の中で `T*` で行を変えながら `Alpha line one`・`Bravo line two`・`Charlie` と ` and Delta on line three`・`Echo line four` を描く 1 ページの文書を `read_text` に渡す
- **THEN** 返る文字は `Alpha line one`・`Bravo line two`・`Charlie and Delta on line three`・`Echo line four` の 4 行で、行の間に空の行が無い

#### Scenario: 行の最後にある語を検索できる

- **WHEN** 同じ文書を `search_text` に `query: "Bravo"` で渡し、次に `query: "Charlie"` で渡す
- **THEN** どちらも 1 件が返り、`Charlie` の `contextAfter` は ` and Delta on line three`

### Requirement: SPEC-READER-LINE-END-TEXT-002 extract_structured_text と extract_tables は、1 つの marked-content の中のすべての行を返す

`extract_structured_text` と `extract_tables` は、1 つの marked-content の中で行が変わる内容の、すべての行の文字を返す（SHALL）。行の変わり目は、両側が CJK の文字なら詰め、それ以外は空白 1 つにする（SHALL）。

#### Scenario: 3 行を 1 つの marked-content に持つ段落は、3 行の文字を空白でつないで返す

- **WHEN** `P` の構造要素の MCID 0 の内容が `Alpha line one`・`Bravo line two`・`Charlie three` の 3 行の文書を `extract_structured_text` に渡す
- **THEN** その要素の `text` は `Alpha line one Bravo line two Charlie three`

#### Scenario: 2 行を 1 つの marked-content に持つセルは、2 行の文字を返す

- **WHEN** 1 行目の最初の `TD` の内容が `Cell one top`・`Cell one bottom` の 2 行で、同じ行の次の `TD` が `Cell two` の表を持つ文書を `extract_tables` に渡す
- **THEN** 1 行目のセルは `Cell one top Cell one bottom` と `Cell two`

### Requirement: SPEC-READER-LINE-END-TEXT-003 includeBbox の矩形は、行の最後の項目も覆う

`extract_structured_text` に `includeBbox: true` を渡したとき、`basis` が `text-extent` の矩形は、`hasEOL: true` が付いた項目の文字の範囲も覆う（SHALL）。

#### Scenario: 3 行の段落の矩形は、最初の行から最後の行までを覆う

- **WHEN** `P` の構造要素の MCID 0 の内容が、基線の y が 720・706・692 の 3 行（12 ポイントの Helvetica）の文書を、`extract_structured_text` に `includeBbox: true` で渡す
- **THEN** その要素の `boxes[0].rect` は `y2` が 720 より大きく、`y1` が 692 より小さい

### Requirement: SPEC-READER-LINE-END-TEXT-004 /ActualText の置き換えの中の項目は、行の最後でも置き換えの文字だけを返す

`read_text` と `search_text` は、`/ActualText`（ISO 32000-2 §14.9.4）で置き換える内容の中に `hasEOL: true` が付いた項目があっても、その項目の文字を返さず、置き換えの文字だけを返す（SHALL）。置き換えの外の項目には 001 を当てる（SHALL）。

#### Scenario: 2 行の内容を置き換える要素は、置き換えの文字だけを返す

- **WHEN** `ActualText` が `REPL` の構造要素の MCID 0 の内容が `glyph one`・`glyph two` の 2 行で、別の構造要素の MCID 1 の内容が `After top`・`After bottom` の 2 行の文書を `read_text` に渡す
- **THEN** 返る文字は `REPL`・`After top`・`After bottom` の 3 行で、`glyph` は無い
