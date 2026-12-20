## 1. 前提

- [x] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [x] 2.1 `tests/e2e/40-two-stage-size-limit.test.ts` に 014・015・016 の Scenario をテストにする。describe / it の名前に仕様 ID と Scenario 名を書く
- [x] 2.2 `tests/e2e/26-file-size-limit.test.ts` の、`next_actions` と `detail` を完全一致で比べる 009・005 のテストを、016 の順（`pages` の手 → `allow_large_file` → `raise_size_limit`）と `detail.ceilingBytes` に合わせて直す

## 3. 実装

- [x] 3.1 `src/constants.ts` に天井（`PDF_READER_MAX_FILE_SIZE_CEILING_MB`、既定 1,024 MiB、基準未満なら基準）
- [x] 3.2 `src/utils/pdf-helpers.ts` の上限の検査を 1 つにまとめ、`allowLargeFile: true` なら天井まで通して呼び出しの入れ物に `largeFile` を書く。範囲ごとに読む読み口は、作った呼び出しの入れ物を持っておく
- [x] 3.3 `src/utils/error-handler.ts`・`src/errors.ts` に `allow_large_file`・`raise_size_ceiling`・`OVER_CEILING`
- [x] 3.4 `read_url` を除く 18 ツールのスキーマに `allowLargeFile`
- [x] 3.5 `src/tools/index.ts` で、基準を超えて読んだ応答に `largeFile`（JSON）・先頭の 1 行（markdown）を足す
- [x] 3.6 README（英・日）の環境変数とエラーコードの表、CHANGELOG の `## [Unreleased]`
- [x] 3.7 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [x] 4.1 `npx openspec validate --all && npx spec-ids check` が通る
- [x] 4.2 `openspec archive two-stage-size-limit --yes`
