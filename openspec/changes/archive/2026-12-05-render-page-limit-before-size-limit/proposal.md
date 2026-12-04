---
approved: 2026-12-05
pr: 66
implementation: required
targets: [render-page]
---

# Proposal

## Why

reader 0.26.0 の公開版で確かめたところ（2026-12-05）、4 GiB のファイルを上限 50 MiB のまま `render_page` に渡すと、`FILE_TOO_LARGE` が返り、`PDF_READER_MAX_FILE_SIZE_MB` を 4096 以上にするよう案内しました（`next_actions` の `raise_size_limit`）。案内どおりに上げると、次は `RENDERER_LIMIT_EXCEEDED`（`retryable: false`）になります。利用者は、通らない手を案内され、サーバーを起動し直してから行き止まりに気づくことになります。

原因は、SPEC-READER-RENDER-PAGE-003 が「大きさの上限を先に当てる」と決めたことです。

あわせて、`FILE_TOO_LARGE` の `hint` の一文「A tool reads the whole file into memory even when you ask for one page」が、0.25.0 から事実と合っていません。`get_page_count`・`render_page`・`pages` を渡した `read_images` と `inspect_annotations` は、要る範囲だけを読みます（#59 の段階 2b・3）。この文はテストが固定していないので、テストでは見つかりませんでした。

## What Changes

- `render_page` は、4 GiB 以上のファイルを、大きさの上限より先に `RENDERER_LIMIT_EXCEEDED` で断る。
- `FILE_TOO_LARGE` の `hint` の一文を「Most tools read the whole file into memory, so time and memory grow with the file.」にする。

### 変わる振る舞い

- 上限を超える 4 GiB 以上のファイルを `render_page` に渡したときの `code`（`FILE_TOO_LARGE` → `RENDERER_LIMIT_EXCEEDED`）、`retryable`（`true` → `false`）、`hint`・`next_actions`・`detail`。
- すべてのツールの `FILE_TOO_LARGE` の `hint` の一文。

### 変わらない振る舞い

- 4 GiB 未満で上限を超えるファイルは、どのツールでも `FILE_TOO_LARGE`。
- 4 GiB 以上のファイルを、`render_page` 以外のツールに渡したときの振る舞い。
- `FILE_TOO_LARGE` の `error`・`next_actions`・`detail`。

### 対象外

- ほかのツールが 4 GiB 以上のファイルを読めるか（確かめていない）。

## Capabilities

- `render-page`（MODIFIED: 003）

## 人が判断すること

- **版。** 案は 0.26.1（エラーの文と、行き止まりの案内を直すだけで、ツールの入力と成功の応答は変わらない）。
