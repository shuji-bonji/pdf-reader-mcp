# Record

## 版

0.29.0（案。package.json・plugin.json・server.json は上げた）。

## 人が判断した箇所（2026-12-05、チャット）

- 案 C を採る（範囲だけを読む読みには上限を当てない）
- 既定の上限は 200 MiB のまま
- 2 GiB を超えるファイルの全体読みは `FILE_TOO_LARGE`（新しい code は作らない）

## 実装で決めたこと（proposal から変えた・足した点）

- **文字の抽出の部品の範囲読みは、文書を開く間だけ数える。** 計画では「1 回の呼び出しで求められた量の合計」だった。開いた後（ページを読む間）に読み取りを止めると、部品は失敗をページごとの別の例外として返し、`FILE_TOO_LARGE` として届けられないため。`pages` に多くのページを渡したときのメモリーは上限の外にした（proposal の対象外に書いた）。
- **`read_text`・`search_text`（`pages` 無し）・`summarize`・`extract_tables`・`extract_structured_text` は、ほかの読みを始める前に大きさを確かめる**（`src/tools/whole-read-guard.ts`）。これらは全体を読む読みと範囲だけを読む読みを別々に走らせ、片方だけ失敗すると射程に `NOT DONE` と書いた成功の応答にする。最初の受入テストで `read_text`・`search_text`・`extract_structured_text` が `isError: false` を返して分かった。
- **`render-page` は 003 を REMOVED、004 を ADDED にした。** OpenSpec 1.x は MODIFIED で Scenario を外せない（`openspec validate` が止める）。
- **`loadDocument` の失敗を別の約束で返す。** 相互参照表の組み直しの途中で部品を止めると、`destroy` は終わるが `task.promise` は決着せず、`get_page_count` が応答を返さなくなった（受入テストが 60 秒で落ちた）。部品の求めの中から同期に止めても同じだった。

## 仕様と実装のずれ

- `spec-ids check` は、archive するまで `SPEC-READER-RENDER-PAGE-003` が正本に残るので「テストに無い ID」として落ちる。archive した複製では通る（approved・pr が空のときの front matter の指摘だけが残る）。

## 確かめたこと

- 受入テスト（`tests/e2e/26-file-size-limit.test.ts`・`27-read-once.test.ts`）: 変更前の `src/` で 15 件が落ち、変更後は全件通る。変更前も通るのは、振る舞いを変えない Scenario（全体を読むツールは `pages` を案内しない・全オブジェクトを解析するツールは断る・組み直しは断る・対照）
- CI の一覧（check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test 612 passed / 2 skipped・test:e2e 411 passed / 2 skipped・`openspec validate --all`）が Node 22 で通る
- `tools/list`: 0.28.0 の公開版と 51,892 バイトが一致
- ゴールデン A/B（`scripts/golden.mjs`、json、2,940 件 × 22 呼び出し、0.28.0 と同じ集合）: 差 0 件。`compare_structure#ref` の相手のファイルの sha が違うと出たのは、それぞれの作業木で `test:fixtures` を走らせて作り直したため（相手の中身は同じ組み立て方で、結果の差は 0 件）。markdown のゴールデンは、時間の都合で採っていない
- 測定（変更後の dist、上限は既定の 200 MiB、各 1 回）:

| 文書 | 範囲だけを読むツール | `pages` 無しの `read_text`・`summarize` | `inspect_structure` |
| --- | --- | --- | --- |
| 1 GiB の詰め物 | 結果を返す（139〜206 MiB） | `FILE_TOO_LARGE`（上限 200 MiB） | `FILE_TOO_LARGE` |
| 2.5 GiB の詰め物 | 結果を返す（139〜206 MiB） | `FILE_TOO_LARGE`（全体を読める最大 2,048 MiB、`raise_size_limit` 無し） | `FILE_TOO_LARGE`（上限 200 MiB） |

## 確かめていないこと

- ページやオブジェクトの多い大きな文書（測ったのは詰め物だけ）
- 4 GiB を超えるファイルの、文字の抽出の部品の範囲読み
- 描画の部品で相互参照表を組み直すときのメモリー（描画には上限を当てていない）
