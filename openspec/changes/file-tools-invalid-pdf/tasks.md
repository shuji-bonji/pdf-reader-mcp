# Tasks

## 1. 仕様

- [x] 1.1 MODIFIED 003（0 バイトと PDF でないファイルは 19 ツール、途中で切れたファイルは 17 ツール）と Scenario 1 つ
- [x] 1.2 ADDED 017（途中で切れたファイルを読む 2 つのツール）
- [ ] 1.3 承認のコミット（`approved`・`pr`）

## 2. 実装

- [x] 2.1 受入テスト（tests/e2e/18-common-errors）: 0 バイトと PDF でないファイルに 2 つのツールを足す、017 の Scenario 2 つ（カタログより前で切れた・後で切れた）を足す
- [x] 2.2 tests/tier1/tools-list.test.ts のコメントの数を 20 にする
- [x] 2.3 CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive file-tools-invalid-pdf`
- [ ] 3.2 common-errors の Purpose の「18 ツール」を「20 ツール」にする
