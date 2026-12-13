## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）
- [ ] 1.2 `file-too-large-exact-bytes`（承認済み）と同じブランチで実装する

## 2. 受入テストを先に書く

- [ ] 2.1 SPEC-READER-COMMON-ERRORS-012 の 4 件を書き、落ちることを確かめる
- [ ] 2.2 009・011、LOCATIONS-003・004、READ-URL-004、RENDER-PAGE-004 の既存のテストの項目名を書き替える（`detail` を完全一致で見ているものは、両方の名前を持つ形に）
- [ ] 2.3 `file-too-large-exact-bytes` の受入テスト（tasks.md の 2）

## 3. 実装

- [ ] 3.1 `src/utils/error-handler.ts`・`src/services/locations.ts`・`src/services/page-renderer.ts` の `detail`（新しい名前と旧名）
- [ ] 3.2 `file-too-large-exact-bytes` の実装（文）
- [ ] 3.3 README（英・日）、CHANGELOG（0.36.1。旧名は 0.37.0 で外すと書く）
- [ ] 3.4 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` の A/B（エラーの `detail` と `FILE_TOO_LARGE` の `error` 以外は変わらない）
- [ ] 4.2 CI と同じ一覧、`openspec validate --all`、`spec-ids check`
- [ ] 4.3 `openspec archive file-too-large-exact-bytes --yes` の後に `openspec archive error-detail-camel-case --yes`
