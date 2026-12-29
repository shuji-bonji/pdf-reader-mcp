---
approved: 2026-12-29
pr: 158
implementation: required
targets: [get-page-count, get-metadata]
---

# Proposal

## Why

#155 の案 B です。`@normativepdf/recover` が相互参照表を作り直せばカタログとページの木まで読めるファイルを、`get_page_count` と `get_metadata` は `INVALID_PDF` で断ります。同じファイルに `inspect_structure` は `pageTree.totalPages` を返します。

| 検体（reader 0.53.0 で確認、#155 に記載） | `inspect_structure` | `get_page_count`・`get_metadata` |
| --- | --- | --- |
| 欠けは無いが、最後の `startxref` の値が誤っているファイル | 結果を返す | `INVALID_PDF`（`detail.cause: "Invalid Root reference."`） |
| 60%・99% の位置で切れたファイル | カタログと `totalPages: 1` を返す | `INVALID_PDF`（`detail.cause: "Invalid PDF structure."`） |

2 つのツールは、最初に pdf.js でファイルを開きます。pdf.js が開けないと、その時点でエラーになります。ページ数（ページの木の葉の数。ISO 32000-2 §7.7.3）と文書情報辞書（§14.3.3）は、pdf.js が無くても、recover で読んだオブジェクトから読めます。`get_page_count` の JSON の `scope.pagesReached` は、今もその読み方で数えています。

利用者は、ページ数を知るために `inspect_structure` を呼び直す必要があります。エラーの `next_actions` は `inspect_structure` を案内しますが、ページ数を尋ねた呼び出しに、ページ数を返せるのに返していません。

## What Changes

- get-page-count（ADDED 003）: pdf.js がファイルを開けず、recover がページの木を最後までたどれたときは、`INVALID_PDF` で断らず、たどって届いた葉の数を `pageCount` として返す。JSON の `scope.pageCountSource` に、どちらの読み方の数かを書く。
- get-metadata（ADDED 004）: pdf.js がファイルを開けず、recover がカタログを読めたときは、`INVALID_PDF` で断らず、recover で読めた項目を返す。読んでいない項目は `null` にし、`scope.documentOpen` に pdf.js が開けなかったことを書く。

変えないもの: pdf.js が開けるファイルへの応答（`pageCount` は今までどおり pdf.js の `numPages`）。recover でもカタログを読めないファイル・0 バイトのファイル・PDF でないファイルへの `INVALID_PDF`。鍵を導けない文書への `ENCRYPTED_PDF`。本文・画像・注釈を読むツール（`read_text`・`read_images`・`inspect_annotations` など）の動作。

版の案: minor（断っていた入力に結果を返す。JSON に項目が増える）。

## 人が判断すること

本人はまだ次の点を選んでいません。おすすめの案で書きました。

1. **Markdown（既定）の `get_page_count` も数を返すか。** おすすめ: 返す（数値だけ）。SPEC-READER-GET-PAGE-COUNT-001 は既定の応答を数値だけと決めていて、注記を書く場所がありません。
   - 懸念: 001 は「この数は、ほかのツールが `pages` の範囲を検査するのに使う数と同じ」とも決めています。pdf.js が開けないファイルでは、`pages` を取るツール（`read_text` など）はそもそも読めないので、検査に使う数がありません。003 では、この場合を 001 の対象から外すと書きました。
   - 別案: Markdown では今までどおり `INVALID_PDF` で断り、`next_actions` で JSON での呼び直しを案内する。
2. **ページの木を途中までしかたどれなかったとき。** おすすめ: `pageCount` を `null` にする（成功の応答、`scope.pageTree` は `failed`）。届いた分だけの数を `pageCount` に入れると、実際より少ない数をページ数として渡すことになります。
3. **`get_metadata` で `null` にする項目。** おすすめ: `isLinearized` と `hasSignatures` は `null`（pdf.js の読みに頼っている項目で、recover での読み方をこの変更では作らない）。`title` などの 8 項目・`pdfVersion`・`pageCount`・`isEncrypted`・`isTagged`・`fileSize`・XMP は recover で読む。
   - 別案: `hasSignatures` も recover で読む（`/AcroForm` の `/Fields` を歩く）。`inspect_signatures` と同じ読み方になりますが、範囲が広がります。
4. **`summarize` も同じ扱いにするか。** この変更には入れていません。`summarize` は今も成功の応答を返し、`scope.metadata` が `failed` になります。ページ数を recover から入れるなら、別の変更にします。

条文について: §7.7.3（ページの木）と §14.3.3（文書情報辞書）の原文は、この提案では読み直していません。既存の SPEC-READER-GET-PAGE-COUNT-002 と SPEC-READER-GET-METADATA-001 が引いている条項をそのまま使っています。

実装の前に、pdf.js が開けなくなる条件を絞ります（#155 では、同じ書き換えをした別の検体は pdf.js で開けました）。受入テストの検体は、条件が分かってから `tests/fixtures` のスクリプトで作ります。

1 本の PR で、仕様 → 承認 → 実装 → archive の順に進めます（AGENTS.md）。
