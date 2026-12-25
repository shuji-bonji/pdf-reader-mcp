## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-SIGNATURES-006 最後の %%EOF の後ろにオブジェクトがあるときは、前の版を読んだことを note に書く

`scope.afterEof.objects`（SPEC-READER-COMMON-ERRORS-020）が 1 以上のときは、`note` に、最後の `%%EOF` の後ろにオブジェクトの定義があること、読んだのはその前の版であること、後ろの分に署名フィールドがあっても数えていないこと、署名の無い文書という意味ではないことを書く（SHALL）。`/AcroForm` の無い版を読んだときも、`note` を「No AcroForm found in the document.」だけにしない（SHALL）。`totalFields`・`signedCount`・`unsignedCount`・`fields`・`signaturesOutsideForm`・`scope.signatureFields` は、読んだ版から数えた今までどおりの値にする（SHALL）。

#### Scenario: 署名を足した増分の途中で切れたファイル

- **WHEN** 無署名の文書に署名を増分更新で足し、足した分の途中で切って渡す
- **THEN** `totalFields` は `0`、`scope.signatureFields.status` は `read`、`scope.afterEof.objects` は 1 以上、`note` に `%%EOF` と `not counted` がある

#### Scenario: 2 つ目の署名を足した増分の途中で切れたファイル

- **WHEN** 署名付きの文書に 2 つ目の署名を増分更新で足し、足した分の途中で切って渡す
- **THEN** `totalFields` は `1`、`note` に `%%EOF` と `not counted` がある

#### Scenario: 壊れていない無署名の文書は今までどおり

- **WHEN** 壊れていない無署名の文書を渡す
- **THEN** `note` は `No AcroForm found in the document.`、`scope.afterEof` は無い
