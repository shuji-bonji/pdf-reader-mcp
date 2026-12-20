---
approved: 2026-12-20
pr: 124
implementation: required
targets: [inspect-signatures]
---

# Proposal

## Why

#122 です。catalog に `/AcroForm` が無く、署名（`/FT /Sig` のウィジェットと、その `/V` の署名辞書）がページの `/Annots` にだけある PDF を渡すと、`inspect_signatures` は `totalFields: 0`、`note: "No AcroForm found in the document."` を返します。同じ PDF を、pdf-writer-mcp（`SIGNED_PDF` の `detail.byteRanges.found`）と pdf-verify-mcp（`verify_signatures`）は署名 1 件と数えます。

ISO 32000-2 §12.7.3（Table 224 の `Fields`）では、対話フォームのフィールドは `/AcroForm` の `/Fields` から届く辞書です。届かない辞書はフォームのフィールドではないので、今の `totalFields: 0` は条文どおりです。ただ、木の外に署名があることが応答のどこにも出ないので、利用者は「署名の無い文書」と読み違えます。観測サーバーとして、見えているものを報告しないのは欠けです。

2026-12-20 の試用（pdf-lib と @signpdf で作った署名付きの検体から `/AcroForm` を消したもの）で見つけました。

## What Changes

- inspect-signatures（ADDED 002）: 各ページの `/Annots` にある、`/FT` が `Sig`（自身か `/Parent` の祖先から継承した値）のウィジェット注釈のうち、`/AcroForm` の `/Fields` から届かないものを、`signaturesOutsideForm` に並べて返す。項目は `fields` の各項目と同じものに、ページ番号（1 始まり）と注釈のオブジェクト番号を足す。`totalFields`・`signedCount`・`unsignedCount` には数えない。
- inspect-signatures（ADDED 003）: `signaturesOutsideForm` が 1 つ以上あるときは、`note` に、その数と、それらがフォームの木（§12.7.3）から届かないことを書く。`/AcroForm` が無い文書でも「No AcroForm found in the document.」だけで終わらせない。1 つも無いときの `note` は今までどおり（001 の 2 つ目の Scenario は変えない）。

変えないもの: `totalFields`・`signedCount`・`unsignedCount`・`fields` の意味（フォームの木の中だけ）、暗号の検証をしないこと、範囲ごとに読むこと（読むのはページの木と各ページの `/Annots` だけで、全オブジェクトは走査しない。大きさの上限は当たらないまま）。

版の案: minor（応答の項目が増える）。

## 人が判断すること

1. **探す範囲。** ページの `/Annots` にあるウィジェットだけにする案です。どのページにも付いていない署名辞書（`/ByteRange` を持つ辞書）まで拾うには全オブジェクトの走査が要り、範囲ごとに読めなくなります。そこまで拾うのは verify の `verify_signatures` の役割のままにします。
2. **項目の名前。** `signaturesOutsideForm` とする案です。
