# 記録: inspect-form

- 版: 実装の時点で pdf-reader-mcp 0.44.0（main `07c3f80`）。版は proposal の案どおり 0.45.0（リリース時に決める）
- きっかけ: #83（本人の方針は issuecomment-7887426460、2026-12-20）。仕様 PR は #128（2026-12-20 承認）
- 受入テスト: `tests/e2e/43-inspect-form.test.ts` の 18 件。実装の前はツールが無く、18 件すべて落ちる（`inspect_form` を呼べない）
- writer との突き合わせ（proposal の判断 2）: `tests/fixtures/forms/` の form-basic（writer の `scripts/uc-oracle/inputs/form-basic.pdf`）と、pdf-writer-mcp 0.42.1 の `fill_form` で値を入れた form-filled・form-refilled。`*.listFields.json` は writer の `listFields` の出力。3 件とも name・kind・value・options・readOnly・required が一致する。違いは 1 つで、何も選ばれていないラジオを writer は `""`、reader は `null`（仕様 003）で返す
- 実装の形: 木の下り方・継承・「入」の状態の名前・ラジオの書き出し値は writer の `acroform-read.ts` と同じ。違うのは、チェックボックスの値を「いずれかの Widget の『入』の状態と `/V` が同じ」で決めること（writer は 1 つ目の Widget だけを見る。Widget ごとに状態の名前が違う形のため）と、選ばれていないラジオを `null` にすること
- `/Opt` は writer と同じく、フィールド自身の辞書から読む（継がない）
- 読めなかったとき: `signature-service.ts` の `missingRecorder`（作り直した表のときだけ、参照先が無い番号を集める）を共有した
- 既存のテストの変更: `tools-list.test.ts` にツール名を 1 つ足し、`instructions.test.ts` のツールの数を 19 から 20 にした
- 条文: ISO 32000-2 §12.7 の原文は、クラウドから pdf-spec-mcp に届かず、この実装の時点でも引き直していない（tasks 4.3）。要求 ID は writer の `acroform-read.ts` と #93・pdf-verify-mcp#48 のコメント（2026-12-13 に引いたもの）から取った
- 落ちたままのテスト: `tests/e2e/31-read-url-destination` の 1 件はこの作業環境で main でも落ちる（ネットワークの都合）
- 仕様と実装のずれ: 無し
