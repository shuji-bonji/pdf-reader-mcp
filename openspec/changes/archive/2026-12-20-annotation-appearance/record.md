# Record

- 版の案: 0.46.0（minor。応答の項目が増える）
- 仕様 PR: #131（本人の承認コミット 75187d5、2026-12-20）
- 人が判断した箇所: 訂正 5 点（#93 issuecomment-7888443121）を本人が承諾。`unreadable` と `sameAsNormal: { rollover, down }` は仕様 PR で確認
- 仕様と実装のずれ・決めたこと:
  - 注釈辞書そのものを読めなかったとき（作り直した表で注釈の参照先が無い・ページの木を辿れない）は、/AP があるかも分からないので `normal`・`rollover`・`down` をすべて `unreadable` にした（008 の延長）。このとき `appearanceState` は `null`
  - N・R・D がストリームでも辞書でもない値（Table 170 に反する）は `unreadable` にした。仕様の 4 つの値のどれにも当たらないため。別の値を足すかは未決
  - 相互参照表のあるファイルで参照先が無いときは、§7.3.10 のとおり null の参照なので `absent` にした（テストあり）
  - markdown にも表を足した（仕様は JSON の項目だけを定めている）
- 確認: `npm test` 847 件通過・1 件失敗（SPEC-READER-READ-URL-004、サンドボックスで main でも落ちる）。`npm run test:e2e` も同じ 1 件だけ。typecheck・biome（警告 6 件は main から）
- 読み返した回数: 条文は #93 の確認のときに 1 回（§12.5.2 Table 166・§12.5.5 Table 170・Table 224・§12.7.5.2.3）
