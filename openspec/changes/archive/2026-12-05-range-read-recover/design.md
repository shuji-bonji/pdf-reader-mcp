# Design

## FileByteSource

`src/services/file-byte-source.ts` に置きます。normativepdf の `ByteSource` を実装します。

| 項目 | 値 |
| --- | --- |
| `length` | 開いたときの `fstat` の大きさ |
| `blockSize` | 65,536（`RANGE_CHUNK_SIZE` と同じ） |
| `read(start, end)` | 塊（65,536 バイト境界）ごとに読み、保存した塊から返す。1 つの塊に収まる範囲は `subarray`、またがる範囲はつないだ複製 |
| 保存する塊 | 最近の 64 個（4 MiB）。超えたら最も古く使った塊から捨てる |
| ファイルを読む | `fs.readSync(fd, …)`。normativepdf の解析が同期なので、読み取りも同期にする |

### 書き換えの確認（SPEC-READER-COMMON-ERRORS-010）

開いたときの `fstat` の `size` と `mtimeMs` を記録します。保存していない塊を読む前に `fs.fstatSync(fd)` で比べ、違えば `FILE_CHANGED` の例外を投げます。`readSync` が求めた長さより短く読めたときも同じです。確認は保存していない塊を読むときだけなので、`fstat` の回数は読む塊の数（壊れていない 10 MiB の文書で 3〜4 回）と同じです。

保存した塊から答えるときは確かめません。保存した塊は、確かめた時点のファイルの中身です。

## 呼び出しとの結び付け

`withSharedReads`（`utils/pdf-helpers.ts`。ツールの 1 回の呼び出しごとに `tools/index.ts` が包む）が持つ `AsyncLocalStorage` の入れ物に、パスごとの `FileByteSource` も入れます。

- `openPdf(path)`: 入れ物があれば、そのパスの `FileByteSource` を作るか使い回して `openDocument` に渡す。入れ物が無ければ（サービスを直接呼ぶテストなど）、いまのとおり `readPdfFileShared` の全体を渡す。
- `withSharedReads(run)`: `run` が終わったら（成功しても失敗しても）、入れ物の `FileByteSource` をすべて閉じる。
- 開く手順は `openPdfFile`（パスの検査の後、通常のファイルであることと大きさの上限を確かめる。SPEC-READER-COMMON-ERRORS-009）を使う。全体を読む口と同じ例外の分類になる。

## 文字の抽出の部品へ渡す口と、描画の worker

- `FileRangeTransport`（`pdf-file-source.ts`）: `openPdfFile` が返す `stat` の `size` と `mtimeMs` を受け取り、`requestDataRange` で読む前に `handle.stat()` で比べる。短く読めたときの例外も `FILE_CHANGED` にする。
- 描画の worker（`page-renderer.worker.mjs`）: `workerData` に `mtimeMs` を足し、`getBlock` で読む前に `fstatSync(fd)` で比べる。いまの「became shorter」の例外を、`FILE_CHANGED` として分類できる形（`name`・`path`・`reason`）にする。worker から呼び出し側へ戻る例外は、メッセージで渡るので、`page-renderer.ts` で同じ例外に組み直す。

## 例外の分類

`src/utils/error-handler.ts` に `fileChangedError({ path, cause })` を置き、`handleStructuredError` が `INVALID_ARGUMENT`・`retryable: true`・`detail: { reason: 'FILE_CHANGED', path, cause }` にします。SPEC-READER-COMMON-ERRORS-008 のファイルシステムのエラーと同じ形です。`error` の文は英語で、入力のパスを名指します（SPEC-READER-COMMON-ERRORS-005）。

## 確かめ方

- 受入テスト（COMMON-ERRORS-010）: `FileByteSource`・`FileRangeTransport` を直接開き、書き換え・短縮の後に読ませる。描画は、読んでいる途中で短くなる場面を作れる検体で確かめる（作れなければ、worker の `getBlock` に渡す前の確認を単体で確かめ、そのことを record に書く）。
- 27-read-once の表: recover を通るツールの「ファイル全体を読む回数」を 0 にし、「範囲ごとに読むために開く回数」を足す。8 MiB の詰め物を持つ文書で、`inspect_catalog` などが読んだ量が 1 MiB 未満であることを足す。
- ゴールデンの A/B: 手元の `.golden/` の基準と比べ、18 ツールの出力の差が 0 件であること（`scripts/golden.mjs`）。
- `tools/list`: 変更前（0.27.0）と同じであること。
- 測定: 800 MiB の詰め物・S1000D Issue 7・Issue 4.2 で、ツールごとのメモリーと時間を変更前後で測る（手元の VM）。
