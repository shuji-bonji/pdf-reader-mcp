# Tasks

## 0. 前提

- [x] 0.1 人の依頼（2026-12-12、公開版の動作確認で見つけた軽微な点 2 を直す）。ブランチは `fix/clearer-refusals`。`src/services/locations.ts` は pdf-writer-mcp の同名の変更と同じファイル

## 1. 受入テスト

- [x] 1.1 `tests/e2e/32-locations.test.ts` に 002 の Scenario を 2 件足す
- [x] 1.2 `src/` を変える前の状態で、足した 2 件が落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/services/locations.ts` の `resolveReadPath`: 相対パスがリンクで外に出た場所があり、どこにも一致しなければ `OUTSIDE_LOCATIONS` で断る（pdf-writer-mcp から写す）
- [x] 2.2 CHANGELOG

## 3. 確認

- [x] 3.1 test、typecheck、check、build、`openspec validate --all`、`spec-ids check` が終了コード 0
- [ ] 3.2 proposal.md に `approved` と `pr` を書き、`openspec archive clearer-refusals --yes` を行う（人）
- [ ] 3.3 `npm version patch`（0.35.1）、署名、push、タグ、公開（人）
