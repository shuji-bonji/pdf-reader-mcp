# 記録: missing-objects-not-absent

- 版: 実装の時点で pdf-reader-mcp 0.43.0（main `cd3ecd6`）。版は proposal の案どおり 0.44.0（リリース時に決める）
- きっかけ: pdf-agent-stack#79。仕様 PR は #126（2026-12-20 承認・マージ）
- 受入テスト: `tests/e2e/42-missing-objects-not-absent.test.ts`（10 件）。実装（`src/`）を main に戻すと 8 件が落ちる。通る 2 件は、壊れていない文書の数（`totalPages: 1`・`totalFontCount: 0`）で、元の実装でも同じ値になる
- 公開版の検体での確認（署名付きの検体を先頭 200 バイト・50%・90% で切った 3 つ、`/tmp/cut`）: 200 バイトは `inspect_signatures` が `totalFields: null`・`missingObjects: [4]`、`inspect_structure` が `totalPages: null`、`inspect_fonts` が `null`。50%・90% は署名フィールドまで読め、`totalFields: 1`・`scope.signatureFields.status: "read"`
- §7.3.10 の確認: クラウドから pdf-spec-mcp に届かず、原文は引けていない。normativepdf の `PdfDocument.get` のコメント（「A deleted object reads as the null object, which is what §7.3.10 says a reference to a free entry means.」）と、`@normativepdf/recover` の `tryResolve` の説明（`null` は「未定義の間接参照」= 観測できた事実）は、同じ読み方をしている。手元で条文を確かめる作業は残っている
- 鍵を導けない暗号化文書: ページの木を辿れないので、`inspect_structure` の `totalPages` と `inspect_fonts` の数も `null` になる（0.43.0 までは `0`）。010・001 の文の範囲で、テストは足していない（`tests/e2e/locked-specimens.ts` の検体で `totalPages: null`・`walked: false` を確かめた）
- 仕様と実装のずれ: 無し。`compare_structure` は `totalPages` を文字列にして比べるので、辿れなかった側は `null` と表示される（この変更の対象外）
- 既知の落ち: `tests/e2e/31-read-url-destination.test.ts` の 1 件は、このサンドボックスでは main でも落ちる（名前解決の環境による）
