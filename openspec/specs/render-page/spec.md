---
spec_id: READER
kind: tool
introduced_by: render-page-retry-after-install
---
# render-page Specification

## Purpose
`render_page` ツールが PDF のページを画像に描画して返す振る舞いを定めます。この初版には、描画に使う任意の部品の読み込みだけを書きます。描画の寸法・形式・予算・時間切れは、このツールを次に触る変更で起こします。

## Requirements

### Requirement: SPEC-READER-RENDER-PAGE-001 描画の部品の読み込みに失敗した結果を覚えない

描画に使う任意の部品の読み込みに失敗したとき、本サーバはその失敗をプロセスの中に覚えず、次の `render_page` の呼び出しで読み込みをやり直す（SHALL）。読み込みに成功した部品は使い回してよい。部品が無いときの応答が「入れて、もう一度呼んで」と案内する以上、同じプロセスへの再試行で結果が変わりうる作りでなければならない。

#### Scenario: 読み込みに失敗した後で部品が入ると、次の呼び出しで読み込む
- **WHEN** 1 回目の読み込みが失敗し、その後で部品が読み込める状態になってから、同じプロセスでもう一度読み込みを求める
- **THEN** 2 回目は読み込みをやり直し、部品を返す

#### Scenario: 読み込みに成功した部品は 2 回目に読み込み直さない
- **WHEN** 1 回目の読み込みが成功した後で、同じプロセスでもう一度読み込みを求める
- **THEN** 読み込みは 1 回だけ行われ、2 回目は 1 回目と同じ部品を返す

### Requirement: SPEC-READER-RENDER-PAGE-002 成功応答に描画した範囲を申告する

`render_page` の成功応答の本文の最初に、family 共通の見出し `## Scope of this reading` の節を置き、頼まれたページ、描画したページ、描画しなかったページとその理由を書く（SHALL）。全ページを描画できたときも、この節を出す（SHALL）。画像の返し方は変えない。

#### Scenario: 全ページを描画したときも射程の節を出す

- **WHEN** 1 ページの文書の 1 ページ目の描画を頼み、描画できる
- **THEN** 本文に `## Scope of this reading` があり、頼まれたページ 1 と描画したページ 1 を書いている

#### Scenario: 描画しなかったページを射程の節に書く

- **WHEN** 応答の予算を越えて、頼まれたページの一部を描画しない
- **THEN** 射程の節に、描画しなかったページの番号と理由がある

### Requirement: SPEC-READER-RENDER-PAGE-004 描画の部品が位置を表せない大きさのファイルは RENDERER_LIMIT_EXCEEDED で断り、それより小さいファイルには大きさの上限を当てない

`render_page` は、描画の部品がファイルの中の位置を表せない大きさ（4,294,967,296 バイト = 4 GiB 以上）のファイルを、中身を 1 バイトも読まずに `code` `RENDERER_LIMIT_EXCEEDED` で断る（SHALL）。`error` にファイルの大きさと描画できる大きさの最大を書き、`hint` に、これは PDF の形式の制限でもこのサーバーの設定でもなく、ほかのツールには当たらないことを書き、`detail` に `sizeBytes` と `limitBytes`（4,294,967,295）を書く（SHALL）。`render_page` は範囲ごとに読むので、大きさの上限（SPEC-READER-COMMON-ERRORS-009）を当てず、4 GiB 未満のファイルには上限の値にかかわらず `FILE_TOO_LARGE` を返さない（SHALL）。PDF の形式はファイルの大きさを制限しない（ISO 32000-2 Annex C の C.1。相互参照表のバイトオフセットは 10 桁で、C.4）。

#### Scenario: 上限を上げても 4 GiB 以上は描画の部品の限界として断る

- **WHEN** 大きさの上限を 4 GiB より大きくして、4 GiB 以上のファイルを `render_page` に渡す
- **THEN** `code` は `RENDERER_LIMIT_EXCEEDED`、`retryable` は `false`、`detail.sizeBytes` はファイルの大きさ、`detail.limitBytes` は 4294967295 で、ファイルの中身を読んでいない

#### Scenario: 上限を上げていなくても 4 GiB 以上は描画の部品の限界として断る

- **WHEN** 大きさの上限を既定のままにして、4 GiB 以上のファイルを `render_page` に渡す
- **THEN** `code` は `RENDERER_LIMIT_EXCEEDED`、`retryable` は `false` で、上限を上げる案内（`next_actions` の `raise_size_limit`）が無い

#### Scenario: 4 GiB 未満なら上限を超えていても描く

- **WHEN** 大きさの上限を既定（200 MiB）のままにして、上限を超える 4 GiB 未満のファイル（256 MiB）を `render_page` に渡す
- **THEN** エラーにならず、1 ページを描く

### Requirement: SPEC-READER-RENDER-PAGE-005 フォームの Widget の外観を描く

`render_page` は、ページのフォームのウィジェット注釈（`/Subtype /Widget`）を、その外観ストリーム（`/AP`）で描く（SHALL）。PDFium のフォームの環境を作って描き、文書の JavaScript は動かさない（SHALL）。フォームの無いページの画像は変えない（SHALL）。

#### Scenario: 値を入れたフォーム

- **WHEN** 値を入れたテキストフィールドと、チェックを入れたチェックボックスを持つページ（どちらも外観ストリームあり）を `render_page` で描く
- **THEN** テキストフィールドの矩形の中に、白でない画素がある

#### Scenario: フォームの無いページ

- **WHEN** フォームの無いページを描く
- **THEN** 画像は変更の前と同じ
