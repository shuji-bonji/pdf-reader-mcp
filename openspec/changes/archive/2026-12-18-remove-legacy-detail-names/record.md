# 記録: remove-legacy-detail-names

- 版: 提案の時点で pdf-reader-mcp 0.36.1（main `cf52f86`）。実装は 0.37.0 の案
- きっかけ: pdf-agent-stack#67。`error-detail-camel-case` が「旧名は次の minor で外す」と決めていた
- 人が判断した箇所（2026-12-18）: 旧名を外すことの承認（#99）。版は 0.37.0
- 外す条件の確認: pdf-read 0.2.7・pdf-trust 0.9.1・pdf-publish 0.9.0 と、pdf-agent-stack のサイトの `reference/error-codes`（#76）が新しい名前を先に読む。GitHub のコード検索（2026-12-18）で、pdf-agent-pipeline・Skill 3 つ・pdf-specialist-plugin に、旧名 7 語を名指しで読む箇所は無かった
- 仕様と提案のずれ: 最初は 012 を MODIFIED にしたが、Scenario の名前が変わるため `openspec validate --strict` が止めた。012 を REMOVED、013 を ADDED にした。`error-detail-camel-case` の記録にある「7 項目が正しい」は、013 の本文で 7 つを並べて直した
- 実装（2026-12-18）: `src/errors.ts` の `LEGACY_DETAIL_NAMES`・`withLegacyDetailNames` と旧名の型を外した。投げる側は 0.36.1 から新しい名前だけを書いていたので、変えたのはこの 1 か所だけ
- 受入テストを先に書き替え、実装の前に落ちることを確かめた（e2e の 4 ファイルで 7 件）
- 環境のせいで落ちるテスト: `tests/e2e/31-read-url-destination.test.ts` の「大文字と末尾の点の違いは同じホストとする」は、この変更の前の main でも作業環境（クラウドのコンテナー）で落ちる。この変更とは関係しない
- 確かめていないこと: `scripts/golden.mjs` の A/B
