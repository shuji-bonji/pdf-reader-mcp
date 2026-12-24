---
approved: 2026-12-24
pr: 142
implementation: required
targets: [struct-tree]
---

# Proposal

## Why

pdf-reader-mcp#77 の段 2 です。normativepdf 0.15.0 に、構造木（ISO 32000-2 §14.7）を下向きに読む `readStructTree` が入りました（normativepdf の ADR-0011 の 2 段目、SPEC-NORMATIVEPDF-STRUCT-017〜022）。reader は自前の走査（`src/services/struct-tree-walker.ts` の `walkStructTree`）を持っていて、pdf-constraints も別の走査を持っています。同じ構造木を 3 つの実装が別々に読んでいる状態を、1 つの部品に寄せます。

あわせて、読んだ構造木をファイルごとに取り置きます。reader は呼び出しのたびに文書を開き直して構造木を文書全体まで歩いていて、`pages` に 1 ページを渡しても、この時間は減りません。

### 測定（2026-12-24 JST、クラウドの Linux x64、S1000D Issue 4.2）

構造要素は 202,559 個です。

| 項目 | 0.47.1 | 乗り換えの試作 |
| --- | --- | --- |
| `inspect_tags` | 2.1〜2.2 秒 | 2.3〜2.4 秒 |
| `extract_structured_text`、`pages: "1500"` | 3.60 秒 | 3.61 秒 |
| `extract_structured_text`、`pages: "3000-3002"`、`includeBbox` | 4.14 秒 | 4.18 秒 |
| `extract_tables`、`pages: "1500"` | 12.0 秒 | 12.0 秒 |

- **乗り換えだけでは時間は変わりません。** 乗り換えの目的は、読み方を 1 つの部品に寄せることです。
- 時間が減るのは取り置きの方です。文書を開く時間が 0.3 秒、構造木を歩いて reader の要素の木を作る時間が 1.6〜2.2 秒でした。同じファイルへの 2 回目からの呼び出しでは、この歩きの時間が要らなくなる見込みです（取り置きの試作はまだ無く、2 回目の時間は測っていません）。
- 取り置く木の大きさは、S1000D で約 68 MiB（1 要素あたり約 350 バイト）でした。文書本体も一緒に持つと約 222 MiB になるので、文書本体は取り置きません。
- `extract_tables` の 12 秒は別の原因（全ページの文字を読む）で、pdf-reader-mcp#141 で扱っています。

### 応答が変わらないことの確認

乗り換えの試作（手元だけにあり、push していません）と 0.47.1 を同じ引数で呼び、戻り値の全体を `isDeepStrictEqual` で比べました。

| 検体 | ファイル | タグ付き | 呼び出し | 違い |
| --- | --- | --- | --- | --- |
| veraPDF-corpus・pdf20examples・リポジトリの `tests/` | 2,938 | 594 | 11,752 | 0 |
| S1000D Issue 4.2 | 1 | 1 | 8 | 0 |

コーパスの呼び出しは、`analyzeTags`・`extractStructuredText`（全ページ）・`extractTables`（全ページ）です。S1000D は上の表の呼び出しと、ページを変えた呼び出しです。

### 今の走査と readStructTree の違い

| 点 | reader 0.47.1 | `readStructTree` | この change での扱い |
| --- | --- | --- | --- |
| `/Pg` の無い要素の内容項目 | 最も近い祖先の `/Pg` のページに当てる | 当てない（`pageFrom: null`） | reader の側で今までどおり当てる（001） |
| `/S` が名前でない辞書 | その辞書とその下を読まない | 要素として読み、`structure-type` を記録する | reader の側で今までどおり読まない（001） |
| 深さ | 200 より下を読まない | 256 より下を読まない | reader の側で 200 のままにする（001） |
| 同じ参照の要素が 2 か所に現れる | 枝ごとに見張るので、2 か所とも読む | 最初の 1 か所だけ読み、`repeated-reference` を記録する | **1 か所だけ読む（002）。応答が変わり得るのはここだけです** |
| MCR の `/Stm` | 読まない | 返す | 使わない（今までと同じ） |

2 か所に現れる要素は、コーパスの 2,913 件と S1000D で 0 件でした（normativepdf#23 の測定）。

## What Changes

新しい capability `struct-tree`（`kind: common`）を起こします。

- ADDED 001: 構造木を読むツールは、normativepdf の `readStructTree` で読んだ結果に、reader の読み方（祖先の `/Pg`・`/S` の無い辞書・深さ 200）を当てる。
- ADDED 002: 同じ参照の構造要素が 2 か所に現れるときは、最初の 1 か所だけを読む。
- ADDED 003: 同じファイルの構造木は、ファイルが変わらないあいだ 1 度だけ読む。応答は、呼ぶ順と回数で変わらない。
- ADDED 004: 取り置きには上限があり、環境変数で止められる。

依存は normativepdf 0.12.0 → 0.15.0、`@normativepdf/recover` ^0.2.1 → recover#7 を入れた次の版（案 0.2.3）です。recover は normativepdf を版ちょうどで固定しているので、recover を上げないと normativepdf が 2 つ入ります。

## 人が判断すること

1. **reader の読み方を残すか。** 案: 残します（上の表の 1〜3 行目）。祖先の `/Pg` を当てないのは条文（Table 355・357）に沿った読み方ですが、reader は観測を返す側なので、今まで返していた文字を返さなくなる変更はここでは入れません。条文に沿わない文書かどうかの判定は verify（CT-STRUCT-5・6）が持っています。
2. **2 か所に現れる要素。** 案: 最初の 1 か所だけ読みます。応答に新しい項目は足しません。既知の文書で 0 件なので、申告の項目（例: `scope.structureTree` に数を書く）が要るなら別の change にします。
3. **取り置きの鍵。** 案: ファイルの実際のパス・大きさ・更新時刻（`mtimeMs`）の 3 つです。内容のハッシュは取りません（大きいファイルを毎回全部読むことになるため）。
4. **取り置くもの。** 案: reader の要素の木（`/ActualText`・`/Alt`・`/Lang`・`/BBox` を解いた後のもの）だけです。文書本体は取り置きません。
5. **上限。** 案: 直近 2 ファイルまで、要素の合計 50 万個まで（約 170 MiB の見込み）。1 ファイルで 50 万個を超える文書は取り置きません。
6. **止める手段。** 案: 環境変数 `PDF_READER_STRUCT_CACHE=off` で取り置きを止めます。
7. **版。** 案: 0.48.0（依存を上げ、プロセスのメモリーの使い方が変わるので minor）。

## できないこと

- `pages` に渡したページの分だけ構造木を読むこと（親ツリーから上向きに読む、#77 の段 3）。段 2 の公開後に測ってから決めます。
- `read_text` の `pages: "1500"` が全体の走査に戻る件（S1000D で `MCID_NOT_IN_PARENT_TREE`、2.3〜2.5 秒）。同じ MCID を複数の要素が持つ文書の読み方で、段 3 と一緒に扱います。

## Impact

- `src/services/struct-tree-walker.ts`（`walkStructTree` を `readStructTree` の上に載せ替える）
- 取り置きの新しいモジュールと、`struct-tree-service.ts`・`actual-text-service.ts` の呼び出し
- `package.json`（normativepdf・recover）、README（環境変数）、CHANGELOG（[Unreleased]）
- pdf-reader-mcp#77 は閉じません（段 3 の判断が残ります）
