## ADDED Requirements

### Requirement: SPEC-READER-INSPECT-SIGNATURES-004 相互参照表が無く参照先が欠けた署名フィールドは、数を null にする

ファイルに読める相互参照表が無く（ISO 32000-2 §7.5.4・§7.5.5。たとえば `startxref` が無い）、`/AcroForm` の `/Fields`、またはそこから辿る `/Kids` が指すオブジェクトがファイルに無いときは、`totalFields`・`signedCount`・`unsignedCount`・`fields` を `0`・`[]` ではなく `null` にする（SHALL）。応答の `scope.signatureFields` に `{ status: "failed", code: "INVALID_PDF", reason, missingObjects }`（`missingObjects` は見つからなかったオブジェクト番号の昇順の配列）を書き、`note` に、フィールドを探しきれなかったこと、署名の無い文書という意味ではないことを書く（SHALL）。

#### Scenario: 署名フィールドの前で切れたファイル

- **WHEN** カタログに `/AcroForm << /Fields [4 0 R] >>` を持ち、4 番のオブジェクトの前で切れていて `startxref` の無いファイルを渡す
- **THEN** `totalFields`・`signedCount`・`unsignedCount`・`fields` は `null`、`scope.signatureFields.status` は `failed`、`scope.signatureFields.missingObjects` は `[4]`、`note` に `not a document without signatures` がある

### Requirement: SPEC-READER-INSPECT-SIGNATURES-005 署名フィールドを探しきれたことを scope で返す

`inspect_signatures` は応答に `scope.signatureFields` を置く（SHALL）。読める相互参照表があるとき、または `/Fields` と `/Kids` の参照先がすべてファイルにあるときは `{ status: "read" }` にし、数の項目を今までどおり返す（SHALL）。

#### Scenario: 署名フィールドまで読めたファイル

- **WHEN** 同じ署名付きの PDF を、署名辞書の後で切って渡す
- **THEN** `totalFields` は `1`、`scope.signatureFields.status` は `read`

#### Scenario: 壊れていない無署名の文書

- **WHEN** `/AcroForm` の無い、壊れていない文書を渡す
- **THEN** `totalFields` は `0`、`scope.signatureFields.status` は `read`
