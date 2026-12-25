## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-FONTS-002 フォントの参照先がファイルに無いときは、一覧と数を返さない

相互参照表を作り直して読んだファイルで、フォントを数えるときに辿る参照（ページの `/Resources`、その `/Font` と各フォント、`/DescendantFonts` とその要素、`/FontDescriptor`、`/FontFile`・`/FontFile2`・`/FontFile3`）の参照先がファイルに無いときは、`fonts`・`totalFontCount`・`embeddedCount`・`subsetCount` を `null` にし、`scope.fonts` を `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。`note` に、フォントが無い文書という意味ではないことを書く（SHALL）。参照先がすべてファイルにあるときは、今までどおり一覧と数を返す（SHALL）。

#### Scenario: フォント辞書より前で切れた文書

- **WHEN** フォントを 2 つ以上使う PDF を、どれかのフォント辞書より前で切り、`startxref` の無いファイルを渡す
- **THEN** `fonts` と `totalFontCount` は `null`、`scope.fonts.status` は `failed`、`scope.fonts.code` は `INVALID_PDF`、`missingObjects` は 1 つ以上ある

#### Scenario: フォントがすべてファイルにある切れた文書

- **WHEN** 同じ PDF を、フォントのオブジェクトがすべて入る位置で切り、`startxref` の無いファイルを渡す
- **THEN** `totalFontCount` は切る前のファイルと同じで、`scope.fonts` は `failed` でない
