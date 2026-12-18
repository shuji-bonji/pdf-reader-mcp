---
approved: 2026-12-18
pr:99
implementation: required
targets: [common-errors, locations, read-url, render-page]
---

# Proposal

## Why

0.36.1 で、エラー応答の `detail` の項目名を camelCase にしました（change `error-detail-camel-case`、pdf-agent-stack#67）。そのとき、移行の版（0.36.x）のあいだは旧名（snake_case）も同じ値で返し、**旧名は次の minor で外す** と決めました（SPEC-READER-COMMON-ERRORS-012、2026-12-13 の決定）。外す時期の条件は「受け側が新しい名前を読むようになってから」でした。

受け側は 2026-12-17 までに、次のとおり新しい名前を先に読むようになっています。

| 受け側 | 版 | 読み方 |
| --- | --- | --- |
| pdf-read（Skill） | 0.2.7 | `SKILL.md` の Phase 0 の表を `configPath`・`inputDirs`・`outputDir` にし、「無ければ旧名を読む」を足した（pdf-read-skill#10） |
| pdf-trust（Skill） | 0.9.1 | reader の `detail` を同じ読み方に直した（pdf-trust-skill#13） |
| pdf-publish（Skill） | 0.9.0 | `references/error-codes.md` の `FILE_TOO_LARGE` を新しい名前で書いた（pdf-publish-skill#8） |
| pdf-agent-stack のサイト | 2026-12-17 | `reference/error-codes` に旧名と新しい名前の対応表を載せ、「新しい名前を読み、無ければ旧名を読む」と書いた（pdf-agent-stack#76） |

条件がそろったので、旧名を外します。

## What Changes

`src/errors.ts` の `withLegacyDetailNames` が足している旧名 7 項目を、応答に入れないようにします。

| 外す旧名 | 残る名前 | 出るところ |
| --- | --- | --- |
| `size_bytes`・`limit_bytes` | `sizeBytes`・`limitBytes` | `FILE_TOO_LARGE`（ローカルのファイル、`read_url`、2 GiB の限界）、`RENDERER_LIMIT_EXCEEDED` |
| `env_var` | `envVar` | `FILE_TOO_LARGE`（環境変数で変えられる上限のとき）、`read_url` の接続を断ったとき（`PDF_READER_PRIVATE_HOSTS`） |
| `input_dirs`・`output_dir` | `inputDirs`・`outputDir` | 場所の規則（`OUTSIDE_LOCATIONS` など） |
| `config_path` | `configPath` | 場所の規則（`LOCATIONS_NOT_SET`） |
| `redirected_from` | `redirectedFrom` | `read_url` が転送先を断ったとき |

012 の本文は「6 項目」と書いていますが、0.36.1 の実装は `redirected_from` も含めた 7 項目を旧名で返しています（`LEGACY_DETAIL_NAMES`）。この変更では 7 項目とも外します。

012 は「移行の版では旧名でも返す」ための要求なので、REMOVED にし、「`detail` の項目名は camelCase だけで書く」を新しい ID の 013 として足します。012 を MODIFIED にしないのは、Scenario の名前（「新しい名前と旧名の両方で返す」）が変わり、`openspec validate --strict` が MODIFIED での Scenario の入れ替えを止めるためです。

既存の要求のうち、本文や Scenario に旧名を書いているものを、新しい名前に書き替えます（`error-detail-camel-case` の proposal が「旧名を外す変更で書き替える」と予告した 6 つと、read-url の 003。計 7 つ）。

- common-errors: 009・011
- locations: 003・004
- read-url: 003・004
- render-page: 004

### 変わる振る舞い

- 上の表の応答の `detail` から、旧名の 7 項目が無くなる。
- 旧名だけを読んでいる受け側は、値を読めなくなる。
- README（英・日）の「0.36.x のあいだは旧名でも返す」と、エラーコードの表の旧名の記述。

### 変わらない振る舞い

- 新しい名前の項目とその値。
- 最上位の項目（`error`・`code`・`retryable`・`hint`・`next_actions`・`detail`）。
- `next_actions[].example` のキー（`file_path`・`pages`・`env`）。ツールの引数の名前は pdf-agent-stack#75 で別に扱う。
- `detail.reason`・`detail.cause`・`detail.argument`・`detail.path`・`detail.host` など、1 語の項目。
- 成功の応答と `tools/list`。

### 対象外

- ツールの引数の名前の camelCase 化（pdf-agent-stack#75）。
- 成功の応答の項目名。
- pdf-agent-stack のサイトの `reference/error-codes` の「0.37.0 で外す予定」の書き替え（実装の版が出た後に、サイトの側で直す）。

## Capabilities

- `common-errors`（MODIFIED: 009・011、REMOVED: 012、ADDED: 013）
- `locations`（MODIFIED: 003・004）
- `read-url`（MODIFIED: 003・004）
- `render-page`（MODIFIED: 004）

## 人が判断すること

1. **旧名を外すこと。** 2026-12-13 に「次の minor で外す」と決定済み。
2. **版。** 0.37.0（minor）を案とします。pdf-reader-mcp#95（`inspect_annotations` が NoView の注釈を返さない）と pdf-agent-stack#75（引数の camelCase 化）も minor を上げる変更です。同じ 0.37.0 にまとめるか、別の版にするかを決めてください。
3. **受け側の確認の範囲。** 下の「確かめていないこと」の範囲で外してよいか。

## 確かめていないこと

- pdf-agent-pipeline と学習用のデータが `detail` の旧名を読んでいるか。中身を見ていません（GitHub のコード検索では、pdf-agent-pipeline に旧名の 5 語はどれも見つかりませんでした。2026-12-18）。
- pdf-agent-stack の `eval/hosts/grok-build/reports/2026-12/` の報告は `size_bytes`・`env_var` を書いていますが、過去の測定の記録なので直しません。
- `scripts/golden.mjs` の A/B。エラーの `detail` 以外が変わらないことは、実装のときに Mac で確かめます。
