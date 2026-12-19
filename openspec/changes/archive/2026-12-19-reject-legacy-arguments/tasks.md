## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [x] 2.1 `tests/e2e/35-argument-names.test.ts` の 002・003 のテストを外し、005 の Scenario をテストにする。describe / it の名前に仕様 ID と Scenario 名を書く。落ちることを確かめる
- [x] 2.2 004 のテストを、MODIFIED の Scenario の本文に合わせて直す

## 3. 実装

- [x] 3.1 `src/tools/legacy-arguments.ts` で、旧名があればハンドラを呼ばずに `RENAMED_ARGUMENT` で断る。注記の項目（`legacyNote`）と `CONFLICTING_ARGUMENTS` を外す。stderr の 1 行は残す
- [x] 3.2 `src/errors.ts` の `detail.reason` の型と説明に `RENAMED_ARGUMENT` を足し、`CONFLICTING_ARGUMENTS` を外す
- [x] 3.3 README（英・日）の旧名の記述と、エラーコードの表
- [x] 3.4 CHANGELOG の `## [Unreleased]`
- [x] 3.5 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [x] 4.1 `npx openspec validate --all && npx spec-ids check` が通る
- [x] 4.2 `openspec archive reject-legacy-arguments --yes`。argument-names の Purpose の版を直す
