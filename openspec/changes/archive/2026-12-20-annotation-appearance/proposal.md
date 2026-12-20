---
approved: 2026-12-20
pr: 131
implementation: required
targets: [inspect-annotations]
---

# Proposal

## Why

pdf-reader-mcp#93 です。`inspect_annotations` が外観について返すのは、`hasAppearance`（真偽値）だけです。この値は pdfjs が決めたもので、「`/AP` がファイルにある」ではなく「通常の外観ストリームを 1 つ選べた」という意味です。`NeedAppearances` が真で値のある Widget でも真になります。このため、エージェントは次のことを reader で確かめられません。

- 注釈の `/AP` にロールオーバーと押下の外観（`/R`・`/D`）があるか
- チェックボックスやラジオボタンの外観の状態（`/AS`）が何か、どの状態の外観があるか

方針は本人が #93 のコメント（2026-12-20 23:22 JST、issuecomment-7888352751）で決め、条文と照らした訂正 5 点（issuecomment-7888443121）を本人が承諾しています（2026-12-20 23:27 JST）。

## What Changes

inspect-annotations に 4 つの要求を足します（ADDED 005〜008）。

- 005: 各注釈の `appearance` に、`/AP` の `N`・`R`・`D` がそれぞれストリームか、サブ辞書か、無いかを返す。`/AP` が無ければ `appearance: null`。`R`・`D` が無いときは `N` が使われる（Table 170）。`appearance: null` は違反を意味しない（Table 166 の例外）。
- 006: `appearance.states` に `N` のサブ辞書のキーを、注釈の直下の `appearanceState` に `/AS` の名前を返す。2 つが合っているかは判定しない。
- 007: `appearance.sameAsNormal` に、`R` と `D` のそれぞれが `N` と同じ間接オブジェクトかを返す。比べられないときは `null`。
- 008: 005〜007 はファイルの注釈辞書から読む（pdfjs の内部の値を使わない）。参照先が読めないときは `unreadable` と書き、`absent` と書かない。`hasAppearance` は残す。

変えないもの:
- `hasAppearance` の値。実装 PR で説明文だけを「pdfjs が通常の外観ストリームを選べた（`NeedAppearances` が真で値のある Widget を含む）」に直します。
- `inspect_form`。
- 応答の上限の扱い（SPEC-READER-RESPONSE-LIMIT-001）。
- `NeedAppearances`。`inspect_annotations` には足しません。PDF 2.0 で deprecated で（Table 224）、`inspect_form` の `needAppearances` がすでに返しています。説明文で `inspect_form` を案内します。

版の案: 0.46.0（minor。応答の項目が増える）。

## 条文

ISO 32000-2 を pdf-spec-mcp（本人の Mac のローカル版）で引き直しました（2026-12-20）。

| 条文 | 使うところ |
| --- | --- |
| §12.5.2 Table 166 `AP` | 外観辞書を持たなくてよい 2 つの例外（`Rect` の幅と高さが 0、`Popup`・`Projection`・`Link`）。R-12.5.2-11・-12 |
| §12.5.2 Table 166 `AS` | 「Required if the appearance dictionary AP contains one or more subdictionaries」。サブ辞書から外観ストリームを選ぶ名前 |
| §12.5.5 Table 170 | `N` は Required、`R`・`D` は Optional で既定値は `N` の値。各値は外観ストリーム 1 つか外観サブ辞書 |
| §12.5.5 | `AS` の示す状態の外観が無いとき「reasonable behaviour (such as displaying nothing)」 |
| §12.7.5.2.3 | `V` と `AS` が違えば `AS` を使う（shall）。オフの状態の外観は任意で、置くなら名前は `Off` |
| §12.7.3 Table 224 `NeedAppearances` | 「deprecated in PDF 2.0」、NOTE「Appearance streams are required in PDF 2.0 and later」 |

まだ原文を確かめていない条項: §12.7.5.2.4（ラジオボタン）、§12.7.4.3（可変テキストの外観の作り直し）。

## 人が判断すること

1. **参照先が読めないときに `unreadable` を足す。** #93 のコメントの値は `stream`・`subdict`・`absent` の 3 つです。作り直した相互参照表で `/N` の参照先が無い文書では、3 つのどれでもありません。#79 の決定（読めなかったものを「無い」と報告しない）に合わせ、4 つ目の値 `unreadable` を足しました。
2. **`sameAsNormal` を `R` と `D` で別々にする。** コメントの案は 1 つの真偽値で、`R` と `D` のどちらの話か決まりませんでした。訂正 2 のとおり `{ rollover, down }` にし、値の決まらないときは省略せず `null` にします。
3. **`states` は `N` がサブ辞書のときだけ配列にする。** `N` がストリームか無いときは `null` です。キーはファイルに書かれた順に返し、並べ替えません。`R`・`D` のサブ辞書のキーは返しません（コメントの項目に無いため）。
4. **`appearanceState` は `appearance` の中でなく注釈の直下に置く。** `/AS` は外観辞書ではなく注釈辞書の項目で（Table 166）、`/AP` が無くても値を持てます。`inspect_form` の Widget の `appearanceState` と同じ名前・同じ値です。
