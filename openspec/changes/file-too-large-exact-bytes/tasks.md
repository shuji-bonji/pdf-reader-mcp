## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）。「人が判断すること」の 1〜5

## 2. 受入テストを先に書く

- [ ] 2.1 1,048,577 バイトの PDF（1 MiB の上限を 1 バイト超える）を作る
- [ ] 2.2 SPEC-READER-COMMON-ERRORS-009 の 2 件（既存の 1 件の `error` の期待を書き替える、新しい Scenario を足す）と 011 の 1 件を書き、落ちることを確かめる

## 3. 実装

- [ ] 3.1 `src/utils/error-handler.ts` の `fileTooLargeError`・`wholeReadTooLargeError` の文
- [ ] 3.2 README（英・日）に `FILE_TOO_LARGE` の文の例があれば合わせる。CHANGELOG
- [ ] 3.3 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` の A/B（`FILE_TOO_LARGE` の `error` 以外は変わらない）
- [ ] 4.2 CI と同じ一覧、`openspec validate --all`、`spec-ids check`
- [ ] 4.3 `openspec archive file-too-large-exact-bytes --yes`（実装の PR で）
