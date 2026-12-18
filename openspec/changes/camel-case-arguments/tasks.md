## 1. 前提

- [ ] 1.1 提案の承認（`approved`・`pr` は人が書く）

## 2. 受入テストを先に書く

- [ ] 2.1 SPEC-READER-ARGUMENT-NAMES-001〜004 の Scenario をテストにし、describe / it の名前に仕様 ID と Scenario 名を書く。落ちることを確かめる
- [ ] 2.2 MODIFIED の要求のテストを新しい名前で呼ぶように直す（旧名で呼ぶテストは 002 の受入テストに残す）

## 3. 実装

- [ ] 3.1 各ツールの zod スキーマの引数を新しい名前にする
- [ ] 3.2 `tools/list` に出さずに旧名を受け取り、新しい名前に移す層を、`registerTool` を包む `src/tools/index.ts` に置く（印の項目と stderr、003 の拒否）
- [ ] 3.3 `next_actions[].example`・`detail.argument`・`truncation.hint`・Markdown の注記・説明文の引数の名前
- [ ] 3.4 README（英・日）・CHANGELOG（`## [0.39.0] - proposed`）
- [ ] 3.5 実装を元に戻して、受入テストが落ちることを確かめる

## 4. 確かめる

- [ ] 4.1 `scripts/golden.mjs` を新しい名前で回し、0.38.0 の結果と同じであることを確かめる
- [ ] 4.2 `npx openspec validate --all && npx spec-ids check` が通る
- [ ] 4.3 `openspec archive camel-case-arguments --yes`。argument-names の spec に front matter と Purpose を足し、locations の Purpose の `file_path` を直す
