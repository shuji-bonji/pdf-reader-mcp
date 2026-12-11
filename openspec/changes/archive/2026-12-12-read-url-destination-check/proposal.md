---
approved: 2026-12-12
pr: 88
implementation: required
targets: [read-url]
---

# Proposal

`read_url` が、公開されていないアドレス（ループバック・プライベート・リンクローカルなど）へ接続しないようにします。リダイレクトの転送先にも同じ検査をかけます。社内の PDF を読む利用者のために、接続を許すホストを環境変数で指定できるようにします。

## Why

2026-12-11 に、外部の報告者からメールで、`read_url` の `url` に対する SSRF（CWE-918）の報告が届きました。報告の再現キットは、pdf-reader-mcp 0.32.0 を `supergateway` で HTTP に公開し、同じ Compose のネットワークにある別のコンテナ（`http://collector:8000/private.pdf`）の PDF の文字列が `read_url` の応答に入ることを示すものです。

### ソースで確かめたこと（0.32.0 の main）

`src/services/url-fetcher.ts` の `fetchPdfFromUrlUnlimited` が接続の前に確かめるのは、URL として読めることと、プロトコルが `http:` か `https:` であることだけです。接続先のアドレスは確かめません。`fetch` には `redirect` を渡していないので、転送は `fetch` が自動で追います。

報告の再現キットは実行していません。上は、ソースを読んで確かめた内容です。

### Node の動作として測ったこと（2026-12-11、Node v22.23.5、クラウドの作業環境）

| 測ったこと | 結果 |
| --- | --- |
| `fetch(url)` に、`302` で `http://127.0.0.1:<port>/secret` を返す URL を渡す | 転送先の本文が返る（`redirected: true`） |
| `fetch(url, { redirect: 'manual' })` | `status: 302`、`headers.get('location')` で転送先を読める |
| 同じ URL へ転送し続ける URL を渡す | `TypeError: fetch failed`、`cause.message` は `redirect count exceeded` |
| `new URL('http://2130706433/').hostname` など、10 進・16 進・8 進・省略形の IPv4 | どれも `127.0.0.1` に正規化される |
| `new URL('http://[::ffff:127.0.0.1]/').hostname` | `[::ffff:7f00:1]` |
| `net.BlockList` に `127.0.0.0/8` を IPv4 で登録し、`::ffff:7f00:1` を IPv6 として `check` | `true`（IPv4 を埋め込んだ IPv6 のアドレスを、IPv4 の規則で判定できる） |
| ホストが IP アドレスの文字列のとき、`net.connect` の `lookup` | 呼ばれない |

### この動作で起きること

`read_url` を呼ぶのは LLM です。LLM が読んだ文書の中に「この URL を読め」という指示があり、LLM がそれに従うと、サーバーが動いているマシンから届く範囲のホストへ GET が出ます。

| 接続先 | 起きること |
| --- | --- |
| `127.0.0.1`・`localhost` の別のサービス | 応答が PDF として読めれば、本文が LLM に渡る。PDF でなければ `INVALID_PDF` になるが、リクエストは届いている |
| 社内 LAN のホスト | 同上 |
| `169.254.169.254`（クラウド環境で、インスタンスの認証情報を返すアドレス） | リクエストが届く。応答は PDF ではないので本文は返らない |
| 攻撃者の URL（クエリに文字列を付ける） | LLM が持っている文字列を外へ送る経路になる。この変更では防げない（「対象外」の 1） |

サーバーは stdio で動くので、報告の CVSS の前提（認証なしでネットワークから呼べる）は、利用者が HTTP に公開した場合だけ成り立ちます。上の表は、stdio のままでも起きる経路です。

## What Changes

- `read_url` は、接続の前に、接続先のアドレスが公開のものかを確かめる。公開でなければ接続せず、`INVALID_ARGUMENT`（`detail.reason: 'DESTINATION_NOT_PUBLIC'`）を返す
- ホスト名は名前解決し、得られたアドレスのうち 1 つでも公開でなければ断る。接続は、確かめたアドレスにだけ行う
- 転送は 1 回ずつ自分で追い、転送先にも同じ検査をかける。上限は今と同じ 20 回
- 環境変数 `PDF_READER_PRIVATE_HOSTS`（カンマ区切りのホスト名・IP アドレス）に書いたホストには、公開でないアドレスでも接続する。環境変数が無いときは、設定ファイル `~/.config/pdf-agent-stack/config.json` の `privateHosts` を読む（plugin のホストは環境変数を渡さないため。2026-12-12 に人が判断）
- `package.json` の dependencies に `undici` を足す（design.md の 2）
- README（英語・日本語）に、接続先の制限と環境変数を書く。`SECURITY.md` を置く

### 変わる振る舞い

