# Design

## 判定の順

`src/services/page-renderer.ts` の `renderPages` は、ファイルを開いた後、次の順に確かめます。

1. `validatePdfPath`（パスの検査）
2. `openPdfFile`（`src/services/pdf-file-source.ts`）: `fstat` で大きさを取り、通常のファイルであることを確かめる
3. **大きさが `MAX_RENDERER_FILE_BYTES`（4,294,967,295）を超えれば `RENDERER_LIMIT_EXCEEDED`**（0.26.0 は 4 の後だった）
4. 大きさの上限（SPEC-READER-COMMON-ERRORS-009）を超えれば `FILE_TOO_LARGE`
5. worker を起動する

`openPdfFile` に、大きさの上限を当てる前に呼ぶ関数（`beforeSizeLimit`）を渡せるようにします。ほかの呼び出し元（`openFileRange`）は渡さないので、振る舞いは変わりません。2〜4 のどこで断っても、ファイルの中身は読まず、開いたファイルは閉じます。

## hint の文

0.26.0 の `FILE_TOO_LARGE` の `hint` の一文:

> A tool reads the whole file into memory even when you ask for one page, so time and memory grow with the file.

reader 0.26.0 で、ファイル全体を読まないツールは `get_page_count`・`render_page`・`pages` を渡した `read_images` と `inspect_annotations` です（`tests/e2e/27-read-once.test.ts` の表）。ほかのツールは全体を読みます。ツールの一覧を `hint` に書くと、次に範囲読みのツールが増えたときにまた古くなるので、事実として変わりにくい形にします。

> Most tools read the whole file into memory, so time and memory grow with the file.

## 受入テスト

- `tests/e2e/27-read-once.test.ts`: 「上限を上げていなくても 4 GiB 以上は描画の部品の限界として断る」を足す。0.26.0 の「上限を上げていなければ FILE_TOO_LARGE」は、ファイルを 4 GiB 未満（64 MiB の疎なファイル）に替える（RENDER-PAGE-003）。
- 🔴 OpenSpec 1.14.1 は、MODIFIED で既存の Scenario を消すことを拒む（archive が Scenario を落とさないため）。そこで「上限を上げていなければ FILE_TOO_LARGE」は名前を残し、WHEN を 4 GiB 未満のファイルにした。名前の言うことは、この WHEN の下で成り立つ。
- `tests/tier1/common-errors.test.ts`: `FILE_TOO_LARGE` の `hint` が「even when you ask for one page」を含まないこと。文はテストが固定しないと残るので、ここで固定する。
