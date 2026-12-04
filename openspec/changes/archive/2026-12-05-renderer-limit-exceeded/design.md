# Design

## どこで断るか

`src/services/page-renderer.ts` の `renderPages` で、ファイルを開いた直後に断ります。順は次のとおりです。

1. `validatePdfPath`（パスの検査）
2. `openPdfFile`（`src/services/pdf-file-source.ts`）: `fstat` で大きさを取り、通常のファイルであることと、大きさの上限（SPEC-READER-COMMON-ERRORS-009）を確かめる。上限を超えれば `FILE_TOO_LARGE`
3. 大きさが `MAX_RENDERER_FILE_BYTES`（`0xFFFF_FFFF` = 4,294,967,295）を超えれば `RENDERER_LIMIT_EXCEEDED`
4. worker を起動する

2 と 3 のどちらでも、ファイルの中身は読まず、開いたファイルは閉じます。worker は起動しません。

## エラーの本文

```jsonc
{
  "error": "The file is 4,294,967,296 bytes. render_page can address at most 4,294,967,295 bytes (4 GiB - 1).",
  "code": "RENDERER_LIMIT_EXCEEDED",
  "retryable": false,
  "hint": "This is a limit of the renderer this server uses (its file offsets are 32-bit), not a limit of the PDF format and not a setting of this server. The other tools are not affected by it.",
  "detail": { "size_bytes": 4294967296, "limit_bytes": 4294967295 }
}
```

## ライブラリの制約と仕様の制約

- 仕様の制約: ISO 32000-2 はファイルの大きさを制限しない（Annex C の C.1）。相互参照表のバイトオフセットは 10 桁（C.4）で、約 10 GB まで表せる。
- ライブラリの制約: 描画の部品（@hyzyla/pdfium 3.0.1）は 32 ビットの WebAssembly で、`FPDF_FILEACCESS` の `m_FileLen` と読み取りの関数の位置（`unsigned long`）は 32 ビット。WebAssembly のメモリーの上限は 2 GiB（3.0.1 で実測）。範囲読み（#59 の段階 3）にしたので、メモリーの上限はファイルの大きさには当たらない。

## 受入テスト

- `tests/e2e/27-read-once.test.ts`: 疎なファイル（4 GiB + 1 バイト、ディスクを使わない）を作り、上限を 8,192 MiB にして `render_page` を MCP の呼び出しで呼ぶ。`code`・`retryable`・`detail`、読んだバイト数が 0 で開いたファイルを閉じたことを確かめる（RENDER-PAGE-003、COMMON-ERRORS-002・004）。上限を既定のままにすると `FILE_TOO_LARGE`（RENDER-PAGE-003）。
- `tests/tier1/common-errors.test.ts`: すべての `code` の `retryable` の表に `RENDERER_LIMIT_EXCEEDED: false` を足す（型が `Record<LawErrorCode, boolean>` なので、足し忘れると型検査で落ちる）。
