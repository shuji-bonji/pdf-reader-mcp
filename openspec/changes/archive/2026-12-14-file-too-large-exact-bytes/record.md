# 記録: file-too-large-exact-bytes

- 版: 提案の時点で pdf-reader-mcp 0.36.0（main `9f0f69e`）。OpenSpec 1.14.1
- きっかけ: #86（Grok Build の評価の追加の測定。0.32.0 で測った文）
- 提案を書く前に確かめたこと（2026-12-13）: `formatMib` は `Number((bytes / MIB).toFixed(1))` で、209,716,037 バイトも 209,715,200 バイトも `200 MiB` になる。呼んでいるのは `fileTooLargeError` と `wholeReadTooLargeError` の 4 か所
- 仕様の確認: この変更はエラーの文の書き方だけで、PDF の条文に当たる点は無い（上限が PDF の形式の制限でないことは、009 が ISO 32000-2 Annex C を引いて書いている。変えていない）
- 人が判断した箇所（2026-12-13 10:36 JST）: 1 書き方は案のとおり（バイト数 + 括弧の MiB）。2 数字の区切りは 3 桁ごとのコンマ。3 011 も一緒に直す。4 pdf-agent-stack#67 にまとめる（`error-detail-camel-case` と同じ実装の PR）。5 版は 0.36.1
- 実装（2026-12-14）: `src/utils/error-handler.ts` の `formatMib` を `formatSize` に替えた。1,048,577 バイトちょうどの PDF は、詰め物の長さを合うまで直して作れた（`tests/e2e/26-file-size-limit.test.ts` の `pdfOfSize`）
- 実装を外して受入テストが落ちることを確かめた（009 の 3 件と 011 の 1 件）
- 仕様と実装のずれ: なし
