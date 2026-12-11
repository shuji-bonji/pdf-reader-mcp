---
spec_id: READER
kind: tool
introduced_by: read-url-destination-check
---
# read-url Specification

## Purpose

`read_url` がどのアドレスに接続し、どのアドレスには接続しないかを定めます。`read_url` は、利用者（LLM）が渡した URL に、サーバーを動かしている機械から接続します。そのため、URL を書き換えられると、その機械からしか届かない内部のサーバー（ループバック・LAN・クラウドのメタデータなど）に接続させられるおそれがあります（CWE-918）。これを防ぐことが目的です。

接続してよいのは、IANA の Special-Purpose Address Registry で公開（`Global`）とされるアドレスだけです（001）。ホスト名は解決したアドレスで判定し、判定したアドレスにだけ接続します（002）。転送先にも同じ判定をかけます（003）。社内のサーバーなど公開でない接続先を使いたいときは、起動時の設定（環境変数 `PDF_READER_PRIVATE_HOSTS`、または設定ファイルの `privateHosts`）にホストを書きます（004）。接続先はツールの引数ではなく起動時の設定で決めるもので、引数で許可を広げることはできません。

起こした範囲は接続先の判定だけです。取得した PDF の読み方・大きさの上限・時間切れなど、`read_url` のほかの振る舞いはまだ起こしていません。

## Requirements

### Requirement: SPEC-READER-READ-URL-001 公開でないアドレスには接続しない

`read_url` は、接続先のアドレスが、IANA の IPv4 / IPv6 Special-Purpose Address Registry（RFC 6890 §2.2.1）で `Global` が False のブロックか、マルチキャストのブロックにあるとき、接続せずに断る（SHALL）。URL のホストが IP アドレスの文字列なら、その値を判定する（SHALL）。IPv4 を埋め込んだ IPv6 のアドレスは、埋め込まれた IPv4 で判定する（SHALL）。断るときは、そのホストへ 1 バイトも送らない（SHALL）。

#### Scenario: ループバックのアドレスの URL を、接続せずに断る

- **WHEN** `127.0.0.1` で待つサーバーの URL を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `DESTINATION_NOT_PUBLIC` で、サーバーが受けたリクエストは 0 件である

#### Scenario: 公開でないブロックのアドレスを、どの書き方でも公開でないと判定する

- **WHEN** 判定に `10.0.0.5`・`172.16.0.1`・`192.168.1.1`・`169.254.169.254`・`100.64.0.1`・`0.0.0.0`・`::1`・`fe80::1`・`fc00::1`・`::ffff:127.0.0.1` を 1 つずつ渡す
- **THEN** どれも公開でないと判定する

#### Scenario: 10 進で書いた IPv4 のホストも断る

- **WHEN** `http://2130706433/a.pdf` を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.host` は `127.0.0.1` である

#### Scenario: 公開のアドレスは公開と判定する

- **WHEN** 判定に `8.8.8.8`・`2001:4860:4860::8888` を渡す
- **THEN** どちらも公開と判定する

### Requirement: SPEC-READER-READ-URL-002 ホスト名は解決したアドレスで判定し、確かめたアドレスにだけ接続する

`read_url` は、URL のホストがホスト名のとき、名前解決で得たアドレスをすべて 001 の基準で判定し、1 つでも公開でなければ接続せずに断る（SHALL）。接続は、判定を通ったアドレスにだけ行い、判定の後にもう一度名前解決した結果には接続しない（SHALL）。名前を解決できないホストの `code` は、SPEC-READER-COMMON-ERRORS-007 のまま変えない（SHALL）。

#### Scenario: ループバックに解決されるホスト名を、接続せずに断る

- **WHEN** `http://localhost:<port>/a.pdf`（`<port>` は `127.0.0.1` で待つサーバーのポート）を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.host` は `localhost` で、サーバーが受けたリクエストは 0 件である

#### Scenario: 判定の後に答えが変わる名前解決でも、公開でないアドレスに接続しない

- **WHEN** 1 回目は公開のアドレス、2 回目は `127.0.0.1` を返す名前解決を差し込んで、`127.0.0.1` で待つサーバーのポートの URL を取得する
- **THEN** サーバーが受けたリクエストは 0 件である

#### Scenario: 解決できないホスト名は、今までどおり取得の失敗として返す

- **WHEN** `http://no-such-host.invalid/a.pdf` を `read_url` に渡す
- **THEN** `code` は `SOURCE_UNAVAILABLE` である

### Requirement: SPEC-READER-READ-URL-003 転送先にも同じ検査をかける

`read_url` は、HTTP の転送（`3xx` と `Location`）を 1 回ずつ追い、転送先の URL に、プロトコルの検査と 001・002 の検査をかけてから接続する（SHALL）。転送先を断るときは、`detail.host` に転送先のホスト、`detail.redirected_from` に最初の URL のホストを書く（SHALL）。追う転送は 20 回までとする（SHALL）。

#### Scenario: 許可したホストから、公開でないアドレスへの転送を断る

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `localhost` にして、`http://127.0.0.1:<port2>/a.pdf` へ `302` で転送する `http://localhost:<port1>/` を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.host` は `127.0.0.1`、`detail.redirected_from` は `localhost` で、2 つ目のサーバーが受けたリクエストは 0 件である

#### Scenario: 許可したホストの中での転送は追う

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `127.0.0.1` にして、同じサーバーの `/a.pdf` へ `302` で転送する URL を `read_url` に渡す
- **THEN** 失敗せず、`/a.pdf` の本文が返る

### Requirement: SPEC-READER-READ-URL-004 PDF_READER_PRIVATE_HOSTS に書いたホストには接続する

`read_url` は、環境変数 `PDF_READER_PRIVATE_HOSTS`（カンマ区切り）の項目と URL のホストが、小文字にして末尾の `.` を取った文字列として一致するとき、そのホストへの接続に 001・002 の検査をかけない（SHALL）。環境変数が無いか空のときは、設定ファイル（`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`、`XDG_CONFIG_HOME` が無ければ `~/.config`。環境変数 `PDF_AGENT_STACK_CONFIG` で別の場所を指せる）の `privateHosts`（文字列の配列）を同じように使う（SHALL）。環境変数と設定ファイルは呼び出しのたびに読む（SHALL）。一致しないホストと、環境変数が無いか空のときは、検査をかける（SHALL）。断るときの `detail.env_var` に `PDF_READER_PRIVATE_HOSTS` を書き、`hint` に環境変数の名前を書く（SHALL）。

#### Scenario: 書いたホストの PDF は読める

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `127.0.0.1` にして、`127.0.0.1` で待つサーバーの PDF の URL を `read_url` に渡す
- **THEN** 失敗せず、PDF の本文が返る

#### Scenario: 書いていないホストは断る

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `intranet.example` にして、`127.0.0.1` で待つサーバーの URL を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.env_var` は `PDF_READER_PRIVATE_HOSTS` で、`hint` に `PDF_READER_PRIVATE_HOSTS` がある

#### Scenario: 大文字と末尾の点の違いは同じホストとする

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `LocalHost` にして、`http://localhost.:<port>/a.pdf` を `read_url` に渡す
- **THEN** 失敗せず、PDF の本文が返る

#### Scenario: 環境変数が無いとき、設定ファイルの privateHosts を読む

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を設定せず、`PDF_AGENT_STACK_CONFIG` で指した設定ファイルに `{"privateHosts": ["127.0.0.1"]}` を書いて、`127.0.0.1` で待つサーバーの PDF の URL を `read_url` に渡す
- **THEN** 失敗せず、PDF の本文が返る
