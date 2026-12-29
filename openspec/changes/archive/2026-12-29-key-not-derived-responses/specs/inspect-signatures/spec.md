## MODIFIED Requirements

### Requirement: SPEC-READER-INSPECT-SIGNATURES-001 catalog を読めない文書では「AcroForm が無い」と答えない

trailer の `/Root` が指す catalog（ISO 32000-2 §7.7.2）を読めないときは、`note` に「No AcroForm found」と書かず、catalog を読めなかったので署名フィールドを探せなかったこと、署名の無い文書という意味ではないことを書く（SHALL）。数の項目は、007 のとおり `null` にする（SHALL）。読めた catalog に `/AcroForm` が無いときは、今までどおり「No AcroForm found in the document.」と書く（SHALL）。

#### Scenario: Root が指すオブジェクトが無い

- **WHEN** `/Root` が存在しないオブジェクトを指す文書を渡す
- **THEN** `note` に `No AcroForm` が無く、`catalog` と `not a document without signatures` がある

#### Scenario: 読めた catalog に AcroForm が無い

- **WHEN** `/AcroForm` の無い catalog を持つ文書を渡す
- **THEN** `note` は `No AcroForm found in the document.`

## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-SIGNATURES-007 署名フィールドを探せなかったときは、数を null にする

鍵を導けない暗号化文書と、catalog を読めない文書では、`totalFields`・`signedCount`・`unsignedCount`・`fields` を `0`・`[]` ではなく `null` にする（SHALL）。`note` には、今までどおり、署名フィールドを探せなかったことと、署名の無い文書という意味ではないことを書く（SHALL）。読めた catalog に `/AcroForm` が無い文書では、今までどおり `0` と `[]` を返す（SHALL）。

#### Scenario: 鍵を導けない文書の数は null

- **WHEN** 利用者パスワード付きの暗号化文書を `inspect_signatures` に渡す
- **THEN** `totalFields`・`signedCount`・`unsignedCount`・`fields` は `null` で、`note` に `not a document without signatures` がある

#### Scenario: catalog を読めない文書の数は null

- **WHEN** `/Root` が存在しないオブジェクトを指す文書を渡す
- **THEN** `totalFields`・`fields` は `null`

#### Scenario: AcroForm の無い文書の数は 0

- **WHEN** `/AcroForm` の無い catalog を持つ文書を渡す
- **THEN** `totalFields` は `0`、`fields` は `[]`
