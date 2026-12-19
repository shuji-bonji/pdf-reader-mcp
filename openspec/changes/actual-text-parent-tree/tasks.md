## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [ ] 2.1 SPEC-READER-ACTUAL-TEXT-001〜004 の Scenario をテストにする（pdf-lib で検体を作る。親ツリーの配列から MCID の項目を抜いた検体、`StructParents` の無いページの検体を含む）。describe / it の名前に仕様 ID と Scenario 名を書く。落ちることを確かめる

## 3. 実装

- [ ] 3.1 範囲のページの `StructParents` で親ツリー（normativepdf の `readParentTree`）を引き、`P` を辿って `/ActualText` の対応表を作る。鍵の形は今の `buildStructActualTextMap` と同じ（`p<ページのオブジェクト番号>R_mc<MCID>`）
- [ ] 3.2 003 の条件で全体の走査（`buildStructActualTextMap`）に戻す
- [ ] 3.3 `scope.actualText` を `read_text`・`search_text` の JSON と Markdown に足す
- [ ] 3.4 説明文・README（英・日）・CHANGELOG の `## [Unreleased]`
- [ ] 3.5 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` で、0.40.0 の結果との差が 0 であることを確かめる
- [ ] 4.2 S1000D Issue 4.2 で `read_text`・`pages: "1500"`・`"1500-1502"`・`"1-100"`・`"1-200"` の時間を測り、しきい値を確かめる（手元の Mac。検体はクラウドに無い）
- [ ] 4.3 `npx openspec validate --all && npx spec-ids check` が通る
- [ ] 4.4 `openspec archive actual-text-parent-tree --yes`。actual-text の spec に front matter（`kind: common`）と Purpose を足す
