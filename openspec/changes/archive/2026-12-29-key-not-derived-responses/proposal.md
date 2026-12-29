---
approved: 2026-12-29
pr: 158
implementation: required
targets: [common-errors, inspect-signatures, response-limit]
---

# Proposal

## Why

2026-12-27〜29 の試用（公開版 0.53.0）で見つかった指摘のうち、仕様の文を変えないと直せない 3 件です（#156 の 1・4・5）。

1. **鍵を導けない暗号化文書の文が、暗号の改訂を問わず「ISO 32000-2 §7.6.4.3.2」を引く（#156 の 1）。** §7.6.4.3.1 は、改訂 4 以前が §7.6.4.3.2（Algorithm 2）、改訂 6 が §7.6.4.3.3（Algorithm 2.A）と書き分けています（2026-12-29 に Mac の pdf-spec-mcp で原文を確認、と Issue に記載）。R=6 の文書でも §7.6.4.3.2 が出ます。該当は 13 か所です（エラーの `hint`、`summarize`、10 のサービスの文）。SPEC-READER-COMMON-ERRORS-006 の Scenario が「`hint` は `7.6.4.3.2` を含み」と決めているので、文だけを直すと受入テストが落ちます。
2. **`search_text` の JSON は、`maxResults` で切ったときに続きの取り方を書かない（#156 の 4）。** JSON は `truncated: true` だけを返します。Markdown は「Use page range parameters to narrow the search.」と書きます。SPEC-READER-RESPONSE-LIMIT-002 は、応答の大きさで切ったときの案内だけを定めています。
3. **鍵を導けない文書に、`inspect_signatures` は数を `0` で返す（#156 の 5）。** `totalFields: 0`・`signedCount: 0`・`unsignedCount: 0`・`fields: []` です（`note` は「This is not a document without signatures.」）。同じ文書に `inspect_form`・`inspect_fonts` は数を `null` にします。`inspect_signatures` 自身も、相互参照表を作り直して参照先が欠けたとき（004）は `null` を返します。SPEC-READER-INSPECT-SIGNATURES-001 が「数の項目は、鍵を導けない文書と同じく `0` にする」と書いています。

## What Changes

- common-errors（MODIFIED 006）: 条項の引用を §7.6.4.3 にする。Scenario の「`7.6.4.3.2` を含み」を「`7.6.4.3` を含み、`7.6.4.3.2` を含まない」にする。
- response-limit（ADDED 010）: `search_text` の JSON は、`maxResults` で切ったとき、`hint` に `pages` で範囲を絞る手と `maxResults` を増やす手を書く。
- inspect-signatures（MODIFIED 001・ADDED 007）: 鍵を導けない文書と、catalog を読めない文書では、`totalFields`・`signedCount`・`unsignedCount`・`fields` を `null` にする。

変えないもの: `code`・`isError`、`note` の文（#156 の 1 の条項番号を除く）、鍵を導けた文書と暗号化されていない文書の応答、`search_text` の `truncated` と Markdown の文。

版の案: minor（`inspect_signatures` の数の項目が `0` から `null` に変わる。JSON の `search_text` に `hint` が増える）。

## 人が判断すること

本人はまだ次の点を選んでいません。おすすめの案で書きました。

1. **条項の引用の書き方（#156 の 1）。** おすすめ: どの文も §7.6.4.3 と書く。pdf-writer-mcp と pdf-verify-mcp は、同じ指摘をこの書き方で直す PR を出しています（writer#108・verify#104）。
   - 別案: 暗号化辞書の `R` を読み、改訂 4 以前は §7.6.4.3.2、改訂 6 は §7.6.4.3.3 と書き分ける。正確ですが、13 か所の文に `R` を渡す変更になり、`R` を読めなかったときの文も要ります。
2. **`inspect_signatures` の数を `null` にするか（#156 の 5）。** おすすめ: `null` に揃える。
   - 別案: 今のまま `0`。`note` を読まずに `totalFields` だけを見る受け側は、「署名フィールドが 0 個」と読みます。
   - 影響: pdf-trust の SKILL.md と pdf-verify-mcp は `inspect_signatures` の `totalFields` を数として使っていないかを、実装の前に確かめます（tasks 2.4）。
3. **catalog を読めない文書も `null` にするか。** 001 は、catalog を読めない文書の数も「鍵を導けない文書と同じく `0`」と決めています。おすすめ: 一緒に `null` にする（探せなかったことは同じです）。
4. **`search_text` の `hint` を足すか（#156 の 4）。** おすすめ: 足す。`pages` と `maxResults` はどちらも `search_text` の引数です。

1 本の PR で、仕様 → 承認 → 実装 → archive の順に進めます（AGENTS.md）。同じ PR に、仕様に関わらない修正（#156 の 2・3、#155 の README）を入れています。
