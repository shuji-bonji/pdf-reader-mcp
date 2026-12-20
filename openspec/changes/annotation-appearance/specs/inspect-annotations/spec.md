## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-005 注釈ごとに外観辞書の N・R・D の形を返す

`inspect_annotations` は各注釈に `appearance` を置き、`/AP`（ISO 32000-2 §12.5.2 Table 166）が無ければ `null` にする（SHALL）。`/AP` があれば `normal`・`rollover`・`down` に `N`・`R`・`D` の形（`stream`・`subdict`・`absent`・`unreadable`。§12.5.5 Table 170）を返す（SHALL）。`absent` の `R`・`D` には `N` が使われる（Table 170 の既定値）。`appearance: null` は違反を意味しない（Table 166 の例外）。

#### Scenario: N だけを持つ Square 注釈

- **WHEN** `/AP << /N 10 0 R >>`（10 はストリーム）の Square 注釈を持つ文書を渡す
- **THEN** その注釈の `appearance.normal` は `stream`、`rollover` と `down` は `absent`

#### Scenario: N がサブ辞書のチェックボックス

- **WHEN** `/AP << /N << /Yes 2 0 R /Off 3 0 R >> /D << /Yes 4 0 R /Off 5 0 R >> >>` の Widget を持つ文書を渡す
- **THEN** その注釈の `appearance.normal` は `subdict`、`down` は `subdict`、`rollover` は `absent`

#### Scenario: /AP の無い Link 注釈

- **WHEN** `/AP` を持たない Link 注釈を持つ文書を渡す
- **THEN** その注釈の `appearance` は `null`

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-006 外観の状態の名前と、N のサブ辞書のキーを返す

`inspect_annotations` は各注釈の `appearanceState` に注釈辞書の `/AS` の名前（§12.5.2 Table 166）を、無ければ `null` を返す（SHALL）。`/AP` の `N` がサブ辞書なら `appearance.states` にそのキーをファイルの順に返し、そうでなければ `null` にする（SHALL）。`/AS` が `states` にあるか、`/V` と合うか（§12.7.5.2.3）は判定しない（SHALL）。

#### Scenario: 入の状態のチェックボックス

- **WHEN** `/AS /Yes`、`/AP << /N << /Yes 2 0 R /Off 3 0 R >> >>` の Widget を持つ文書を渡す
- **THEN** その注釈の `appearanceState` は `Yes`、`appearance.states` は `["Yes", "Off"]`

#### Scenario: AS の状態の外観が無い

- **WHEN** `/AS /On`、`/AP << /N << /Yes 2 0 R /Off 3 0 R >> >>` の Widget を持つ文書を渡す
- **THEN** その注釈の `appearanceState` は `On`、`appearance.states` は `["Yes", "Off"]` で、応答に合否の項目は無い

#### Scenario: N がストリームの注釈

- **WHEN** `/AP << /N 10 0 R >>`（10 はストリーム）で `/AS` を持たない Stamp 注釈を持つ文書を渡す
- **THEN** その注釈の `appearanceState` は `null`、`appearance.states` は `null`

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-007 R と D が N と同じオブジェクトかを別々に返す

`inspect_annotations` は `appearance.sameAsNormal` を `{ rollover, down }` の形で返す（SHALL）。各値は、`R`（または `D`）と `N` が同じ間接参照なら `true`、違う間接参照なら `false`、`R`（または `D`）が `absent` か `unreadable` のとき、またはどちらかが直接オブジェクトで参照を比べられないときは `null` にする（SHALL）。

#### Scenario: D が N と同じストリームを指す

- **WHEN** `/AP << /N 10 0 R /D 10 0 R /R 11 0 R >>` の注釈を持つ文書を渡す
- **THEN** その注釈の `appearance.sameAsNormal` は `{ "rollover": false, "down": true }`

#### Scenario: R と D の無い注釈

- **WHEN** `/AP << /N 10 0 R >>` の注釈を持つ文書を渡す
- **THEN** その注釈の `appearance.sameAsNormal` は `{ "rollover": null, "down": null }`

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-008 外観はファイルの注釈辞書から読み、読めない参照を無いと書かない

`inspect_annotations` は 005〜007 の値を、pdfjs の内部の値ではなくファイルの注釈辞書の `/AP`・`/AS` から読む（SHALL）。相互参照表を作り直した文書で `N`・`R`・`D` の参照先が無いときは、その形を `unreadable` にし、`absent` にしない（SHALL）。`hasAppearance` は今の値のまま残す（SHALL）。

#### Scenario: N の参照先が無い

- **WHEN** 相互参照表を作り直して読む文書で、`/AP << /N 99 0 R >>` の 99 番が無い注釈を渡す
- **THEN** その注釈の `appearance.normal` は `unreadable`

#### Scenario: hasAppearance は変わらない

- **WHEN** fixtures の注釈付き文書を渡す
- **THEN** 各注釈の `hasAppearance` は、この変更の前の版の値と同じ
