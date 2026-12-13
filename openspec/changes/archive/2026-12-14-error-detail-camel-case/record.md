# 記録: error-detail-camel-case

- 版: 提案の時点で pdf-reader-mcp 0.36.0（main `d09d053`）
- きっかけ: pdf-agent-stack#67（3 サーバーのエラーの形をそろえる）。規約は pdf-agent-stack の `docs/specs/06` §2.3（2026-12-13 の追記）
- 人が判断した箇所（2026-12-13）: `detail` の項目名は verify・writer の camelCase にそろえる。reader は旧名を併記する期間を置く。版は 0.36.1。`file-too-large-exact-bytes`（#86）と一緒に実装する
- 提案を書く前に確かめたこと: `src/` で `detail` に書いている snake_case の項目は 6 つ。`openspec/specs/` でそれらの名前が出る要求は 6 つ（common-errors 009・011、locations 003・004、read-url 004、render-page 004）
- 仕様の確認: この変更は項目名だけで、PDF の条文に当たる点は無い
- `file-too-large-exact-bytes` の「人が判断すること」の決定（2026-12-13 10:36 JST）: 書き方・数字の区切り・011 も一緒に直すことは案のとおり。pdf-agent-stack#67 にまとめる。版は 0.36.1
- 仕様と提案のずれ（2026-12-13）: 最初は既存の 6 つの要求の項目名も MODIFIED で書き替えたが、009・011 が `file-too-large-exact-bytes` と重なり、`spec-ids check` が「採番の衝突」で終了コード 1 を返した。6 つは書き替えず、012 の追加だけにした。旧名を外す変更で書き替える
- 実装（2026-12-14）: 投げる側は新しい名前だけを書き、旧名は `src/errors.ts` の `makeError` の 1 か所（`withLegacyDetailNames`）で足す
- 実装を外して受入テストが落ちることを確かめた（012 の 3 件。「example のキーは引数の名前のまま」は、変えないことを確かめる Scenario なので、実装を外しても通る）
- 仕様と実装のずれ: **snake_case の項目は 6 つではなく 7 つあった。** `read_url` が転送先で断るときの `redirected_from`（`src/services/url-fetcher.ts`）を、提案の表に入れていなかった。012 の 1 文目（「`detail` の中の項目名は camelCase で書く」）に合わせて `redirectedFrom` でも返し、旧名も残した。012 の「名前を変えた 6 項目」という文は 7 項目が正しい。旧名を外す変更で直す。`env_var` は、`FILE_TOO_LARGE` のほかに `read_url` の `DESTINATION_NOT_PUBLIC` にも出ていた（同じ名前なので項目の数は変わらない）
- 確かめていないこと: `scripts/golden.mjs` の A/B
