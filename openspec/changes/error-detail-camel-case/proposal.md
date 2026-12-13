---
approved:
pr:
implementation: required
targets: [common-errors, locations, read-url, render-page]
---

# Proposal

## Why

エラー応答の `detail` の項目名が、3 サーバーでそろっていません（pdf-agent-stack#67）。同じ「読んでよいフォルダー」を、pdf-reader-mcp は `input_dirs`、pdf-verify-mcp と pdf-writer-mcp は `inputDirs` で返します（2026-12-13 に公開版で実測。#67 のコメント）。

2026-12-13 に、family の規約（pdf-agent-stack の `docs/specs/06` §2.3「`detail` の項目名」）として、**`detail` の中の項目名は camelCase** と決まりました。verify と writer はすでにその形なので、変えるのは reader です。

0.36.0 の `src/` で、`detail` に書いている snake_case の項目は次の 6 つです。

| 今の名前 | 新しい名前 | 出るところ |
| --- | --- | --- |
| `size_bytes`・`limit_bytes` | `sizeBytes`・`limitBytes` | `FILE_TOO_LARGE`（ローカルのファイル、`read_url`、2 GiB の限界）、`RENDERER_LIMIT_EXCEEDED` |
| `env_var` | `envVar` | `FILE_TOO_LARGE`（環境変数で変えられる上限のとき） |
| `input_dirs`・`output_dir` | `inputDirs`・`outputDir` | 場所の規則（`OUTSIDE_LOCATIONS` など） |
| `config_path` | `configPath` | 場所の規則（`LOCATIONS_NOT_SET`） |

## What Changes

- `detail` の 6 項目を camelCase の名前で返す。
- 移行の版（0.36.x）のあいだは、旧名でも同じ値で返す（新しい名前と旧名の両方が `detail` に入る）。旧名は次の minor（0.37.0）で外す。外すのは別の変更にする。

この変更は、承認済みの change `file-too-large-exact-bytes`（#86。`FILE_TOO_LARGE` の文にバイト数を書く）と一緒に実装します（2026-12-13 の決定）。SPEC-READER-COMMON-ERRORS-009・011 の本文は、`file-too-large-exact-bytes` を取り込んだ後の文に、項目名の変更を重ねたものです。archive は `file-too-large-exact-bytes` を先に行います。

### 変わる振る舞い

- 上の表の応答の `detail` に、camelCase の 6 項目が増える（旧名も残る）。
- `detail` を「この項目だけを持つ」と照合している受け側は、項目が増えたことで合わなくなる。
- README（英・日）の `detail` の記述。

### 変わらない振る舞い

- 旧名の項目とその値（0.36.x のあいだ）。
- 最上位の項目（`error`・`code`・`retryable`・`hint`・`next_actions`・`detail`）。`next_actions[].example` のキー（`file_path`・`pages`・`env`）。
- `detail.reason`・`detail.cause`・`detail.argument`・`detail.path` など、1 語の項目。
- 成功の応答（`scope`・`metadata` などの項目名は対象外）。`tools/list`。

### 対象外

- 旧名を外すこと（0.37.0）。
- 成功の応答の項目名。

## Capabilities

- `common-errors`（ADDED: 012、MODIFIED: 009・011）
- `locations`（MODIFIED: 003・004）
- `read-url`（MODIFIED: 004）
- `render-page`（MODIFIED: 004）

MODIFIED の 6 つは、本文と Scenario の中の項目名を書き替えただけです（`size_bytes` → `sizeBytes` など）。旧名も返すことは 012 に書きました。

## 人が判断すること

1. **旧名を併記する期間を置くこと。** 2026-12-13 に決定済み。
2. **版。** 0.36.1（2026-12-13 に決定済み。項目が増えるだけで、今の項目は残る）。旧名を外す版は、案として 0.37.0。
3. **旧名を外す時期。** 受け側（pdf-read・pdf-trust・pdf-publish の `references/`、pdf-agent-stack のサイトの `reference/error-codes`）が新しい名前を読むようになってから。pdf-read の `SKILL.md` は `detail.input_dirs`・`detail.output_dir`・`detail.config_path` を名指ししています（0.2.6 の 61〜62 行）。

## 確かめていないこと

- 受け側が旧名を読んでいる箇所の全部。確かめたのは pdf-read の `SKILL.md` の 2 行だけです。
- `detail` を完全一致で照合しているテスト（`tests/e2e/26-file-size-limit.test.ts` の `toEqual` など）は、実装のときに書き替えます。
