## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-020 最後の %%EOF の後ろにバイトがあるファイルの結果には、そのことを書く

`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize`・`inspect_signatures` は、ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` より後ろに、空白でないバイトがあるファイルの結果を返すとき、JSON の `scope.afterEof` に `{ bytes, objects, reason }` を書く（SHALL）。`bytes` は最初の空白でないバイトからファイルの末尾までの長さ、`objects` はそこにある `N G obj` の数で、どちらも `@normativepdf/recover` の `openDocument` が返した値である（SHALL）。`objects` が 1 以上のときの `reason` は、最後の `%%EOF` の後ろにオブジェクトの定義があること、増分更新が途中で切れた見込みがあること、結果はその前の版を読んだものであることを書く（SHALL）。`objects` が 0 のときの `reason` は、最後の `%%EOF` の後ろにバイトがあることを書き、増分更新のことは書かない（SHALL）。Markdown の応答には、同じことを 1 行書く（SHALL）。後ろが空白だけのファイルと、起点が無いファイルでは、`scope.afterEof` も Markdown の行も書かない（SHALL）。返す数と内容は、この項目によって変えない（SHALL）。根拠は ISO 32000-2 §7.5.5（ファイルの最後の行は `%%EOF` だけ）。これは観測で、合否ではない。

#### Scenario: 増分更新の途中で切れたファイルの結果

- **WHEN** 増分更新を足した文書を、足した分の 2 つ目の `startxref` より前で切って、8 ツールのそれぞれに JSON で渡す
- **THEN** どれも `scope.afterEof.objects` は 1 以上、`scope.afterEof.reason` に `%%EOF` と `incremental update` がある。`scope.crossReference` は無い

#### Scenario: Markdown の応答にも書く

- **WHEN** 同じファイルを 8 ツールのそれぞれに Markdown で渡す
- **THEN** どれも本文に `%%EOF` を含む行がある

#### Scenario: 返す内容は前の版のまま

- **WHEN** 同じファイルと、切る前の 1 つ目の版だけのファイルを `inspect_structure` と `read_text` に渡す
- **THEN** `scope.afterEof` を除いた応答は 2 つのファイルで同じ

#### Scenario: オブジェクトでないバイトが後ろにあるファイル

- **WHEN** 壊れていない文書の末尾に `SomeData` を足して `inspect_structure` に渡す
- **THEN** `scope.afterEof` は `bytes: 8`・`objects: 0` で、`reason` に `incremental update` が無い

#### Scenario: 壊れていないファイルでは書かない

- **WHEN** 壊れていない文書と、増分更新が完結している文書を 8 ツールに渡す
- **THEN** どれも `scope.afterEof` が無く、Markdown の本文に `%%EOF` を含む行が無い
