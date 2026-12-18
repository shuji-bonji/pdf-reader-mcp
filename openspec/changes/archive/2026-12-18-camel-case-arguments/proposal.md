---
approved: 2026-12-19
pr: 103
implementation: required
targets: [argument-names, common-errors, extract-structured-text, get-page-count, inspect-catalog, locations, response-limit]
---

# Proposal

## Why

ツールの引数の名前の書き方が、サーバーで違います（shuji-bonji/pdf-agent-stack#75）。reader は 22 の引数のうち 15 が snake_case（`file_path`・`response_format` など）で、writer は 2 語以上の引数がすべて camelCase です。family の方針は「項目・引数は camelCase」で（2026-12-13）、エラーの `detail` の項目名はこの方針で直しました（#67、0.37.0 で旧名を外した）。引数は reader と verify が方針と合っていません。

## What Changes

reader の引数を camelCase にし、0.39.0 のあいだは旧名も受け付けます。旧名を受け付ける期間の目的は、名前を固定で書いている場所（`next_actions[].example`・Skill の本文・サイト・計器・pdf-agent-pipeline・学習用のデータ）を新しい名前に移し、漏れを見つけることです（#75 の 2026-12-14 の決定）。そのため、旧名で呼ばれたことを応答と stderr の両方に出します。

| 0.38.0 まで | 0.39.0 から |
| --- | --- |
| `file_path` | `filePath` |
| `response_format` | `responseFormat` |
| `split_columns` | `splitColumns` |
| `compact_whitespace` | `compactWhitespace` |
| `context_chars` | `contextChars` |
| `max_results` | `maxResults` |
| `max_width` / `max_height` | `maxWidth` / `maxHeight` |
| `max_outline_items` | `maxOutlineItems` |
| `outline_start` | `outlineStart` |
| `include_xmp` | `includeXmp` |
| `include_bbox` | `includeBbox` |
| `object_numbers` | `objectNumbers` |
| `file_path_1` / `file_path_2`（`compare_structure`） | `filePath1` / `filePath2` |

- argument-names（新設）: 001 名前の表と `tools/list`、002 旧名だけのときは受け付けて印を出す、003 両方渡されたとき、004 エラーと案内の文は新しい名前。
- common-errors・extract-structured-text・get-page-count・inspect-catalog・locations・response-limit（MODIFIED）: 本文と Scenario の中の引数の名前を新しい名前にする。common-errors 013 は「`next_actions[].example` のキーは変えない」を「`inputSchema` の引数の名前と同じにする」に変える。

```mermaid
flowchart LR
  A["0.38.0<br/>snake_case だけ"] --> B["0.39.0（この変更）<br/>camelCase を公開<br/>旧名も受け付け、印を出す"]
  B --> C["0.40.0（次の変更）<br/>旧名を断り、新しい名前を文で案内する"]
```

## 決まっていること（2026-12-14・2026-12-18 の決定）

| # | 決めること | 決定 |
| --- | --- | --- |
| 1 | 変えるか | 変える |
| 2 | 旧名の扱い | 1 つの版のあいだ受け付ける。次の minor で断る |
| 3 | 単語が 1 つの引数 | そのまま |
| 4 | `file_path_1`・`file_path_2` | `filePath1`・`filePath2` |
| 5 | #74 との順 | この変更を先にする |
| 6 | 旧名で呼ばれたときの印 | 応答と stderr の両方。reader の応答には `warnings` の項目が無いので、`content` の最後に text の項目を 1 つ足す（本文の JSON を変えないため） |
| 7 | 両方渡されたとき | 値が同じなら受け付け、違えば `INVALID_ARGUMENT` |
| 8 | 版 | reader 0.39.0 で受け付け、0.40.0 で断る |

## 人が判断すること

1. **要求と Scenario の見出しは変えていません。** 見出しはテストの名前（spec-ids の照合）と結び付いているので、本文だけを新しい名前にしました。見出しに旧名が残るのは、inspect-catalog 003 の Scenario 4 つ、extract-structured-text 005 の Scenario 1 つと 006 の要求名、response-limit 002 の Scenario 1 つです。見出しも変える場合は、REMOVED + ADDED で新しい ID にし、テストの名前も変えます。
2. **応答の項目名は範囲の外です。** 成功の応答の項目（`scope` など）は #75 の範囲の外としています。4 つの MCP に共通する命名規則（引数名と応答の項目名）の文書は、別に提案しています。

## Impact

- 公開の引数の名前が変わる（0.39.0 は旧名も通る）。Skill（pdf-read・pdf-trust・pdf-publish）・pdf-specialist・サイト・`scripts/golden.mjs`・pdf-agent-pipeline は、0.39.0 のあいだに新しい名前へ移す
- locations の Purpose の文にある `file_path` は、archive のときに手で直す（Purpose は差分の spec で変えられない）
