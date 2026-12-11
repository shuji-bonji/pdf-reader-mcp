# Record

- 版: 0.34.0 で公開（案は 0.33.0。package.json を 0.33.0 にしてあった上に `npm version minor` をかけたため 0.34.0 になった。0.33.0 は公開していない）
- 作業: 2026-12-11〜12（提案 → 実測 → 人の判断 → 実装・テスト・文書）
- 人が判断した箇所: proposal.md の「判断の結果」。設定ファイル対応は、実装の前の話し合いで足した

## 測ったこと

- 変更の前: 47 files、677 passed・1 skipped（Node v24.16.0）
- 変更の後、既存の 4 ファイル（15・18・19・26）は 127.0.0.1 の取得で 9 件が落ちた（期待どおり）。準備で `PDF_READER_PRIVATE_HOSTS=127.0.0.1` を設定し、期待値は変えずに全件が通った
- 新しい `31-read-url-destination.test.ts` は 14 件
- 転送が 20 回を超えたときの `code`: 0.32.0 は `SOURCE_UNAVAILABLE`（`cause.message` が `redirect count exceeded` の `TypeError`）。同じ形の例外を作って `classifyNetworkError` に通し、同じ値を返す。テストはサーバーが 21 回受けることを確かめる
- 実装を 1 か所ずつ逆にしたとき（3.6）:
  - 接続の層の名前解決の判定を外す → 2 件が落ちる
  - `redirect: 'follow'` にする → 1 件が落ちる
  - IP アドレスの文字列の判定を外す → 4 件が落ちる
  - `PDF_READER_PRIVATE_HOSTS` を読まない → 6 件が落ちる
- HTTP_PROXY の扱い（1.4）: design.md の 4

## 仕様と実装のずれ

- テストのファイル番号を 27 から 31 に変えた（27 は使用済み）
- 004 に、設定ファイルの `privateHosts` を足した（Scenario 1 つ）
- 名前解決の差し替えの Scenario（002）は、1 回の名前解決で公開のアドレスと 127.0.0.1 の両方を返す形で確かめる。この実装は接続のときに 1 回だけ名前解決するので、「判定の後の 2 回目の名前解決」が起きない

## 依存の版

- 最初は undici 8.14.1 で実装したが、`check:engines` が落ちた（8 系は Node `>=22.19.0`）。7.30.5 に下げ、engines は `>=22` のまま。Node 24.16.0 で 691 passed、Node 22.22.1 で read_url 関係 36 件が通る

## 未了

- 4.2 報告の再現キット（`poc.py`）は手元に無く、走らせていない
- 4.6 `openspec archive` は、人が `approved`・`pr` を書いた後に行う
