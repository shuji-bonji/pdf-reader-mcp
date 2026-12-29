# Tasks

## 1. 仕様

- [x] 1.1 ADDED get-page-count 003、get-metadata 004
- [x] 1.2 承認のコミット（`approved`・`pr`）

## 2. 実装

- [x] 2.1 pdf.js が開けなくなる条件を絞り、検体を作るスクリプトを `tests/fixtures` に足す
- [x] 2.2 `get_page_count`: pdf.js が `INVALID_PDF` のとき、recover のページの木の読みに切り替える
- [x] 2.3 `get_metadata`: pdf.js が `INVALID_PDF` のとき、trailer の `/Info`・カタログ・XMP を recover で読む
- [x] 2.4 受入テスト（003・004 の Scenario）。修正前のコードで落ちることを確かめる
- [x] 2.5 ツールの説明文、README（英語・日本語。#155 で足した段落を直す）、CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive page-count-and-metadata-without-pdfjs`
