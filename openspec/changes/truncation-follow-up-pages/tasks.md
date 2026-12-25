# Tasks

## 1. 仕様

- [x] 1.1 REMOVED 001 → ADDED 009、MODIFIED 005（`omittedPages` に、一部を返したページを入れる。`partlyReturnedPages`）
- [x] 1.2 ADDED 006（同じ応答になる呼び直しを案内しない）
- [x] 1.3 ADDED 007・008（`extract_structured_text` の `extractability`）
- [ ] 1.4 承認のコミット（`approved`・`pr`）

## 2. 実装

- [ ] 2.1 `src/utils/response-limit.ts` の `pagesFor`: 返した要素のページを引かない。`partlyReturnedPages` を書く
- [ ] 2.2 案内（`pagesHint`）: 読んだページの全体と `omittedPages` が同じときの文
- [ ] 2.3 `extract_structured_text`: `elements` を切るときに `extractability` を先に絞る。`extractability` だけを切ったときの `scope` と `hint`
- [ ] 2.4 受入テスト（009・005 の変えた Scenario、006〜008。001 のテストの ID を 009 に変える）。修正前のコードで落ちることを確かめる
- [ ] 2.5 試用の検体（60 個の表・138 ページ）で、`omittedPages` をたどって全部の要素が集まることを確かめる
- [ ] 2.6 ツールの説明文（tools/list）と README（英語・日本語）、CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive truncation-follow-up-pages`
