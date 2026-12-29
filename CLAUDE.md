# pdf-reader-mcp - 開発ガイド

> 仕様の正本は `openspec/specs/`（OpenSpec）。仕様 ID・PR の種類・承認の記録の規則は [AGENTS.md](./AGENTS.md)。

## プロジェクト概要

PDF の中身を**読み取り・報告**する MCP サーバ。PDF family における「**実体**」担当。

| 層 | サーバ | 一行定義 |
|----|--------|----------|
| 正典 | [pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) | 仕様は何を要求するか |
| **実体** | **本サーバ** | **中身に何があるか（合否は言わない）** |
| 判定 | [pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp) | それは本物で、規格に適っているか |
| 生成 | [pdf-writer-mcp](https://github.com/shuji-bonji/pdf-writer-mcp) | 仕様どおりに書けるか |

- 残タスク: [`docs/TASKS.md`](./docs/TASKS.md)
- 責務分担の提案: `mcps/pdf-family-role-architecture.md`
- 上位仕様: `pdf-agent-stack/docs/foundation/pdf-reader-mcp.md`

## ツール一覧（20・3 tier）

| Tier | ツール |
|------|--------|
| 1 基本 | `read_text` / `read_url` / `read_images` / `render_page` / `search_text` / `get_metadata` / `get_page_count` / `summarize` |
| 2 構造検査 | `inspect_structure` / `inspect_catalog` / `inspect_fonts` / `inspect_annotations` / `inspect_signatures` / `inspect_form` / `inspect_tags` / `inspect_struct_parents` / `extract_tables` / `extract_structured_text` / `locate_objects` |
| 3 比較 | `compare_structure` |

## 境界ルール（ツール追加時の判断基準）

> **ISO 規格等に照らした compliant / valid / pass-fail を返すなら pdf-verify-mcp、
> 観測結果を返すだけなら本サーバ。**

本サーバは「何があるか」を報告する。「それでいいのか」は判定せず、利用者（LLM）に委ねる。

- `inspect_signatures` は署名フィールドの**存在**を報告する（暗号検証は verify の `verify_signatures`）
- `inspect_tags` は構造ツリーを**報告**する（PDF/UA 準拠の判定は verify の `validate_conformance`）
- `inspect_struct_parents` は親ツリー（§14.7.5.4）の形と、鍵が親ツリーに無い数を**数える**（項目が無いことの判定は verify の仕事。pdf-verify-mcp#44）

この規則の例外だった Tier 3 の `validate_tagged` / `validate_metadata` は削除した
（変更 `remove-validate-tools`。経緯は `docs/TASKS.md` の B-1）。新しい `validate_*` を
ここに足さないこと —— `openspec/specs/tools-list` の SPEC-READER-TOOLS-LIST-002 と
受入テスト `tests/tier1/tools-list.test.ts` が止める。

## アーキテクチャの要点

```
index.ts → tools/{tier1,tier2,tier3}/*.ts（zod スキーマ + ハンドラ）
  services/pdfjs-service.ts  : pdfjs 依存（構造ツリー・オペレータリスト）
  services/pdflib-service.ts : pdf-lib 依存（辞書レベル）
  utils/formatter.ts         : markdown 化
```

- ツール追加は該当 tier に 1 ファイル + 登録
- `console.log` 禁止（MCP の stdio を汚染する）。ログは stderr へ

## 落とし穴

### 1. pdfjs 依存はこのサーバの固有資産

`countImagesFromDoc`（`getOperatorList` + `OPS.paintImageXObject`。`summarize` が使う）は
pdfjs に依存する。verify は意図的に pdfjs を持たない
（pdf-lib + pkijs のみ）ため、**pdfjs が要る検査はここでしかできない**。
これは弱点ではなく役割分担。

### 2. biome の版はキャレット指定のまま（要対応）

`package.json` は `^2.3.14` だが実体は 2.5.3、`biome.json` の `$schema` は 2.3.14。
**biome は minor 更新で整形結果が変わる**ため、手元の `npm install` が CI より先に進むと
誰も触っていないファイルに差分が出る（verify で実際に発生した）。
現状 2.5.3 では整形は無事だが、次の minor で再発しうる。`docs/TASKS.md` の A-1 を参照。

### 3. 読んだ構造木はファイルごとに取り置いてあり、凍っている（#77 の段 2）

`walkStructTree` は normativepdf の `readStructTree` で構造木を読み、reader の要素の木を作って、
ファイルごと（実際のパス・大きさ・更新時刻）に取り置く（`src/services/struct-tree-cache.ts`、
`openspec/specs/struct-tree`）。**返る木は `Object.freeze` してある** —— 配列に `push` したり
項目を書き換えたりすると `TypeError` になる。応答を作るときは新しい配列を作ること。
取り置きを通さずに読みたいとき（測定など）は `PDF_READER_STRUCT_CACHE=off`。

reader の読み方（祖先の `/Pg` を当てる・`/S` の無い辞書を読まない・深さ 200）は `readStructElements`
が当てている。`readStructTree` の側は当てないので、ここを外すと応答が変わる。

### 4. 描画の部品があるかは、本体のスレッドで `import()` して確かめない（Node.js 24 以降）

Node.js 24 以降は、パッケージの `package.json` が無かったことを**スレッドごとに覚える**。
部品（`@hyzyla/pdfium`）が無い状態で 1 度 `import()` すると、後から入れても同じスレッドの
`import()`・`import.meta.resolve()`・`require()` は失敗し続ける（22 では起きない）。
0.53.0 までは本体のスレッドで `import()` し直していたので、`RENDERER_NOT_AVAILABLE` の案内
「入れて、再起動せずにもう一度呼ぶ」が Node.js 24 以降で成り立たなかった
（SPEC-READER-RENDER-PAGE-001）。確かめるのは `probePdfium`（`pdfium-probe.worker.mjs` を
新しい worker で起こす）。**本体のスレッドに `import('@hyzyla/pdfium')` を戻さないこと。**
偽の読み込みを差し込むテストではこれは見えない —— `page-renderer-loader.test.ts` の最後の 1 件が、
一時フォルダーの `node_modules` で実際の部品を出し入れして Node.js の解決を通す。

## テスト

```bash
npm test           # vitest
npm run test:e2e   # E2E（別 config）
npm run check      # biome（lint + format）
npm run typecheck
```

## リリース

1. `CHANGELOG.md` の `## [Unreleased]` を `## [X.Y.Z] - YYYY-MM-DD` に書き換え、その上に空の `## [Unreleased]` を残す（英語）
2. `package.json` の version を上げる
3. コミット → push
4. `git tag vX.Y.Z && git push origin vX.Y.Z` → publish workflow が Trusted Publisher (OIDC) で公開

`CHANGELOG.md` の書き方: 実装 PR では `## [Unreleased]` の下に書く（版の案は本文に書かない。
見出しを `- proposed` にしない）。リリースのコミットで `## [X.Y.Z] - YYYY-MM-DD`（公開日、JST）に
書き換え、空の `## [Unreleased]` を残す。`publish.yml` は、版の節があること・見出しに日付があること・
節に中身があること・`[Unreleased]` が空であることを確かめ、どれかが欠けると止まる
（0.35.2 以降、`- proposed` の見出しが直されずに公開されていた）。

## ドキュメント方針

- `README.md` = **英語**（メイン）、`README.ja.md` = 日本語。両者を同時に更新する
- `CHANGELOG.md` = 英語
- できないこと・精度の限界（テキストフォールバック時など）を隠さず明記する
