## REMOVED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-001 上限を超える JSON の応答は要素の境目で切り、JSON として読める形で、何をどれだけ切ったかを書く

**Reason**: `omittedPages` の決め方（返した要素に含まれるページを入れない）を変える。Scenario「返した要素にも含まれるページは omittedPages に入れない」を、反対の内容の Scenario に置き換えるので、要求ごと SPEC-READER-RESPONSE-LIMIT-009 に置き換える。

**Migration**: SPEC-READER-RESPONSE-LIMIT-009 が、`omittedPages` の段落と Scenario 2 つを除いて同じ文を持つ。受入テストの名前の ID を 009 に変える。

## MODIFIED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-005 入れ子の要素の配列を切ったときも、返さなかったページを書く

応答の上限で配列を切ったとき、切った配列の要素が自分と子孫の文字が載っているページを持つなら（`extract_structured_text` の `elements` の木）、返さなかった要素のページのすべてを `truncation.omittedPages` に書き、応答に `scope` があれば `scope.notReturnedPages` にも同じ値を書く（SHALL）。子孫を持たない要素を返したページのうち、返さなかった要素もあるページを `truncation.partlyReturnedPages` に書く（SHALL）。子孫を持つ要素（入れ物）のページは、返した側に数えない（SHALL）。`roles` の有無で、`omittedPages` と `scope.notReturnedPages` の有無を変えない（SHALL）。

#### Scenario: roles なしの extract_structured_text

- **WHEN** 構造木の要素が上限を超える数あるタグ付き文書に、`pages` と `roles` を渡さずに `extract_structured_text` を呼ぶ
- **THEN** `truncation.omittedPages` と `scope.notReturnedPages` があり、同じ値である

#### Scenario: ページの途中で切った extract_structured_text を omittedPages でたどる

- **WHEN** 138 ページのタグ付き文書に `pages: "1-12"` を渡して `extract_structured_text` を呼び、応答の `truncation.omittedPages` を `pages` に渡して、`truncation` が無くなるまで呼び直す
- **THEN** 最初の応答の `omittedPages` は、最後に返した要素のページを含み、応答に現れた文字のある要素を集めると、1 ページずつ読んだときと同じ要素になる

## ADDED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-006 同じ応答になる呼び直しを案内しない

`pages` を持つツールの JSON の応答を切ったとき、`truncation.omittedPages` が、その呼び出しで読んだページの全体と同じ範囲なら、`hint` に `omittedPages` を `pages` に渡す手を書かない（SHALL）。同じ引数で呼び直すことになり、同じ応答が返るためである。読んだページが 2 ページ以上のときは、もっと狭い `pages`（たとえば 1 ページずつ）を渡す手を書く（SHALL）。読んだページが 1 ページだけのときは、`pages` では残りを取れないことを書き、そのツールに `pages` 以外の絞る引数（`extract_structured_text` の `roles`）があればそれを書く（SHALL）。

#### Scenario: 1 ページの要素だけで上限を超える

- **WHEN** 1 ページの要素だけで上限を超える PDF に、そのページだけを `pages` に渡して `extract_tables` を呼ぶ
- **THEN** `truncation.omittedPages` はそのページで、`hint` は「`pages: "<そのページ>"` で呼び直す」と書かず、`pages` では残りを取れないことを書く

#### Scenario: 読んだページの全体が omittedPages になる

- **WHEN** `pages` の全体が `omittedPages` になる応答（1 ページ目の途中で切った応答）を返す
- **THEN** `hint` は、同じ範囲ではなく、もっと狭い `pages` を渡す手を書く

### Requirement: SPEC-READER-RESPONSE-LIMIT-007 extract_structured_text は要素を切るとき、extractability を返す要素のページの分にする

`extract_structured_text` の JSON の応答で `elements` を切るときは、`extractability`（ページごとの観測）を、返す要素のうち子孫を持たない要素が載っているページの分だけにしてから、`elements` に収まる最大の数を決める（SHALL）。外したページの観測は、そのページを `pages` に渡した呼び出しの応答に入る。`extractability` を絞ったことは、`truncation.nestedCuts` に位置（`extractability`）・返した数・元の数で書く（SHALL）。

#### Scenario: pages なしで呼んでも、根の要素より先の要素が返る

- **WHEN** 138 ページ・1,502 要素のタグ付き文書に、`pages` と `roles` を渡さずに `extract_structured_text` を呼ぶ
- **THEN** `truncation.returned` は 2 以上で、`extractability` の各項目の `page` は、返した要素のうち子孫を持たない要素の `pages` に含まれる

### Requirement: SPEC-READER-RESPONSE-LIMIT-008 extract_structured_text が extractability だけを切ったときは、要素を全部返したと書く

`extract_structured_text` の JSON の応答で、`elements` を全部返し、`extractability` だけを切ったときは、`scope.notReturnedPages` を書かない（SHALL）。`truncation.path` は `extractability` で、`truncation.omittedPages` は `extractability` に無いページの範囲である（SHALL）。`hint` は、要素を全部返したことと、切ったのがページごとの `extractability` であること、その分を取るには `omittedPages` を `pages` に渡すことを書く（SHALL）。

#### Scenario: roles で絞った要素は全部返り、extractability だけが切れる

- **WHEN** 138 ページのタグ付き文書に `roles: ["H2"]` を渡して `extract_structured_text` を呼ぶ
- **THEN** `elements` は 150 個で、`truncation.path` は `extractability`、`scope.notReturnedPages` が無く、`hint` は要素を全部返したことを書く

### Requirement: SPEC-READER-RESPONSE-LIMIT-009 上限を超える JSON の応答は要素の境目で切り、JSON として読める形で、何をどれだけ切ったかを書く

