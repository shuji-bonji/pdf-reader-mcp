---
approved: 2026-12-05
pr: 72
implementation: required
targets: [common-errors, render-page]
---

# Proposal

## Why

ローカルのファイルの大きさの上限（`PDF_READER_MAX_FILE_SIZE_MB`、既定 200 MiB）は、ファイルを受け取る 17 ツールすべてに、ファイルを開く前に当たっています（SPEC-READER-COMMON-ERRORS-009）。上限の目的は、ツールがファイルの大きさに比例してメモリーを使うのを抑えることです。

#59 の段階 2b・3・4（0.25.0〜0.28.0）で、多くのツールがファイルの要る範囲だけを読むようになりました。0.28.0 の dist で、大きなストリームを 1 つ持つ詰め物の PDF（1 GiB と 2.5 GiB）を上限を外して渡し、メモリーの最大を測りました（2026-12-05、Linux x64・8 GB・Node 22.23.5、各 1 回）。

| 読み方 | ツール | 1 GiB | 2.5 GiB |
| --- | --- | --- | --- |
| 範囲だけを読む | `get_page_count`・`get_metadata`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`、`pages` を渡した `read_text`・`search_text`・`read_images`・`inspect_annotations` | 138〜157 MiB | 139〜156 MiB |
| 範囲だけを読む | `render_page`（1 ページ・72 dpi） | 206 MiB | 204 MiB |
| 全体を読む | `pages` を渡さない `read_text`、`summarize` | 1,180 MiB | `INTERNAL_ERROR`（下） |
| 全オブジェクトを解析する | `inspect_structure` | 2,292 MiB | 5,308 MiB |

範囲だけを読むツールのメモリーは、ファイルの大きさにかかわらず約 150 MiB でした。これらのツールでは、上限はメモリーを抑えておらず、読めるはずの文書を断っているだけです。上限が働くのは、ファイル全体を読む読み（ファイルの約 1.1 倍）と、全オブジェクトを解析する読み（約 2.1 倍）です。

あわせて、2 GiB を超えるファイルを全体を読む読みに渡すと、`INTERNAL_ERROR` になることが分かりました。Node の `fs.readFile` が 2 GiB（2,147,483,647 バイト）を超えるファイルを読めないためです。上限を 2,048 MiB より大きくすると起き、`summarize` などは `isError: false` のまま、読み取りの射程に `NOT DONE — INTERNAL_ERROR` と書くだけです。上限を上げるよう案内しても読めません。

## What Changes

- 大きさの上限を、メモリーがファイルの大きさとともに増える読みにだけ当てる（#56 の案 C）。
  - ファイル全体をメモリーに読む読み。文字の抽出の部品を `pages` 無しで呼ぶ `read_text`・`search_text`・`read_images`・`inspect_annotations`、`pages` の有無にかかわらず全体を読む `summarize`・`extract_tables`・`extract_structured_text`。読む前に当てる。
  - 全オブジェクトを解析する `inspect_structure` と `compare_structure`（2 つのファイルとも）。開く前に当てる。
  - 範囲ごとに読む読みのうち、相互参照表を組み直すためにファイル全体を読むとき（ISO 32000-2 Annex C.4）。文字の抽出の部品が文書を開く間に上限を超える量を求めたときと、recover が 1 回に上限を超える範囲を読もうとしたとき。
- それ以外の範囲ごとに読む読みには上限を当てない。
- `pages` を渡せば全体を読まずに済むツール（`read_text`・`search_text`・`read_images`・`inspect_annotations`）を `pages` 無しで呼んで断るときは、`next_actions` の最初に、同じツールに `pages` を渡す手を置き、その後に `raise_size_limit` を置く。
- 2 GiB を超えるファイルを全体を読む読みに渡したときは、上限の値にかかわらず `FILE_TOO_LARGE` で断る。上限を上げても読めないので `raise_size_limit` を案内しない（SPEC-READER-COMMON-ERRORS-011、新設）。

### 変わる振る舞い

- 上限を超えるファイルでも、範囲だけを読むツールは読み取りの結果を返す（いまは `FILE_TOO_LARGE`）。対象は `get_page_count`・`get_metadata`・`inspect_catalog`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`locate_objects`・`render_page`、`pages` を渡した `read_text`・`search_text`・`read_images`・`inspect_annotations`。
- `pages` を渡さずに `read_text`・`search_text`・`read_images`・`inspect_annotations` を呼んで断るときの `next_actions`（`raise_size_limit` だけ → `pages` を渡す手と `raise_size_limit`）。
- 2 GiB を超えるファイルを全体を読む読みに渡したとき（`INTERNAL_ERROR`、または射程の `NOT DONE — INTERNAL_ERROR` → `FILE_TOO_LARGE`）。
- `FILE_TOO_LARGE` の `hint` の文（上限が当たる読みを書く）。
- README（英語・日本語）の、上限についての記述。`tools/list` の応答は変えない（どのツールの説明文も上限に触れていない）。

### 変わらない振る舞い

- 上限の環境変数・既定（200 MiB）・正の数でない値の扱い。
- `read_url` の上限（`PDF_READER_MAX_DOWNLOAD_SIZE_MB`、既定 50 MiB）。`read_url` はダウンロードした本文をメモリーに持つので、これまでどおり当てる。
- `FILE_TOO_LARGE` の `code`・`retryable`（`true`）・`detail` の形。
- 4 GiB 以上のファイルを `render_page` に渡したときの `RENDERER_LIMIT_EXCEEDED`。
- 範囲ごとに読んでいる途中の書き換えの `FILE_CHANGED`。

### 対象外

- 解析するオブジェクトの多さによるメモリー（#67。44.7 MiB のタグ付き文書で `extract_structured_text` が 742 MiB）。ファイルの大きさの上限では抑えられない。
- `inspect_structure` を、全オブジェクトを解析せずに数える形にすること。
- `pages` に多くのページを渡したときのメモリー。文字の抽出の部品は読んだ範囲を文書を閉じるまで持つので、`pages` が文書の大半にわたると、全体を読むのと同じだけメモリーを使う。利用者が明示した読みなので上限は当てない。

## Capabilities

- `common-errors`（MODIFIED: 009。ADDED: 011）
- `render-page`（REMOVED: 003。ADDED: 004。003 の 4 GiB 以上を断る部分をそのまま移し、4 GiB 未満で上限を超えるファイルを `FILE_TOO_LARGE` にする文と Scenario を外す。OpenSpec は MODIFIED で Scenario を外せないため）

## 人が判断すること

- **案 C を採ること・既定を 200 MiB のままにすること・2 GiB 超を `FILE_TOO_LARGE` にすること。** 2026-12-05 にチャットで決定。
- **同じファイルがツールと引数によって通ったり断られたりすること。** #59 の段階 3〜5 の調査で案 B を避けた理由。この変更では、断るのは全体を読む読みだけで、断るときは `pages` を渡す手か上限を上げる手を `next_actions` に書く。
- **測っていない範囲。** 測ったのは大きなストリームを 1 つ持つ詰め物で、ページやオブジェクトを多く持つ大きな文書では測っていない。そうした文書では、範囲だけを読むツールでも、解析するオブジェクトの数に応じてメモリーが増える。4 GiB を超えるファイルの範囲読み（文字の抽出の部品）も試していない。
- **版。** 案は 0.29.0（上限を超えるファイルで、断っていたツールが結果を返すようになる。ツールの入力と成功の応答の形は変わらない）。
