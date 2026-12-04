---
approved: 2026-12-05
pr: 65
implementation: required
targets: [common-errors, render-page]
---

# Proposal

## Why

#59 の段階 3 で、`render_page` は描画の部品（PDFium の WebAssembly 版）にファイルの範囲を読ませるようにしました。部品にファイルの長さと位置を渡す構造体（`FPDF_FILEACCESS`）は `unsigned long` で、32 ビットの WebAssembly では 32 ビットです。4 GiB 以上のファイルは、位置を表せないので描けません。

段階 3 の実装では、このファイルを `FILE_TOO_LARGE` で断っていました。`FILE_TOO_LARGE` の `retryable` は `true` です（SPEC-READER-COMMON-ERRORS-004。大きさの上限を環境変数で上げれば通るため）。4 GiB 以上は上限を上げても通らないので、`retryable: true` は誤りです。004 は `retryable` を `code` ごとに 1 つの値に決めているので、この場合だけ `false` にすることもできません。

ISO 32000-2 はファイルの大きさを制限していません（Annex C の C.1。相互参照表のバイトオフセットは 10 桁で約 10 GB まで、C.4）。PDF に問題は無いので、`UNSUPPORTED_PDF_FEATURE`（PDF の中身の分類）にも当たりません。

## What Changes

- reader 固有の `code` `RENDERER_LIMIT_EXCEEDED`（`retryable: false`）を足す。`render_page` は 4 GiB 以上のファイルをこれで断る。
- `detail` に `size_bytes` と `limit_bytes`（4,294,967,295）を書く。`next_actions` は書かない（reader の中で取れる手が無い）。

### 変わる振る舞い

- 大きさの上限を 4 GiB より大きくした状態で、4 GiB 以上のファイルを `render_page` に渡したときの `code`（段階 3 の実装の `FILE_TOO_LARGE` → `RENDERER_LIMIT_EXCEEDED`）と `retryable`（`true` → `false`）。段階 3 は未公開なので、公開版（0.25.0）から見ると、2 GiB を超えるファイルを描けなかった振る舞い（全体を部品のメモリーに写していた）が、このエラーに変わる。

### 変わらない振る舞い

- 上限を上げていないときは、これまでどおり `FILE_TOO_LARGE`（上限を先に当てる）。
- ほかのツール。4 GiB 以上のファイルでも、上限を上げれば読む。
- ほかの `code` の `retryable`。

### 対象外

- 4 GiB 以上のファイルを描けるようにすること。描画の部品を 64 ビットの WebAssembly としてビルドするか、別の部品に替える必要がある。pdf.js + canvas は画像を含むページで segfault し（2026-08-23 実測）、MuPDF の WebAssembly 版はライセンスが AGPL-3.0-or-later。
- pdf-agent-stack 側の追随: `docs/specs/06` §2.3 の reader 固有のコードの表、サイトの `reference/error-codes.md`（英語・日本語）、`eval/e2e/tests/s6-error-contract.test.mjs`、pdf-publish-skill の `references/error-codes.md` に `RENDERER_NOT_AVAILABLE` が載っている箇所。公開の後に直す。

## Capabilities

- `common-errors`（MODIFIED: 002・004）
- `render-page`（ADDED: 003）

## 人が判断すること

- **`code` の名前 `RENDERER_LIMIT_EXCEEDED`。** 受け側の Skill が分岐に使う値です。前例の `RENDERER_NOT_AVAILABLE` に合わせて `RENDERER_` で始めました。
- **`next_actions` を書かないこと。** reader の中で取れる手が無いためです。
- **案の比較（2026-12-05 にチャットで B に決定）。** A: `UNSUPPORTED_PDF_FEATURE`（PDF に問題があるように読める）、B: reader 固有の `code` を足す（この案）、C: `FILE_TOO_LARGE` のまま、この場合だけ `retryable: false`（004 を破る）。
