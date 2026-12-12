---
approved: 2026-12-12
pr: 92
implementation: required
targets: [inspect-struct-parents, inspect-tags, tools-list]
---

# Proposal

構造の親ツリー（`/StructTreeRoot` の `/ParentTree`。ISO 32000-2 §14.7.5.4）の形と、`StructParents`・`StructParent` を持つオブジェクトの数を返すツール `inspect_struct_parents` を足します。`inspect_tags` の応答には、このツールへの行き先を 1 行足します。判定は返しません（#87）。

## Why

タグ付き PDF を編集して親ツリーの項目がほぼ全部消えても、pdf-reader-mcp の応答は変わりません（#87。Grok Build の評価の所見 G-42）。構造木を上から歩く `inspect_tags`・`extract_structured_text` の数は減らず、`inspect_structure`・`locate_objects` は親ツリーの中身を返しません。消えているのは、ページ上の内容から構造要素へ戻る向きの対応だけです。

2026-12-09 に、reader が親ツリーの形を観測として返すこと、判定は pdf-verify-mcp の検査（pdf-verify-mcp#44）にすることが決まりました。2026-12-13 に、置き場所は「新しいツール + `inspect_tags` に行き先の 1 行」に決まりました（先に `inspect_tags` に数を入れて後から分けると、応答の項目を消すことになるため）。

### 条文（pdf-spec-mcp 0.14.0 で、2026-12-13 に節の全文と表を引いた）

| 条文 | 内容 |
| --- | --- |
| ISO 32000-2 §14.7.5.4 | 親ツリーは数の木で、構造木の根の `ParentTree` から引く。親ツリーは、構造要素の内容項目であるオブジェクトごとに、また内容項目のマーク付きコンテンツを 1 つ以上含むコンテンツストリームごとに、項目を持つ（shall）。鍵は、そのオブジェクトの `StructParent` または `StructParents` の値（shall） |
| §14.7.5.4 | `ParentTreeNextKey` は、親ツリーで使われているどの鍵よりも大きい整数（shall） |
| §14.7.5.4 | `StructParent`・`StructParents` は「ページオブジェクト、フォームまたは画像の XObject のストリーム辞書、注釈辞書」に現れ得る（may appear） |
| §14.7.5.4 Table 359 | `StructParent` は、内容項目であるオブジェクトに必須。`StructParents` は、内容項目のマーク付きコンテンツを含むコンテンツストリームに必須。1 つのオブジェクトにはどちらか 1 つだけ（shall） |
| §14.7.5.3 Table 358 | オブジェクト参照の辞書（`OBJR`）。`Obj` が参照されるオブジェクト |
| §14.7.2 Table 354 | 構造木の根の `ParentTree`・`ParentTreeNextKey` |
| §7.9.7 Table 37 | 数の木。根は `Nums` が無いとき、かつそのときに限り `Kids` を持つ。`Limits` は中間の節と葉。鍵は整数で昇順 |

引き継ぎの文書は §14.7.2 の表を「Table 355」と書いていましたが、§14.7.5.4 の本文は「Table 354 — Entries in the structure tree root」と書いています。この提案は 354 と書きます（§14.7.2 の表そのものは引いていません）。

### 測ったこと（2026-12-13。normativepdf 0.12.0・@normativepdf/recover 0.2.1、Linux x64・Node 22.23.5、各 1 回）

検体は、S1000D Issue 4.2 の仕様書（46,842,545 バイト・3,547 ページ・290,178 オブジェクト）と、それに pdf-writer-mcp 0.31.1 の `add_annotation` を 1 回かけた出力（`b2-12-annot.pdf`。pdf-writer-mcp#41 の不具合で親ツリーが 1 項目になったもの）です。

