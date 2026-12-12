---
approved: 2026-12-12
pr: 90
implementation: required
targets: [locations]
---

# Proposal

入力の置き場所（または出力先）の中に、外を指すシンボリックリンクがあり、それを相対パスで渡すと、今は `DOC_NOT_FOUND`（`NOT_FOUND_IN_LOCATIONS`）が返ります。ファイルはそこにあるのに「見つからない」と返るので、利用者と LLM は名前の誤りだと受け取り、別のパスを探しにいきます。断る範囲は変えずに、このときの誤りを `INVALID_ARGUMENT`（`detail.reason: OUTSIDE_LOCATIONS`）に直します。版は 0.35.1 を提案します。

人の依頼（2026-12-12、公開版の動作確認で見つけた軽微な点 2 を直す）に基づきます。変更は `src/services/locations.ts`（pdf-writer-mcp・pdf-verify-mcp と同じファイル）だけで、3 つのリポジトリで同じ変更を出します。

## Why

| 今起きること | 直した後 |
| --- | --- |
| 入力の置き場所の `innocent-link.pdf`（外を指すリンク）を `file_path` に渡すと `DOC_NOT_FOUND` | `INVALID_ARGUMENT`（`OUTSIDE_LOCATIONS`）。リンクが外を指していると分かる |

## What Changes

- 相対パスが、場所の中のシンボリックリンクを通って外に出るとき、どこにも一致しなければ `DOC_NOT_FOUND` ではなく `INVALID_ARGUMENT`（`detail.reason: OUTSIDE_LOCATIONS`）で断る。リンクの先が存在するかは確かめず（外のファイルの有無を明かさない）、リンクの先のパスは本文に書かない。ほかの場所で一致するファイルがあれば、今までどおりそれを読む
- SPEC-READER-LOCATIONS-002 を変える（Scenario を 2 つ足す）
- CHANGELOG

## Impact

- 断る範囲は変わらない。外を指すリンクの相対パスの `code` が `DOC_NOT_FOUND` から `INVALID_ARGUMENT` に変わる
- 影響するコード: `src/services/locations.ts`（3 リポジトリ共通）
