---
approved: 2026-12-05
pr: 70
implementation: required
targets: [common-errors, render-page]
---

# Proposal

## Why

0.24.0（change `file-size-limit-from-env`）で、ローカルのファイルの大きさの上限を `PDF_READER_MAX_FILE_SIZE_MB` で変えられるようにしました。既定の 50 MiB を上げるか（#56 の案 2）は、メモリーを測ってから決めることにしていました。

#59 の段階 2a・2b・3（0.25.0〜0.26.0）で、要る範囲だけを読むツールが増えました。測定（#59 の段階 3〜5 の調査のコメント）では、ツールが使うメモリーはファイルの大きさの 0.2 倍（範囲だけを読むツール）から、全体を読むツールの約 1.2〜2.2 倍（800 MiB の詰め物で `read_text` の 1 ページが 957 MiB、`summarize` が 1,756 MiB）でした。段階 3 で `render_page` も範囲だけを読むようになり、いまメモリーを最も多く使うのは全体を読むツールです。この比率なら、200 MiB の文書で 500 MiB 前後に収まる見込みです。

既定が 50 MiB のままだと、s1000d-stack の評価で読めなかった 53.5 MiB の仕様書のような文書は、利用者が環境変数を知って設定し、サーバーを起動し直すまで 1 ページも読めません。

## What Changes

- ローカルのファイルの大きさの上限（`PDF_READER_MAX_FILE_SIZE_MB`）の既定を 50 MiB から 200 MiB（209,715,200 バイト）にする。
- `read_url` がダウンロードする大きさの上限（`PDF_READER_MAX_DOWNLOAD_SIZE_MB`）の既定は 50 MiB のままにする。2 つの既定を別の値にする。

### 変わる振る舞い

- 環境変数を設定していないとき、または正の数でない値のときの、ローカルのファイルの上限（52,428,800 → 209,715,200 バイト）。50 MiB を超え 200 MiB 以下のファイルは、`FILE_TOO_LARGE` ではなく読み取りの結果が返る。
- 文の照合で `FILE_TOO_LARGE` になったときの `hint` が書く既定値（「both in MiB, default 50」→ ローカルと `read_url` の既定を別々に書く）。
- `read_url` の説明文（`tools/list` の `description`）は変えない（50 MiB のまま）。
- README（英語・日本語）の環境変数の表と `FILE_TOO_LARGE` の行。

### 変わらない振る舞い

- `read_url` の既定の上限（52,428,800 バイト）。
- 環境変数を設定したときの上限。正の数でない値の扱い。
- `FILE_TOO_LARGE` の `code`・`retryable`・`detail`・`next_actions` の形。
- 4 GiB 以上のファイルを `render_page` に渡したときの `RENDERER_LIMIT_EXCEEDED`。

### 対象外

- 全体を読むツールだけに上限を当てる案（#56 の案 C）。#59 の段階 4（normativepdf と recover の範囲読み）の後に決める。
- 全体を読むツール自体のメモリーを減らすこと（段階 4）。

## Capabilities

- `common-errors`（MODIFIED: 009）
- `render-page`（MODIFIED: 003。Scenario「上限を上げていなければ FILE_TOO_LARGE」の既定の値とファイルの大きさだけを書き替える）

## 人が判断すること

- **200 MiB という値。** 2026-12-05 に案 A として決定済み（引き継ぎ `handoff-2026-12-05-reader-59-stage5-and-stage4-plan`）。
- **`read_url` を 50 MiB のまま残すこと。** 2026-12-05 にチャットで決定。メモリーの測定はローカルのファイルについてのもので、URL の大きさは取得先しだいで決まるため。
- **測っていない範囲。** 200 MiB 前後の、ページを実際に持つ文書では測っていない。全ページを回るツール（`summarize` など）は、メモリーがファイルの大きさよりページ数と中身で決まる（3,700 ページの `summarize` で 846〜891 MiB）。200 MiB 以下でも、ページの多い文書ではこれを超えうる。
- **版。** 案は 0.27.0（既定の振る舞いが変わる。ツールの入力と成功の応答の形は変わらない）。
