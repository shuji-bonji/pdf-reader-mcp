---
approved: 2026-12-24
pr: 140
implementation: required
targets: [line-end-text]
---

# Proposal

## Why

pdf-reader-mcp#136 です。`read_text` と `search_text` が、行の最後にある文字列を返しません。エラーも注記も出ず、`scope` は `Text extraction: done` のままです。Issue の測定では、3,500〜3,700 ページの文書 2 件で、`read_text` が返した文字数は `pdftotext` の 2〜8 割でした。

原因は、pdf.js の `getTextContent()` が返す項目の `hasEOL` の読み方です。`hasEOL: true` は「この項目の後で行が変わる」という印で、pdf.js（`pdfjs-dist` 4.10.38 の `appendEOL()`）は、書きかけの文字列があればその項目に `hasEOL: true` を付けて返します。文字の無い項目（`str: ''`）を返すのは、書きかけの文字列が無いときだけです。0.47.0 までのコードは、`hasEOL: true` の項目をすべて「文字の無い改行の印」として扱っていました。

### 0.47.0 での測定（2026-12-24 JST）

同じ読み方をしている箇所は 3 つあり、3 つとも応答が変わります。検体は `tests/e2e/line-end-specimens.ts` で作った 1 ページの文書です。

| 箇所 | 使うツール | 検体 | 0.47.0 の応答 |
| --- | --- | --- | --- |
| `foldActualText`（actual-text-service.ts） | `read_text`・`search_text`・`summarize` の `textPreview` | Issue の 4 行の文書（タグなし） | `Echo line four` の 1 行だけ。`Bravo` の検索は 0 件 |
| `buildIdToTextMap`（pdfjs-service.ts） | `extract_structured_text`・`extract_tables` | 1 つの marked-content に 3 行を持つ `P` | `text` は `Charlie three`（最後の行）だけ |
| 同上 | 同上 | 1 つの marked-content に 2 行を持つ `TD` | セルは `Cell one bottom`（下の行）だけ |
| `buildIdToBoxMap`（pdfjs-service.ts） | `extract_structured_text` の `includeBbox` | 3 行の `P` | `boxes` の矩形が最後の 1 行だけ（y は 689.5〜700.6。3 行は 689.5〜728.6） |

タグ付きの文書で 1 つの marked-content が 1 行だけを持つとき（既存の検体はすべてこの形）は、pdf.js が行の変わり目を文字の無い項目で返すので、これまでも欠けませんでした。既存のテストがこの不具合を見つけなかったのは、このためです。

## What Changes

新しい capability `line-end-text`（`kind: common`）を起こします。

- ADDED 001: `read_text`・`search_text` は、行の最後の項目の文字も返し、検索の対象にする。行と行の間の改行は 1 つにする。
- ADDED 002: `extract_structured_text`・`extract_tables` は、1 つの marked-content の中で行が変わる内容の、すべての行の文字を返す。行の変わり目は、これまでの規則（語の区切りは空白 1 つ、CJK の文字どうしの間は詰める）で文字にする。
- ADDED 003: `extract_structured_text` の `includeBbox` の矩形は、行の最後の項目も覆う。
- ADDED 004: `/ActualText` の置き換えの中にある項目は、行の最後でも置き換えの文字だけを返す（これまでと同じ。今回の変更で崩さないことを固定する）。

### 改行の足し方（Issue の案からの変更）

着手前の案は「欠けていた文字列を返し、行末に改行を足す」でした。確かめた結果、箇所によって分けます。

- `read_text`・`search_text`: 改行を足しません。この 2 つは項目を Y 座標で行にまとめ、行の間に改行を 1 つ入れています。`hasEOL` からも改行を足すと、行の間が 2 つの改行になります。文字列を残すだけで、Issue の検体は 4 行になりました。
- `extract_structured_text`・`extract_tables`: 文字列の後に行の変わり目の印を足します。こちらは Y 座標を使わず、印を `resolveLineBreaks` で空白にする（CJK どうしなら詰める）作りなので、印が無いと `Alpha line oneBravo line two` のように語がつながります。

### 変えないもの

- `search_text` は 1 行ずつ探します。行をまたぐ句（`line one Bravo`）は、これまでと同じく当たりません。修正前から、行ごとに別の `BT` … `ET` で描いた文書で同じ動作でした。
- 行末のハイフンで分けた語（`hyphen-` / `ated`）はつなぎません。`read_text` は 2 行、`extract_structured_text` は `hyphen- ated` を返します。
- `/ActualText` が 2 つ続くときに語の切れ目を入れない判定（§14.9.4）。置き換えの間に文字のある項目が挟まれば「続いていない」と判定します。pdf.js は marked-content の開始で書きかけの項目を `hasEOL` なしで返すので、置き換えの間の項目が `hasEOL: true` の項目だけになる内容は作れませんでした。関数の単体テストで固定します。

版の案: 0.47.1（patch。欠けていた文字が返るようになる。応答の項目の形は変わらない）。

1 本の PR で、仕様 → 承認 → 実装 → archive の順に進めます（AGENTS.md）。
