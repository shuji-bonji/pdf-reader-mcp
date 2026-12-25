## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-CATALOG-005 参照先がファイルに無い項目は、読めなかったと書く

相互参照表を作り直して読んだファイルで、項目を読むときに辿る参照の参照先がファイルに無いときは、その項目を `{ status: "unreadable", reason, missingObjects }`（`missingObjects` は昇順のオブジェクト番号）にする（SHALL）。この `reason` は、参照先のオブジェクトがファイルに無いことを書き、値が null と書かれているとは書かない（SHALL）。数を返す項目（`names.dests`・`names.javaScript`・`associatedFiles`・`embeddedFiles.count`）は、数えるための参照先が無いときに `0` を返さず、`null` にするか、項目を `unreadable` にする（SHALL）。参照先がファイルにある項目は、今までどおり返す（SHALL）。

#### Scenario: しおりの根より前で切れた文書

- **WHEN** しおりのある PDF を、catalog より後・`/Outlines` の参照先より前で切り、`startxref` の無いファイルを渡す
- **THEN** `outlines.status` は `unreadable`、`outlines.missingObjects` は `/Outlines` の参照先の番号を含み、`outlines.reason` は `is null` を含まない

#### Scenario: 名前の木の参照先が無い文書

- **WHEN** 名前付きの行き先のある PDF を、名前の木の参照先より前で切り、`startxref` の無いファイルを渡す
- **THEN** `names.dests` は `0` でない（`null`、または `names.status` が `unreadable`）

#### Scenario: 項目がすべてファイルにある切れた文書

- **WHEN** 同じ PDF を、catalog から辿るオブジェクトがすべて入る位置で切り、`startxref` の無いファイルを渡す
- **THEN** `outlines.count` は切る前のファイルと同じである
