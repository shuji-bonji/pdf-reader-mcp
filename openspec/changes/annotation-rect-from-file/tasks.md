## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [ ] 2.1 SPEC-READER-INSPECT-ANNOTATIONS-004 の Scenario をテストにする（pdf-lib で検体を作る）。describe / it の名前に仕様 ID と Scenario 名を書く。落ちることを確かめる
- [ ] 2.2 `/AP` の無い FreeText・Square などで、pdfjs が矩形を置き換えるかを確かめ、置き換えがあればテストに足す

## 3. 実装

- [ ] 3.1 注釈辞書の `/Rect` を読み、並べ直して `rect` にする（`object-locator.ts` の `normaliseRect` と同じ並べ方。共有できれば共有する）
- [ ] 3.2 説明文・README（英・日）の `rect` の記述
- [ ] 3.3 CHANGELOG の `## [Unreleased]`
- [ ] 3.4 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `npx openspec validate --all && npx spec-ids check` が通る
- [ ] 4.2 `openspec archive annotation-rect-from-file --yes`。inspect-annotations の Purpose に `rect` を足す
