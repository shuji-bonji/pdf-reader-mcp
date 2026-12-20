## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [ ] 2.1 e2e に、`/AcroForm` の無い署名付きの検体と、`/AcroForm` はあるが署名のウィジェットが `/Fields` から届かない検体を足し、002・003 の Scenario をテストにする。describe / it の名前に仕様 ID と Scenario 名を書く

## 3. 実装

- [ ] 3.1 `src/services/signature-service.ts` で、フォームの木で通った辞書の番号を集め、各ページの `/Annots` の `/FT /Sig` のウィジェットのうち木から届かないものを `signaturesOutsideForm` に入れる（`/Parent` をたどる深さと循環の見張りは `walkFields` と同じ）
- [ ] 3.2 `src/types.ts`・markdown の整形・`note`
- [ ] 3.3 README（英・日）と CHANGELOG の `## [Unreleased]`
- [ ] 3.4 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `npx openspec validate --all` と `npx spec-ids check`
- [ ] 4.2 `npm test`・`npm run test:e2e`・`npm run typecheck`・`npm run check`
