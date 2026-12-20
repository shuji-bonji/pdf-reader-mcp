# Tasks

## 1. 仕様

- [x] 1.1 MODIFIED 003（ラジオの `/Opt` は祖先から継ぐ・選択フィールドは継がない）と Scenario 2 つ
- [ ] 1.2 承認のコミット（`approved`・`pr`）

## 2. 実装

- [x] 2.1 `radioExports` を `inherited` で読む
- [x] 2.2 受入テスト 2 件（tests/e2e/43-inspect-form）。修正前のコードで「ラジオの /Opt を祖先から継ぐ」が落ちることを確かめた
- [x] 2.3 CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive inherit-button-opt`
