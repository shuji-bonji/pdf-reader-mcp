# Design

## 上限を当てる場所

| 読み | 場所 | 当てる時点 | 判定 |
| --- | --- | --- | --- |
| ファイル全体を読む | `readPdfFile`（`utils/pdf-helpers.ts`）。文字の抽出の部品の `loadDocument` の `readsEveryPage`、`readPdfFileShared` がここを通る | 読む前（`stat`） | ファイルの大きさ > 上限、または > 2,147,483,647 バイト（011） |
| 全オブジェクトを解析する | `analyzeStructure`（`services/structure-service.ts`）。`inspect_structure` と `compare_structure` が通る | 開く前（`stat`） | ファイルの大きさ > 上限 |
| 文字の抽出の部品の範囲読み | `FileRangeTransport.requestDataRange`（`services/pdf-file-source.ts`） | 求められた時点（文書を開く間だけ） | 文書を開く間に求められた量の合計 > 上限 |
| recover の範囲読み | `FileByteSource.read`（`services/file-byte-source.ts`） | 求められた時点 | 1 回の `read(start, end)` の長さ > 上限 |
| 描画の部品の範囲読み | 当てない | — | 4 GiB 以上だけ `RENDERER_LIMIT_EXCEEDED`（いまのまま） |

`openPdfFile`（範囲ごとに読む 3 つの口が使う）からは、上限の検査を外します。通常のファイルであることの検査と、`render_page` の 4 GiB の判定（`beforeSizeLimit`）は残します。

### 文字の抽出の部品の範囲読みを、文書を開く間の合計で数える理由

部品（pdfjs-dist 4.10.38）は、範囲読みのときもファイルの長さの `Uint8Array` を 1 つ作り（`ChunkedStream`）、受け取った範囲をそこに書き込んで、文書を閉じるまで持ちます。相互参照表が使えないときは、文書を開く途中で `XRefParseException` → `requestLoadedStream` → `requestAllChunks` となり、まだ読んでいない塊をすべて求めてきます（ISO 32000-2 Annex C.4 の組み直し）。これは文書を開く間に起きるので、開く間に求められた量の合計で当てます。

開いた後（ページを読む間）は数えません。`pages` に多くのページを渡すと合計はファイルの大きさに近づきますが、利用者が明示した読みです。加えて、開いた後に読み取りを止めると、部品は失敗をページごとの別の例外として返し、`FILE_TOO_LARGE` として届けられません。

部品は失敗を伝える口を持たないので、上限を超えたら `FileRangeTransport.fail` で `FILE_TOO_LARGE` の例外を残し、`onFailure` で読み込みを止めます（`FILE_CHANGED` と同じ経路。`loadDocument` が `range.failure` を投げる）。

### recover の範囲読みを 1 回の長さで数える理由

`FileByteSource` は最近の 64 塊（4 MiB）だけを持ち、それより古い塊は捨てます。合計はメモリーを表しません。recover が全体を求めるのは、組み直しのために `source.read(0, length)` で全体を 1 回に読むときで、このときは長さ分の配列を作ります。1 回の長さで当てます。

## next_actions

`FILE_TOO_LARGE` を作る `fileTooLargeError` が、いまのツールの呼び出しの名前と引数を知る必要があります。`withSharedReads` の入れ物（`CallStore`、`AsyncLocalStorage`）に、ツールの名前と `file_path`・`pages` を入れます（`tools/index.ts` の `sharingReads` が `registerTool` の名前と引数を渡す）。

- 入れ物のツールが `read_text`・`search_text`・`read_images`・`inspect_annotations` で、`pages` が無く、断るファイルが入力の `file_path` と同じとき: `{ action: <ツール名>, reason, example: { file_path, pages: "1" } }` を先に置く。`search_text` は `query` も必須なので `example` に入力の `query` を写す。
- 011（2 GiB 超）: `raise_size_limit` を置かない。上の 4 ツールでは同じツールに `pages`、それ以外では `read_text` に `pages: "1"`。

入れ物が無いとき（サービスを直接呼ぶテスト）は、`raise_size_limit` だけにします。

## summarize の扱い

`summarize` は、文書の情報・1 ページ目の文字・画像の数などを `half` で別々に読み、失敗したものを射程に `NOT DONE` と書いて、`isError: false` で返します。0.28.0 で 1 MiB を超える文書に上限 1 MiB で `FILE_TOO_LARGE` が返っていたのは、最初の読みが開く前に上限に当たっていたためです。案 C で最初の読みが範囲読みになると、全体を読む `half` だけが失敗し、射程に `NOT DONE — FILE_TOO_LARGE` と書いて成功の応答になります。

これを避けるため、`summarize` は最初に全体を読む読みの検査（`assertWholeReadAllowed`）を呼び、通らなければ `FILE_TOO_LARGE` のエラー応答にします。`extract_tables`・`extract_structured_text` は全体を読む口が最初の読みなので、そのままで同じ形になります（受入テストで確かめる）。

## 2 GiB の判定

Node の `fs.readFile` は 2,147,483,647 バイトを超えるファイルで `ERR_FS_FILE_TOO_LARGE` を投げます（Node 22 の `kIoMaxLength`）。`readPdfFile` は読む前に `stat` の大きさと比べ、超えていれば 011 の `FILE_TOO_LARGE` を投げます。上限の比較より先に行います（上限を上げても読めないため）。

## 確かめ方

- 受入テスト: `tests/e2e/26-file-size-limit.test.ts` に、上限 1 MiB の各ツールの振る舞い（範囲読みは通る・全体読みは断る・`next_actions`）と、`startxref` が相互参照表を指していない 1.2 MiB の文書を足す。2 GiB を超える文書は、穴の空いたファイル（sparse）で組み立てる（ディスクを使わない）。
- `tests/e2e/27-read-once.test.ts` の RENDER-PAGE-003 のテストを 004 に替え、「上限を上げていなければ FILE_TOO_LARGE」を「4 GiB 未満なら上限を超えていても描く」に書き替える。
- 変更前の `src/` で、足したテストが落ちることを確かめる。
- 測定: 変更後の dist で、1 GiB・2.5 GiB の詰め物を上限を既定のまま各ツールに渡し、範囲読みのツールが結果を返し、全体読みのツールが `FILE_TOO_LARGE` を返すことを確かめる。
