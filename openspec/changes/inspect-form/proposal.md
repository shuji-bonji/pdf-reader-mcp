---
approved: 2026-12-20
pr: 128
implementation: required
targets: [inspect-form, tools-list]
---

# Proposal

## Why

pdf-reader-mcp#83 です。「この PDF のフォームに何が入っているか」に、reader のツールだけでは答えられません。Grok Build の評価（G-51）では、エージェントがフィールドの名前を pdf-writer-mcp の `fill_form` のエラーの文から、値を `qpdf --qdf` の出力から読みました。読むためのツールが無いので、書くためのツールのエラーが読み取りに使われています。

方針は本人が #83 のコメント（2026-12-20 22:19 JST、issuecomment-7887426460）で決めています。

1. `inspect_form` を独立したツールとして足す。説明文の先頭に「フォームのフィールド（名前・種類・値）を読むツール」と書き、writer のツール名は書かない。
2. 読み方の正本は pdf-writer-mcp の `src/services/acroform-read.ts`（完全修飾名、`/T` を持たない辞書をフィールドと数えない、`FT`・`V`・`Ff`・`DV` の継承、循環の検知）。reader 内に移し、writer の出力と突き合わせるテストを書く。
3. 値は `fill_form` と往復できる形にする（下の表）。
4. 各終端フィールドと文書全体について、下の項目を返す。
5. 読めなかったときは `inspect_signatures` と同じ形にする（数を `null`、理由を `scope`）。

| 種類 | 返す値 |
| --- | --- |
| テキスト | 文字列（`/V` がテキストストリームなら中身を復号した文字列） |
| チェックボックス | `true`・`false` |
| ラジオボタン（`/Opt` あり） | `/Opt` の書き出し値（状態の名前 `/1` ではない） |
| ラジオボタン（`/Opt` なし） | 状態の名前 |
| 選択（dropdown・optionlist） | 選ばれた文字列の配列 |
| 署名 | 値を返さない（名前と種類だけ） |

writer の `listFields`（`describeField`）は、チェックボックスを真偽、ラジオを `/Opt` の書き出し値（無ければ状態の名前）、選択を文字列の配列で返しています。この形は `fill_form` の `values` が受け取る形と同じです。

## What Changes

- 新しい capability `inspect-form`（001〜006）:
  - 001: ツールと説明文。`/AcroForm` の `/Fields` から木を下り、終端フィールドを並べる。
  - 002: 各フィールドの項目（名前・種類・値・既定値・選択肢・フラグ・`TU`・Widget のページとオブジェクト番号）。
  - 003: 値の正規化（上の表）。
  - 004: 文書全体の項目（`totalFields`・`hasXfa`・`needAppearances`・`scope.formFields`）。
  - 005: 読めなかったとき（暗号化で鍵を導けない・カタログを読めない・作り直した表で参照先が欠けた）は数と一覧を `null` にする。
  - 006: フォームが無い文書は `totalFields: 0`・`fields: []`。
- tools-list（MODIFIED 003）: 19 ツールに `inspect_form` を足して 20 ツールにする。

変えないもの: `inspect_annotations` の Widget の項目、`inspect_signatures`、writer。

版の案: 0.45.0（minor。ツールが増える）。

## 条文

この PR では pdf-spec-mcp で原文を引き直していません（クラウドから届かないため）。要求 ID は writer の `acroform-read.ts` と #93・pdf-verify-mcp#48 のコメント（2026-12-13 に pdf-spec-mcp 0.14.0 で引いたもの）から取りました。実装 PR の前に、§12.7.4.1〜12.7.4.3・§12.7.5.2.3・§12.7.5.2.4・§12.7.5.3・§12.7.5.4・Table 226〜234 を引き直して確かめます。

| 条文 | 使うところ |
| --- | --- |
| R-12.7.4.1-1・-3〜-5・-9〜-11（§12.7.4.1） | フィールドは間接オブジェクト、継承、`/Kids` の 2 つの意味 |
| R-12.7.4.2-2・-4（§12.7.4.2） | 完全修飾名、`/T` を持たない辞書は Widget |
| Table 227・229・231・233 | `/Ff` のビット（ReadOnly 1・Required 2・NoExport 3・Radio 16・Pushbutton 17・Combo 18） |
| §12.7.5.2.3・R-12.7.5.2.4-5 | チェックボックスとラジオの `/V` と状態の名前、`/Opt` の書き出し値 |
| §12.7.3 Table 224 | `/AcroForm` の `NeedAppearances`・`XFA` |

## 人が判断すること

1. **Widget ごとに外観の状態（`/AS`）も返す。** 本人のコメントの項目には入っていませんが、#93 が挙げているとおり、チェックボックスとラジオの画面と印刷は `/AS` が決めます（§12.7.5.2.3）。`/V` だけを返すと、`/V` と `/AS` が食い違う文書で、見た目と違う値を報告します。名前を 1 つ返すだけなので、002 に入れました。食い違いの判定は reader ではせず、pdf-verify-mcp#48 に残します。外観辞書（`/N`・`/R`・`/D`）の形は #93 の範囲で、ここでは返しません。
2. **writer との突き合わせは、writer を依存に入れずに行う。** reader は writer に依存しません。writer の `fill_form` で値を入れた検体と、writer の `listFields` が返した値（JSON）を `tests/fixtures/` に置き、`inspect_form` の値と一致することを確かめる案です。writer の読み方が変わったら、検体と JSON を作り直します。
3. **フィールドの数に上限を設けない。** 応答の上限（SPEC-READER-RESPONSE-LIMIT-001）で `fields` を要素の境目で切るので、ツールの側では切りません。
4. **ページ番号は Widget の `/P` ではなく、ページの `/Annots` から決める。** `/P` は任意（§12.5.2 Table 166）なので、ページの木を辿って `/Annots` にある Widget の位置を使います。どのページの `/Annots` にも無い Widget は `page: null` にします。
