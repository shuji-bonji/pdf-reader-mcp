---
spec_id: READER
kind: tool
introduced_by: catalog-unreadable-is-not-absent
---
# inspect-signatures Specification

## Purpose
`inspect_signatures` ツールが、文書の署名フィールド（ISO 32000-2 §12.7.5.5）を観測して報告するときの規則を定めます。この初版には、catalog を読めなかったことを「AcroForm が無い」「署名の無い文書」と答えない振る舞いだけを書きます。署名を検証して合否を言うのは pdf-verify-mcp の仕事で、このツールは観測だけを返します。

## Requirements

### Requirement: SPEC-READER-INSPECT-SIGNATURES-001 catalog を読めない文書では「AcroForm が無い」と答えない

trailer の `/Root` が指す catalog（ISO 32000-2 §7.7.2）を読めないときは、`note` に「No AcroForm found」と書かず、catalog を読めなかったので署名フィールドを探せなかったこと、署名の無い文書という意味ではないことを書く（SHALL）。数の項目は、007 のとおり `null` にする（SHALL）。読めた catalog に `/AcroForm` が無いときは、今までどおり「No AcroForm found in the document.」と書く（SHALL）。

#### Scenario: Root が指すオブジェクトが無い

- **WHEN** `/Root` が存在しないオブジェクトを指す文書を渡す
- **THEN** `note` に `No AcroForm` が無く、`catalog` と `not a document without signatures` がある

#### Scenario: 読めた catalog に AcroForm が無い

- **WHEN** `/AcroForm` の無い catalog を持つ文書を渡す
- **THEN** `note` は `No AcroForm found in the document.`

### Requirement: SPEC-READER-INSPECT-SIGNATURES-002 フォームの木から届かない署名のウィジェットを別に並べる

各ページの `/Annots` にあるウィジェット注釈のうち、`/FT` が `Sig`（自身の値か、`/Parent` の祖先から継承した値）で、目録の `/AcroForm` の `/Fields`（ISO 32000-2 §12.7.3）から届かないものを、`signaturesOutsideForm` に並べて返す（SHALL）。各項目は `fields` の項目と同じ値に、`page`（1 始まりのページ番号）と `objectNumber`（注釈のオブジェクト番号）を足したものにする（SHALL）。これらは `totalFields`・`signedCount`・`unsignedCount` に数えない（SHALL）。読むのはページの木と各ページの `/Annots` だけにする（SHALL）。

#### Scenario: AcroForm の無い文書の署名を並べる

- **WHEN** `/AcroForm` の無い catalog を持ち、1 ページ目の `/Annots` に `/V` を持つ `/FT /Sig` のウィジェットがある文書を渡す
- **THEN** `totalFields` は `0`、`signaturesOutsideForm` は 1 項目で、`page` は `1`、`isSigned` は `true`

#### Scenario: Fields から届かない署名のウィジェットだけを並べる

- **WHEN** `/AcroForm` の `/Fields` に署名フィールドが 1 つあり、別のページの `/Annots` に `/Fields` から届かない `/FT /Sig` のウィジェットがもう 1 つある文書を渡す
- **THEN** `totalFields` は `1`、`signaturesOutsideForm` は 1 項目で、その `page` は届かないほうのページ

#### Scenario: 木の外に署名が無ければ空にする

- **WHEN** 署名フィールドがすべて `/Fields` から届く文書を渡す
- **THEN** `signaturesOutsideForm` は空

### Requirement: SPEC-READER-INSPECT-SIGNATURES-003 木の外の署名があることを note に書く

`signaturesOutsideForm` が 1 項目以上あるときは、`note` に、その数と、それらが `/AcroForm` の `/Fields` から届かないこと（ISO 32000-2 §12.7.3）を書く（SHALL）。`/AcroForm` の無い文書でも、`note` を「No AcroForm found in the document.」だけにしない（SHALL）。

#### Scenario: AcroForm の無い署名付きの文書

- **WHEN** `/AcroForm` の無い catalog を持ち、ページの `/Annots` に `/FT /Sig` のウィジェットがある文書を渡す
- **THEN** `note` に `No AcroForm` と `signaturesOutsideForm` と `1` があり、`note` は `No AcroForm found in the document.` と一致しない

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
