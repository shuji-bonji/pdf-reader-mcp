# record: range-read-recover

PDF family の OpenSpec + spec-ids 導入（pdf-agent-stack `docs/specs/31`）のもとでの記録です。書式は計画 §8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| きっかけ | #59 の段階 4。recover を通るツールが、ファイル全体を読んでから `openDocument` に渡していた |
| 版 | OpenSpec 1.14.1 / spec-ids 0.5.0 / pdf-reader-mcp 0.27.0 → 0.28.0（2026-12-05 に人が決定）/ normativepdf 0.9.1 → 0.10.0 / @normativepdf/recover 0.1.3 → 0.2.0 / Claude（claude.ai、モデル claude-opus-5-5）/ 2026-12-05 |
| 前提 | normativepdf#7（0.10.0、`ByteSource`）・recover#4（0.2.0、末尾の `startxref` を先に試す）。計画は project の `claude/plan-2026-12-05-reader-59-stage4.md` |
| 人が判断した箇所 | (1) 塊の保存は reader 側で最近の 64 個。(2) 書き換えの検出を `INVALID_ARGUMENT`・`FILE_CHANGED` にする。(3) 検出を 3 つの読み口すべてに入れる。(4) 版 0.28.0。(5) `approved`・`pr` の記入 |
| 仕様と実装のずれ | 0 件 |
| エージェントが仕様に無い振る舞いを実装した件数 | 1 件。`FILE_TOO_LARGE` の `hint` の一文を「Most tools read the whole file」から「Tools that go through every page or every object read the whole file」に直した（範囲読みで事実と合わなくなったため。0.26.1 のテストの期待値も合わせた）。README も同じ |
| テスト | `npm test` 594 件（+5）・`npm run test:e2e` 393 件（+4）。COMMON-ERRORS-010 の 5 件のうち、`FileByteSource` の 2 件は変更前に `FileByteSource` が無いので落ちる。文字の抽出の口と描画の口の 2 件は、2 つの口を変更前の形に戻すと落ちた（文字の抽出の口は失敗が届かず 30 秒で時間切れ）。`FileByteSource` の確認を外すと、中身の書き換えの 1 件が落ちた |
| 描画の口の確かめ方 | 開いてから読むまでの間に書き換える場面を外から作れないので、`openPdfFile` が返す更新時刻を 1 秒ずらし、worker に「開いた後で書き換わった」ときと同じ食い違いを見せた（`tests/tier1/file-changed.test.ts`） |
| 27-read-once の表 | recover を通るツールだけ「全体」1 減・「範囲」1 増になることを規則として表を書き換え、実際の値と全行一致した（36 行）。`compare_structure` は 2 つのファイルとも全体 1 → 0・範囲 2 → 3 |
| 🔴 inspect_structure | 8 MiB の詰め物の文書で「1 MiB 未満しか読まない」を足したところ、`inspect_structure` は 8.0 MiB を読んだ。オブジェクトを種類ごとに数えるために全オブジェクトを解析する作り（`countObjects` → `enumerateObjects`）で、ストリームの中身も切り出すため。範囲読みの不具合ではないので、このテストからは外し、理由をテストに書いた。800 MiB の詰め物では 1,743 → 1,839 MiB とわずかに増えた |
| ゴールデンの A/B | 手元の `.golden/` の基準は 8 月 31 日（0.14.0〜S4b）のもので、0.15〜0.27 の意図した変更の差が出るので使えない。0.27.0（worktree）と変更後で同じ集合を採り直した。veraPDF-corpus・pdf20examples・`_wout`・テストの fixtures・ゴールデンの検体の 2,946 件で、`json` と `markdown` のどちらも差 0 件。`t3`（計器の自己検査）は 20 件とも差を報告した |
| tools/list | 0.27.0 と 18 ツールとも同じ |
| 測定 | 800 MiB の詰め物（Linux x64・8 GiB・各 1 回）: recover を通るツールは 943〜959 MiB → 138〜155 MiB、0.6〜0.9 秒 → 0.01〜0.09 秒。`summarize` 1,757 → 958 MiB。S1000D の 2 文書は、この会話に接続されたフォルダーの外にあるので測っていない |
| CI の一覧 | Node 22: check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test・test:e2e・`openspec validate --all`・`spec-ids check` が終了コード 0。Node 24 は PR の CI で確かめる |
| 実装後に仕様を読み返した回数 | 1 回（描画の口の Scenario の確かめ方を決めるとき） |
