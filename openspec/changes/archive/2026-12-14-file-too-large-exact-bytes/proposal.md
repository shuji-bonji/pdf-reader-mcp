---
approved: 2026-12-12
pr: 96
implementation: required
targets: [common-errors]
---

# Proposal

## Why

`FILE_TOO_LARGE` の `error` は、ファイルの大きさと上限を MiB に直し、小数 1 桁に丸めて書いています（`src/utils/error-handler.ts` の `formatMib`）。上限をわずかに超えたファイルでは、2 つが同じ数になります（#86）。

```
The file is 200 MiB, over this server's limit of 200 MiB.
```

これは、上限（209,715,200 バイト）を 837 バイト超えた PDF（209,716,037 バイト）に、`pages` を渡さない `read_text` を呼んだときの文です（pdf-reader-mcp 0.32.0。Grok Build の評価の追加の測定 `followup/LANE-A.md`）。`detail.size_bytes` と `detail.limit_bytes` は正しく返っていますが、`error` の文だけを読むと、超えているのかどうかが分かりません。

同じ丸め方を、2 GiB を超えるファイルの文（SPEC-READER-COMMON-ERRORS-011。`The file is … MiB; reads that load the whole file can take at most 2048 MiB.`）と、`read_url` のダウンロードの上限の文（主語が `The remote PDF`）も使っています。0.36.0 の `src/` で、`formatMib` を呼ぶのはこの 2 つの関数（`fileTooLargeError`・`wholeReadTooLargeError`）の 4 か所だけです。

## What Changes

- `FILE_TOO_LARGE` の `error` に書く大きさと上限を、`detail.size_bytes`・`detail.limit_bytes` と同じバイト数（3 桁ごとにコンマ）で書き、MiB の概数は括弧に入れて添える。

変更後の文の例:

```
The file is 209,716,037 bytes (200 MiB), over this server's limit of 209,715,200 bytes (200 MiB).
The file is 2,148,532,224 bytes (2049 MiB); reads that load the whole file can take at most 2,147,483,647 bytes (2048 MiB).
```

### 変わる振る舞い

- `FILE_TOO_LARGE` の `error` の文（ローカルのファイルの上限、`read_url` のダウンロードの上限、2 GiB の限界の 3 つ）。
- SPEC-READER-COMMON-ERRORS-009 の Scenario「上限を超えるファイルは実際の上限と大きさを書く」の、`error` についての期待（`1 MiB` を含み `50` を含まない → `1,048,576 bytes (1 MiB)` とファイルのバイト数を含み `50 MiB` を含まない）。今の「`50` を含まない」は、文にバイト数が入ると、その数字の並びに `50` が現れただけで落ちるためです。

### 変わらない振る舞い

- `code`・`retryable`・`hint`・`detail`・`next_actions`。`raise_size_limit` の `example.env` の値（大きさを MiB に直して切り上げた整数）。
- 上限の値、上限を当てるツールの範囲、判定の順（`RENDERER_LIMIT_EXCEEDED` が先）。
- `tools/list`。成功の応答。

### 対象外

- pdf-verify-mcp・pdf-writer-mcp の `FILE_TOO_LARGE` の文。3 サーバーで項目（上限・`retryable`・`hint`）がそろっていない件は pdf-agent-stack#67 にあります。この変更は reader の文だけを直し、`detail` の項目名には触りません。
- #86 の「あわせて分かったこと」の最後の点（PDF として読めないゼロ埋めのファイルが上限を超えているとき、相互参照表を作り直す経路に入ったためだと文に書かれていない）。

## Capabilities

- `common-errors`（MODIFIED: 009・011）

## 人が判断すること

1. **書き方。** 案は「バイト数 + 括弧の中に MiB の概数」です。#86 が挙げたほかの書き方は次の 2 つです。
   - 小数の桁を増やす（`200.0008 MiB` と `200 MiB`）。差が 1 バイトだと、区別に小数 7 桁が要ります。
   - 大きさを切り上げ、上限を切り捨てる（`201 MiB` と `200 MiB`）。文は短いままですが、837 バイトの超過が「1 MiB の超過」に見えます。`example.env` の値（201）とはそろいます。
2. **数字の区切り。** 案は 3 桁ごとのコンマです（`209,716,037 bytes`）。`detail.size_bytes` の値（`209716037`）と文字列としては一致しません。コンマなしにすれば一致しますが、9〜10 桁の数は読みにくくなります。
3. **011 も一緒に直すこと。** #86 が報告したのは 009 の文だけです。011 は同じ関数（`formatMib`）で同じことが起きるので、同じ変更に入れました。分けるなら 011 を外します。
4. **pdf-agent-stack#67 との順番。** #67 で 3 サーバーの `FILE_TOO_LARGE` をそろえるときに、文の書き方も決め直す可能性があります。この変更を先に入れるか、#67 にまとめるか。
5. **版。** 案は 0.36.1（エラーの文だけが変わる。`code`・`detail`・`next_actions` は変わらない）。

## 確かめていないこと

- #86 の文は 0.32.0 で測られたものです。0.36.0 では再現していません（`formatMib` と、それを呼ぶ箇所が同じであることを `src/` で確かめただけです）。
- 上限をちょうど 1 バイト超える PDF（1,048,577 バイト）を、受入テストの検体として作れること。今の `tests/e2e/26-file-size-limit.test.ts` は 1.2 MiB の検体を使っています。
