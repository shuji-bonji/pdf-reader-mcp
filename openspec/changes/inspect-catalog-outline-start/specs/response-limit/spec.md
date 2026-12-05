## MODIFIED Requirements

### Requirement: SPEC-READER-RESPONSE-LIMIT-002 切ったときの案内は、そのツールで取れる手にする

切ったときの案内（JSON の `truncation.hint` と、Markdown の応答の末尾の注記）は、そのツールの引数で取れる手にする（SHALL）。`pages` を持つツールは `pages` を渡す手（JSON では返していないページの範囲を書く）、`inspect_catalog` は続きを取る `outline_start`（JSON では次に渡す値）と、`max_outline_items` を減らす手・もう一方の形式、`locate_objects` は `object_numbers` を減らす手を書く（SHALL）。出力を絞る引数を持たないツール（`inspect_structure`・`inspect_fonts`・`inspect_signatures`・`inspect_tags`・`compare_structure`）は、残りを取る手が無いことを書き、`pages` を案内しない（SHALL）。Markdown の応答は上限の位置で切り、注記に上限の文字数と案内を書く（SHALL）。

#### Scenario: 出力を絞る引数を持たないツールは、取る手が無いことを案内に書く

- **WHEN** `inspect_fonts` の JSON の応答を切る
- **THEN** `truncation.hint` は絞る引数が無いことを書き、`pages` を含まない

#### Scenario: pages を持たないツールは pages を案内せず、そのツールで取れる手を書く

- **WHEN** しおり 400 項目の PDF を `max_outline_items: 500` で `inspect_catalog` に渡す（JSON と Markdown のそれぞれ）
- **THEN** JSON の `truncation.hint` は `outline_start` に「`outlines.start` + 返した数」を渡す手と `max_outline_items` に返した数を渡す手を書いて `pages:` を含まず、Markdown の注記は `outline_start` と `max_outline_items` を書いて `Use page range parameters` を含まない

#### Scenario: inspect_catalog の JSON の案内どおりに outline_start を渡すと、返していなかった次の項目から返る

- **WHEN** しおり 400 項目の PDF を `max_outline_items: 500`・`response_format: "json"` で渡し、`truncation.hint` が書く `outline_start` の値を渡して呼び直す
- **THEN** 呼び直した応答の `outlines.items[0]` は、最初の応答が返した最後の項目の次の項目

#### Scenario: Markdown は上限で切り、そのツールで取れる手を注記に書く

- **WHEN** 上限を超える Markdown を切る
- **THEN** 応答の先頭は元の文の上限までと同じで、末尾の注記はツールごとの案内を書き、`Use page range parameters` を含まない

#### Scenario: pages を持つツールの Markdown の注記は pages を案内する

- **WHEN** 30 ページ・本文が合わせて約 54,000 字の PDF を `pages` 無しで `read_text` に渡す（Markdown）
- **THEN** 応答の末尾の注記は、`read_text` に狭い `pages` を渡す手を書く
