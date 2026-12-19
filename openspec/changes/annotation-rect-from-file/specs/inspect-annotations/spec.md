## ADDED Requirements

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
