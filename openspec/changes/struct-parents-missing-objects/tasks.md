# Tasks

## 1. 仕様

- [x] 1.1 ADDED 007（辿る先がファイルに無いときは数を null にする）
- [x] 1.2 ADDED 008（scope.structParents）
- [ ] 1.3 承認のコミット（`approved`・`pr`）

## 2. 実装

- [ ] 2.1 `inspectStructParents` で、作り直した相互参照表のときだけ、辿る参照の参照先を `missingRecorder` で記録する
- [ ] 2.2 `scope.structParents` を足す（`StructParentsReport` の型、markdown の出力）
- [ ] 2.3 受入テスト（007・008 の Scenario）。修正前のコードで 007 が落ちることを確かめる
- [ ] 2.4 ツールの説明文（tools/list）と README（英語・日本語）
- [ ] 2.5 CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive struct-parents-missing-objects`
