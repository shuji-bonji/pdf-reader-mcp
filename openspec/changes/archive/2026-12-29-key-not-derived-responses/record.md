# Record

- 見つけた経緯: 公開版 0.53.0 の試用（2026-12-27〜29 JST）。#156 の 1・4・5
- 本人の承認: 620587f・1b3b722（2026-12-29 JST）
- 実装: 鍵の導出の条項の引用を §7.6.4.3.2 から §7.6.4.3 にした（`src` の 13 か所）。`search_text` は `maxResults` で切ったとき、JSON の `hint` に続きの取り方を書く（`src/tools/tier1/search-text.ts`）。`inspect_signatures` は、鍵を導けない文書と catalog を読めない文書で `totalFields`・`signedCount`・`unsignedCount`・`fields` を `null` にする（`src/services/signature-service.ts`）
- 使う側の確認: pdf-trust・pdf-read・pdf-publish の SKILL.md と pdf-verify-mcp の `src` は、`inspect_signatures` の `totalFields` を使っていない（grep で 0 件）
- 条文: §7.6.4.3 の下位の節の割り当て（R4 以前が §7.6.4.3.2、R6 が §7.6.4.3.3）は、2026-12-25 に Mac の pdf-spec-mcp 0.15.0 で確かめた結果を使っている。今回は読み直していない
- 確認: 受入テスト（tests/e2e/24 の SPEC-READER-INSPECT-SIGNATURES-007 の 3 件、SPEC-READER-RESPONSE-LIMIT-010 の 2 件、tests/e2e/18・15・11 の引用の検査）は、修正前の `src` で 6 件落ち、修正後に通った
