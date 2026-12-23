---
approved: 2026-12-24
pr: 137
implementation: required
targets: [common-errors]
---

# Proposal

## Why

SPEC-READER-COMMON-ERRORS-003 は「ファイルを受け取る 17 ツールは、0 バイトのファイル・PDF でないファイル・途中で切れたファイルに `INVALID_PDF` を返す」と書いています。この要求は `inspect_form`（0.45.0）と `inspect_struct_parents`（0.36.0）より前に書かれたもので、受入テスト（tests/e2e/18-common-errors）の `FILE_TOOLS` にもこの 2 つが入っていません。いまファイルを受け取るツールは `read_url` を除く 19 です。

0.46.1 で確かめた動作は次のとおりです（2026-12-24）。

| ファイル | 17 ツール | `inspect_form` | `inspect_struct_parents` |
| --- | --- | --- | --- |
| 0 バイト | `INVALID_PDF` | `INVALID_PDF` | `INVALID_PDF` |
| PDF でない | `INVALID_PDF` | `INVALID_PDF` | `INVALID_PDF` |
| 途中で切れた（カタログを読めない） | `INVALID_PDF` | `INVALID_PDF` | `INVALID_PDF` |
| 途中で切れた（カタログを読める） | `INVALID_PDF` | 結果を返す（SPEC-READER-INSPECT-FORM-005・006） | 結果を返す |

2 つのツールは相互参照表を作り直して読むので、カタログが切れた後ろに無ければ結果を返します。`inspect_form` が結果を返すのは、自分の仕様（005）のとおりです。そのため「17」を「19」に書き換えるだけでは、仕様が動作と合わなくなります。

本人が「例外として 2 つを名指しする」を選びました（2026-12-24 01:35 JST）。

## What Changes

- common-errors（MODIFIED 003）: 0 バイトと PDF でないファイルは、ファイルを受け取る 19 ツールすべてが `INVALID_PDF` を返す。途中で切れたファイルは、`inspect_form`・`inspect_struct_parents` を除く 17 ツールが `INVALID_PDF` を返す。Scenario の名前は変えず、本文で対象を書く。2 つのツールについての Scenario を足す。
- common-errors（ADDED 017）: 途中で切れたファイルを渡された `inspect_form` と `inspect_struct_parents` は、相互参照表を作り直して読む。カタログを読めたときは結果を返し、読めないときは `INVALID_PDF` を返す。`inspect_form` が読めた範囲を書く形は SPEC-READER-INSPECT-FORM-005・006 で決める。
- 受入テスト: 0 バイトと PDF でないファイルの検査に 2 つのツールを足す。途中で切れたファイルの検査は 17 ツールのまま、2 つのツールはカタログより前で切れたファイルとカタログより後で切れたファイルで別に確かめる。
- 取り込みのとき、common-errors の Purpose の「18 ツール」を「20 ツール」に直す。

変えないもの: どのツールの動作も変えない。

版の案: 0.46.2（patch。仕様とテストだけの変更）。

## 人が判断すること

1. **`inspect_struct_parents` は、切れたファイルを作り直した相互参照表で読んだことを応答に書きません。** `scope` にも `note` にも出ないので、利用者は数がファイルの一部から数えたものだと分かりません。この変更では動作を決めず、別の Issue にします。
2. **1 本の PR で仕様・テスト・取り込みを出します**（AGENTS.md）。`approved`・`pr` を書いた承認のコミットの後に archive します。