| 場面 | 0.32.0 | この変更の後 |
| --- | --- | --- |
| `http://127.0.0.1:8080/a.pdf` | 取得して本文を返す | 接続せず `INVALID_ARGUMENT`（`DESTINATION_NOT_PUBLIC`） |
| `http://localhost/a.pdf`、社内のホスト名（プライベートアドレスに解決される） | 取得して本文を返す | 同上 |
| `http://169.254.169.254/…` | リクエストを送る | 同上 |
| 公開の URL が `302` で `http://10.0.0.5/a.pdf` へ転送する | 転送先を取得する | 転送先に接続せず、同上（`detail.redirected_from` に元の URL のホスト） |
| `PDF_READER_PRIVATE_HOSTS=intranet.example.co.jp` を設定し、そのホストの URL を渡す | （環境変数なし） | 取得して本文を返す |

社内のホストや `localhost` の PDF を `read_url` で読んでいた利用者は、環境変数を設定するまで読めなくなります。

### 変わらない振る舞い

- 公開のアドレスに解決されるホストの取得、ダウンロードの上限（`PDF_READER_MAX_DOWNLOAD_SIZE_MB`）、時間切れ（30 秒）、同時取得数（`PDF_READER_CONCURRENCY`）
- 名前を解決できないホスト・接続の拒否・TLS の失敗・時間切れ・`bad port` の `code` と `hint`（SPEC-READER-COMMON-ERRORS-007。`tests/e2e/19-read-url-network-errors.test.ts` の期待値は変えない）
- 転送が 20 回を超えたときの `code`（0.32.0 は `SOURCE_UNAVAILABLE`、エラー名 `FETCH_UNREACHABLE` になる見込み。実装の前に測って record.md に書き、同じ値を返す）
- `tools/list` の `read_url` の `inputSchema`
- `read_url` 以外の 17 ツール（ネットワークに接続しない）

### 対象外

1. **公開の URL への送信を止めること。** LLM が持っている文字列を、攻撃者の公開の URL のクエリに付けて `read_url` を呼ぶ経路は、接続先の検査では区別できません。止めるには、ホストの許可リスト（許可したホストだけに接続する）が要ります。「人が判断すること」の 5 に書きます
2. **`file_path` を取る 17 ツールが読めるパスの制限。** pdf-writer-mcp の変更 `allowed-dirs` と同じ仕組みを reader に入れるかは、別の変更にします
3. **`read_url` のほかの振る舞いの初版起こし**（ページ範囲・`split_columns`・読んだ範囲の申告）。下の Capabilities
4. **HTTP に公開したときの認証。** このサーバーは stdio だけを持ちます。公開する構成の認証は、公開した利用者が用意します。README に書きます

## Capabilities

- `read-url`（新規。kind: tool。ADDED: 001〜004）

起こすのは、接続先の検査の 4 つの要求だけです。`read_url` の既存のテスト（`tests/e2e/15-reading-scope.test.ts`・`19-read-url-network-errors.test.ts`・`26-file-size-limit.test.ts`）が確かめている振る舞いのうち、取得の失敗の分け方は `common-errors` の 007 に、上限は 009 にすでにあります。読んだ範囲の申告と本文の取り出しは、この変更では仕様に起こしません。正本の Purpose に、起こした範囲を書きます。

## エラーの形

```json
{
  "code": "INVALID_ARGUMENT",
  "error": "read_url does not connect to \"127.0.0.1\": it is not a public address.",
  "retryable": true,
  "hint": "This server only fetches PDFs from public addresses. To read a PDF on a private host, download it and pass the file path to read_text, or ask the operator to list the host in PDF_READER_PRIVATE_HOSTS.",
  "detail": { "reason": "DESTINATION_NOT_PUBLIC", "host": "127.0.0.1", "env_var": "PDF_READER_PRIVATE_HOSTS" }
}
```

転送先で断ったときは、`detail.host` が転送先のホスト、`detail.redirected_from` が最初の URL のホストです。解決されたアドレスは、応答に書きません（「人が判断すること」の 3）。

## 受入テスト

| 面 | 何で確かめるか |
| --- | --- |
| READ-URL-001〜004 | `tests/e2e/27-read-url-destination.test.ts`（新規）。外のネットワークには触れない。(1) アドレスの判定は、判定の関数に文字列を渡して確かめる。(2) 接続しないことは、`127.0.0.1` で待つサーバーが受けたリクエストの数が 0 であることで確かめる。(3) 転送は、`PDF_READER_PRIVATE_HOSTS=localhost` にして `http://localhost:<port>/` から `http://127.0.0.1:<port2>/` へ転送させ、2 つ目のサーバーのリクエストの数が 0 であることで確かめる。(4) 確かめたアドレスにだけ接続することは、名前解決の関数を差し替え、検査のときと接続のときで違うアドレスを返させて確かめる。**実装の前に落ちることを確かめる** |
| 変わらないこと | 既存のテスト全件。`127.0.0.1` のサーバーを使う 3 つのテストファイルは、準備で `PDF_READER_PRIVATE_HOSTS=127.0.0.1` を設定する。期待値は変えない |
| 報告の再現キット | 実装の後、この変更の dist を `supergateway` で公開し、報告の `poc.py` が `NOT TRIGGERED`（終了コード 1）になることを手元で確かめる（CI には入れない） |
| 公開の後 | `npx` で公開版を別のフォルダーに入れ、`http://127.0.0.1:<port>/` が断られることを確かめる |
| CI の一覧 | typecheck・test・lint・`openspec validate --all`・`spec-ids check` |

