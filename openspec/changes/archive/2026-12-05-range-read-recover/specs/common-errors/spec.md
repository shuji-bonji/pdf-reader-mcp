## ADDED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-010 読んでいる途中でファイルが書き換わったら FILE_CHANGED で返す

ファイルを範囲ごとに読むとき、開いたときのファイルの大きさと更新時刻を記録し、塊を読む前にもう一度確かめる（SHALL）。大きさか更新時刻が変わっていたとき、または読もうとした範囲がファイルの終わりを越えて短く読めたときは、`code` を `INVALID_ARGUMENT`、`retryable` を `true` にし、`error` に入力のパスを書き、`detail` に `reason: "FILE_CHANGED"`・`path`・`cause`（何が変わったか）を書く（SHALL）。`INTERNAL_ERROR` にしない（SHALL）。前半と後半が別のファイルから読まれた答えを返さないためである。ファイル全体を最初に読む読み方では、答えは読んだ瞬間のファイルに対するもので、この確認は要らない。

#### Scenario: 開いた後で中身が書き換わったら FILE_CHANGED

- **WHEN** ファイルを読み口で開き、1 つ目の塊を読んだ後で、長さを変えずに中身と更新時刻を書き換え、別の塊を読む
- **THEN** `code` は `INVALID_ARGUMENT`、`retryable` は `true`、`detail.reason` は `FILE_CHANGED`、`detail.path` と `error` に入力のパスがある

#### Scenario: 開いた後で短くなったら FILE_CHANGED

- **WHEN** ファイルを読み口で開いた後でファイルを短くし、終わりの近くの塊を読む
- **THEN** `code` は `INVALID_ARGUMENT`、`detail.reason` は `FILE_CHANGED`

#### Scenario: 文字の抽出の部品へ渡す口でも同じ

- **WHEN** 文字の抽出の部品へ範囲を渡す口を開いた後でファイルを書き換え、範囲を求める
- **THEN** 読み込みは `INVALID_ARGUMENT`・`FILE_CHANGED` で終わる

#### Scenario: 描画の口でも同じ

- **WHEN** 描画の口で読んでいる途中のファイルが短くなる
- **THEN** `render_page` は `INVALID_ARGUMENT`・`FILE_CHANGED` を返す

#### Scenario: 書き換わらなければ答えは変わらない

- **WHEN** 書き換えないファイルを、読み口で開いた場合とファイル全体を渡した場合で読む
- **THEN** どちらも同じ答えになる
