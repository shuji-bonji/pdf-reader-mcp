## ADDED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-010 search_text は maxResults で切ったとき、JSON にも続きの取り方を書く

`search_text` の JSON の応答は、見つかった件数が `maxResults` を超えて `truncated` が `true` のとき、`hint` に、`pages` で範囲を絞る手と `maxResults` を増やす手を英語で書く（SHALL）。`truncated` が `false` か `null` のときは `hint` を書かない（SHALL）。Markdown の応答の文は変えない（SHALL）。

#### Scenario: maxResults を超える件数が見つかった

- **WHEN** 3 か所に現れる語を、`maxResults: 1` で `search_text`（JSON）に渡す
- **THEN** `truncated` は `true`、`totalMatches` は `3`、`hint` に `pages` と `maxResults` がある

#### Scenario: 切らなかったときは hint が無い

- **WHEN** 同じ語を `maxResults: 20` で渡す
- **THEN** `truncated` は `false` で、`hint` が無い