`responseFormat: "json"` の応答が上限（25,000 文字）を超えるときは、値の中でいちばん大きな配列を要素の境目で切り、上限に収まる最大の数の要素を返す（SHALL）。返す応答は、どれだけ長い値でも `JSON.parse` できる（SHALL）。応答の先頭に `truncation` を置き、`truncated`（`true`）・`limitChars`（上限）・`path`（切った配列の位置）・`returned`（返した要素の数）・`total`（元の要素の数）・`hint`（そのツールで残りを取る手）を書く（SHALL）。返した要素は丸ごと返し、中身を削らない（SHALL）。

要素 1 つでも上限に収まらないときは、その 1 つを残し、いちばん長い文字列を上限に収まる長さで切って、`truncation.cutStrings` に位置（`path`）・返した文字数（`returnedChars`）・元の文字数（`totalChars`）を書く（SHALL）。1 要素に減らしても収まらない入れ子の配列は、続けて切った配列を `truncation.nestedCuts` に切った順に書く（SHALL）。

読んだページごとの中身を返すツール（`read_text`・`read_url`・`inspect_annotations`・`extract_structured_text`・`extract_tables`）では、返さなかった要素が持つページ（`page`・`pages`）のすべてを、`truncation.omittedPages` に `pages` の引数の形（`"3-5,9"`）で書く（SHALL）。返した要素と返さなかった要素の両方があるページも `omittedPages` に入れ、そのページを `truncation.partlyReturnedPages` にも同じ形で書く（SHALL）。そのようなページが無いときは `partlyReturnedPages` を書かない（SHALL）。応答が射程（`scope`）を持つときは、`scope.notReturnedPages` に `omittedPages` と同じ範囲を書く（SHALL）。射程が読んだと言うページの文字が応答に無い、という食い違いを残さないためである。しおりの行き先のように、ページを読んだことを言わない `page` を持つ要素では `omittedPages` を書かない（SHALL）。

上限に収まる応答は切らず、`truncation` を書かない（SHALL）。上限を超える応答は、切る前に、値（数・文字列・真偽値・null）だけの配列を 1 行に書いた形に直し、それで収まれば何も切らずに返す（SHALL）。`JSON.parse` の結果は変わらない。

#### Scenario: 上限に収まる応答は切らず truncation を書かない

- **WHEN** 直列化して 25,000 文字以下の値を JSON で返す
- **THEN** 応答は値をそのまま直列化したもので、`truncation` が無い

#### Scenario: 値だけの配列を 1 行に書けば収まる応答は切らない

- **WHEN** 字下げ 2 で直列化すると上限を超えるが、ページ番号の列を 1 行に書けば収まる値を JSON で返す
- **THEN** 応答は上限以下で、`JSON.parse` の結果は元の値と同じで、`truncation` が無い

#### Scenario: 上限を超える JSON は要素の境目で切り、JSON として読める

- **WHEN** 30 ページ・本文が合わせて約 54,000 字の PDF を `pages` 無し・`responseFormat: "json"` で `read_text` に渡す
- **THEN** 応答は 25,000 文字以下で `JSON.parse` でき、`truncation.path` は `pages`、`truncation.total` は 30、`truncation.returned` は返した `pages` の数（1 以上 30 未満）

#### Scenario: 読んだが返していないページを omittedPages と射程に書き、案内に同じ範囲を書く

- **WHEN** 上の応答の `truncation.omittedPages` を `pages` に渡して、同じ PDF を `read_text` に渡し直す
- **THEN** 最初の応答の `truncation.omittedPages` と `scope.notReturnedPages` は返していないページの範囲で、`hint` はその範囲を `pages` に渡す手を書き、渡し直した応答の最初のページは最初の応答が返していなかった最初のページ

#### Scenario: 返した要素と返さなかった要素の両方があるページは omittedPages と partlyReturnedPages に入る

- **WHEN** 1 ページに複数の要素がある要素の列を、あるページの途中で切る
- **THEN** そのページは `omittedPages` と `partlyReturnedPages` の両方に入り、返した要素だけがあるページはどちらにも入らない

#### Scenario: omittedPages をたどると、表を 1 つも取りこぼさない

- **WHEN** 60 個の表を持つ 17 ページの PDF を `responseFormat: "json"` で `extract_tables` に渡し、応答の `truncation.omittedPages` を `pages` に渡して、`truncation` が無くなるまで呼び直す
- **THEN** 応答に現れた表を集めると、1 ページずつ読んだときと同じ 60 個になる

#### Scenario: 要素 1 つでも収まらないときは、その 1 つを残し文字列を短くした長さを書く

- **WHEN** 1 ページに約 40,000 字の本文を持つ PDF を `responseFormat: "json"` で `read_text` に渡す
- **THEN** 応答は 25,000 文字以下で `JSON.parse` でき、`pages` は 1 つ、`truncation.cutStrings[0]` は `path` が `pages[0].text`・`returnedChars` が返した本文の長さ・`totalChars` が 25,000 より大きい

#### Scenario: 入れ子の木は、外側を 1 要素まで減らしたうえで内側の配列を切る

- **WHEN** 要素 1 つでも上限を超える入れ子の配列を切る
- **THEN** `truncation.returned` は 1 で、`truncation.nestedCuts` に残した要素の中の配列の位置・返した数・元の数がある

#### Scenario: ページを読んだことを言わない要素では omittedPages を書かない

- **WHEN** しおり 400 項目の PDF を `maxOutlineItems: 500`・`responseFormat: "json"` で `inspect_catalog` に渡す
- **THEN** 応答は `JSON.parse` でき、`truncation.path` は `outlines.items`、`truncation.total` は 400、`outlines.count` は 400、`truncation.omittedPages` が無い
