# Tasks

## 1. 仕様

- [x] 1.1 ADDED 001（readStructTree で読み、reader の読み方を当てる）
- [x] 1.2 ADDED 002（2 か所に現れる要素は最初の 1 か所だけ読む）
- [x] 1.3 ADDED 003（同じファイルの構造木は 1 度だけ読む）
- [x] 1.4 ADDED 004（取り置きの上限と、止める環境変数）
- [ ] 1.5 承認のコミット（`approved`・`pr`）

## 2. 実装

- [ ] 2.1 依存を上げる（normativepdf 0.15.0、`@normativepdf/recover` の recover#7 を入れた版）。`npm ls normativepdf` が 1 つであることを確かめる
- [ ] 2.2 `walkStructTree` を `readStructTree` の上に載せ替える
- [ ] 2.3 取り置き（鍵・上限・環境変数）。取り置いた木を呼び出し側が書き換えないことを確かめる
- [ ] 2.4 受入テスト（001〜004 の Scenario）。載せ替え前のコードに当てて、002 が落ち 001 が通ることを確かめる
- [ ] 2.5 コーパスと S1000D Issue 4.2 で、0.47.1 と戻り値が同じことを確かめる。同じツールを順と回数を変えて呼ぶ
- [ ] 2.6 S1000D で 1 回目と 2 回目の時間、プロセスのメモリーを測り、CHANGELOG に書く
- [ ] 2.7 README・README.ja（環境変数）、CHANGELOG（[Unreleased]）

## 3. 取り込み

- [ ] 3.1 承認の後に `openspec archive read-struct-tree`
