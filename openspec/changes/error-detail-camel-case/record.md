# 記録: error-detail-camel-case

- 版: 提案の時点で pdf-reader-mcp 0.36.0（main `d09d053`）
- きっかけ: pdf-agent-stack#67（3 サーバーのエラーの形をそろえる）。規約は pdf-agent-stack の `docs/specs/06` §2.3（2026-12-13 の追記）
- 人が判断した箇所（2026-12-13）: `detail` の項目名は verify・writer の camelCase にそろえる。reader は旧名を併記する期間を置く。版は 0.36.1。`file-too-large-exact-bytes`（#86）と一緒に実装する
- 提案を書く前に確かめたこと: `src/` で `detail` に書いている snake_case の項目は 6 つ。`openspec/specs/` でそれらの名前が出る要求は 6 つ（common-errors 009・011、locations 003・004、read-url 004、render-page 004）
- 仕様の確認: この変更は項目名だけで、PDF の条文に当たる点は無い
- `file-too-large-exact-bytes` の「人が判断すること」の決定（2026-12-13 10:36 JST）: 書き方・数字の区切り・011 も一緒に直すことは案のとおり。pdf-agent-stack#67 にまとめる。版は 0.36.1
