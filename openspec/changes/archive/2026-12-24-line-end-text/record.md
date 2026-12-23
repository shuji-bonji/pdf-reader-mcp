# Record

- 版の案: 0.47.1（patch）
- 見つけた経緯: 3,500〜3,700 ページの文書 2 件を `read_text`・`search_text` で引く試用で、返る文字数が `pdftotext` より少なかった。Issue #136（確認した版は 0.46.0）
- 人が判断した箇所: 「欠けていた文字列を返し、行末に改行を足す。同じ形の 2 箇所も確かめる。仕様と実装を 1 本の PR、パッチ版」の案で着手すること（本人、2026-12-24 02:56 JST）
- 着手前の案からの変更: `read_text`・`search_text` には改行を足さない（Y 座標で行をまとめる処理が改行を 1 つ入れるので、足すと 2 つになる）。`extract_structured_text`・`extract_tables` には、文字の後に行の変わり目の印を足す（Y 座標を使わないので、印が無いと語がつながる）
- 同じ形の 2 箇所: `buildIdToTextMap` と `buildIdToBoxMap` も応答が変わっていた。1 つの marked-content が複数の行を持つ検体で、`extract_structured_text`・`extract_tables` が最後の行だけを返し、`includeBbox` の矩形が最後の行だけを覆った
- 確認: 受入テスト 6 件（tests/e2e/45）と単体テスト 4 件は、修正前のコードで 10 件とも落ち、修正後に通った。修正後の e2e 全体とユニット全体で落ちたのは SPEC-READER-READ-URL-004 の 1 件だけ（サンドボックスで main でも落ちる）。`dist` を stdio で起動し、Issue の検体で `read_text` が 4 行、`search_text` の `Bravo`・`Charlie` が各 1 件
- 確かめていないこと: Issue の 2 件の大きな文書（利用条件があり手元に無い）。macOS での実行
- 本人の承認: d626f44（2026-12-24 JST）
