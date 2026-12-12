# 記録: inspect-struct-parents

- 版: 提案の時点で pdf-reader-mcp 0.35.1（main `da278bc`）。normativepdf 0.12.0・@normativepdf/recover 0.2.1 で測った
- 人が判断した箇所（2026-12-13）: ツールの名前は `inspect_struct_parents`。XObject は、効果があるなら数える範囲に入れ、全オブジェクトの走査を毎回行わない形にする。依存の更新は別の `chore/` の PR（#91）
- 提案を書く前に測ったこと: proposal.md の「測ったこと」
- 仕様と実装のずれ: （実装の後に書く）
- 読み返した回数: （実装の後に書く）
