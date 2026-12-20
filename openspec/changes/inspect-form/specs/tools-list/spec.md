## MODIFIED Requirements

### Requirement: SPEC-READER-TOOLS-LIST-003 tools/list は決まったツールの集合をちょうど返す

`tools/list` の応答は、次の 20 ツールをちょうど返す（SHALL）。増やす・減らすときは、この要求を MODIFIED で書き換える。

- 基本: `read_text`・`read_url`・`read_images`・`render_page`・`search_text`・`get_metadata`・`get_page_count`・`summarize`
- 構造: `inspect_structure`・`inspect_catalog`・`inspect_fonts`・`inspect_annotations`・`inspect_signatures`・`inspect_form`・`inspect_tags`・`inspect_struct_parents`・`extract_tables`・`extract_structured_text`・`locate_objects`
- 比較: `compare_structure`

#### Scenario: tools/list の名前の集合が一覧と一致する
- **WHEN** サーバーに `tools/list` を送る
- **THEN** 返るツールの名前の集合は上の一覧と一致し、重複が無い

#### Scenario: 削除した 2 ツールは tools/list に無い
- **WHEN** サーバーに `tools/list` を送る
- **THEN** `validate_tagged` と `validate_metadata` はどちらも含まれない
