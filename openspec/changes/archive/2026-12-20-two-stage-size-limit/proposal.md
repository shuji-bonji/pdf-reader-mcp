---
approved: 2026-12-20
pr: 119
implementation: required
targets: [common-errors]
---

# Proposal

## Why

pdf-agent-stack#74 の最後の段です。reader は、範囲ごとに読むツールには、もともと大きさの上限を当てていません（SPEC-READER-COMMON-ERRORS-009）。上限を当てているのは、ファイル全体をメモリーに読む読みと、全オブジェクトを解析する読み（009 の 1〜3）だけです。この読みで基準（200 MiB、または `PDF_READER_MAX_FILE_SIZE_MB`）を超えるファイルを処理するには、今はサーバーを起動する設定を変えて起動し直すしかありません。

#74 で 2026-12-14 に決まったこと（天井は既定 1 GiB・引数は `allowLargeFile`・承諾は 1 回の呼び出しごと・応答に「確認のうえで処理した」と書く）と、2026-12-20 の本人の選択を形にします。

- `pages` を渡さない 5 ツール（`read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text`）も対象にする。案内の順は、`pages` を渡す手を先に、`allowLargeFile` の手をその後にする。
- elicitation は後回しにし、引数の方法を先に入れる。

pdf-verify-mcp・pdf-writer-mcp にも同じ形の変更を出します（引数・応答の項目・環境変数の名前をそろえます）。

測定（#74 の 2026-12-14 のコメント）: 999 MiB のファイルで、`summarize` は 1.2 GiB、`inspect_structure` は 1.3〜2.3 GiB、`pages` 無しの `read_text` は 1.2 GiB でした。

## What Changes

- common-errors（ADDED 014）: 009 の上限を当てる読みに、引数 `allowLargeFile`（真偽値、既定 `false`）を足す。基準を超え天井以下のファイルを、`allowLargeFile: true` の呼び出しに限り処理し、応答に `largeFile` を書く。
- common-errors（ADDED 016）: `allowLargeFile` が無いときの `FILE_TOO_LARGE` の `next_actions` は、`pages` を渡す手（009 のとおり、対象のツールだけ）→ `allow_large_file` → `raise_size_limit` の順にする。
- common-errors（ADDED 015）: 天井は環境変数 `PDF_READER_MAX_FILE_SIZE_CEILING_MB`（MiB）。既定 1,024 MiB、基準より小さい値なら基準。天井を超えるファイルは `allowLargeFile` でも断る（`detail.reason: "OVER_CEILING"`）。2 GiB − 1 バイトの限界（011）は、天井の値にかかわらず今までどおり当てる。

変えないもの: 範囲ごとに読む読み（上限なし）、`read_url` のダウンロードの上限（`PDF_READER_MAX_DOWNLOAD_SIZE_MB`。`allowLargeFile` の対象にしない）、`allowLargeFile` が無いときに断るかどうか。

版の案: minor（引数が増える）。

## 人が判断すること

1. **応答の項目。** verify・writer と同じく、基準を超えて処理したときだけ `largeFile: { sizeBytes, limitBytes, ceilingBytes, consent: "argument" }` を置く案です。reader の応答は markdown なので、本文の先頭に 1 行書き、`responseFormat: "json"` を受け取るツールでは JSON の最上位にも置きます。
2. **`compare_structure`。** 2 つのファイルのそれぞれに上限を当てています。1 つの `allowLargeFile` で両方に当てる案です。
