---
approved: 2026-12-19
pr: 113
implementation: required
targets: [argument-names]
---

# Proposal

## Why

0.39.0 で引数の名前を camelCase にし、0.38.0 までの名前（snake_case）は「1 つの版のあいだ受け付け、次の minor で断る」と決めました（shuji-bonji/pdf-agent-stack#75 の 2026-12-14 の決定、change `camel-case-arguments`）。受け付ける期間の目的は、名前を固定で書いている場所を新しい名前に移し、漏れを見つけることでした。

0.40.0 は旧名を断らずに出ました（`src/tools/legacy-arguments.ts` が残っている）。旧名で呼ばれたときに応答の最後に足す文は「0.40.0 から断る」と書いているので、0.40.0 の利用者には事実と違う案内が出ています。argument-names の Purpose も「0.40.0 で旧名を断ります」と書いています。

移る先はそろっています（2026-12-19 に確認）。

| 受け側 | 状態 |
| --- | --- |
| pdf-trust（Skill） | 0.10.0 で引数名を新しい名前に書き替えた（pdf-trust-skill#15） |
| pdf-read（Skill） | 0.3.0 で同じ（pdf-read-skill#12） |
| pdf-publish（Skill） | 旧名を書いている箇所は無かった |
| pdf-agent-stack のサイト | 命名規則のページと例を新しい名前にした（pdf-agent-stack#78）。週次の CI（`scripts/naming-check.mjs`）が `tools/list` の引数名を検査している |
| pdf-agent-pipeline・pdf-specialist-plugin | GitHub のコード検索で、reader の旧名を書いている箇所は無かった |

pdf-agent-stack に残る旧名は、評価の記録（`eval/`）と、pdf-spec-mcp の引数（`max_results`。spec は別に扱う）と、pdf-verify-mcp の応答の項目 `file_path`（引数ではない）だけです。

## What Changes

旧名を渡されたら、ハンドラを呼ばずに（ファイルを開かずに）`INVALID_ARGUMENT` で断り、新しい名前を文で案内します。

| | 0.40.0 | この変更の後 |
| --- | --- | --- |
| 旧名だけを渡す | 新しい名前として受け付け、応答の最後に注記の項目を足す | `INVALID_ARGUMENT`（`detail.reason: RENAMED_ARGUMENT`） |
| 新しい名前と旧名を同じ値で渡す | 受け付けて注記を足す | `INVALID_ARGUMENT`（`RENAMED_ARGUMENT`） |
| 新しい名前と旧名を違う値で渡す | `INVALID_ARGUMENT`（`CONFLICTING_ARGUMENTS`） | `INVALID_ARGUMENT`（`RENAMED_ARGUMENT`） |
| stderr | ツール名と旧名を 1 行 | 同じ 1 行を残す（旧名で呼んでいる場所を見つけるため） |

断る応答の形は次のとおりです。

- `retryable: true`。新しい名前で呼び直せば通る。
- `detail.argument` に新しい名前、`detail.legacyArgument` に旧名を書く（`CONFLICTING_ARGUMENTS` と同じ項目）。旧名が 2 つ以上あるときは、`detail` には最初の 1 つを書き、`error` の文にはすべての組を書く。
- `next_actions[0].example` に、渡された引数のキーを新しい名前に置き換えたものを入れる。そのまま呼び直せる形にする。

### 要求の扱い

- 002（旧名を受け付けて印を出す）と 003（両方渡されたときの扱い）は、移行の版のための要求なので REMOVED にする。
- 断る振る舞いは、新しい ID の 005 として ADDED にする。
- 004（エラーと案内の文は新しい名前を書く）は残し、Scenario の本文だけを、旧名で呼んだら 005 で断られる形に直す（MODIFIED。Scenario の名前は変えない）。

### 変わる振る舞い

- 旧名を使う呼び出しは、すべてエラーになる。
- 旧名で呼ばれたときに応答の最後に足していた注記の項目が無くなる。

### 変わらない振る舞い

- `tools/list` の `inputSchema`（新しい名前だけ）。
- 新しい名前で呼んだときの応答。
- 1 語の引数（`pages`・`password`・`query` など）。
- 応答の項目の名前。

### 版

0.41.0（minor）。

## 決めたこと（おすすめで進めた点）

| 点 | 決めたこと | 理由 |
| --- | --- | --- |
| 同じ値で両方渡されたとき | 断る | 旧名を書いている場所を残さないため。受け付けると、旧名を書いた呼び出しが通り続ける |
| `CONFLICTING_ARGUMENTS` | 使わなくなる | 旧名があれば値に関係なく `RENAMED_ARGUMENT` で断るので、区別する意味が無い |
| 断る仕組み | SDK のスキーマ検査の前に旧名を新しい名前へ移す層は残し、ハンドラの手前で断る | 各ツールの zod スキーマは `.strict()` なので、層を外すと SDK の検査が「知らないキー」として断り、新しい名前を案内できない |

## Purpose の記述

argument-names の Purpose の「0.40.0 で旧名を断ります」は、archive のときに「0.41.0 で旧名を断ります」に直します（差分の spec では Purpose を変えられないため）。
