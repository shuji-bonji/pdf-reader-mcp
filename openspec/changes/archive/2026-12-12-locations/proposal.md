---
approved: 2026-12-12
pr: 89
implementation: required
targets: [locations, common-errors]
---

# Proposal

ファイルのパスを取るツール（`file_path`、`compare_structure` の `file_path_1`・`file_path_2`）が読める場所を、利用者が起動時に目的ごとに決めた 2 つの場所に限ります。

- **入力の置き場所**: 環境変数 `PDF_INPUT_DIRS` か設定ファイル `~/.config/pdf-agent-stack/config.json` の `inputDirs`。読むだけで、複数指定できます
- **出力先**: `PDF_OUTPUT_DIR` か `outputDir`。pdf-writer-mcp が書くフォルダーで、reader も読めます

**設定は必須**です。設定ファイルと環境変数の名前は pdf-verify-mcp 0.36.0・pdf-writer-mcp 0.35.0 と共通です。版は 0.35.0 を提案します。

方針は 2026-12-12 に人が決めました。最初は pdf-writer-mcp 0.34.0 と同じ `allowedDirs`（目的を持たない 1 つの設定）で実装しましたが（変更名 `allowed-dirs`）、同じ日に人が s1000d-stack（core 0.32.0）の設計にそろえると決め、目的ごとの場所に作り直しました。判断の資料はプロジェクトの `locations-comparison.md` で、4 章の 1〜4 をすべて案のとおりにしています。PR #89 は未承認だったので、同じブランチで作り直しました。

## Why

0.34.1 の `validatePdfPath`（`src/utils/error-handler.ts`）が確かめるのは、空でないこと、絶対パスであること、`..` を含まないこと、拡張子が `.pdf` であることだけです。読める場所は限定していません。

ツールを呼ぶのは LLM で、LLM が読んだ文書の中の指示が引数を左右しえます。そのため、次のことが起きます。

| 呼び出し | 起きること |
| --- | --- |
| `read_text` などに、利用者が意図しない PDF（ほかの案件の契約書、ダウンロードフォルダーの明細など）の絶対パス | その PDF の本文・メタデータ・添付の一覧が LLM に渡る |
| 存在しないかもしれないパス | `DOC_NOT_FOUND` かどうかで、ファイルの有無が分かる |

場所を目的ごとに分けるのは、「どこを読むか」と「どこに書くか」を利用者が別々に決められるようにするためです。1 つの `allowedDirs` では、読むだけのつもりのフォルダーにも pdf-writer-mcp が書けてしまいます。

## What Changes

- **BREAKING** 絶対パスは、シンボリックリンクを解いた実際のパスが入力の置き場所か出力先の中にあるときだけ読む。外なら、ファイルを開く前に（有無も確かめずに）`INVALID_ARGUMENT`（`detail.reason: OUTSIDE_LOCATIONS`）で断る
- 相対パスは、入力の置き場所と出力先を基準に探す。1 か所で見つかれば読み、2 か所以上なら `AMBIGUOUS_PATH`（`detail.candidates`）で断り、どこにも無ければ `DOC_NOT_FOUND`（`NOT_FOUND_IN_LOCATIONS`）。`..` を含む相対パスは断る。0.34.1 までは相対パスをすべて `INVALID_ARGUMENT` で断っていた（common-errors の 002・004 を直す）
- 設定が無ければ、ファイルのパスを取る呼び出しをすべて `INVALID_ARGUMENT`（`detail.reason: LOCATIONS_NOT_SET`）で断る。`read_url` は対象外
- pdf-writer-mcp 0.34.0 の `allowedDirs`（`PDF_WRITER_ALLOWED_DIRS`）は読み替えず、書かれていれば起動時に警告する
- 起動時の標準エラーと `instructions` の先頭で、設定が無いことを知らせる
- 場所の規則は `src/services/locations.ts` に置き、pdf-verify-mcp・pdf-writer-mcp と同じファイルを使う
- README（英語・日本語）と `SECURITY.md` を直す

## 移行

```json
{ "inputDirs": ["/Users/you/Documents/pdf"], "outputDir": "/Users/you/Documents/pdf-out" }
```

pdf-writer-mcp 0.34.0 で `allowedDirs` を書いた利用者は、そのフォルダーを `inputDirs`（読む）と `outputDir`（writer が書く）に移す必要があります。`allowedDirs` は読み替えません。

## 対象外

- 確かめてから読むまでの間に、シンボリックリンクの先を差し替えること（同じマシンで別のプロセスを動かせる相手）
- `read_url`（接続先の検査は 0.34.0 の read-url-destination-check）
