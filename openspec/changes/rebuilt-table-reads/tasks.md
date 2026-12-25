# Tasks

## 1. 仕様

- [x] 1.1 ADDED common-errors 018（`scope.crossReference`）・019（`locate_objects` の `reason`）
- [x] 1.2 ADDED inspect-fonts 002・inspect-catalog 005
- [ ] 1.3 承認のコミット（`approved`・`pr`）

## 2. 実装

- [ ] 2.1 7 ツールの応答に `scope.crossReference`（JSON）と 1 行（Markdown）を足す共通の関数
- [ ] 2.2 `inspect_fonts`: 辿る参照を `missingRecorder` で記録し、欠けがあれば `null` と `scope.fonts`
- [ ] 2.3 `inspect_catalog`: 欠けた参照先を項目ごとに `unreadable`・`missingObjects` で返し、数を `0` にしない
- [ ] 2.4 `locate_objects`: 作り直した表で見つからない番号の `reason`
- [ ] 2.5 受入テスト（018・019・002・005）。修正前のコードで落ちることと、切っていないファイルの応答が変わらないことを確かめる
- [ ] 2.6 ツールの説明文、README（英語・日本語）、CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive rebuilt-table-reads`
