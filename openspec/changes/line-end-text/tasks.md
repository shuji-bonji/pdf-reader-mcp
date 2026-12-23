# Tasks

## 1. 仕様

- [x] 1.1 ADDED 001（read_text・search_text は行の最後の項目の文字も返す）
- [x] 1.2 ADDED 002（extract_structured_text・extract_tables は 1 つの marked-content の中のすべての行を返す）
- [x] 1.3 ADDED 003（includeBbox の矩形は行の最後の項目も覆う）
- [x] 1.4 ADDED 004（/ActualText の置き換えの中の項目は、行の最後でも置き換えの文字だけを返す）
- [ ] 1.5 承認のコミット（`approved`・`pr`）

## 2. 実装

- [x] 2.1 `foldActualText` が `hasEOL: true` の項目の文字を残す
- [x] 2.2 `buildIdToTextMap` が文字を残し、その後に行の変わり目の印を置く
- [x] 2.3 `buildIdToBoxMap` が `hasEOL: true` の項目の範囲を測る
- [x] 2.4 受入テスト（001〜004 の Scenario）と単体テスト。修正前のコードで落ちることを確かめる
- [x] 2.5 CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive line-end-text`
