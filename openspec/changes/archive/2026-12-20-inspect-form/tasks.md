## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [x] 2.1 `tests/e2e/43-inspect-form.test.ts` に 001〜006 の Scenario と、説明文・テキストストリーム・markdown のテスト
- [x] 2.2 `tests/fixtures/forms/` に writer の `fill_form` で値を入れた検体と、writer の `listFields` の JSON（`scripts/make-form-fixtures.mjs`）。3 件とも値・選択肢・フラグが一致するテスト
- [x] 2.3 `tests/tier1/tools-list.test.ts` と `tests/tier1/instructions.test.ts` のツールの数を 20 に

## 3. 実装

- [x] 3.1 `src/services/form-service.ts`（writer の `acroform-read.ts` の読み方を `@normativepdf/recover` の上に移す。`signature-service.ts` の `missingRecorder` を共有）
- [x] 3.2 `src/tools/tier2/inspect-form.ts`・`src/schemas/tier2.ts`・`src/tools/index.ts`・`src/types.ts`・`src/utils/formatter.ts`（markdown の表）
- [x] 3.3 README（英・日）・CLAUDE.md のツールの数と一覧、CHANGELOG の `## [Unreleased]`

## 4. 確かめる

- [x] 4.1 `npx openspec validate --all && npx spec-ids check` が通る
- [x] 4.2 `openspec archive inspect-form --yes`
- [ ] 4.3 ISO 32000-2 §12.7.4.1〜12.7.4.3・§12.7.5.2.3・§12.7.5.2.4・§12.7.5.3・Table 226〜234 を pdf-spec-mcp で引き直す（クラウドから届かず未）
