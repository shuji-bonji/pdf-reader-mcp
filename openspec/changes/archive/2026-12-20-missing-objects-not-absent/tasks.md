## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [x] 2.1 `tests/e2e/42-missing-objects-not-absent.test.ts` に、手書きの署名付き PDF（カタログ・ページの木・ページ・署名フィールド・署名辞書の順）を 3 通りに切った検体を置く（ページの辞書の途中・相互参照表の前・切らない）
- [x] 2.2 INSPECT-SIGNATURES-004・005、INSPECT-STRUCTURE-010、INSPECT-FONTS-001 の Scenario と、markdown で数を書かないこと

## 3. 実装

- [x] 3.1 `src/services/signature-service.ts`: 相互参照表を作り直したとき（`scope.reconstructed`）、`/Fields`・`/Kids` の参照先が null か読めなければ番号を集め、数を `null`、`scope.signatureFields` を `failed`。どの応答にも `scope.signatureFields` を置く
- [x] 3.2 `src/services/structure-service.ts`: ページの木を辿れず pdfjs でも数えられないとき `totalPages: null`
- [x] 3.3 `src/services/font-service.ts`・`src/tools/tier2/inspect-fonts.ts`: ページの木を辿れたか（`walked`）を返し、辿れなければ数を `null`
- [x] 3.4 `src/utils/formatter.ts`: markdown で数の代わりに `not counted` と書く
- [x] 3.5 README（英・日）、CHANGELOG の `## [Unreleased]`
- [x] 3.6 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [x] 4.1 `npx openspec validate --all && npx spec-ids check` が通る
- [x] 4.2 `openspec archive missing-objects-not-absent --yes`。新しい capability `inspect-fonts` の Purpose を書く