| 項目 | 元の文書 | 親ツリーが消えた出力 |
| --- | ---: | ---: |
| 親ツリーの節（うち葉）・深さ | 429（416）・2 | 1（1）・0 |
| 項目・鍵の範囲 | 12,895・0〜13325 | 1・13326 |
| `ParentTreeNextKey` | 13326 | 13327 |
| `StructParents` を持つページ（鍵が親ツリーに無い数） | 3,489（0） | 3,489（3,489） |
| `StructParent` を持つ注釈（同） | 9,417（1） | 9,418（9,417） |
| ページのリソースから届く XObject（`StructParents`・`StructParent` を持つ数） | 995（0） | 995（0） |
| 2 つ以上のオブジェクトが持つ鍵 | 11 | 11 |

| 読み方 | かかった時間（元の文書） |
| --- | ---: |
| 開く | 0.37 秒 |
| 親ツリーを読む（`readParentTree`） | 0.16 秒 |
| ページツリーを読む | 0.11 秒 |
| ページ 3,547 個の辞書を見る | 0.004 秒 |
| ページの `/Annots` を辿る（注釈 9,417 個） | 0.43 秒 |
| **ページのリソースから XObject を辿る（995 個。フォームの中のリソースも）** | **0.04 秒** |
| （比較）相互参照表の全オブジェクト 290,178 個を取り出して数える | 1.54 秒 |

- **XObject を数える範囲に入れる効果はあります。** veraPDF-corpus と pdf20examples の 2,913 件のうち、構造木の根を持つものは 591 件で、そのうち 2 件（PDF/UA-1 の `7.20 XObjects/7.20-t02-pass-a.pdf` と `-fail-a.pdf`）が、`StructParents` を持つフォーム XObject を持ちます。どちらも、ページのリソースから辿って届きます。
- **全オブジェクトの走査は要りません。** ページ → 注釈 → ページのリソースの XObject、と辿れば、XObject の分は 0.04 秒で済みます。全オブジェクトを走査すると毎回 1.5 秒かかります。
- **辿る読み方では届かないオブジェクトがあります。** 元の文書では、全オブジェクトの走査は `StructParent` を持つ Link 注釈を 9,418 個見つけますが、ページの `/Annots` から届くのは 9,417 個です（どのページの `/Annots` にも載っていない注釈が 1 個）。コーパスでは 591 件中 1 件に同じ差がありました。この提案は、届かないオブジェクトを数えず、「どこを辿ったか」を応答の `scope` に書きます。
- 同じ文書で `inspect_tags` は約 2.5 秒かかり、JSON は 911 万字になって 25,000 字で切られます（前のチャットの測定）。親ツリーの数を `inspect_tags` に入れない理由の 1 つです。

## What Changes

- 新しいツール `inspect_struct_parents`（Tier 2）。引数は `file_path` と `response_format` だけ
- `inspect_tags` の応答に `next`（文字列の配列）を足す。構造木の根があるとき、`inspect_struct_parents` への行き先を 1 行入れる（`summarize` の `next` と同じ形）
- `tools/list` が返すツールは 18 個から 19 個になる。SPEC-READER-TOOLS-LIST-001（見出しと Scenario の名前に「18」が入っている）を REMOVED にし、数を名前に入れない SPEC-READER-TOOLS-LIST-003 を ADDED にする。MODIFIED で名前を変えると、`openspec validate` が「Scenario を落とした」と数えて断るため
- `src/index.ts` の `INSTRUCTIONS` とツールの説明文に、どの場面で使うか（タグ付きの PDF を編集した後、タグの状態を見るとき）を書く
- README（英語・日本語）のツール一覧、CLAUDE.md のツール一覧（18 → 19）

### 返すもの（JSON）

