# Design

## 既定値を 2 つに分ける

0.26.1 の `src/constants.ts` は、ローカルのファイルと `read_url` の両方の既定に `DEFAULT_MAX_SIZE_MIB = 50` を使っています。これを次の 2 つに分けます。

| 定数 | 値 | 環境変数 |
| --- | --- | --- |
| `DEFAULT_MAX_FILE_SIZE_MIB` | 200 | `PDF_READER_MAX_FILE_SIZE_MB` |
| `DEFAULT_MAX_DOWNLOAD_SIZE_MIB` | 50 | `PDF_READER_MAX_DOWNLOAD_SIZE_MB` |

`sizeLimitFromEnv(name)` は既定値を引数で受け取るようにします。`DEFAULT_MAX_SIZE_MIB` は消します（外へ公開している型・値ではないことを `check:public-types` で確かめる）。

## 文の照合で FILE_TOO_LARGE になったときの hint

`src/utils/error-handler.ts` の `FILE_TOO_LARGE` の分岐（例外の文の照合で来るもので、大きさも上限も持たない）は、いま次のように書いています。

> The limit of a local file is set with PDF_READER_MAX_FILE_SIZE_MB and the limit of a read_url download with PDF_READER_MAX_DOWNLOAD_SIZE_MB (both in MiB, default 50).

既定が 2 つになるので、それぞれに書きます。

> The limit of a local file is set with PDF_READER_MAX_FILE_SIZE_MB (in MiB, default 200) and the limit of a read_url download with PDF_READER_MAX_DOWNLOAD_SIZE_MB (in MiB, default 50).

大きさと上限を持つ `fileTooLargeError` の文（実際の上限を書く）は変えません。

## 受入テスト

- `tests/tier1/common-errors.test.ts`（COMMON-ERRORS-009）: 設定が無いときのローカルの上限を 209,715,200、`read_url` を 52,428,800 にする。正の数でない値はローカルで 209,715,200 にする。対照として、ローカルの値を変えても `read_url` が 52,428,800 のままであることを残す。上の hint の文が 2 つの既定を別々に書くことを固定する。
- `tests/e2e/27-read-once.test.ts`（RENDER-PAGE-003「上限を上げていなければ FILE_TOO_LARGE」）: 疎なファイルを 64 MiB から 256 MiB にする。既定が 200 MiB になると 64 MiB は上限の内側になり、Scenario が成り立たないため。
- 🔴 OpenSpec 1.14.1 は MODIFIED で既存の Scenario を消せない（0.26.1 で当たり、この変更でも `openspec validate` が拒んだ）。009 の「設定が無いときの上限は 50 MiB」「正の数でない値は 50 MiB として扱う」は名前を残し、中身を `read_url`（`PDF_READER_MAX_DOWNLOAD_SIZE_MB`）についての記述に替えた。`read_url` の既定は 50 MiB のままなので、名前の言うことは成り立つ。ローカルのファイルの 200 MiB は、Scenario を 2 つ足して書く。
- 変更前の `src/` で、書き替えた受入テストが落ちることを確かめる。

## tools/list の比較

`read_url` の説明文は変えないので、変更前後の `dist` を stdio で起動して `tools/list` を比べ、18 ツールとも同じであることを確かめる。

## 文書

- README（英語・日本語）: 環境変数の表の既定値（`PDF_READER_MAX_FILE_SIZE_MB` を 200）と、`FILE_TOO_LARGE` の行（「上限は 50 MiB」を、ローカル 200・`read_url` 50 に）。設定例の `"100"` は既定より小さくなるので、既定より大きい値に替える。
- CHANGELOG（英語）。
- サイト（pdf-agent-stack）の `reference/error-codes.md` と reader のページは、reader の公開の後に別のコミットで追随する。
