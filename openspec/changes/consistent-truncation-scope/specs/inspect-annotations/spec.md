## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-ANNOTATIONS-003 どこまで読んだかを scope で返す

`inspect_annotations` は応答に `scope` を置き、`scope.annotations` に注釈の読み取りの結末（`{ status: "read" }`、または `{ status: "failed", code, reason }`）を、`scope.pagesRead` に読んだページの範囲（`pages` に渡せる形）を書く（SHALL）。応答の上限で切ったときは、SPEC-READER-RESPONSE-LIMIT-001 の規則で `scope.notReturnedPages` が付く（SHALL）。

#### Scenario: 切れた応答

- **WHEN** 注釈が上限を超える数ある文書に、`pages` を渡さずに `inspect_annotations` を呼ぶ
- **THEN** `scope.annotations.status` は `read`、`scope.notReturnedPages` は `truncation.omittedPages` と同じ値
