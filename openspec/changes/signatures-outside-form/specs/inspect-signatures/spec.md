## ADDED Requirements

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
