## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）
- [ ] 1.2 pdf-spec-mcp で §7.7.3.3・§12.5.2 Table 166・§12.5.3 Table 167 を引き直す —— 未実施（作業環境で pdf-spec-mcp を使えない）

## 2. 受入テストを先に書く

- [x] 2.1 検体は `tests/fixtures/` ではなく `tests/e2e/annotation-flags-specimens.ts` でオブジェクトの本文から組み立てた（`struct-parents-specimens.ts` と同じ作り）
- [x] 2.2 SPEC-READER-INSPECT-ANNOTATIONS-001・002 の Scenario をテストにし、describe / it の名前に仕様 ID と Scenario 名を書く。落ちることを確かめる

## 3. 実装

- [x] 3.1 `src/services/pdfjs-service.ts` の `analyzeAnnotations` で、注釈を `intent: "any"` で取る。注釈ごとに `annotationFlags`・`annotationFlagNames`
- [x] 3.2 型（`AnnotationInfo`）、Markdown の応答、ツールの説明文、README（英・日）、CHANGELOG（0.37.0）
- [x] 3.3 `analyzeAnnotations` を使うのは `inspect_annotations` だけだった。`checkSignatures` の `getAnnotations()` は Widget を探すので変えていない
- [x] 3.4 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` の A/B —— 未実施（コーパスが作業環境に無い。Mac で回す）
- [x] 4.2 `npx openspec validate --all && npx spec-ids check` が通る
- [x] 4.3 `openspec archive annotation-flags --yes`。新しい capability なので、archive の後に正本の先頭へ front matter を書き足す
