---
approved: 2026-12-24
pr: 141
implementation: required
targets: [extract-tables]
---

# Proposal

## Why

pdf-reader-mcp#77 の一部です。`extract_tables` は、`pages` に 1 ページだけを渡しても、文書の全ページの文字を読みます。返す結果には使わないページの文字です。

`extract_structured_text` は 0.42.0（SPEC-READER-EXTRACT-STRUCTURED-TEXT-005）で「返す要素の文字が載っているページだけを読む」ようにしましたが、`extract_tables` には同じ変更が入っていませんでした。

### 0.47.1 での測定（2026-12-24 JST、クラウドの Linux x64）

検体は S1000D Issue 4.2 の仕様書（3,500 ページ超、構造要素 202,559 個）です。

| 呼び出し | 0.47.1 | 試作 |
| --- | --- | --- |
| `extract_tables`、`pages: "1500"` | 11.9 秒 | 2.4 秒 |
| `extract_tables`、`pages: "824"` | 11.9 秒 | 2.2 秒 |
| `extract_tables`、`pages: "1"` | 11.6 秒 | 2.2 秒 |
| `extract_tables`、`pages: "3000-3002"`（表 2 個） | 11.6 秒 | 2.3 秒 |
| `extract_tables`、`pages: "100,2500"` | 11.8 秒 | 2.2 秒 |
| （参考）`extract_structured_text`、`pages: "1500"` | 3.1〜3.5 秒 | 変更なし |

0.47.1 の 11〜12 秒のうち、構造木を歩く時間は 1.6 秒です。残りの大半は、pdf.js で全ページを読み込み、全ページの文字を取り出す時間でした。つまり、この遅さは構造木の歩き方（#77 の段 2・段 3）とは別の原因で、reader だけで直せます。

試作に残る約 2.2 秒は、文書を開く時間と構造木を文書全体まで歩く時間です。こちらは #77 の段 2（normativepdf 0.15.0 の `readStructTree` への乗り換えと、読んだ構造木の取り置き）で扱います。この change には含めません。

### 結果が変わらないことの確認

試作と 0.47.1 の `extractTables` を同じ引数で呼び、戻り値の全体を `isDeepStrictEqual` で比べました。

| 検体 | タグ付きの文書 | 表のある文書 | 呼び出し | 違い |
| --- | --- | --- | --- | --- |
| veraPDF-corpus・pdf20examples と、リポジトリの `tests/` にある PDF（2,916 ファイル） | 581 | 50 | 1,208 | 0 |
| `npm run test:fixtures` で生成した検体を含む `tests/`（25 ファイル） | 7 | 2 | 34 | 0 |
| S1000D Issue 4.2 | 1 | 1 | 5（上の表） | 0 |

呼び出しは、`pages` なし、各ページ（先頭から 40 ページまで）、`1-N`、`N`、`1,N` です。S1000D で表を返した呼び出しは 1 つだけなので、大きい文書での確認は実装のときに増やします。

## What Changes

- ADDED SPEC-READER-EXTRACT-TABLES-003: `pages` を渡されたときは、返す表の文字が載っているページだけを読む。返す結果は、全ページを読んで `pages` で絞った結果と同じにする。

応答の形と中身は変えません。変わるのは時間だけです。

## 人が判断すること

1. **読むページの決め方。** 案: 範囲に触れる `Table` 要素を先に選び、その表の子孫が持つ内容項目（MCID）のページの和を読みます。ページをまたぐ表は丸ごと返すので、範囲の外のページも読みます（`extract_structured_text` の 005 と同じ考え方です）。
2. **全ページを読む場合を残すか。** 案: ページ木を歩き切れない文書と、ページの数が pdf.js の側と食い違う文書では、これまでどおり全ページを読みます（005 と同じ条件です）。
3. **版。** 案: 0.47.2（応答が変わらないので patch）。#77 の段 2 は別の版にします。

## Impact

- `src/services/struct-tree-service.ts` の `extractTables`
- 受入テスト（003 の Scenario）
- CHANGELOG（[Unreleased]）
- pdf-reader-mcp#77 は閉じません（段 2・段 3 が残ります）
