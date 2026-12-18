## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）。「人が判断すること」の 1〜4

## 2. 受入テストを先に書く

- [ ] 2.1 しおりが多い合成 PDF で、上限で切れた `inspect_catalog` の応答の `outlines.truncated` が `true` になることを確かめる（今は落ちる）
- [ ] 2.2 注釈が多い合成 PDF で、切れた `inspect_annotations` の応答に `scope.notReturnedPages` があり、`truncation.omittedPages` と同じ値であることを確かめる（今は落ちる）
- [ ] 2.3 構造木の要素が多い合成 PDF で、`roles` なしの `extract_structured_text` が切れたときに `omittedPages` と `scope.notReturnedPages` を返すことを確かめる（今は落ちる）
- [ ] 2.4 `inspect_tags` の応答に `scope.structureTree` があり、鍵を導けない文書では `failed` であることを確かめる
- [ ] 2.5 6 ツールを横断するテスト（「人が判断すること」の 3）

## 3. 実装

- [ ] 3.1 `response-limit.ts`: 要素の `pages` を子孫まで見て数える
- [ ] 3.2 `inspect-catalog.ts`: 切ったあとの `outlines.truncated` と次の `outlineStart`
- [ ] 3.3 `inspect-annotations.ts`・`inspect-tags.ts`: `scope` を組む
- [ ] 3.4 説明文と README（英・日）、CHANGELOG
- [ ] 3.5 実装を戻して 2 のテストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `npm test`・`npm run test:e2e`・`npm run check`・`npm run typecheck`、`openspec validate --all`、`spec-ids check`
