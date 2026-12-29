# Record

- 見つけた経緯: 公開版 0.53.0 の試用（2026-12-27〜29 JST）。#155 の案 B
- 本人の承認: 620587f・1b3b722（2026-12-29 JST）
- pdf.js が開けなくなる条件（tasks 2.1）: pdf-lib が書いた、カタログがオブジェクトストリームの中にあるファイルで、最後の `startxref` の値を 0 にする、または `startxref` の行から後ろを切ると、pdf.js は `Invalid Root reference.` で開けず、`@normativepdf/recover` はカタログまで読めた。相互参照表が従来の形（`xref` の表）のファイルは、`startxref` を 0 にしても pdf.js が開けた。先頭に 1 行足して全部の位置をずらしたファイルも pdf.js が開けた。ほかの条件があるかは調べていない
- **承認の後に仕様の文を直した点**: 承認時の文は「相互参照表を作り直した読みで」と書き、Scenario の THEN に `scope.crossReference.status` は `rebuilt` を入れていた。上の検体では、recover は表を作り直さず、ファイルの中の相互参照ストリームを探して読む（`DocumentScope.reconstructed` は `false`）ので、`scope.crossReference` は付かない。pdf.js が開けず、かつ recover が表を作り直すファイルは作れなかった。要求の文を「pdf.js を使わない読み（`@normativepdf/recover`）で」に、Scenario の WHEN を検体の形に直し、THEN から `scope.crossReference` を外した。`get_page_count` には「ページの木を最後までたどれない」の Scenario を足した
- 検体: 受入テストの中で pdf-lib で組む（`tests/fixtures` にスクリプトは足していない）
- 実装: `get_page_count` は `loadDocument` が `INVALID_PDF` のとき `pageCountWithoutPdfjs` に切り替える（`src/tools/tier1/get-page-count.ts`）。`/Kids` を歩き、読めない子が 1 つでもあれば `pageCount` を `null` にする。`get_metadata` は `getMetadata` が `INVALID_PDF` のとき `getMetadataWithoutPdfjs`（`src/services/metadata-without-pdfjs.ts`）に切り替える。`pdfVersion` はヘッダーとカタログの `/Version` の後のほう、`isTagged` はカタログの `/MarkInfo /Marked`
- 仕様に書いていない応答の形: `get_page_count` は、`pageCount` が `null` のとき、`responseFormat` が Markdown でも JSON の形で返す（数値だけの本文に書ける値が無いため）。`get_metadata` の Markdown は、読んでいない 2 項目の行を書かず、pdf.js が開けなかったことを 1 行足す
- 条文: §7.7.3（ページの木）・§14.3.3（文書情報辞書）・§7.5.2（ヘッダーと `/Version`）は、今回は原文を読み直していない（クラウドに仕様書が無い）
- 確認: 受入テスト（tests/e2e/24 の SPEC-READER-GET-PAGE-COUNT-003 の 5 件、SPEC-READER-GET-METADATA-004 の 4 件）のうち 6 件は修正前の `src` で落ち、修正後に 9 件とも通った。落ちない 3 件は「カタログを読めないファイルは INVALID_PDF」の 2 件と、get_metadata の「pdf.js が開けるファイルは今までどおり」