## 仕様の確認

この変更は PDF の規格に関わらないので、pdf-spec-mcp では引いていません。

| 文書 | 要点 | 読んだ日 |
| --- | --- | --- |
| RFC 6890 §2.2.1 | Special-Purpose Address Registry の各項目は `Global`（その管理領域の外へ転送できるか）の真偽値を持つ | 2026-12-11 |
| RFC 6890 §2.2.2 Table 1〜7 | `0.0.0.0/8`・`10.0.0.0/8`・`100.64.0.0/10`・`127.0.0.0/8`・`169.254.0.0/16`・`172.16.0.0/12`・`192.0.0.0/24` は `Global` が False | 2026-12-11 |

**Table 8 以降と IPv6 の表（§2.2.3）は読んでいません。** design.md の 1 のブロックの一覧のうち、上の 7 つ以外は、RFC の番号を記憶から書いたものです。実装の前に、IANA の現在の登録簿（RFC 6890 の後に更新されています）と 1 行ずつ突き合わせます（tasks の 1.3）。

## 人が判断すること

### 判断の結果（2026-12-12、プロジェクトのスレッドで）

- 1〜5・7 は案のとおり
- 6（`undici` を足す）: 足す
- 8（公開の時期）: 案 A。手元のブランチで実装まで済ませ、publish と同時に push する
- 追加: `PDF_READER_PRIVATE_HOSTS` に加えて、設定ファイル（`~/.config/pdf-agent-stack/config.json` の `privateHosts`）も読む。環境変数が優先する。s1000d-stack の `allowedDirs` と同じ考え方
- `approved`・`pr` は、PR を作るときに人が書く

### 1. 既定で断る

案は、既定で断ることです。PDF を取得するツールが `127.0.0.1` や `169.254.169.254` に接続する用途はほとんどなく、断られた利用者は環境変数 1 つで元に戻せます。

別の案: 既定は今のままにして、環境変数で断るようにする。既存の利用者には影響しませんが、設定しない利用者は守られません。

### 2. 許可の単位

案は、ホストの一覧（`PDF_READER_PRIVATE_HOSTS=intranet.example.co.jp,192.168.1.20`）です。URL のホストと文字列として一致したときだけ、そのホストへの接続を許します。

別の案 A: 真偽値（`PDF_READER_ALLOW_PRIVATE_NETWORK=1`）。設定は簡単ですが、設定した利用者は `169.254.169.254` を含む全部を許すことになります。

別の案 B: CIDR も書けるようにする（`10.20.0.0/16`）。実装と検査が増えます。要望が出てから足せます。

### 3. 解決されたアドレスを応答に書かない

案は、書かないことです（`detail.host` だけ）。書くと、LLM が社内のホスト名を 1 つずつ渡して、どのアドレスに解決されるかを調べられます。

別の案: `detail.address` に書く。利用者が原因を調べやすくなります。

### 4. `code`

案は `INVALID_ARGUMENT`（`detail.reason: 'DESTINATION_NOT_PUBLIC'`）です。family の共通語彙に「許可されていない」を表す `code` は無く、足すと 4 サーバーと Skill に波及します。`retryable` は `code` ごとに 1 つなので `true` になります（別の URL なら通る、という意味では合っています）。

別の案: 新しい `code`（`DESTINATION_NOT_ALLOWED` など）を family の語彙に足す。

### 5. ホストの許可リスト（許可したホストだけに接続する）を入れるか

案は、この変更では入れないことです。入れると「対象外」の 1 を止められますが、既定を何にするか（空なら全部断るのか）で、`read_url` の使い方が変わります。別の変更にします。

### 6. 依存に `undici` を足す

案は、足すことです（design.md の 2）。確かめたアドレスにだけ接続するには、接続のときの名前解決に手を入れる必要があり、Node に組み込みの `fetch` にはその口がありません。

別の案: 依存を足さず、接続の前に `dns.lookup` で確かめるだけにする。確かめた後、`fetch` がもう一度名前解決するので、2 回の間に答えを変える DNS サーバーを使えば検査を通り抜けられます（DNS リバインディング）。READ-URL-002 を満たせません。

### 7. 版

案は 0.33.0（minor）です。成功していた呼び出しの一部が `INVALID_ARGUMENT` に変わります。

### 8. 公開の時期と PR

このリポジトリは公開です。この提案を push すると、報告の内容が修正の公開より前に読める状態になります。動作はソースから読み取れる内容ですが、報告者は「修正が出るまで詳細を公開しない」と書いています。

- 案 A: 提案と実装を手元のブランチで進め、承認の後、実装まで済ませてから 1 本の PR で push する
- 案 B: GitHub の Security Advisory を下書きで作り、その非公開のフォークで PR を進める（報告者を招待できる）
- 案 C: いつもどおり、提案の PR を先に push する

このチャットでは、ファイルを作業ツリーに置いただけで、ブランチの作成・commit・push はしていません。
