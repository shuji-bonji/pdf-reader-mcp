# Record

- 版の案: 0.45.1
- 見つけた経緯: #93 のコメントを条文と照らしたとき、Table 230 の `Opt` が inheritable だと気づいた（2026-12-20）
- 人が判断した箇所: 修正 PR を作ること（本人、2026-12-20 23:50 JST）。writer も直す（本人、23:53 JST、pdf-writer-mcp#94）。承認コミット 0f95399
- 仕様と実装のずれ: 0.45.0 の仕様（003）は `/Opt` をどこから読むかを書いておらず、実装は writer に合わせてフィールド自身だけを読んでいた
- 確認: `npx vitest run tests/e2e/43-inspect-form.test.ts` 20 件通過。`npm test` は 838 件通過、1 件（SPEC-READER-READ-URL-004、サンドボックスで main でも落ちる）
