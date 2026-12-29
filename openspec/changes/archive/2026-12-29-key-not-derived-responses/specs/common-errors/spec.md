## MODIFIED Requirements

### Requirement: SPEC-READER-COMMON-ERRORS-006 鍵を導けない暗号化文書には reader で取れる手だけを案内する

ファイル暗号鍵を導けない文書（ISO 32000-2 §7.6.4.3。空の利用者パスワードで鍵が導けない）について、エラーの `hint` と `locate_objects` の各オブジェクトの `reason` は、reader がパスワードを受け取らないためこの文書を読めないことと、利用者が取れる手（パスワードを持つツールで復号したファイルを渡す）を書く（SHALL）。reader にパスワードを渡せるかのような案内（"Supply the user password" など）を書かない（SHALL）。暗号化を扱えないかのような言い方もしない（空の利用者パスワードの文書は復号して読んでいる）（SHALL）。鍵の導出の条項は §7.6.4.3 と書き、暗号の改訂で分かれる下位の節（§7.6.4.3.2・§7.6.4.3.3）を名指ししない（SHALL）。

#### Scenario: 暗号化文書のエラーは reader が受け取らないことを書く

- **WHEN** 利用者パスワード付きの文書を `read_text` に渡す
- **THEN** `code` は `ENCRYPTED_PDF`、`hint` は `7.6.4.3` を含み、`7.6.4.3.2` を含まず、reader がパスワードを受け取らないことと、復号したファイルを渡す手を書いていて、"Supply the user password" を含まない

#### Scenario: locate_objects の reason もパスワードを求めない

- **WHEN** 利用者パスワード付きの文書の、相互参照表に載っているオブジェクトを `locate_objects` で探す
- **THEN** そのオブジェクトの `reason` は "Supply the user password" を含まず、reader がパスワードを受け取らないことを書いている
