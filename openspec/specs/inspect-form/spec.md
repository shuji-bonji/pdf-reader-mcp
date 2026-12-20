---
spec_id: READER
kind: tool
introduced_by: inspect-form
---
# inspect-form Specification

## Purpose
`inspect_form` ツールが、フォーム（ISO 32000-2 §12.7）のフィールドの名前・種類・値を読んで報告するときの規則を定めます。値はフォームに書き込むツールに渡せる形で返し、値と外観の状態が合っているかは判定しません（判定は pdf-verify-mcp）。読めなかったときは、フィールドの数を `null` にして理由を返します。

## Requirements

### Requirement: SPEC-READER-INSPECT-FORM-001 inspect_form はフォームの終端フィールドを木の順に並べる

`inspect_form` は `filePath` を受け取り、カタログの `/AcroForm` の `/Fields` から深さ優先で木を下り、終端フィールドを `fields` に並べる（SHALL）。`/T` を持たない辞書はフィールドとして数えず Widget として扱い（R-12.7.4.2-4）、同じ参照を 2 度辿らない（SHALL）。説明文は「フォームのフィールド（名前・種類・値）を読むツール」で始め、合否を言わず、他のサーバーのツール名を書かない（SHALL）。

#### Scenario: 入れ子のフィールド
- **WHEN** `/Fields` が `user`（`/Kids` に `/T (name)` の子）と `agree` を持つ文書を渡す
- **THEN** `fields` の `name` は順に `user.name`・`agree`

#### Scenario: 循環した木でも止まる
- **WHEN** 子の `/Kids` が親を指す文書を渡す
- **THEN** 応答が返り、同じ名前のフィールドは 1 つだけ

### Requirement: SPEC-READER-INSPECT-FORM-002 各フィールドに名前・種類・値・選択肢・フラグ・Widget を返す

各フィールドは `name`（`/T` を `.` でつないだ完全修飾名）、`kind`（`text`・`checkbox`・`radio`・`dropdown`・`optionlist`・`button`・`signature`・`unknown`）、`value`、`defaultValue`（`/DV` が無ければ `null`）、`options`（選択とラジオ。ほかは省く）、`flags`（`readOnly`・`required`・`noExport`）、`alternateName`（`/TU`、無ければ `null`）、`widgets` を持つ（SHALL）。`FT`・`Ff`・`V`・`DV` は祖先から継ぐ（SHALL）。`widgets` の各要素は `objectNumber`・`page`（ページの `/Annots` から決めた 1 始まりの番号、どのページにも無ければ `null`）・`appearanceState`（`/AS` の名前、無ければ `null`）を持つ（SHALL）。

#### Scenario: 親から種類を継ぐ
- **WHEN** `/FT /Tx` を親だけが持つ終端フィールドを渡す
- **THEN** その `kind` は `text`

#### Scenario: Widget のページと外観の状態
- **WHEN** 2 ページ目に Widget を 1 つ持ち、その `/AS` が `/Off` のチェックボックスを渡す
- **THEN** `widgets[0].page` は `2`、`widgets[0].appearanceState` は `Off`

### Requirement: SPEC-READER-INSPECT-FORM-003 値は fill_form に渡せる形で返す

`value` は種類ごとに次の形にする（SHALL）。テキストは文字列（`/V` がテキストストリームなら中身を復号した文字列、無ければ `""`）。チェックボックスは、`/V` が Widget の「入」の状態の名前（`/AP /N` の `Off` でない鍵）と同じなら `true`、それ以外は `false`。ラジオは、`/Opt`（祖先から継ぐ。§12.7.5.2.3 Table 230）があれば選ばれた Widget の位置の書き出し値、無ければ `/V` の状態の名前、何も選ばれていなければ `null`。選択は選ばれた文字列の配列で、`options` はフィールド自身の `/Opt` から読む（Table 234）。署名とプッシュボタンは `value` を置かない。

#### Scenario: Opt のあるラジオ
- **WHEN** `/Opt [(red) (blue)]`、状態の名前が `/0`・`/1`、`/V /1` のラジオを渡す
- **THEN** `value` は `blue`、`options` は `["red", "blue"]`

#### Scenario: writer で書いた値が同じ形で読める
- **WHEN** pdf-writer-mcp の `fill_form` で `{"user.name": "Taro", "agree": true, "plan": "pro", "color": "blue"}` を入れた検体を渡す
- **THEN** 4 つのフィールドの `value` は渡した値と同じ

#### Scenario: ラジオの /Opt を祖先から継ぐ
- **WHEN** 祖先のフィールドだけが `/Opt [(red) (blue)]` を持ち、終端フィールドが `/V /1`、状態の名前が `/0`・`/1` のラジオを渡す
- **THEN** `value` は `blue`、`options` は `["red", "blue"]`

#### Scenario: 選択フィールドの /Opt は祖先から継がない
- **WHEN** 祖先のフィールドだけが `/Opt [(a) (b)]` を持ち、終端フィールドが `/V (a)` の選択フィールドを渡す
- **THEN** `value` は `["a"]`、`options` は空の配列

### Requirement: SPEC-READER-INSPECT-FORM-004 文書全体の項目と、読めた範囲を返す

応答は `totalFields`（`fields` の数）、`hasXfa`（`/AcroForm` に `/XFA` がある）、`needAppearances`（`/AcroForm` の `/NeedAppearances` の真偽、無ければ `false`）、`scope.formFields` を持つ（SHALL）。読めたときの `scope.formFields` は `{ status: "read" }`（SHALL）。

#### Scenario: XFA を持つ文書
- **WHEN** `/AcroForm` に `/XFA` を持つ文書を渡す
- **THEN** `hasXfa` は `true`

### Requirement: SPEC-READER-INSPECT-FORM-005 読めなかったときはフィールドの数を null にする

鍵を導けない暗号化文書、カタログを読めない文書、相互参照表を作り直して読み `/Fields` か `/Kids` の参照先がファイルに無い文書では、`totalFields`・`fields` を `0`・`[]` ではなく `null` にし、`scope.formFields` に `{ status: "failed", code, reason }`（参照先が欠けたときは `missingObjects` も）を書く（SHALL）。`code` は `ENCRYPTED_PDF` か `INVALID_PDF`（SHALL）。

#### Scenario: フィールドの前で切れたファイル
- **WHEN** `/Fields [4 0 R]` の 4 番の前で切れていて `startxref` の無いファイルを渡す
- **THEN** `totalFields` は `null`、`scope.formFields.status` は `failed`、`scope.formFields.missingObjects` は `[4]`

#### Scenario: 鍵を導けない暗号化文書
- **WHEN** 利用者パスワード付きで暗号化した文書をパスワード無しで渡す
- **THEN** `totalFields` は `null`、`scope.formFields.code` は `ENCRYPTED_PDF`

### Requirement: SPEC-READER-INSPECT-FORM-006 フォームが無い文書は 0 件と答える

カタログを読め、`/AcroForm` が無い、または `/Fields` が空の文書では、`totalFields: 0`・`fields: []`・`hasXfa: false`・`scope.formFields: { status: "read" }` を返す（SHALL）。

#### Scenario: フォームの無い文書
- **WHEN** `/AcroForm` を持たない文書を渡す
- **THEN** `totalFields` は `0`、`fields` は `[]`
