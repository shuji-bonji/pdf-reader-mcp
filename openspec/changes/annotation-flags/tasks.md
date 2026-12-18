## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）
- [ ] 1.2 pdf-spec-mcp で §7.7.3.3・§12.5.2 Table 166・§12.5.3 Table 167 を引き直す

## 2. 受入テストを先に書く

- [ ] 2.1 `tests/fixtures/create-e2e-fixtures.ts` に、`F` が 36・28・6・4100 の注釈と `F` の無い注釈を持つ検体を足す
- [ ] 2.2 SPEC-READER-INSPECT-ANNOTATIONS-001・002 の Scenario をテストにし、describe / it の名前に仕様 ID と Scenario 名を書く。落ちることを確かめる

## 3. 実装

- [ ] 3.1 `src/services/pdfjs-service.ts` の `analyzeAnnotations` で、注釈を `intent: "any"` で取る。注釈ごとに `annotationFlags`・`annotationFlagNames`
- [ ] 3.2 型（`AnnotationInfo`）、Markdown の応答、ツールの説明文、README（英・日）、CHANGELOG（0.37.0）
- [ ] 3.3 `summarize` など `analyzeAnnotations` を使うツールの値の変わり方を確かめ、CHANGELOG に書く
- [ ] 3.4 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` の A/B（NoView・Invisible の注釈を持つ文書だけが変わる）
- [ ] 4.2 `npx openspec validate --all && npx spec-ids check` が通る
- [ ] 4.3 `openspec archive annotation-flags --yes`。新しい capability なので、archive の後に正本の先頭へ front matter を書き足す
