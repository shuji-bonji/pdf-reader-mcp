---
approved: 2026-12-18
pr: 101
implementation: required
targets: [inspect-annotations]
---

# Proposal

## Why

`inspect_annotations` は、注釈フラグ（注釈辞書の `F`。ISO 32000-2 §12.5.3 Table 167）の NoView（ビット 6）が立った注釈を応答に入れず、`totalAnnotations`・`bySubtype`・`byPage` にも数えません（#95）。説明文は "Extract and categorize all annotations in a PDF document." です。

呼び出した側は、「画面に出さない設定の注釈がある文書」と「注釈が無い文書」を応答から区別できません。特に Print と NoView が立った注釈（`F` = 36）は、**画面には出ず、印刷には出ます**。画面で見た内容と印刷物が違う文書を作れる組み合わせで、受入監査（pdf-trust）で見る価値のある観測です。

| 検体（veraPDF-corpus） | ページの `/Annots` | 0.36.0 が返した注釈 |
| --- | --- | --- |
| `isartor-6-5-3-t02-fail-e.pdf` | Circle（`F` = 36）、Popup（`F` = 28） | Popup だけ（`totalAnnotations: 1`） |
| `veraPDF test suite 6-3-2-t02-fail-d.pdf` | Line（`F` = 36） | 0 個 |

原因は、注釈を取り出す部品（pdfjs-dist 4.10.38）の `getAnnotations()` を引数なしで呼んでいることです。既定の `intent: "display"` は、Invisible か NoView が立った注釈を返しません（Widget だけは例外で常に返す）。`intent: "any"` にすれば返ります（#95 の「原因」と「測ったこと」）。

## What Changes

- 注釈フラグの値にかかわらず、`/Annots` の注釈をすべて返して数える（SPEC-READER-INSPECT-ANNOTATIONS-001）。
- 注釈ごとに `annotationFlags`（整数）と `annotationFlagNames`（立っているビットの名前）を返す（002）。Hidden の注釈は今も返っていますが、`F` が応答に無いので、見える注釈と区別できません。

`inspect_annotations` の仕様はまだ `openspec/specs/` に無いので、この変更で capability `inspect-annotations` を起こします。**起こす範囲は、注釈を返す範囲と注釈フラグの 2 つだけです。** 既存の振る舞い（`pages`、`hasLinks` などの集計、`contents`・`author`、応答の大きさの上限）は、この変更では要求にしません。

### 変わる振る舞い

- NoView・Invisible が立った注釈を持つ文書で、`annotations` が増え、`totalAnnotations`・`bySubtype`・`byPage` の値が増える。`hasLinks`・`hasMarkup` が偽から真に変わる文書もあり得る。
- `annotations` の各注釈に `annotationFlags`・`annotationFlagNames` が増える。Markdown の応答にも、フラグの名前を出す。
- ツールの説明文の Returns に、注釈フラグを返すことと、画面に出さない注釈も含むことを書く。README（英・日）。

### 変わらない振る舞い

- NoView・Invisible が立っていない注釈の応答（項目が 2 つ増えるほか）。
- 既存の項目（`hasAppearance` を含む）の意味。
- ほかのツール。`summarize` など `analyzeAnnotations` の結果を使うツールの値が変わるかは、実装のときに確かめる。

### 対象外

- 外観辞書（`/AP`）と外観状態（`/AS`）を返すこと（#93）。
- フォームのフィールドのフラグ（`/Ff`。§12.7.4.1）。名前を `annotationFlags` にしたのは、後でフィールドのフラグを返すときに取り違えないためでもあります。
- 注釈フラグに照らした合否（例: PDF/A の「Print を立てる」の要件）。それは pdf-verify-mcp が返します。

## Capabilities

- `inspect-annotations`（新規。ADDED: 001・002）

## 人が判断すること

2026-12-18 に決定済みです。

1. 注釈フラグは整数と名前の両方で返す。項目名は `annotationFlags`・`annotationFlagNames`。
2. 版は 0.37.0（`remove-legacy-detail-names`（#99）と同じ版）。
3. #93 より先に、単独で出す。

## 確かめていないこと

- 表の番号: Table 167（注釈フラグ）は #95 の本文で pdf-spec-mcp 0.14.0 から引いたものです。Table 166（注釈辞書に共通の項目）と §7.7.3.3（ページの `/Annots`）は、この提案を書いた環境で pdf-spec-mcp を使えず、引き直していません。実装の前に確かめます。
- Invisible（ビット 1）が立った検体では測っていません。部品のコードの上では NoView と同じ扱いです。
- `quadPoints` が無いことで部品が注釈を落とす場合（#95 の「確かめていないこと」）が、`intent: "any"` で返るか。
- 検体: Scenario の文書は、`tests/fixtures/create-e2e-fixtures.ts` で作る予定です（veraPDF コーパスはリポジトリに入れない）。
