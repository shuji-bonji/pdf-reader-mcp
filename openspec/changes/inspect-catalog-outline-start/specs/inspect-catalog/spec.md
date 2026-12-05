## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-CATALOG-003 しおりを途中の項目から返す

`inspect_catalog` は引数 `outline_start`（整数、1 以上 10,000 以下、既定 1）を受け取り、しおりを `/First`・`/Next` の深さ優先（文書順）で数えた `outline_start` 番目（1 始まり）から、`max_outline_items` 件までを `outlines.items` に返す（SHALL）。応答の `outlines.start` に `items[0]` の番号（1 始まり）を書く（SHALL）。`outline_start` を渡さないときも `start` を書く（SHALL）。

`outlines.count` と `outlines.maxDepth` は、`outline_start` にかかわらず木全体で数える（SHALL）。`outlines.truncated` は、返した最後の項目より後ろに項目が残っているときに `true` にする（SHALL）。`outline_start` がしおりの数より大きいときは、`items` を空にし、`truncated` を `false` にする（SHALL）。エラーにはしない。

Markdown の応答で後ろに項目が残っているときは、残りの数と、続きを取るために渡す `outline_start` の値を書く（SHALL）。

#### Scenario: outline_start の番目から返し、count と深さは木全体で数える

- **WHEN** しおり 3 項目の PDF を `outline_start: 2`・`max_outline_items: 1` で渡す
- **THEN** `outlines.items` は文書順で 2 番目の項目 1 つで、`outlines.start` は 2、`outlines.count` は 3、`outlines.truncated` は `true`

#### Scenario: outline_start を渡さないときは 1 番目から返し、start に 1 を書く

- **WHEN** しおり 3 項目の PDF を `outline_start` 無しで渡す
- **THEN** `outlines.start` は 1、`outlines.items` は 3 項目、`outlines.truncated` は `false`

#### Scenario: しおりの数より大きい outline_start は、空の items を返す

- **WHEN** しおり 3 項目の PDF を `outline_start: 4` で渡す
- **THEN** 応答はエラーでなく、`outlines.items` は空、`outlines.start` は 4、`outlines.count` は 3、`outlines.truncated` は `false`

#### Scenario: Markdown は続きを取る outline_start を書く

- **WHEN** しおり 3 項目の PDF を `max_outline_items: 1`・Markdown で渡す
- **THEN** 応答は残りの数 2 と `outline_start: 2` を書く
