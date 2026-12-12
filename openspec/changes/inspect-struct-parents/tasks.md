## 1. 前提

- [ ] 1.1 pdf-reader-mcp#91（normativepdf 0.12.0・recover 0.2.1）がマージされていることを確かめ、このブランチを main に載せ直す
- [ ] 1.2 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [ ] 2.1 検体を作る（Kids を持つ親ツリー、Nums 1 項目の親ツリー、項目の消えた親ツリー、StructParents を持つフォーム XObject、入れ子の XObject、同じ鍵の注釈 2 つ、/Annots に無い注釈、ParentTree の無い根）
- [ ] 2.2 SPEC-READER-INSPECT-STRUCT-PARENTS-001〜006、SPEC-READER-INSPECT-TAGS-003、SPEC-READER-TOOLS-LIST-003 のテストを書き（001 の名前を付け替える）、落ちることを確かめる

## 3. 実装

- [ ] 3.1 `src/services/struct-parents-service.ts`（`readParentTree`、ページ → 注釈 → リソースの XObject を辿る。全オブジェクトは走査しない）
- [ ] 3.2 `src/tools/tier2/inspect-struct-parents.ts` と登録、`src/utils/formatter.ts` の markdown
- [ ] 3.3 `inspect_tags` の `next`
- [ ] 3.4 `INSTRUCTIONS`・説明文・README（英・日）・CLAUDE.md・`scripts/golden.mjs` の呼び出しの一覧
- [ ] 3.5 実装を逆にして、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 S1000D Issue 4.2 と `b2-12-annot.pdf` で、提案の表の数と同じ数が返ること、かかる時間
- [ ] 4.2 コーパスの A/B（既存の 18 ツールの応答は、`inspect_tags` の `next` の 1 行を除いて変わらない）
- [ ] 4.3 CI と同じ一覧、`openspec validate --all`、`spec-ids check`
- [ ] 4.4 `openspec archive inspect-struct-parents --yes`（同じブランチで）
