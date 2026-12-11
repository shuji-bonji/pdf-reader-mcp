# Tasks

提案（proposal.md）の `approved` が埋まるまで、2 以降には入りません。

## 1. 提案

- [x] 1.1 0.32.0 の `url-fetcher.ts` を読み、接続先と転送の扱いを確かめる
- [x] 1.2 Node の `fetch`・`net.BlockList`・`URL`・undici の `Agent` の動作を測る（proposal.md と design.md の表）
- [x] 1.3 design.md の 1 の一覧を、IANA の現在の登録簿（IPv4 / IPv6 Special-Purpose Address Registry）と 1 行ずつ突き合わせ、違いを proposal.md に書く
- [x] 1.4 Node と undici が環境変数 `HTTP_PROXY` などをどう扱うかを、`engines` の下限の Node で測る
- [x] 1.5 proposal.md・design.md と差分の `specs/read-url/spec.md`（ADDED 001〜004）
- [x] 1.6 人の承認（「人が判断すること」8 点。2026-12-12 にスレッドで。`approved`・`pr` は PR のときに人が書く）

## 2. 受入テスト

- [x] 2.1 変更の前のテストの件数を測って記録する（2026-12-12、Node v24.16.0: 47 files、677 passed・1 skipped。`tests/e2e/baseline.json` は実行のたびに書き換わるので戻す）。転送が 20 回を超えたときの `code` を 0.32.0 で測る
- [x] 2.2 `tests/e2e/31-read-url-destination.test.ts`（27 は使用済みのため 31） を書く。describe / it の名前に仕様 ID と Scenario 名を書く
- [x] 2.3 実装の前に落ちるテストと通るテストを記録する

## 3. 実装

- [x] 3.1 `package.json` の dependencies に `undici` を足す（版を固定する）
- [x] 3.2 アドレスの判定（一覧の定数と `net.BlockList`）
- [x] 3.3 `url-fetcher.ts`: 接続のときの `lookup` での判定、`redirect: 'manual'` での転送、`PDF_READER_PRIVATE_HOSTS`
- [x] 3.4 `src/errors.ts` の `detail.reason` に `DESTINATION_NOT_PUBLIC` を足す
- [x] 3.5 `127.0.0.1` のサーバーを使う既存の 4 つ（15・18・19・26）のテストファイルの準備に、`PDF_READER_PRIVATE_HOSTS=127.0.0.1` を足す。期待値を仕様 ID のために変えない
- [x] 3.6 実装を 1 か所ずつ逆にして、対応するテストが落ちることを確かめる

## 4. 確かめる

- [x] 4.1 `19-read-url-network-errors.test.ts` の `code`・`hint` が 0.32.0 と同じ（undici の版が変わっても `classifyNetworkError` の分け方が変わらない）
- [ ] 4.2 報告の再現キットの `poc.py` が、この変更の dist で `NOT TRIGGERED` になる（手元で。CI には入れない）
- [x] 4.3 `npm test`、typecheck、lint
- [x] 4.4 README（英語・日本語）の環境変数の表と、接続先の制限の節。`read_url` の description に 1 文。`SECURITY.md`。CHANGELOG（0.33.0 案）
- [x] 4.5 record.md
- [x] 4.6 `openspec archive` の後、正本 `openspec/specs/read-url/spec.md` に front matter と Purpose を書き、`npx openspec validate --all && npx spec-ids check` が通る
