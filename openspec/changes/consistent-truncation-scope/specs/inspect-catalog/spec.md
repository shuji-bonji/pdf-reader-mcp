## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-CATALOG-004 応答の上限でしおりを切ったときも outlines.truncated を true にする

応答の上限でしおりの項目（`outlines.items`）を切ったときは、`maxOutlineItems` で切ったときと同じく `outlines.truncated` を `true` にし、続きを読むために次に渡す `outlineStart` を `outlines` に書く（SHALL）。トップの `truncation.truncated` と `outlines.truncated` が食い違う応答を返さない（SHALL）。

#### Scenario: 文字数で切れたしおり

- **WHEN** しおりの項目が多く、`maxOutlineItems: 500` でも応答の上限を超える文書に `inspect_catalog` を呼ぶ
- **THEN** `truncation.truncated` と `outlines.truncated` がどちらも `true` で、`outlines` に次の `outlineStart` がある
