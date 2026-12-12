---
spec_id: READER
kind: common
introduced_by: inspect-struct-parents
---

## REMOVED Requirements

### Requirement: SPEC-READER-TOOLS-LIST-001 tools/list は 18 ツールを返す

**Reason**: ツールが 19 個になる。見出しと Scenario の名前に数（18）が入っていて、MODIFIED では名前を変えられない（`openspec validate` が、名前の変わった Scenario を「落とした」と数えて断る）。数を名前に入れない SPEC-READER-TOOLS-LIST-003 に置き換える。

**Migration**: 受入テスト `tests/tier1/tools-list.test.ts` の名前を SPEC-READER-TOOLS-LIST-003 に付け替える。

## ADDED Requirements

### Requirement: SPEC-READER-TOOLS-LIST-003 tools/list は決まったツールの集合をちょうど返す

`tools/list` の応答は、次の 19 ツールをちょうど返す（SHALL）。増やす・減らすときは、この要求を MODIFIED で書き換える。

- 基本: `read_text`・`read_url`・`read_images`・`render_page`・`search_text`・`get_metadata`・`get_page_count`・`summarize`
- 構造: `inspect_structure`・`inspect_catalog`・`inspect_fonts`・`inspect_annotations`・`inspect_signatures`・`inspect_tags`・`inspect_struct_parents`・`extract_tables`・`extract_structured_text`・`locate_objects`
- 比較: `compare_structure`

#### Scenario: tools/list の名前の集合が一覧と一致する
- **WHEN** サーバーに `tools/list` を送る
- **THEN** 返るツールの名前の集合は上の一覧と一致し、重複が無い

#### Scenario: 削除した 2 ツールは tools/list に無い
- **WHEN** サーバーに `tools/list` を送る
- **THEN** `validate_tagged` と `validate_metadata` はどちらも含まれない
