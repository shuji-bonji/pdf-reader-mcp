---
approved: 2026-12-05 
pr: 57
implementation: required
targets: [common-errors]
---

# Proposal

## Why

50 MiB を超える PDF は、どのツールでも `FILE_TOO_LARGE` で開けません（#56）。上限は `src/constants.ts` の定数（`MAX_FILE_SIZE = 50 * 1024 * 1024`）で、利用者が変える手段がありません。S1000D Issue 7 の仕様書（56,107,163 バイト、3,700 ページ、1 ファイルで配布）は、上限を 3.5 MiB 超えるだけで 1 ページも読めません。

エラーの案内にも、利用者が取れない手が書いてあります。

```jsonc
{ "error": "File size (53.5MB) exceeds the 50MB limit.", "code": "FILE_TOO_LARGE", "retryable": false,
  "hint": "Split the PDF into smaller parts before processing.",
  "next_actions": [{ "action": "split_pdf", "reason": "The file is over the 50 MB limit. Split it, then call again with a part." }] }
```

`split_pdf` はこのサーバーのツールではありません（`tools/list` の 18 ツールに無い）。reader だけを入れている利用者は、案内された手を取れません。

ISO 32000-2 はファイルの大きさを制限していません。Annex C（informative）の C.1 は「この規格は大きさや個数を制限しないが、処理系には実際上の限界がある」と書き、C.4 は相互参照表のバイトオフセットが 10 桁であること（約 10 GB）だけを挙げています。50 MiB はこのサーバーが自分で決めた値です。

## What Changes

- ローカルのファイルの上限を、環境変数 `PDF_READER_MAX_FILE_SIZE_MB` で変えられるようにする。単位は MiB（1,048,576 バイト）。既定は 50 のまま。
- `read_url` がダウンロードする大きさの上限は、別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB` で変えられるようにする。既定は 50 のまま。ローカルの上限を上げても、`read_url` の上限は変わらない。
- どちらも、正の数でない値（数でない・0・負の数・空）は既定の 50 として扱う。小数は受け取る（例: `53.6`）。値は呼び出しのたびに読む。
- `FILE_TOO_LARGE` の本文を、固定の「50MB」ではなく、そのときの上限とファイルの大きさで書く。`detail` に `size_bytes`・`limit_bytes`・`env_var` を足す。
- `hint` と `next_actions` から `split_pdf` を外す。代わりに、上限を変える環境変数の名前と、足りる値を書く。`next_actions` は `{ action: "raise_size_limit", example: { env: { <環境変数>: "<足りる値>" } } }`。
- `FILE_TOO_LARGE` の `retryable` を `false` から `true` にする。SPEC-READER-COMMON-ERRORS-004 は `retryable` を「引数・フラグ・環境を変えれば同じ読み取りが成功しうるか」と定めていて、上限を環境変数で変えられるなら `true` に当たる。

### 変わる振る舞い

- `FILE_TOO_LARGE` の `retryable`（`false` → `true`）・`error`・`hint`・`next_actions`・`detail`。
- `next_actions[].action` の値から `split_pdf` が無くなり、`raise_size_limit` が加わる。
- `read_url` の説明文（`tools/list` の `description`）の「Maximum file size: 50MB」。

### 変わらない振る舞い

- 環境変数を設定していないときの上限（ローカル・`read_url` とも 52,428,800 バイト）。
- `code` は `FILE_TOO_LARGE` のまま。上限を見る場所（ローカルは読み込む前、`read_url` は `content-length` とダウンロードの後）。
- ほかの `code` の `retryable` と `next_actions`。

### 対象外

- 既定の上限を上げること（#56 の案 2）。上限を上げて S1000D Issue 7 を測った数字（`record.md`）を見てから、別の変更で決める。
- ファイル全体をメモリーに読む作り（`readPdfFile`）を変えること。`pages` で 1 ページだけ指定しても、ファイル全体を読む。
- pdf-writer-mcp・pdf-verify-mcp の上限（どちらも 100 MB で、`FILE_TOO_LARGE` は `retryable: false`）。
- pdf-agent-stack のサイトの `reference/error-codes.md`（reader の `FILE_TOO_LARGE` の `retryable` が `false` と書いてある）。公開の後に直す。

## Capabilities

- `common-errors`（MODIFIED: 004・005、ADDED: 009）

## 人が判断すること

- **`read_url` の上限を別の環境変数にしたこと。** #56 のコメントの案は「`read_url` は 50 MB の固定」でした。固定にすると、`read_url` の `FILE_TOO_LARGE` は環境を変えても成功しないのに、`code` ごとに 1 つの値という決まりで `retryable: true` になります。別の環境変数を置くと、ローカルと分ける意図（URL は取得先しだいで大きさが決まる）を保ったまま、どちらの `FILE_TOO_LARGE` も `true` が正しくなります。環境変数を 1 つにする（同じ値を両方に使う）案と、`read_url` を固定にして 004 に例外を書く案もあります。
- **`next_actions[].action` の値 `raise_size_limit`。** 受け側の Skill が分岐に使う値です。`split_pdf` を見ている受け側は、pdf-agent-stack の中には見つかりませんでした（pdf-publish-skill の `references/error-codes.md` は writer の `FILE_TOO_LARGE` の説明）。
- **版。** 案は 0.24.0（`retryable` と `next_actions` の値が変わるため minor）。
- **family の中で値が分かれること。** verify と writer の `FILE_TOO_LARGE` は `retryable: false` のままです（上限を変える手段が無い）。
