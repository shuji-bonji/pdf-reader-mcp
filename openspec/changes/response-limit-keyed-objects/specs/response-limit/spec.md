## ADDED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-003 キーがすべて整数のオブジェクトも、キーの境目で切る

上限を超える JSON の応答を切るとき、キーがすべて整数（`/^\d+$/`）で 2 つ以上のキーを持つオブジェクトも、配列と同じく切る対象にする（SHALL）。いちばん大きな対象がそのようなオブジェクトのときは、キーの境目で切り、キーの順（整数の昇順）に前から、上限に収まる最大の数のキーを返す（SHALL）。`truncation` の `path`・`returned`・`total` はキーの数で書く（SHALL）。

読んだページごとの中身を返すツールでは、そのようなオブジェクトのキーをページ番号として扱い、返していないキーを `truncation.omittedPages` と `scope.notReturnedPages` に `pages` の引数の形で書く（SHALL）。キーが整数でないオブジェクトは切る対象にしない（SHALL）。根の応答のように項目の名前が意味を持つオブジェクトを切ると、項目ごと消えるためである。

#### Scenario: ページ番号をキーに持つオブジェクトはキーの境目で切り、ほかの項目を返す

- **WHEN** 注釈の無い 3,000 ページの PDF を `pages` 無し・`response_format: "json"` で `inspect_annotations` に渡す
- **THEN** 応答は 25,000 文字以下で `JSON.parse` でき、`totalAnnotations` は 0、`hasLinks` は false、`truncation.path` は `byPage`、`truncation.total` は 3000、`truncation.returned` は `byPage` のキーの数（1 以上 3000 未満）

#### Scenario: 返していないキーを omittedPages に書き、案内に同じ範囲を書く

- **WHEN** 上の応答の `truncation.omittedPages` を `pages` に渡して、同じ PDF を `inspect_annotations` に渡し直す
- **THEN** 最初の応答の `truncation.omittedPages` は返していないページの範囲で、`hint` はその範囲を `pages` に渡す手を書き、渡し直した応答の `byPage` の最初のキーは最初の応答が返していなかった最初のページ

#### Scenario: キーが整数でないオブジェクトは切らない

- **WHEN** キーが整数でない大きなオブジェクトと、短い配列を持つ値を切る
- **THEN** そのオブジェクトのキーの境目では切らない

### Requirement: SPEC-READER-RESPONSE-LIMIT-004 何も切れずに収まらないときも、短い項目は返す

配列・キーがすべて整数のオブジェクト・文字列を切っても上限に収まらないときは、根のオブジェクトのうち、値が数・文字列・真偽値・null・空の配列・空のオブジェクトの項目を残し、ほかの項目を外す（SHALL）。外した項目の名前を `truncation.droppedKeys` に書く（SHALL）。応答は `JSON.parse` できる（SHALL）。

要素を 1 つも返せなかったとき（`truncation.returned` が 0 のとき、または `truncation.droppedKeys` があるとき）、`pages` を持つツールの案内は、狭い `pages` を渡す手を書く（SHALL）。返した要素があることを前提にした文（「上の項目と同じページ」）を書かない（SHALL）。

#### Scenario: 切れない大きな項目を外し、短い項目を残す

- **WHEN** キーが整数でない数千のキーを持つオブジェクトと、数・真偽値・空の配列を持つ値を、上限を超える形で切る
- **THEN** 応答は `JSON.parse` でき、数・真偽値・空の配列の項目が残り、大きなオブジェクトの項目の名前が `truncation.droppedKeys` にある

#### Scenario: 何も返せなかったとき、pages を持つツールの案内は狭い pages を渡す手を書く

- **WHEN** `pages` を持つツールの案内で、`droppedKeys` があり `omittedPages` が無い
- **THEN** 案内は狭い `pages` を渡す手を書き、`items above` を含まない
