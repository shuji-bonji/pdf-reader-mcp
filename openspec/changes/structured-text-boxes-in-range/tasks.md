# Tasks

## 1. 受入テスト

- [x] 1.1 `tests/e2e/30-structured-text-page-range.test.ts`: `include_bbox` の比較を「矩形を範囲のページに絞り、範囲の外を `boxesOmittedPages` に書いた形」にする。読むページ（入れ物の範囲の外のページを足さない）と `boxesOmittedPages` のテストを足す
- [x] 1.2 変更前の `src/` で、7 件が落ちることを確かめる

## 2. 実装

- [x] 2.1 `src/services/struct-tree-service.ts`: `measureText`・`boxesOf` に範囲のページ、`pagesNeededForText` の `includeBbox`、ページの箱を範囲のページだけ読む
- [x] 2.2 `src/types.ts` の `boxesOmittedPages`、ツールの説明文
- [x] 2.3 S1000D Issue 4.2 で、0.31.1 と時間・メモリー・結果を比べる
- [x] 2.4 README（英語・日本語）・CHANGELOG

## 3. 承認と取り込み（人が判断する）

- [ ] 3.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 3.2 `openspec archive structured-text-boxes-in-range --yes`
