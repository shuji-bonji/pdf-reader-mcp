# Design

## 上限の読み方

`src/constants.ts` に、環境変数から上限（バイト）を求める関数を置きます。値は呼び出しのたびに読みます（MCP のサーバーの環境変数は起動のときに決まるので、利用者から見ると「設定を変えてサーバーを起動し直す」になります。呼び出しのたびに読むのは、受入テストが同じプロセスの中で値を変えられるようにするためです）。

| 環境変数 | 使う場所 | 既定 |
| --- | --- | --- |
| `PDF_READER_MAX_FILE_SIZE_MB` | `src/utils/pdf-helpers.ts` の `readPdfFile`（`pdfjs-service`・`page-renderer`・`recover-service` が通る 1 か所） | 50 |
| `PDF_READER_MAX_DOWNLOAD_SIZE_MB` | `src/services/url-fetcher.ts`（`content-length` とダウンロードの後の 2 か所） | 50 |

- 単位は MiB です。今までの定数が `50 * 1024 * 1024` で、文には「50MB」と書いていました。文は「MiB」に直します。変数の名前の末尾は、ほかのツールの慣習に合わせて `_MB` にし、README に単位を書きます。
- `Number(value)` が有限の正の数でなければ既定にします（`PDF_READER_CONCURRENCY` の「無効な値なら既定」と同じ考え方）。小数は受け取り、バイトに直すときに切り捨てます。
- 上限の上は設けません。上げたときの時間とメモリーは利用者が引き受けます。

## FILE_TOO_LARGE の本文

`src/utils/error-handler.ts` に `fileTooLargeError` を置き、ローカルと `read_url` の 3 か所が同じ形を投げます。

```jsonc
{
  "error": "The file is 53.5 MiB, over this server's limit of 50 MiB.",
  "code": "FILE_TOO_LARGE",
  "retryable": true,
  "hint": "The limit is this server's own setting, not a limit of the PDF format (ISO 32000-2 Annex C). To read this file, set the environment variable PDF_READER_MAX_FILE_SIZE_MB (in MiB) to 54 or more in the configuration that starts this server, then start the server again. A tool reads the whole file into memory even when you ask for one page, so time and memory grow with the file. This server has no tool that splits a PDF.",
  "next_actions": [{ "action": "raise_size_limit", "reason": "...", "example": { "env": { "PDF_READER_MAX_FILE_SIZE_MB": "54" } } }],
  "detail": { "size_bytes": 56107163, "limit_bytes": 52428800, "env_var": "PDF_READER_MAX_FILE_SIZE_MB" }
}
```

`example.env` の値は、ファイルの大きさを MiB に直して切り上げた整数です（大きさがちょうど整数の MiB のときも通る。判定は「上限より大きい」）。

文の照合で `FILE_TOO_LARGE` に入る経路（`too large` を含む、名前の無い例外）は、大きさも上限も分からないので、数字を書かない文にします。`next_actions` は `raise_size_limit`（`example` なし）です。

## ライブラリの制約と仕様の制約

- 仕様の制約: ISO 32000-2 はファイルの大きさを制限していません。Annex C（informative）C.1 は処理系に実際上の限界があること、C.4 は相互参照表のバイトオフセットが 10 桁（約 10 GB。相互参照ストリームならそれ以上）であることを書いています。上限は条文から出てくる値ではありません。
- ライブラリと実装の制約: どのツールも、ファイル全体を 1 つの `Uint8Array` に読んでから開きます。`pages` で 1 ページだけ指定しても、読み込みの分はファイル全体です。Node の `readFile` は 2 GiB を超えるファイルを読めません。実測（`record.md`）では、44.7 MiB・3,547 ページの文書の `summarize` で、プロセスのメモリー（RSS）の最大が約 3.0 GiB でした。メモリーを決めているのはファイルの大きさよりも、全ページを見るツールかどうかです。

## 受入テスト

仕様書の PDF はリポジトリに入れられません。上限を 1 MiB に下げ、テストの中で組み立てた PDF（1.2 MiB のストリームを 1 つ持つ 1 ページの文書。相互参照表は手で組む）で確かめます。`read_url` は、同じバイト列を返す 127.0.0.1 の HTTP サーバーで確かめます。CI で常に走ります。
