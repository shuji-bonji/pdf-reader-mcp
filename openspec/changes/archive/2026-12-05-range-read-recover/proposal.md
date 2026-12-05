---
approved: 2026-12-05
pr: 71
implementation: required
targets: [common-errors]
---

# Proposal

## Why

pdf-reader-mcp#59 の段階 4 です。normativepdf と @normativepdf/recover を通るツールは、いまファイル全体をメモリーに読んでから `openDocument` に渡しています（`recover-service.ts` の `openPdf` → `readPdfFileShared`）。`tests/e2e/27-read-once.test.ts` の表で、ファイル全体を読む回数が 1 のツールの多くがこれです（`inspect_structure`・`inspect_catalog`・`inspect_tags`・`inspect_fonts`・`inspect_signatures`・`locate_objects`、`pages` を渡さない `read_images`・`inspect_annotations`、`response_format: "json"` の `get_page_count` など）。

normativepdf 0.10.0 と @normativepdf/recover 0.2.0 で、`openDocument` が読み口（`ByteSource`。`length`・同期の `read(start, end)`・任意の `blockSize`）を受け取れるようになりました。壊れていない文書では、ヘッダー・ファイルの末尾・相互参照節・求めたオブジェクトの範囲だけを読みます。10.37 MiB の検体で、開いてページの木まで読む量は 192 KiB でした。ただし recover も normativepdf も読んだ塊を保存しないので、キャッシュの無い読み口では同じ塊を何度も読みます（同じ検体で延べ 615 KB）。

範囲読みにすると、呼び出しの途中でファイルが書き換わったときに、前半と後半が別のファイルから読まれることがあります。ファイル全体を最初に読む形では、答えは読んだ瞬間のファイルに対するものでした。いまの範囲読みの口（文字の抽出の部品へ渡す口・描画の worker）は、読んでいる途中でファイルが短くなったときだけ例外（"became shorter"）を投げ、その例外はどの `code` にも分類されていないので `INTERNAL_ERROR` になります。長さが変わらない書き換えには気づきません。

## What Changes

- recover を 0.2.0 に、normativepdf を 0.10.0 に上げる。
- `FileByteSource` を足す。ツールの 1 回の呼び出しの中でファイルを開いたままにし、64 KiB の塊ごとに `fs.readSync` で読み、最近の 64 個（4 MiB）を保存する（2026-12-05 決定）。
- `openPdf`（`recover-service.ts`）は、ツールの呼び出しの中では `FileByteSource` を渡す。同じ呼び出しの中で同じパスを開くときは、同じ読み口を使い回す。呼び出しが終わると閉じる。呼び出しの外（サービスを直接呼ぶテストなど）では、いまのとおりファイル全体を渡す。
- 3 つの範囲読みの口（`FileByteSource`・文字の抽出の部品へ渡す口・描画の worker）は、開いたときのファイルの大きさと更新時刻を記録し、塊を読む前に `fstat` で比べる。変わっていたら、またはファイルが短くなっていたら、`INVALID_ARGUMENT`（`retryable: true`、`detail.reason: FILE_CHANGED`）で返す（2026-12-05 決定）。

### 変わる振る舞い

- recover を通るツールが、壊れていない文書でファイル全体を読まなくなる。27-read-once の表の「ファイル全体を読む回数」が、これらのツールで 1 → 0 になる（pdfjs が全ページを回るツールは、いまのとおり全体を読む）。
- 呼び出しの途中でファイルが書き換わったとき、`INTERNAL_ERROR`（短くなったとき）または気づかずに読み続けていた（長さが同じとき）のが、`INVALID_ARGUMENT`・`FILE_CHANGED` になる。

### 変わらない振る舞い

- 書き換わらないファイルについての、18 ツールの答え（ゴールデンの A/B で確かめる）。
- 大きさの上限（SPEC-READER-COMMON-ERRORS-009）を当てる場所と値。
- `read_url`（ダウンロードしたバイト列を渡す）。
- `tools/list`。

### 対象外

- 大きさの上限を、ファイル全体を読む読みだけに当てる案（#56 の案 C）。この変更の測定を見てから決める。
- pdfjs が全ページを回る読みを範囲読みにすること。
- 開いた後でファイルが別のファイルに置き換えられた（パスが別の inode を指すようになった）こと。開いたファイルを読み続けるので、答えは開いたファイルに対するもので食い違わない。

## Capabilities

- `common-errors`（ADDED: 010）

範囲読みそのもの（全体を読まないこと）は、段階 2a・2b・3 と同じく答えを変えない内部の変更で、要求には書きません。27-read-once の表（受入テスト）で固定します。

## 人が判断すること

- **`INVALID_ARGUMENT`・`FILE_CHANGED` にすること。** 2026-12-05 決定。SPEC-READER-COMMON-ERRORS-008 のファイルシステムのエラーと同じ形で、書き換えが終わってから呼び直せば通ることを `retryable: true` で表す。`detail.reason` の値 `FILE_CHANGED` は reader が足すもので、pdf-writer-mcp の語彙には無い。
- **3 つの読み口すべてに入れること。** 2026-12-05 決定。
- **版。** 0.28.0（2026-12-05 決定）。
