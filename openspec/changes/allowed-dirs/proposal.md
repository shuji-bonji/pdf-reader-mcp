---
approved:
pr:
implementation: required
targets: [allowed-dirs]
---

# Proposal

ファイルのパスを取るツール（`file_path`、`compare_structure` の `file_path_1`・`file_path_2`）が読める場所を、環境変数 `PDF_READER_ALLOWED_DIRS` か設定ファイル `~/.config/pdf-agent-stack/config.json` の `allowedDirs` に書いたフォルダーの中に限ります。**設定は必須**です（2026-12-12 に人が判断。pdf-writer-mcp 0.34.0 と同じ）。設定ファイルのキーは pdf-verify-mcp・pdf-writer-mcp と共有します。版は 0.35.0 を提案します。

## Why

0.34.1 の `validatePdfPath`（`src/utils/error-handler.ts`）が確かめるのは、空でないこと、絶対パスであること、`..` を含まないこと、拡張子が `.pdf` であることだけです。読める場所は限定していません。

ツールを呼ぶのは LLM で、LLM が読んだ文書の中の指示が引数を左右しえます。そのため、次のことが起きます。

| 呼び出し | 起きること |
| --- | --- |
| `read_text` などに、利用者が意図しない PDF（ほかの案件の契約書、ダウンロードフォルダーの明細など）の絶対パス | その PDF の本文・メタデータ・添付の一覧が LLM に渡る |
| 存在しないかもしれないパス | `DOC_NOT_FOUND` かどうかで、ファイルの有無が分かる |

pdf-writer-mcp 0.34.0（`attach_file` の報告への対応）で書く側・添付する側を限定したので、読む側も同じ規則にそろえます。

## What Changes

- **BREAKING** `file_path`・`file_path_1`・`file_path_2` は、シンボリックリンクを解いた実際のパスが、許可したフォルダーと同じか、その下にあるときだけ読む。外なら、ファイルを開く前に（有無も確かめずに）`INVALID_ARGUMENT`（`detail.reason: OUTSIDE_ALLOWED_DIRS`）で断る
- 設定が無ければ、ファイルのパスを取る呼び出しをすべて `INVALID_ARGUMENT`（`detail.reason: ALLOWED_DIRS_NOT_SET`）で断る。`read_url` は対象外
- 起動時の標準エラーと `instructions` の先頭で、設定が無いことを知らせる
- README（英語・日本語）と `SECURITY.md` を直す

## 移行

```json
{ "allowedDirs": ["/Users/you/Documents/pdf"] }
```

pdf-writer-mcp 0.34.0 で `allowedDirs` を設定ファイルに書いた利用者は、追加の作業はありません。

## 対象外

- 確かめてから読むまでの間に、シンボリックリンクの先を差し替えること（同じマシンで別のプロセスを動かせる相手）
- `read_url`（接続先の検査は 0.34.0 の read-url-destination-check）
