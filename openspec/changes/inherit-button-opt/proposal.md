---
approved: 2026-12-21
pr: 132
implementation: required
targets: [inspect-form]
---

# Proposal

## Why

pdf-reader-mcp#130 です。`inspect_form`（0.45.0）は、ラジオボタンの `/Opt` をフィールド自身の辞書からしか読みません。`/Opt` を祖先のフィールドに置いたラジオボタンでは、書き出し値の代わりに状態の名前（`/1` など）を `value` に返し、`options` にも状態の名前を並べていました。

ISO 32000-2 §12.7.5.2.3 Table 230 の `Opt` は「(Optional; inheritable; PDF 1.4)」です。ボタンのフィールドの `/Opt` は `FT`・`Ff`・`V`・`DV` と同じく祖先から継ぎます。選択フィールドの `/Opt`（§12.7.5.4 Table 234）は「(Optional)」で、inheritable とは書かれていません。

本人が修正 PR の作成を了承しています（2026-12-20 23:50 JST）。

## What Changes

- inspect-form（MODIFIED 003）: ラジオの `/Opt` は祖先から継ぐ、選択フィールドの `options` はフィールド自身の `/Opt` から読む、と書き足す。Scenario を 2 つ足す。
- 実装: `radioExports` が `FT` などと同じ `inherited`（`/Parent` を辿り、循環を検知する）で `/Opt` を読む。

変えないもの: 選択フィールドの読み方、チェックボックスの値（`true`・`false`）、pdf-writer-mcp。

版の案: 0.45.1（patch。不具合の修正）。

## 条文

pdf-spec-mcp（本人の Mac のローカル版）で引きました（2026-12-20）。

| 条文 | 使うところ |
| --- | --- |
| §12.7.5.2.3 Table 230 `Opt` | ボタンのフィールドの `/Opt` は inheritable。各要素は対応する Widget の「入」の状態を表すテキスト文字列 |
| §12.7.5.4 Table 234 `Opt` | 選択フィールドの `/Opt` は Optional（inheritable と書かれていない） |

## 人が判断すること

1. **pdf-writer-mcp の `listFields`・`fill_form` も同じ読み方です**（`src/services/acroform-read.ts` の `radioOptions`）。この PR では writer を変えません。直すかは別に決めます。
2. **1 本の PR で仕様と実装を出す**（AGENTS.md の「1 つの変更を 1 本の PR で」）。`approved`・`pr` を書いた承認のコミットの後に archive します。
