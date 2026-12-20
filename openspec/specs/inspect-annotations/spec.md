---
spec_id: READER
kind: tool
introduced_by: annotation-flags
---
# inspect-annotations Specification

## Purpose
`inspect_annotations` ツールが、ページの注釈をどの範囲で返し、注釈ごとに注釈フラグ（注釈辞書の `F`。ISO 32000-2 §12.5.3 Table 167）をどう返すかを定めます。また、注釈ごとの `rect` に注釈辞書の `Rect`（§12.5.2 Table 166）を、`appearance`・`appearanceState` に外観辞書 `AP` の形と `AS`（§12.5.5 Table 170）をどう返すかを定めます。起こした範囲はこれだけで、`pages`・集計の項目・`contents` などのほかの振る舞いは、まだ要求にしていません。注釈フラグや外観の状態に照らした合否は pdf-verify-mcp が返します。

## Requirements

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-001 注釈フラグの値にかかわらず、ページの注釈をすべて返す

`inspect_annotations` は、範囲のページの `/Annots`（ISO 32000-2 §7.7.3.3）にある注釈を、注釈フラグ（注釈辞書の `F`。§12.5.2 Table 166、各ビットは §12.5.3 Table 167）の値にかかわらず `annotations` に返し、`totalAnnotations`・`bySubtype`・`byPage` に数える（SHALL）。Invisible（ビット 1）・Hidden（ビット 2）・NoView（ビット 6）が立った注釈も除かない（SHALL）。これらは画面に描かないことを指示するビットで、注釈がファイルに無いことを意味しない。Print と NoView が立った注釈は、画面に描かれずに印刷される（§12.5.3 Table 167）。

#### Scenario: NoView の注釈も返して数える

- **WHEN** 1 ページ目の `/Annots` に、`F` が 36（Print + NoView）の Circle 注釈と、`F` が 28 の Popup 注釈を持つ文書を渡す
- **THEN** `totalAnnotations` は 2、`bySubtype.Circle` は 1、`byPage` の 1 ページ目は 2 で、`annotations` に Circle がある

#### Scenario: Hidden の注釈も返して数える

- **WHEN** 1 ページ目の `/Annots` に、`F` が 6（Hidden + Print）の Line 注釈だけを持つ文書を渡す
- **THEN** `totalAnnotations` は 1 で、`annotations[0].subtype` は `Line`

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-002 注釈ごとに注釈フラグを整数と名前の両方で返す

`inspect_annotations` は、`annotations` の各注釈に、注釈辞書の `F` の値を `annotationFlags`（整数）に、立っているビットの名前を `annotationFlagNames`（文字列の配列）に返す（SHALL）。`F` が無い注釈は、Table 166 の既定の 0 と空の配列を返す（SHALL）。名前は Table 167 の 10 個（`Invisible`・`Hidden`・`Print`・`NoZoom`・`NoRotate`・`NoView`・`ReadOnly`・`Locked`・`ToggleNoView`・`LockedContents`）をビットの小さい順に並べ、Table 167 に無いビットは名前に入れず `annotationFlags` の整数にだけ残す（SHALL）。

#### Scenario: Print と NoView が立った注釈

- **WHEN** `F` が 36 の Circle 注釈を持つ文書を渡す
- **THEN** その注釈の `annotationFlags` は 36、`annotationFlagNames` は `["Print", "NoView"]`

#### Scenario: F の無い注釈

- **WHEN** `F` を持たない Text 注釈を持つ文書を渡す
- **THEN** その注釈の `annotationFlags` は 0、`annotationFlagNames` は空の配列

#### Scenario: Table 167 に無いビットは整数にだけ残す

- **WHEN** `F` が 4100（Print + ビット 13）の Square 注釈を持つ文書を渡す
- **THEN** その注釈の `annotationFlags` は 4100、`annotationFlagNames` は `["Print"]`

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-003 どこまで読んだかを scope で返す

`inspect_annotations` は応答に `scope` を置き、`scope.annotations` に注釈の読み取りの結末（`{ status: "read" }`、または `{ status: "failed", code, reason }`）を、`scope.pagesRead` に読んだページの範囲（`pages` に渡せる形）を書く（SHALL）。応答の上限で切ったときは、SPEC-READER-RESPONSE-LIMIT-001 の規則で `scope.notReturnedPages` が付く（SHALL）。

#### Scenario: 切れた応答

- **WHEN** 注釈が上限を超える数ある文書に、`pages` を渡さずに `inspect_annotations` を呼ぶ
- **THEN** `scope.annotations.status` は `read`、`scope.notReturnedPages` は `truncation.omittedPages` と同じ値

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-004 rect は注釈辞書の /Rect の値を、左下と右上の順に並べて返す

`inspect_annotations` は、`annotations` の各注釈の `rect` に、注釈辞書の `Rect`（ISO 32000-2 §12.5.2 Table 166）の 4 つの数を、`[左下の x, 左下の y, 右上の x, 右上の y]` に並べ直して返す（SHALL。§7.9.5）。表示ソフトが表示のために選ぶ矩形（`/AP` の無い Text 注釈のアイコンの大きさなど。§12.5.6.4・§12.5.3）は `rect` に入れない（SHALL）。`Rect` が無いとき、または 4 つの有限の数でないときは、`rect` を `null` にする（SHALL）。

#### Scenario: /AP の無い Text 注釈でもファイルの /Rect を返す

- **WHEN** `/Rect [50 300 70 320]` で `/AP` の無い Text 注釈を 1 つ持つ文書を渡す
- **THEN** その注釈の `rect` は `[50, 300, 70, 320]`

#### Scenario: 右上と左下の順で書かれた /Rect は並べ直す

- **WHEN** `/Rect [200 400 100 300]` の Square 注釈を持つ文書を渡す
- **THEN** その注釈の `rect` は `[100, 300, 200, 400]`

#### Scenario: /Rect の無い注釈は rect が null

- **WHEN** `/Rect` を持たない Square 注釈を持つ文書を渡す
- **THEN** その注釈は `annotations` にあり、`rect` は `null`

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
