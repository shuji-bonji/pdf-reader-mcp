## MODIFIED Requirements

### Requirement: SPEC-READER-READ-URL-004 PDF_READER_PRIVATE_HOSTS に書いたホストには接続する

`read_url` は、環境変数 `PDF_READER_PRIVATE_HOSTS`（カンマ区切り）の項目と URL のホストが、小文字にして末尾の `.` を取った文字列として一致するとき、そのホストへの接続に 001・002 の検査をかけない（SHALL）。環境変数が無いか空のときは、設定ファイル（`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`、`XDG_CONFIG_HOME` が無ければ `~/.config`。環境変数 `PDF_AGENT_STACK_CONFIG` で別の場所を指せる）の `privateHosts`（文字列の配列）を同じように使う（SHALL）。環境変数と設定ファイルは呼び出しのたびに読む（SHALL）。一致しないホストと、環境変数が無いか空のときは、検査をかける（SHALL）。断るときの `detail.envVar` に `PDF_READER_PRIVATE_HOSTS` を書き、`hint` に環境変数の名前を書く（SHALL）。

#### Scenario: 書いたホストの PDF は読める

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `127.0.0.1` にして、`127.0.0.1` で待つサーバーの PDF の URL を `read_url` に渡す
- **THEN** 失敗せず、PDF の本文が返る

#### Scenario: 書いていないホストは断る

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `intranet.example` にして、`127.0.0.1` で待つサーバーの URL を `read_url` に渡す
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.envVar` は `PDF_READER_PRIVATE_HOSTS` で、`hint` に `PDF_READER_PRIVATE_HOSTS` がある

#### Scenario: 大文字と末尾の点の違いは同じホストとする

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を `LocalHost` にして、`http://localhost.:<port>/a.pdf` を `read_url` に渡す
- **THEN** 失敗せず、PDF の本文が返る

#### Scenario: 環境変数が無いとき、設定ファイルの privateHosts を読む

- **WHEN** `PDF_READER_PRIVATE_HOSTS` を設定せず、`PDF_AGENT_STACK_CONFIG` で指した設定ファイルに `{"privateHosts": ["127.0.0.1"]}` を書いて、`127.0.0.1` で待つサーバーの PDF の URL を `read_url` に渡す
- **THEN** 失敗せず、PDF の本文が返る
