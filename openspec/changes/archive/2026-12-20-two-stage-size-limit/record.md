# 記録: two-stage-size-limit

- 版: 実装の時点で pdf-reader-mcp 0.42.0（main `280b565`）。版は proposal の案どおり minor（0.43.0。リリース時に決める）
- きっかけ: pdf-agent-stack#74 の最後の段。仕様 PR は #119（2026-12-20 承認・マージ）
- 人が判断した箇所（2026-12-20、#119 の承認）: 応答の項目は `largeFile: { sizeBytes, limitBytes, ceilingBytes, consent: "argument" }`。`compare_structure` は 1 つの `allowLargeFile` で 2 つのファイルに当てる（`largeFile` には大きいほうを書く）
- 受入テスト: `tests/e2e/40-two-stage-size-limit.test.ts`（13 件）。014・015・016 の Scenario 7 件と、JSON の `largeFile`・基準以下で何も足さないこと・全オブジェクトを解析する読みと相互参照表を組み直す読みにも当たること・`read_url` だけが引数を持たないこと・天井を超えても `pages` の手を先に置くこと・案内どおりに直すと読めること
- 実装を外して（`src/` を main に戻して）受入テストが落ちることを確かめた: `40` と `26` の 40 件のうち 21 件が落ちる
- 実装の形: 上限の検査（全体を読む前・全オブジェクトを解析する前・範囲読みが全体を求めたとき）を 1 つの関数にまとめ、呼び出しの入れ物（`withSharedReads`）にある引数で `allowLargeFile` を見る。文字の抽出の部品の求めは呼び出しの文脈の外から届くことがあるので、範囲ごとに読む読み口は作ったときの入れ物を持つ。応答への書き足しは、ツールの登録を包む層（`tools/index.ts`）で 1 か所にした
- テスト: `npm test`・`npm run test:e2e` で `tests/e2e/31-read-url-destination.test.ts` の 1 件（大文字と末尾の点の違いは同じホストとする）がこの環境で落ちる。main でも同じく落ちるので、この変更とは関係しない
- 仕様と実装のずれ: 009 の本文は「`next_actions` は `raise_size_limit`（前に `pages` の手）」のままで、016 が `allow_large_file` を間に足す。実装は 016 に従い、`26` の完全一致のテストを 016 の順に直した。005 の値の一覧（変えない値）に `allow_large_file`・`raise_size_ceiling` は無いが、005 は既存の値を変えないことを求めるもので、新しい値は 016・015 が決めている
- 測っていないもの: メモリーと時間。#74 の 2026-12-14 のコメントの値（999 MiB で `summarize` 1.2 GiB、`inspect_structure` 1.3〜2.3 GiB、`pages` 無しの `read_text` 1.2 GiB）から変える処理は無い
