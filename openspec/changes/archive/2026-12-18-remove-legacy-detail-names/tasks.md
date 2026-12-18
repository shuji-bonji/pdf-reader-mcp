## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）
- [x] 1.2 版は 0.37.0（2026-12-18 の決定。#95 も同じ版に入れる）

## 2. 受入テストを先に書く

- [x] 2.1 SPEC-READER-COMMON-ERRORS-012 のテスト 4 件を 013 に置き換え（新しい名前だけがあり旧名が無いことを見る）、落ちることを確かめる。012 の ID はテストから外す
- [x] 2.2 旧名を見ている既存のテスト（`tests/e2e/26-file-size-limit.test.ts`・`27-read-once.test.ts`・`31-read-url-destination.test.ts`・`32-locations.test.ts`）を新しい名前に書き替える。describe / it の名前の仕様 ID と Scenario 名は、MODIFIED の本文に合わせる。期待値は名前だけを変える

## 3. 実装

- [x] 3.1 `src/errors.ts` の `LEGACY_DETAIL_NAMES`・`withLegacyDetailNames` と、`LawServiceError['detail']` の旧名の型を外す
- [x] 3.2 README（英・日）の旧名の記述、CHANGELOG（0.37.0 の Removed）
- [x] 3.3 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` の A/B（エラーの `detail` の旧名以外は変わらない） —— 未実施（コーパスが作業環境に無い。Mac で回す）
- [x] 4.2 `npx openspec validate --all && npx spec-ids check` が通る
- [x] 4.3 `openspec archive remove-legacy-detail-names --yes`
