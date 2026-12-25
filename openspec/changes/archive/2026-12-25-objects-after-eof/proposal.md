---
approved: 2026-12-26
pr: 152
implementation: required
targets: [common-errors, inspect-signatures]
---

# Proposal

## Why

pdf-reader-mcp#151 の reader の分です。増分更新（ISO 32000-2 §7.5.6）の途中で切れたファイルは、最後の `startxref` が前の版のものになるので、前の版としてエラーなく読めます。reader は前の版の内容を、切れたことを書かずに返します。

### 今の公開版での測定（pdf-reader-mcp 0.49.0、2026-12-26 JST）

1 つ目の版に pyHanko で署名を足した 87,750 バイトのファイルを、足した分の途中で切って `inspect_signatures` に渡すと、`totalFields: 0`・`scope.signatureFields: { status: "read" }`・`note: "No AcroForm found in the document."` が返りました。相互参照ストリームの形の増分と、暗号化された文書の増分でも同じです。前の版には `/AcroForm` が無いので、数としては正しい答えです。ただし、読んだのが前の版であることは、応答のどこにも出ません。

SPEC-READER-COMMON-ERRORS-018（相互参照表を作り直して読んだら `scope.crossReference` に書く）は、この形のファイルには当たりません。相互参照表を書かれたとおりに読めているからです。

### 手がかり

`@normativepdf/recover` の次の版（recover#8、案 0.3.0）が、`DocumentScope.afterEof: { bytes, objects } | null` を返します。起点は「ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` の直後」で、`bytes` は最初の空白でないバイトから末尾までの長さ、`objects` はそこにある `N G obj` の数です。切った検体はどれも `objects` が 1 以上、normativepdf のコーパス 2,914 個では `objects` が 1 以上のものが 0 個、バイトだけのものが 2 個でした。

### 条文（Mac の pdf-spec-mcp 0.15.0 で確認）

§7.5.5 は、ファイルの最後の行が `%%EOF` だけであることを shall で求めます（主語はファイル）。`%%EOF` の後ろにバイトがあるファイルを、読む側がどう扱うかを定めた文はありません。reader は観測（バイト数とオブジェクトの数）を返し、「増分更新が途中で切れた」は見立てとして文に書きます。合否は言いません。

## What Changes

- **`scope.afterEof` を 8 ツールが返す**（COMMON-ERRORS-020）。対象は、SPEC-READER-COMMON-ERRORS-018 の 7 ツール（`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize`）と `inspect_signatures`。recover の `afterEof.bytes` が 1 以上のときだけ、JSON の `scope.afterEof` に `{ bytes, objects, reason }` を書き、Markdown の応答に 1 行書く。`bytes` が 0 のとき、または recover の値が `null` のときは、どちらも書かない。
  - `objects` が 1 以上のときの `reason` は、最後の `%%EOF` の後ろにオブジェクトの定義があること、増分更新が途中で切れた見込みがあること、返した内容はその前の版のものであることを書く。
  - `objects` が 0 のときの `reason` は、最後の `%%EOF` の後ろにバイトがあることだけを書く。
- **`inspect_signatures` の `note`**（INSPECT-SIGNATURES-006）。`scope.afterEof.objects` が 1 以上のときは、`note` に、読んだのが前の版であること、後ろの分に署名フィールドがあっても数えていないこと、署名の無い文書という意味ではないことを書く。`totalFields`・`signedCount`・`unsignedCount`・`fields`・`scope.signatureFields` は変えない（2026-12-26 に本人が決定）。
- 依存の `@normativepdf/recover` を、`afterEof` を返す版（案 0.3.0）に上げる。

### 変わらない振る舞い

- 最後の `%%EOF` の後ろが空白だけのファイル（コーパスの 2,912 個）の応答。
- 切れたファイルで返す数と内容。前の版として読んだ結果をそのまま返す。
- 既存の要求（COMMON-ERRORS-003・017・018・019、INSPECT-SIGNATURES-001〜005）。

### 対象外

- 上の 8 ツール以外への `scope.afterEof`（`inspect_form`・`inspect_annotations`・`inspect_tags`・`extract_tables` など）。pdf-reader-mcp#148 の残り（6 ツールへの `scope.crossReference`）と合わせて、後の変更にする。
- 後ろにあるオブジェクトを読むこと。
- 1 つ目の版の `%%EOF` ちょうどで切れたファイル。後ろにバイトが無いので見分けられない。
- 判定。「署名を読めていない見込みがあるので人が確かめる」という判定は pdf-verify-mcp の `evaluate_policy` が返す（verify#93）。

## 前提

- recover#8 のマージと公開（案 0.3.0）。reader の `package.json` は `^0.2.3` なので、0.3.0 は自動では入らない。
- normativepdf が 1 つだけ入ること（recover の新しい版も normativepdf 0.15.0 のまま）。

## Capabilities

- `common-errors`（ADDED: 020）
- `inspect-signatures`（ADDED: 006）

## 人が判断すること

1. **対象のツール。** 案は 018 の 7 ツールと `inspect_signatures` の 8 個。全ツールに広げる案もある。
2. **`scope.afterEof` を書く条件。** 案は `bytes` が 1 以上のとき（`N G obj` の無いバイトも返す、という決定に合わせた）。`objects` が 1 以上のときだけにする案もある。
3. **`reason` を置くこと。** 案は `scope.crossReference` と同じく、英語の 1 文を `reason` に置く。
4. **版。** 案は 0.51.0。
