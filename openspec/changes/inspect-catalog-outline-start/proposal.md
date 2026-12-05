---
approved: 2026-12-06
pr: 81
implementation: required
targets: [inspect-catalog, response-limit]
---

# Proposal

## Why

`inspect_catalog` のしおりは、文書順の先頭から `max_outline_items` 件（最大 500）しか返せません。途中から返す引数が無いので、501 件目より後ろは取れません。上限（25,000 文字）で切られたときの案内も、`max_outline_items` を減らす手と、1 行 1 項目の Markdown しか書けません（#75）。

測定（0.31.1）: S1000D Issue 4.2（しおり 329 項目）を `max_outline_items: 500`・`response_format: "json"` で呼ぶと、333 項目中 74 項目で切られます（`json-response-limit` の record）。続きの 75 項目目からを取る手がありません。

しおりは、長い文書を目次として読み、章のページを `pages` に渡して範囲だけを読むための入口です（`resolve-named-destinations`）。入口が先頭の数十項目で止まると、後ろの章へ届きません。

## What Changes

- `inspect_catalog` に引数 `outline_start`（整数、1 以上 10,000 以下、既定 1）を足す。しおりを `/First`・`/Next` の深さ優先（文書順）で数えた何番目（1 始まり）から返すかを決める。2026-12-06、チャットで名前と 1 始まりを決めた。
- 応答の `outlines` に `start`（`items[0]` が文書順で何番目か。1 始まり）を足す。しおりがある応答では、`outline_start` を渡さなくても書く。
- `outlines.truncated` は「返した最後の項目より後ろに項目が残っている」の意味にする。`outline_start` が 1 のときはこれまでと同じ値になる。
- `outline_start` がしおりの数より大きいときは、`items` を空にし、`truncated` を `false` にする（エラーにしない）。`count` と `maxDepth` は、これまでどおり木全体で数える。
- 上限で切ったときの案内（JSON の `hint`・Markdown の注記）に、続きを取る `outline_start` を書く。JSON では次に渡す値（`start` + 返した項目の数）を書く。Markdown の末尾の「… N more」の行にも、次に渡す `outline_start` の値を書く。
- `response-limit` の SPEC-READER-RESPONSE-LIMIT-002 で、`inspect_catalog` の案内に `outline_start` を加える（MODIFIED）。

### 変わる振る舞い

- `tools/list` の `inspect_catalog` の入力の形（`outline_start`）と説明文。
- しおりを持つ文書の `inspect_catalog` の JSON の応答に `outlines.start` が増える。
- 上限で切ったときの `inspect_catalog` の案内の文。Markdown の「… N more」の行の文。

### 変わらない振る舞い

- `outline_start` を渡さない呼び出しで返すしおりの項目・`count`・`maxDepth`・`truncated`。
- しおり以外の項目（`optionalContent`・`embeddedFiles` など）。

### 対象外

- しおりを深さや題で絞ること。

## Capabilities

- `inspect-catalog`（ADDED: 003）
- `response-limit`（MODIFIED: 002）

## 人が判断すること

- **`outlines.start` を、`outline_start` を渡さない応答にも書くこと。** 書かないと、応答だけを見て `items[0]` が何番目かが分からない。しおりを持つ文書のすべての JSON の応答が 1 項目増える（ゴールデンの A/B で、しおりを持つ検体の `inspect_catalog` に差が出る）。
- **範囲の外の `outline_start` をエラーにしないこと。** `count` と空の `items` で、範囲の外だったことが分かる。
- **上限を 10,000 にすること。** しおりを数え上げる上限（`MAX_OUTLINE_WALK`）と同じ。
- **版。** 案は 0.32.0。`tools/list` が変わるので minor。
