## ADDED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-005 入れ子の要素の配列を切ったときも、返さなかったページを書く

応答の上限で配列を切ったとき、切った配列の要素が自分と子孫の文字が載っているページを持つなら（`extract_structured_text` の `elements` の木）、返さなかった要素のページのうち、返した要素のページに含まれないものを `truncation.omittedPages` に書き、応答に `scope` があれば `scope.notReturnedPages` にも同じ値を書く（SHALL）。`roles` の有無で、この 2 つの項目の有無を変えない（SHALL）。

#### Scenario: roles なしの extract_structured_text

- **WHEN** 構造木の要素が上限を超える数あるタグ付き文書に、`pages` と `roles` を渡さずに `extract_structured_text` を呼ぶ
- **THEN** `truncation.omittedPages` と `scope.notReturnedPages` があり、同じ値である
