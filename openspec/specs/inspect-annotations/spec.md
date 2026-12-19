---
spec_id: READER
kind: tool
introduced_by: annotation-flags
---
# inspect-annotations Specification

## Purpose
`inspect_annotations` ツールが、ページの注釈をどの範囲で返し、注釈ごとに注釈フラグ（注釈辞書の `F`。ISO 32000-2 §12.5.3 Table 167）をどう返すかを定めます。また、注釈ごとの `rect` に注釈辞書の `Rect`（§12.5.2 Table 166）をどう返すかを定めます。起こした範囲はこの 3 つだけで、`pages`・集計の項目・`contents` などのほかの振る舞いは、まだ要求にしていません。注釈フラグに照らした合否は pdf-verify-mcp が返します。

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
