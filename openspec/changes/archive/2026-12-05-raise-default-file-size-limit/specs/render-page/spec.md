## MODIFIED Requirements

### Requirement: SPEC-READER-RENDER-PAGE-003 描画の部品が位置を表せない大きさのファイルは RENDERER_LIMIT_EXCEEDED で断る

`render_page` は、描画の部品がファイルの中の位置を表せない大きさ（4,294,967,296 バイト = 4 GiB 以上）のファイルを、中身を 1 バイトも読まずに `code` `RENDERER_LIMIT_EXCEEDED` で断る（SHALL）。`error` にファイルの大きさと描画できる大きさの最大を書き、`hint` に、これは PDF の形式の制限でもこのサーバーの設定でもなく、ほかのツールには当たらないことを書き、`detail` に `size_bytes` と `limit_bytes`（4,294,967,295）を書く（SHALL）。この判定は大きさの上限（SPEC-READER-COMMON-ERRORS-009）より先に行い、4 GiB 以上のファイルには上限の値にかかわらず `FILE_TOO_LARGE` を返さない（SHALL）。`FILE_TOO_LARGE` は上限を上げるよう案内するが、4 GiB 以上のファイルは上げても描けないためである。4 GiB 未満で上限を超えるファイルは、これまでどおり `FILE_TOO_LARGE` にする（SHALL）。PDF の形式はファイルの大きさを制限しない（ISO 32000-2 Annex C の C.1。相互参照表のバイトオフセットは 10 桁で、C.4）。

#### Scenario: 上限を上げても 4 GiB 以上は描画の部品の限界として断る

- **WHEN** 大きさの上限を 4 GiB より大きくして、4 GiB 以上のファイルを `render_page` に渡す
- **THEN** `code` は `RENDERER_LIMIT_EXCEEDED`、`retryable` は `false`、`detail.size_bytes` はファイルの大きさ、`detail.limit_bytes` は 4294967295 で、ファイルの中身を読んでいない

#### Scenario: 上限を上げていなくても 4 GiB 以上は描画の部品の限界として断る

- **WHEN** 大きさの上限を既定のままにして、4 GiB 以上のファイルを `render_page` に渡す
- **THEN** `code` は `RENDERER_LIMIT_EXCEEDED`、`retryable` は `false` で、上限を上げる案内（`next_actions` の `raise_size_limit`）が無い

#### Scenario: 上限を上げていなければ FILE_TOO_LARGE

- **WHEN** 大きさの上限を既定（200 MiB）のままにして、上限を超える 4 GiB 未満のファイル（256 MiB）を `render_page` に渡す
- **THEN** `code` は `FILE_TOO_LARGE`
