---
approved: 2026-12-26
pr: 153
implementation: required
targets: [common-errors]
---

# Proposal

## Why

公開版（pdf-reader-mcp 0.51.0）で、増分更新の途中で切れた PDF を pdf-trust の手順どおりに監査しました。pdf-trust の「2 つのファイルを比べる」は `compare_structure` を使います。署名つきの文書と、同じ文書を署名の増分の途中で切ったファイルを比べると、応答は次のとおりで、片方が切れていることはこの応答からは分かりません。

```json
{ "property": "Has Signatures", "file1Value": "true", "file2Value": "false", "status": "differ" }
```

切れたファイルの `false` は、最後の `%%EOF` より前の版についての値です。切れた分に署名があったかは分かりません。同じファイルを `inspect_signatures` や `summarize` に渡すと、`scope.afterEof` と Markdown の 1 行が出ます（SPEC-READER-COMMON-ERRORS-020、0.51.0）。`compare_structure` は 020 の 8 ツールに入っていないので、何も出ません。

## What Changes

- **SPEC-READER-COMMON-ERRORS-021**（ADDED）: `compare_structure` は、2 つのファイルのどちらかで、最後の `%%EOF` の後ろに空白でないバイトがあるとき、JSON の `scope.file1.afterEof`・`scope.file2.afterEof` に、該当するファイルの分だけ `{ bytes, objects, reason }` を書く。値と `reason` の文は COMMON-ERRORS-020 と同じ決め方にする。Markdown には、該当するファイルごとに、ファイル名と同じことを 1 行書く。どちらのファイルにも該当が無いときは `scope` を書かない。
- `diffs`・`fontComparison`・`summary` の値は変えない。

応答の案（2 つ目のファイルだけが切れているとき）:

```json
{
  "file1": "1-whole-signed.pdf",
  "file2": "3-cut-in-signature-contents.pdf",
  "scope": {
    "file2": {
      "afterEof": {
        "bytes": 8538,
        "objects": 10,
        "reason": "10 object definition(s) (8538 byte(s)) follow the last %%EOF marker. An incremental update was probably cut short: this result is the revision before it, and the objects after the marker were not read"
      }
    }
  },
  "diffs": [ … ]
}
```

### 変わらない振る舞い

- どちらのファイルも、最後の `%%EOF` の後ろが空白だけのとき、応答は今までと 1 バイトも変わらない。
- `Has Signatures` などの比べた値。`scope.afterEof` があっても、読めた版の値のままにする（COMMON-ERRORS-020 の「返す数と内容は、この項目によって変えない」と同じ）。
- 020 の 8 ツールの応答。

### 対象外

- 相互参照表を作り直して読んだファイル（`scope.crossReference`、COMMON-ERRORS-018）を `compare_structure` がどう書くか。pdf-reader-mcp#148 の残りで、今回は入れません。後で足すときは、同じ `scope.file1`・`scope.file2` の下に `crossReference` を置けます。
- 020 の 8 ツールと `compare_structure` 以外のツールへの `scope.afterEof`。

## 人が判断すること

1. **置き場**: ファイルが 2 つあるので、`scope.afterEof` を 1 つにはできません。`scope.file1`・`scope.file2` の下に、020 と同じ形の `afterEof` を置く案です（応答の `file1`・`file2`、`file1Value`・`file2Value` と同じ名前）。該当しないファイルの鍵は書きません。
2. **要求の置き場**: `compare_structure` の capability はまだ `openspec/specs/` にありません。018・020 と並べて `common-errors` に足す案です。`compare-structure` の初版を起こす案もありますが、今回の変更が触るのは `scope` だけなので、`common-errors` をおすすめします。
3. **版**: 応答に項目が増えるので minor（0.52.0）の案です。

## Impact

- `openspec/specs/common-errors/spec.md` に要求が 1 つ増える。
- `src/services/validation-service.ts`（`compareStructure`）、`src/utils/formatter.ts`（`formatCompareStructureMarkdown`）、`src/types.ts`、`src/tools/tier3/compare-structure.ts`（説明の文）。
- 受入テストを `tests/e2e/` に足す。
- README（英語・日本語）の `compare_structure` の説明、`CHANGELOG.md` の `[Unreleased]`。
- pdf-trust-skill: この項目を読む 1 行を「2 つのファイルを比べる」に足せます。reader のこの変更を公開した後の別の PR にします（Skill の今の本文は、この項目が無くても `evaluate_policy` で同じことに行き着きます）。
