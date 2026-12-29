# Tasks

## 1. 仕様

- [x] 1.1 MODIFIED common-errors 006、MODIFIED inspect-signatures 001、ADDED inspect-signatures 007、ADDED response-limit 010
- [x] 1.2 承認のコミット（`approved`・`pr`）

## 2. 実装

- [x] 2.1 §7.6.4.3.2 の引用を §7.6.4.3 にする（エラーの `hint` と各サービスの文）。受入テストの `7.6.4.3.2` を直す
- [x] 2.2 `search_text` の JSON に `hint` を足す
- [x] 2.3 `inspect_signatures` の数の項目を、鍵を導けない文書と catalog を読めない文書で `null` にする
- [x] 2.4 pdf-trust の SKILL.md と pdf-verify-mcp が `totalFields` を数として使っていないかを確かめる
- [x] 2.5 受入テスト。修正前のコードで落ちることを確かめる
- [x] 2.6 README（英語・日本語）、CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive key-not-derived-responses`
