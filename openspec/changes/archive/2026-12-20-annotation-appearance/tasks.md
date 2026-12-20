# Tasks

## 1. 実装

- [x] 1.1 `recover-service.ts` の `readAnnotationEntries`（旧 `readAnnotationRects`）が /Rect に加えて /AP の形と /AS を読む。作り直した相互参照表で参照先が無いときは `unreadable`
- [x] 1.2 `pdfjs-service.ts` の `analyzeAnnotations` が `appearance`・`appearanceState` を注釈に載せる。`hasAppearance` は pdfjs の値のまま
- [x] 1.3 説明文（Returns に appearance・appearanceState・hasAppearance の意味・NeedAppearances は inspect_form）
- [x] 1.4 markdown に「Appearance States」の表

## 2. テスト

- [x] 2.1 tests/e2e/44-annotation-appearance.test.ts（005〜008 の Scenario と markdown、12 件）。修正前のコードで 11 件中 10 件落ちる（「hasAppearance は変わらない」だけが通る）
- [x] 2.2 既存の注釈のテスト（05・34・38・27・28・37・26・18）が通る

## 3. 文書

- [x] 3.1 README・README.ja・CHANGELOG（[Unreleased]）