```jsonc
{
  "structTreeRoot": true,            // 構造木の根があるか。読めなかったときは null
  "parentTree": {
    "present": true,                 // 根に /ParentTree があり、読めたか
    "nodes": 429, "leaves": 416, "depth": 2,
    "entries": 12895,
    "leastKey": 0, "greatestKey": 13325,
    "nextKey": 13326,                // /ParentTreeNextKey。無ければ null
    "anomalies": { "total": 0, "items": [] }   // §7.9.7・§14.7.5.4 に合わない箇所の記録（kind・objectNumber・message）。先頭 20 件
  },
  "holders": {
    "pages":       { "withStructParents": 3489, "keyNotInParentTree": 0 },
    "annotations": { "withStructParent": 9417, "keyNotInParentTree": 1 },
    "xobjects":    { "walked": 995, "withStructParents": 0, "withStructParent": 0, "keyNotInParentTree": 0 },
    "withBothEntries": 0             // StructParent と StructParents の両方を持つオブジェクト
  },
  "keysHeldByMoreThanOneObject": 11,
  "examples": [                      // 鍵が親ツリーに無いオブジェクトの先頭 10 件
    { "kind": "annotation", "page": 12, "objectNumber": 4711, "key": 29 }
  ],
  "scope": {
    "walked": ["pages", "annotations in /Annots", "XObjects in page resources (nested forms included)"],
    "notWalked": ["objects that no page refers to", "annotation appearance streams", "patterns", "Type 3 glyph procedures"],
    "pagesWalked": 3547
  },
  "note": "…"
}
```

項目の名前は案です（「人が判断すること」の 2）。

## 対象外

- 判定。「壊れている」「適合しない」は書きません。pdf-verify-mcp#44 の仕事です
- 親ツリーの値が指す構造要素と、構造木を下向きに歩いて得た要素が合うかの突き合わせ（normativepdf の ADR-0011 の決定 4 で、verify の仕事）
- 相互参照表の全オブジェクトの走査
- `extract_structured_text`・`extract_tables` が親ツリーを使うこと（#77）

## 人が判断すること

1. **注釈の外観ストリーム（`/AP`）を辿るか。** → **辿らない（2026-12-13 に決定）。** 本人の判断は「効果次第。引数によるオプションという手もある」で、効果を測った結果は 0 件だった。
   - veraPDF-corpus と pdf20examples の 2,913 件のうち、構造木の根を持つ 591 件に、注釈は 155 個、`/AP` を持つ注釈は 52 個、外観ストリームは 63 個、その中のリソースの XObject は 9 個ある。`StructParents`・`StructParent` を持つものは 0 個
   - S1000D Issue 4.2 は、注釈 22,480 個のどれも `/AP` を持たない
   - 引数（オプション）は足さない。該当する文書が 1 件も無いので、足しても応答が変わる検体が無く、受入テストを実物で書けない。`scope.notWalked` に「annotation appearance streams」と書く。該当する文書が見つかったら、そのときに引数で足す
2. **項目の名前。** `holders`・`keyNotInParentTree`・`keysHeldByMoreThanOneObject`・`withBothEntries` は案です
3. **`examples` の件数**（案は 10 件）と、`anomalies.items` の件数（案は 20 件）
4. **`inspect_tags` の `next` に入れる文。** 案: `inspect_struct_parents — the parent tree (content item → structure element) is not read here; call it after editing a tagged PDF to see whether its entries are still there.`
5. **大きさの上限（`FILE_TOO_LARGE`）の対象にするか。** この提案は、`inspect_tags` と同じ扱いにします（実装のときに `inspect_tags` がどちらかを確かめて合わせます）

6. **SPEC-READER-TOOLS-LIST-001 を外して 003 に置き換えること。** 仕様 ID が 1 つ入れ替わります。001 のまま、見出しに「18」が残る形（本文だけ 19 にする）も取れます

2〜6 は、2026-12-13 に案のとおりで承認された。5（大きさの上限）は、実装のときに確かめた結果、`inspect_tags` と同じく**対象にしない**（`inspect_tags` は `openPdf` で必要な範囲だけを読み、`FILE_TOO_LARGE` の対象のツールの一覧に入っていない。このツールも同じ読み方をする）。

## 前提

- pdf-reader-mcp#91（normativepdf 0.12.0・@normativepdf/recover 0.2.1）のマージ。`readParentTree` は normativepdf 0.11.0 以降にあります

## 公開の後に測ること

Grok Build の評価に「タグ付き PDF を編集した後、タグの状態を見て」という依頼を 1 件足し、LLM が `inspect_tags` の `next` を辿って `inspect_struct_parents` を呼ぶかを測ります。呼ばなかった場合は、`inspect_tags` に数を足す変更を別に出します。
