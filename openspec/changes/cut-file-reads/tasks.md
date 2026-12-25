# Tasks

## 1. 仕様

- [x] 1.1 MODIFIED common-errors 003（断る条件を「カタログを読めないとき」にする）
- [x] 1.2 ADDED inspect-tags 005・extract-tables 004・extract-structured-text 007
- [ ] 1.3 承認のコミット（`approved`・`pr`）

## 2. 実装

- [ ] 2.1 構造木を読むときに、作り直した相互参照表のときだけ、辿る参照の参照先を `missingRecorder` で記録する
- [ ] 2.2 `inspect_tags`・`extract_tables`・`extract_structured_text` の応答（`null` と `scope`・`note`）
- [ ] 2.3 受入テスト: タグ付き PDF を 30%・60%・90% で切った検体。修正前のコードで落ちることを確かめる
- [ ] 2.4 e2e 18 の 003 の検体の説明を「カタログより前で切れたファイル」に直す
- [ ] 2.5 ツールの説明文と README（英語・日本語）、CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive cut-file-reads`
