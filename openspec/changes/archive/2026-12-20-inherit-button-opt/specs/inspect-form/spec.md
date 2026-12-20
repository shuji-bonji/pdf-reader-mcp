## MODIFIED Requirements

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
