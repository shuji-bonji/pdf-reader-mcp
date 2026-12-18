## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-TAGS-004 構造木を読めたかを scope で返す

`inspect_tags` は応答に `scope` を置き、`scope.structureTree` に構造木の読み取りの結末（`{ status: "read" }`、または `{ status: "failed", code, reason }`）を書く（SHALL）。鍵を導けない文書・catalog を読めない文書（SPEC-READER-INSPECT-TAGS-001・002）では `failed` と理由を書く（SHALL）。

#### Scenario: タグ付きの文書

- **WHEN** タグ付きの文書に `inspect_tags` を呼ぶ
- **THEN** `scope.structureTree.status` は `read`

#### Scenario: 鍵を導けない文書

- **WHEN** 利用者パスワード付きの暗号化文書に、パスワードなしで `inspect_tags` を呼ぶ
- **THEN** `scope.structureTree.status` は `failed`
