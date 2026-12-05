---
approved: 2026-12-06
pr: 81
implementation: required
targets: [response-limit]
---

# Proposal

## Why

`inspect_annotations` に `response_format: "json"` を渡すと、ページの多い文書で応答が `truncation` だけになり、`totalAnnotations`・`bySubtype`・`hasLinks` のような 1〜5 字の項目も返りません（#79）。

検体は veraPDF コーパスの `isartor-6-1-12-t01-fail-a.pdf`（10,000 ページ・注釈 0）です。0.31.1 の応答は 218 字で、中身は次の `truncation` だけでした。

```json
{ "truncation": { "truncated": true, "limitChars": 25000, "returned": 0,
  "hint": "The items not returned are on pages that items above are also on, so a narrower pages range may not reach them." } }
```

上限を外して同じ呼び出しを行うと、`byPage`（ページ番号をキーに 10,000 個を持つオブジェクト）が 88,895 字で、ほかの項目は合わせて数十字です。

`formatJsonWithinLimit` は配列を要素の境目で切り（段 1）、次に長い文字列を短くします（段 2）。`byPage` は配列でも文字列でもないので、どちらの段でも短くならず、段 3「中身を返さず、切ったことだけを書く」に落ちます。問題は 2 つです。

1. 上限に収まる短い項目まで捨てる。0.29.0 の応答（25,000 字で切った文字列）には、先頭に `totalAnnotations` と `bySubtype` が見えていた。
2. 案内が事実と食い違う。返した項目が無いのに「上の項目と同じページ」と書き、「狭い `pages` では届かないかもしれない」と書く。実際は `pages: "1-1500"` で 21,542 字に収まり、全項目が返る。

#78 の A/B（2,946 検体 × 22 呼び出し、json）で段 3 に落ちた応答はこの 1 件だけでした。全ツールの出力のうち、キーがすべて整数のオブジェクトは `inspect_annotations` の `byPage` だけです。

## What Changes

- 段 1 で、キーがすべて整数（`/^\d+$/`）で 2 つ以上のキーを持つオブジェクトも、配列と同じく切る対象にする。キーの境目で切り、キーの順（整数の昇順）に前から残す。`truncation` の `path`・`returned`・`total` はキーの数で書く。
- 読んだページごとの中身を返すツール（`pageKeyed`）では、そのようなオブジェクトのキーをページ番号として扱い、返していないキーを `omittedPages` と `scope.notReturnedPages` に書く。
- 段 1・段 2 の後も収まらないときは、根のオブジェクトのうち、値が数・文字列・真偽値・null・空の配列・空のオブジェクトの項目を残し、ほかの項目を外して、外した項目の名前を `truncation.droppedKeys` に書く。
- 何も要素を返せなかったとき（`returned` が 0 のとき、または `droppedKeys` があるとき）、`pages` を持つツールの案内は「狭い `pages` を渡す手」にする。「上の項目」を前提にした文を使わない。

### 変わる振る舞い

- `inspect_annotations` の JSON の応答で、`byPage` が上限を超える文書の形。`byPage` をキーの境目で切り、ほかの項目を返す。
- 段 3 に落ちた応答の形（短い項目を残し、`droppedKeys` を書く）。

### 変わらない振る舞い

- 上限に収まる応答（`truncation` を書かない）。
- 配列を切る応答（#78 の A/B で `truncation` を持った 16 件のうち 15 件）。キーがすべて整数のオブジェクトを持たないので、選ぶ対象は変わらない。
- Markdown の応答（`byPage` を出さない）。
- `tools/list` の応答。

### 対象外

- キーが整数でないオブジェクト（`bySubtype` など）を切ること。いまの出力には、それで上限を超えるものが無い。

## Capabilities

- `response-limit`（ADDED: 003・004）

## 人が判断すること

- **切る対象を「キーがすべて整数のオブジェクト」に限ること。** ほかのオブジェクトも切る対象にすると、根の応答オブジェクト自体が選ばれ、項目の名前ごと消える。2026-12-06、チャットで「キーで切る＋短い項目を残す」を選んだ。
- **版。** 案は 0.32.0（reader #75・#76・#77 と同じ PR）。
