# Record

- 版: 0.35.1（案）。`package.json` の版は、リリースの手順（`npm version patch`）で上げる
- 作業: 2026-12-12（Claude、claude.ai、モデル claude-opus-5-5）
- 人が判断した箇所: 直すこと自体（公開版の動作確認の報告の 2）

## 測ったこと

- `src/` を変える前: 足した 2 件が落ちる
- 公開版を npx 相当で起動して確かめた症状: 入力の置き場所の外を指すリンク `link.pdf` → `DOC_NOT_FOUND`

## 仕様と実装のずれ

- 0 件
