---
approved: 2026-12-25
pr: 149
implementation: required
targets: [response-limit]
---

# Proposal

## Why

2026-12-25 の公開版（0.48.1）の試用で、上限（25,000 文字）で切った JSON の応答の案内に 2 つの問題が見つかりました。どちらも 0.47.1 でも同じ結果です。

### 1. `truncation.omittedPages` どおりに呼び直すと、要素を取りこぼす

対象は `extract_tables` と `extract_structured_text` です。この 2 つは、1 ページに複数の要素（表・構造要素）を返します。SPEC-READER-RESPONSE-LIMIT-001 と 005 は、`omittedPages` を「切った要素のページのうち、返した要素に含まれないもの」と決めています。そのため、返した要素と切った要素が同じページにあると、そのページは `omittedPages` に入りません。`hint` の「`pages: "…"` で呼び直す」に従うと、そのページの残りの要素はどの応答にも現れません。

| 検体 | 1 ページずつ読んだときの数 | `omittedPages` をたどったときの数 | 抜けたもの |
| --- | --- | --- | --- |
| 60 個の表を持つ 17 ページの文書（`extract_tables`） | 60 | 56 | 表 21・32・43・54 |
| 138 ページの文書の `pages: "1-12"`（`extract_structured_text`） | 文字のある要素 120 | 111 | 見出しと段落 9 個 |

2 行目の最初の応答は、`elements` を 134 個のうち 51 個返し、51 個目は 5 ページの段落でした。5 ページには返していない段落が残っていますが、`omittedPages` は `"6-12"` です。

`read_text`・`read_url`・`inspect_annotations` は 1 ページが 1 要素（または 1 つのキー）なので、該当しません。

### 2. `extract_structured_text` で、ページごとの `extractability` が上限の大半を使う

`extract_structured_text` の JSON には、切る対象になる配列が 2 つあります。構造要素の `elements` と、ページごとの観測の `extractability` です。

| 呼び方（138 ページ・1,502 要素の文書） | `elements` | `extractability` | `truncation` |
| --- | --- | --- | --- |
| `pages` なし・`roles` なし | 1 個（根の `Document`）／1,502 | 118／138 ページ | `omittedPages: "1-138"`、`hint` は `pages: "1-138"` で呼び直す |
| `roles: ["H2"]` | 150 個（全部） | 50／138 ページ | `path: "extractability"`、`omittedPages: "51-138"`、`scope.notReturnedPages: "51-138"`、`hint` は `pages: "51-138"` で呼び直す |

1 行目では、`extractability`（約 16,000 文字）が残り、要素は根の 1 個しか返りません。`hint` どおりに `pages: "1-138"` を渡すと、同じ応答が返ります。2 行目では、要素は全部返っているのに、`scope.notReturnedPages` と `hint` は 51 ページ以降を返していないと書きます。

## What Changes

- response-limit（REMOVED 001 → ADDED 009）: `omittedPages` を「切った要素が持つページのすべて」にする。返した要素と切った要素の両方があるページも入る。そのページを `truncation.partlyReturnedPages` にも書く（呼び直すと、返した要素がもう一度返るページ）。001 の Scenario の 1 つを反対の内容に置き換えるので、要求を 009 に置き換える（ほかの文は同じ）。
- response-limit（MODIFIED 005）: 入れ子の要素の一覧（`extract_structured_text` の `elements`）でも同じにする。
- response-limit（ADDED 006）: 案内どおりに呼び直しても同じ応答になるとき（`omittedPages` が、その呼び出しで読んだページの全体と同じとき）は、`pages` を渡し直す手を案内しない。1 ページずつ渡す手、または `pages` 以外の絞る引数（`extract_structured_text` の `roles`）を書く。読んだページが 1 ページだけのときは、`pages` では残りを取れないことを書く。
- response-limit（ADDED 007）: `extract_structured_text` で `elements` を切るときは、先に `extractability` を、返す要素が載っているページの分だけにする。
- response-limit（ADDED 008）: `extract_structured_text` で `elements` を全部返し、`extractability` だけを切ったときは、`scope.notReturnedPages` を書かず、`hint` に「要素は全部返した。切ったのはページごとの `extractability`」と書く。

変えないもの: 上限（25,000 文字）、切る配列の選び方（いちばん大きな配列から）、`read_text`・`read_url`・`inspect_annotations` の `omittedPages`（1 ページが 1 要素なので値は変わらない）、Markdown の応答。

版の案: 0.49.0（minor。`omittedPages` の値の範囲が広がり、`truncation.partlyReturnedPages` が増える）。

## 人が判断すること

本人はまだ次の点を選んでいません。おすすめの案で書きました。

1. **`omittedPages` に、一部を返したページを入れるか。** おすすめ: 入れる。呼び直した応答に、返した要素がもう一度現れるが、取りこぼしは無くなる。
   - 別案 A: `omittedPages` は今のままにし、一部を返したページを別の項目（`partlyReturnedPages`）だけに書いて、`hint` に両方を渡す手を書く。`omittedPages` だけを読む利用者（pdf-read Skill の Phase 3）は、取りこぼしたままになる。
   - 別案 B: ページの途中で切らない（1 ページの要素は、全部返すか全部返さないかにする）。重複は起きないが、1 ページ目の要素だけで上限を超えるときに、要素を 1 つも返せない。
2. **`partlyReturnedPages` を足すか。** おすすめ: 足す。複数の応答をつなぐ利用者が、重複するページを知るために使う。足さない場合も、取りこぼしは起きない。
3. **`extractability` を、返す要素のページの分だけにするか（007）。** おすすめ: する。返さなかったページの観測は、そのページを呼び直した応答に入る。
   - 別案 C: `extractability` を切る対象から外し、常に全ページ分を返す。138 ページで約 16,000 文字を使い、要素に残る分が小さいままになる。

## 影響

- pdf-read Skill の Phase 3 の 4（切り詰められたら範囲を分けて読み直す）は `omittedPages` を前提にしています。この変更の後は、手順を変えなくても取りこぼしが無くなります。重複した要素の扱いを 1 行足すかは、公開後に決めます。

1 本の PR で、仕様 → 承認 → 実装 → archive の順に進めます（AGENTS.md）。
