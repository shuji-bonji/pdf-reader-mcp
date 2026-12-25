---
approved: 2026-12-25
pr: 150
implementation: required
targets: [common-errors, inspect-fonts, inspect-catalog]
---

# Proposal

## Why

pdf-reader-mcp#148 の残りです。0.49.0 は、途中で切れたファイル（`startxref` が無く、recover が相互参照表を作り直して読むファイル）について「カタログを読めたら結果を返してよい。読めなかったものを `0`・`false`・空の一覧で答えない」と決めました（SPEC-READER-COMMON-ERRORS-003）。`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize` の 7 ツールは、作り直した表で読んだことを応答にどう書くかが未定のままです。

main（09f91d7、0.49.0）で測りました。検体は pdf-writer-mcp で作った 4 ページのタグ付き PDF（87,750 バイト）を 30%・60% で切ったものと、1 ページの PDF（12,086 バイト）を 30%・90% で切ったものです。どれも recover の `scope.reconstructed` が `true` です。

| ツール | いまの応答 | 事実と違う点 |
| --- | --- | --- |
| `inspect_fonts` | 30%・60% で `totalFontCount: 1`。`scope` なし | 99% で切ったファイルでは 2。フォント辞書がファイルに無いフォントを、数えずに飛ばしている |
| `inspect_catalog` | `outlines` が `unreadable`、理由は "/Outlines is null, not a dictionary"。`embeddedFiles` は `count: 1`・`unreadable: 1`。`scope` なし | `/Outlines` は参照で、参照先がファイルに無い。null と書かれているのではない。数を返す項目（`names.dests` など）が、参照先の無いときに `0` を返すかは、この検体では測れていない（検体に名前付きの行き先が無い）。実装のときに検体を作って確かめる |
| `locate_objects` | ファイルに無い番号に `found: false`、理由は "An object freed by a later revision is expected to look like this." | 解放されたのではなく、切れた位置より後ろにあった |
| `inspect_structure` | `objectStats.totalObjects: 14`（30%）。`scope` なし | 数は切れた位置までのオブジェクトの数。それを伝える項目が無い |
| `read_text`・`search_text`・`summarize` | `text`・`matches`・`metadata` などは `null`、`scope` の項目は `failed`・`INVALID_PDF` | 値は 003 どおり。相互参照表を作り直したことは書いていない |

## What Changes

- common-errors（ADDED 018）: 7 ツールは、相互参照表を作り直して読んだファイルの結果を返すとき、`scope.crossReference` に `{ status: "rebuilt", reason }` を書く。`reason` は、recover が相互参照表を読めなかった理由の文（例: "no startxref keyword found (§7.5.5) (at byte 26325)"）。Markdown の応答には同じ内容を 1 行書く。相互参照表を書かれたとおりに読めたファイルでは、この項目を書かない。
- common-errors（ADDED 019）: `locate_objects` は、相互参照表を作り直して読んだファイルで番号が見つからないとき、`reason` に「後の版で解放された」と書かず、ファイルが途中で切れていてその番号のオブジェクトが読めた範囲に無いことを書く。`found` は `false` のまま。
- inspect-fonts（ADDED 002）: 相互参照表を作り直して読んだファイルで、フォントを数えるときに辿る参照の参照先がファイルに無いときは、`fonts`・`totalFontCount`・`embeddedCount`・`subsetCount` を `null` にし、`scope.fonts` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }` にする。
- inspect-catalog（ADDED 005）: 同じファイルで、項目を読むときに辿る参照の参照先がファイルに無いときは、その項目を `{ status: "unreadable", reason, missingObjects }` にする。`reason` に「null と書かれている」とは書かない。数を返す項目（`names.dests`・`names.javaScript`・`associatedFiles`・`embeddedFiles.count`）は、読めなかったときに `0` を返さない。

変えないもの: 相互参照表を書かれたとおりに読めるファイルの応答（1 文字も変わらない）。`read_text`・`search_text`・`summarize` の値（今も `null` と `failed`）。`inspect_structure` の `objectStats` の数え方。0.49.0 までに直した 6 ツール（`inspect_form`・`inspect_signatures`・`inspect_struct_parents`・`inspect_tags`・`extract_tables`・`extract_structured_text`）の応答。

この変更に入れないもの:

- 古い `startxref` から読めたファイル（recover の `recovered` が `true` で `reconstructed` が `false`。相互参照表の位置が壊れたファイルなど）。相互参照表は作り直していない。
- 増分更新の途中で切れ、前の版の `startxref` と `%%EOF` が残っているファイル。recover は前の版を書かれたとおりに読み（`recovered: false`）、切れた増分があることを返さない。測った検体（署名つき 4 ページを 90%・99% で切ったもの）がこれに当たる。reader だけでは見分けられないので、別の Issue にする。
- `summarize` の `scope.xmpDeclarations` が `INTERNAL_ERROR` になる点（#148 に記載）。

版の案: 0.50.0（minor。応答に項目が増える）。

## 人が判断すること

おすすめの案で書きました。承認のときに選び直せます。

1. **`scope.crossReference` を書くのは、作り直したときだけにするか。** おすすめ: 作り直したときだけ。読めたファイルの応答が変わらず、応答の上限（25,000 文字）も使わない。別案は、いつも書く（読めたときは `{ status: "read" }`）。項目が無いことを「確かめていない」と読まれる余地が無くなるが、7 ツールの全部の応答が変わる。
2. **0.49.0 までに直した 6 ツールにも `scope.crossReference` を書くか。** おすすめ: この変更では書かない（コーディネーターから受けた範囲が 7 ツール）。6 ツールは、欠けがあるときに `missingObjects` を書くが、欠けが無いときは作り直したことを書かない。そろえるなら、次の変更で 018 の対象を広げる。
3. **`inspect_fonts` で、読めたフォントだけを返すか。** おすすめ: 返さない（一覧と数を `null`）。`inspect_form`・`inspect_tags` と同じ形で、欠けた一覧を全体として読まれることを防ぐ。別案は、読めたフォントを返して数を `null` にする形。
4. **`inspect_catalog` は項目ごとに `unreadable` にするか、全体を断るか。** おすすめ: 項目ごと。このツールはすでに項目ごとに `status` を持っていて、読めた項目（例: `/Lang`、暗号化の有無）はそのまま役に立つ。

1 本の PR で、仕様 → 承認 → 実装 → archive の順に進めます。
