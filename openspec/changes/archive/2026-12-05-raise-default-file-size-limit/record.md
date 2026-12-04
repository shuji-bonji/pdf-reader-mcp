# record: raise-default-file-size-limit

PDF family の OpenSpec + spec-ids 導入（pdf-agent-stack `docs/specs/31`）のもとでの記録です。書式は計画 §8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| きっかけ | #59 の段階 5 と #56 の案 2。0.24.0 の change `file-size-limit-from-env` で「既定を上げるかは測ってから決める」とした件 |
| 版 | OpenSpec 1.14.1 / spec-ids 0.5.0 / pdf-reader-mcp 0.26.1 → 0.27.0/ Claude（claude.ai、モデル claude-opus-5-5）/ 2026-12-05 |
| 仕様の確認 | pdf-spec-mcp で ISO 32000-2 Annex C を引いた。C.1 は限界を「architectural・memory・file」の 3 つに分け、C.3（Memory limits）はメモリーの限界は使えるメモリーと割り当て方しだいで、architectural limits ほど正確には決められないと書いている。200 MiB は条文から出てくる値ではなく、このサーバーの測定から決めた値 |
| 人が判断した箇所 | (1) 既定を 200 MiB にすること（案 A。2026-12-05 の引き継ぎで決定）。(2) `read_url` を 50 MiB のまま残すこと（2026-12-05 にチャットで決定）。(3) 仕様の承認（PR #70、2026-12-05）。(4) 版を 0.27.0 にすること（2026-12-05） |
| 仕様と実装のずれ | 0 件 |
| OpenSpec で当たったこと | MODIFIED で既存の Scenario を消せない（0.26.1 の `render-page-limit-before-size-limit` と同じ）。009 の「設定が無いときの上限は 50 MiB」「正の数でない値は 50 MiB として扱う」を書き替えたら `openspec validate` が拒んだ。名前を残し、中身を `read_url` についての記述に替え、ローカルの 200 MiB は Scenario を 2 つ足して書いた |
| テスト | `tests/tier1/common-errors.test.ts`: 009 の 2 件を `read_url` について書き替え、009 の 2 件と hint の文の 1 件を足した。足した 3 件は変更前の `src/` で落ちた。`tests/e2e/27-read-once.test.ts`: RENDER-PAGE-003「上限を上げていなければ FILE_TOO_LARGE」の疎なファイルを 64 → 256 MiB。対照として、64 MiB のままでは変更後に `INVALID_PDF` になり落ちることを確かめた |
| tools/list の比較 | 変更前（`222695e`）と変更後の `dist` を stdio で起動して比べた。18 ツールとも同じ（`read_url` の説明文は 50 MiB のまま） |
| ゲート | Node 22.23.5: check:engines・lint・format・typecheck・build・check:public-types・test:fixtures・test（585 passed・2 skipped）・test:e2e（389 passed・2 skipped）・`openspec validate --all`・`spec-ids check` がすべて終了コード 0。🔴 Node 24 は手元で回していない（作業環境で Node 24 を取得するコマンドが許可されなかった）。PR の CI の matrix で確かめる |
| 測っていない範囲 | 200 MiB 前後の、ページを実際に持つ文書。全ページを回るツールはページ数と中身で決まる（3,700 ページの `summarize` で 846〜891 MiB）。README の「What raising the size limit costs」に同じことを書いた |
| 読み返した回数 | 仕様 2 回（validate で拒まれた後の書き直しを含む）、README 2 回（環境変数の節に足した段落が既存の節と重なったので、既存の節へ移した） |
