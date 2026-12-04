# record: file-size-limit-from-env

PDF family の OpenSpec + spec-ids 導入（pdf-agent-stack `docs/specs/31`）のもとでの記録です。書式は計画 §8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| きっかけ | pdf-reader-mcp#56（s1000d-stack の評価 2026-11-24 で、53.5 MiB の仕様書を 1 ページも読めなかった）と、そのコメント（2026-12-04） |
| 版 | OpenSpec 1.14.1 / spec-ids 0.5.0 / pdf-reader-mcp 0.23.0 → 0.24.0（案）/ Claude（claude.ai、モデル claude-fable-5-2）/ 2026-12-04 |
| 仕様の確認 | pdf-spec-mcp で ISO 32000-2 Annex C（informative）を引いた。C.1「この規格は大きさや個数を制限しないが、処理系には実際上の限界がある」、C.4「相互参照表のバイトオフセットは 10 桁で、ファイルは約 10 GB まで。相互参照ストリームならそれ以上」。50 MiB は条文から出てくる値ではない |
| 人が判断した箇所 | 進め方（案 1 と案 3 を先に、案 2 は測ってから）は #56 のコメントの提案。🔴 未判断: (1) `read_url` の上限を別の環境変数 `PDF_READER_MAX_DOWNLOAD_SIZE_MB` にしたこと（コメントの案は固定）。(2) `next_actions[].action` の値 `raise_size_limit`。(3) 版。(4) 既定の上限を上げるか（案 2）。どれも承認の前に書き、チャットでの承認を待たずに実装した |
| 作業中に広がった範囲 | `read_url` の上限の環境変数（`retryable` を `code` ごとに 1 つの値に保つため）。README に環境変数の節が無かったので、既存の `PDF_READER_CONCURRENCY`・`PDF_READER_RENDER_TIMEOUT_MS` も同じ表に書いた |
| tools/list の比較 | 変更前（`c717efd`）と変更後の `dist` を stdio で起動して比べた。18 ツールのうち `read_url` の `description` の 1 文だけが違う。`inputSchema` は同じ |
| ゲート | check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check` が Node 22.23.5 で終了コード 0。test と test:e2e は Node 20.20.2 でも終了コード 0。test 540 件通過・2 件 skip、test:e2e 352 件通過・2 件 skip。性能テストが書き換えた `tests/e2e/baseline.json` は戻した。`openspec validate` は 009 の本文が 500 字を超えるという警告を 1 件出す（失敗ではない） |
| テスト | `tests/e2e/26-file-size-limit.test.ts` に 009 の 3 件・005 の 1 件・対照 1 件、`tests/tier1/common-errors.test.ts` に 009 の 2 件。変更前の `src/` では e2e の 4 件が落ちた（対照は通る）。既存の `tests/tier1/errors.test.ts` の 3 件は、この変更が直す振る舞い（`split_pdf` を案内する）を固定していたので、新しい期待に書き換えた |
| 仕様と実装のずれ | 0 件 |
| 維持の手間 | 仕様だけを変えた変更: 0 件。`family-error-contract`（2026-11-05）の design の「`FILE_TOO_LARGE` は `false`。上限は利用者が変えられない」を、この変更で覆した |

## 測定（2026-12-04）

環境: Mac の上の Linux arm64 の VM（4 コア、メモリー 3.9 GiB）、Node 22.23.5。`dist/index.js` を stdio で起動し、`initialize` の後に `tools/call` を 1 回送り、応答までの時間と、サーバーのプロセスの `VmHWM`（RSS の最大値）を読んだ。1 回の呼び出しごとにプロセスを起動し直し、それぞれ 1 回ずつ測った（ばらつきは測っていない）。Issue 4.2 は 0.23.0 の `dist`、Issue 7 はこの変更の `dist` に `PDF_READER_MAX_FILE_SIZE_MB=54` を渡して測った。ホストの macOS では測っていない。

| ツール | S1000D Issue 4.2（46,842,545 バイト、3,547 ページ、タグ付き） | S1000D Issue 7（56,107,163 バイト、3,700 ページ、タグなし） | 60 秒を超えたか |
| --- | --- | --- | --- |
| `get_page_count` | 0.14 秒、193 MiB | 0.10 秒、215 MiB | いいえ |
| `get_metadata` | 0.53 秒、362 MiB | 0.31 秒、301 MiB | いいえ |
| `read_text`（`pages: "1500"`） | 測っていない | 0.37 秒、361 MiB | いいえ |
| `read_text`（`pages: "1500-1504"`） | 1.52 秒、670 MiB | 0.38 秒、367 MiB | いいえ |
| `render_page`（`pages: "1500"`） | 0.28 秒、329 MiB | 0.24 秒、378 MiB | いいえ（`PDF_READER_RENDER_TIMEOUT_MS` の既定 20 秒で足りる） |
| `inspect_structure` | 1.37 秒、598 MiB | 0.44 秒、353 MiB | いいえ |
| `search_text`（`query: "Chap 7.9"`、文書全体） | 15.29 秒、1,597 MiB（9 件） | 6.95 秒、804 MiB（10 件） | いいえ |
| `summarize` | 15.77 秒、3,041 MiB | 応答なし。約 61 秒後、3,681 MiB で OS がプロセスを強制終了（SIGKILL）。2 回試して 2 回とも同じ | Issue 7 は超えた |

読み取れること:

- 上限を 54 に上げれば、Issue 7 の 1 ページの読み取り・描画・全文検索はこの VM でも動く。数ページを読むツールでは、ファイル全体を読み込む分は 0.1〜0.4 秒・200〜400 MiB に収まる。
- `summarize` のメモリーは、ファイルの大きさではなく全ページの処理で決まる。`src/services/pdfjs-service.ts` の `countImagesFromDoc` が、全ページのオペレーターリストを `Promise.all` で同時に取り、ページを解放しない。試しに `dist` を、1 ページずつ取って `page.cleanup()` を呼ぶ形に書き換えると、Issue 7 は 8.33 秒・822 MiB、Issue 4.2 は 10.12 秒・1,338 MiB で応答した（この書き換えはこの変更に入れていない）。上限の内側の Issue 4.2 でも 3.0 GiB を使うので、#56 とは別の不具合である。
- しおりを返すツールは無い。`inspect_structure` は catalog の `/Outlines` が参照であることだけを報告する。

## pdf-writer-mcp で 1 回試したこと（結果だけ。直すのは対象外）

pdf-writer-mcp 0.28.1 の `dist` を同じ VM で起動し、Issue 7（56,107,163 バイト）を渡した。writer の入力の上限は 100 MB（`LIMITS.INPUT_PDF_MAX_BYTES`）で、上限には当たらない。

| ツール | 結果 |
| --- | --- |
| `extract_pages`（`pages: "1500"`） | 4.08 秒、2,263 MiB で成功。ただし、1 ページだけの出力が 65,750,567 バイトで、入力より大きい。reader の 50 MiB の上限を超えたままなので、分割しても reader では読めない |
| `split_pdf`（`ranges: ["1-1850", "1851-"]`） | 失敗。V8 のヒープが足りず、プロセスが SIGABRT で終了（そのときの RSS は 2,222 MiB）。出力は 0 件 |

## 追記（2026-12-05）: #58 の修正を同じ版にまとめた

上の「読み取れること」の 2 点目（`summarize` のメモリー）は #58 に起票し、同じ PR（#57）に入れて 0.24.0 にまとめた。全ページを回る処理を、1 ページずつ処理して解放する形にした（`src/utils/page-walk.ts`）。同じ VM で、この PR の最後の `dist`（`PDF_READER_MAX_FILE_SIZE_MB=54`）を測り直した値:

| ツール | S1000D Issue 4.2 | S1000D Issue 7 |
| --- | --- | --- |
| `get_page_count` | 0.16 秒、193 MiB | 0.10 秒、217 MiB |
| `get_metadata` | 0.57 秒、418 MiB | 0.31 秒、301 MiB |
| `read_text`（`pages: "1500-1504"`） | 1.47 秒、502 MiB | 0.43 秒、373 MiB |
| `render_page`（`pages: "1500"`） | 0.28 秒、333 MiB | 0.25 秒、377 MiB |
| `inspect_structure` | 1.26 秒、566 MiB | 0.51 秒、371 MiB |
| `search_text`（文書全体） | 12.55 秒、786 MiB | 6.05 秒、423 MiB |
| `summarize` | 9.97 秒、1,245 MiB | 8.29 秒、891 MiB |

60 秒を超えた呼び出しは無い。README の表はこの値。変更の前後で応答の本文が一致することは、`summarize`（Issue 4.2）・`search_text`（両方）・`read_text`（Issue 7 の 201 ページ）・`extract_structured_text`（Issue 4.2 の 3 ページ）・`inspect_annotations`（Issue 4.2）で `cmp` により確かめた。
