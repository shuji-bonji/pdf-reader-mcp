# PDF Reader MCP Server

[![npm version](https://img.shields.io/npm/v/@shuji-bonji/pdf-reader-mcp)](https://www.npmjs.com/package/@shuji-bonji/pdf-reader-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Built with Claude Code](https://img.shields.io/badge/Built%20with-Claude%20Code-blueviolet?logo=anthropic)](https://claude.ai/code)

[English](./README.md) | **日本語**

PDF 内部構造解析に特化した MCP (Model Context Protocol) サーバー。

既存の pdf-reader-mcp がテキスト抽出の薄いラッパーに留まるのに対し、本プロジェクトは **PDF の内部構造を読み解く** ことに焦点を当てています。[pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) と組み合わせることで、仕様知識に基づいた構造解析・検証が可能になります。

### PDF family

| サーバー | 役割 |
|---------|------|
| [pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) | PDF 仕様知識（ISO 32000・PDF/A・PDF/UA） |
| **pdf-reader-mcp**（本サーバー） | PDF 内部構造の読取・検査 — 「何があるか」 |
| [pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp) | 真正性検証 — 「それが本物か」: 電子署名の暗号学的検証・改ざん検知・PAdES レベル判定・PDF/A 検証・暗号化PDF復号 |

`pdf-reader-mcp` は署名の**構造**を検査します（`inspect_signatures`）。**暗号学的**な署名検証・信頼/失効評価・PDF/A 準拠検証は `pdf-verify-mcp` を使ってください。

## 機能

**20 ツール** を 3 層構成で提供します。

### Tier 1: 基本機能

| ツール           | 説明                                                  |
| ---------------- | ----------------------------------------------------- |
| `get_page_count` | ページ数の軽量取得                                    |
| `get_metadata`   | メタデータ抽出（タイトル、著者、PDF版、タグ有無等）   |
| `read_text`      | テキスト抽出（Y座標ベースの読み順保持。`splitColumns: 2 \| 3` で **タグなし** 多カラム PDF、`compactWhitespace` で 帳票 の U+3000 連続空白を畳み込み）。`/ActualText` 置換（§14.9.4。構造要素・`Span` マーク付きコンテンツの両経路）を解決。`pages` を渡すと、構造要素の置換を範囲のページの分だけ親ツリー（§14.7.5.4）から引く。親ツリーから引いたか、構造木全体を歩いたかは `scope.actualText` に書く（0.42.0 から）。ページごとに**テキスト抽出可能性**（§9.10.1）を併記するので、空の結果が「空のページ」と取り違えられない。**論理順**が要るタグ付き PDF の本文は `extract_structured_text` を推奨 |
| `search_text`    | 全文検索（前後コンテキスト付き）。`read_text` と同じテキスト（`/ActualText` 解決済み）を検索するため、ヒット＝読み手に見えている語（位置合わせできなかったページがあれば `note` で名指し） |
| `read_images`    | 埋め込み画像 XObject を **PNG / JPEG ファイル**として抽出し、MCP の image コンテンツブロックで返す（視覚モデルがそのまま読める）。`maxWidth` / `maxHeight` で面積平均による縮小。応答にはバイト予算があり、返さなかった画像は理由付きで名指しする |
| `read_url`       | リモート PDF を取得して**テキストだけ**を返す。取得したバイト列は保存しない。URL 上の PDF に他の 19 ツールを使うには、先にローカルへダウンロードしてそのパスを渡す（「read_url と read-only の境界」参照） |
| `render_page`    | ページを **PNG/JPEG** にラスタライズ（PDFium の WASM 版・optionalDependencies の `@hyzyla/pdfium`）。テキスト抽出可能性が `no_text_layer` / `not_extractable` のときの次の一手。ベクタ図形・フォーム込みでページ全体を描く |
| `summarize`      | 全体概要レポート（メタデータ + テキスト + 画像数 + 文書全体のテキスト抽出可能性） |

### Tier 2: 構造解析

| ツール                | 説明                                                     |
| --------------------- | -------------------------------------------------------- |
| `inspect_structure`   | オブジェクトツリー・カタログ辞書の解析                   |
| `inspect_catalog`     | カタログ直下の文書レベルの目録（ISO 32000-2 §7.7.2）。ブックマーク（`/Outlines`）・レイヤー（`/OCProperties`）・添付ファイル（`/EmbeddedFiles`、`/AFRelationship` 付き）・**XMP パケット**とそこに書かれた `pdfaid` / `pdfuaid` / W3C **TDMRep**（`tdm:reservation`）の宣言値・開いたときに走るもの（`/OpenAction`・`/AA`・文書レベル JavaScript）。各項目は「無い（absent）」と「読めなかった（unreadable）」を分けて返す。名前付きの行き先（§12.3.2.4）を使うしおりもページ番号に解決するので、しおりを `pages` の目次として使える。`outlineStart` で、しおりを途中の項目から返せる。宣言は書いてあるとおりに返し、検証はしない |
| `inspect_tags`        | Tagged PDF のタグツリー可視化                            |
| `inspect_struct_parents` | 構造の親ツリー（`/ParentTree`。ISO 32000-2 §14.7.5.4）の形と、`StructParents`・`StructParent` の鍵を持つページ・注釈・XObject の数、そのうち鍵が親ツリーに無い数を返します。数だけを返し、判定はしません。タグ付きの PDF を編集した後に使います。`inspect_tags` は構造木を上から歩くので、親ツリーの項目が消えても数が変わりません。どのページからも届かないオブジェクトは数えません（`scope` に書きます）。途中で切れたファイルで、辿る先のオブジェクトがファイルに無いときは、数を `null` にし、`scope.structParents` に欠けたオブジェクトの番号を書きます |
| `inspect_fonts`       | フォント一覧（埋め込み/サブセット/Type判定）             |
| `inspect_annotations` | 注釈一覧（タイプ別分類）。注釈ごとに注釈フラグ（`annotationFlags`・`annotationFlagNames`）を返す。フラグで画面に描かない注釈も返す。`rect` はファイルに書かれた注釈辞書の `/Rect` を左下・右上の順に並べたもの（0.41.0 から。それまでは pdf.js が描く矩形で、外観ストリームの無い Text 注釈は 22×22 になっていた）。`appearance` はファイルの `/AP` の形（`normal`・`rollover`・`down` が `stream`・`subdict`・`absent`・`unreadable` のどれか。R・D が `absent` のときは N が使われる。`states` は N のサブ辞書のキー、`sameAsNormal` は R・D が N と同じオブジェクトか）、`appearanceState` は `/AS` の名前を返す。`/AS` が状態に合っているかは判定しない |
| `inspect_signatures`  | 電子署名フィールドの構造解析と、フォームの木の外にある署名のウィジェット |
| `inspect_form`        | フォームのフィールドの名前・種類・値（フォームに書き込むツールに渡せる形）と、各ウィジェットのページと `/AS` |
| `extract_structured_text` | Tagged PDF のテキストを**論理コンテンツ順**（ISO 32000-2 §14.8.2.5）で、構造タイプ（`H1` / `P` / `Table` …）のラベル付きで抽出。`/ActualText` を解決し、`/Alt`・箇条書き記号は本文と分離、ページ跨ぎ要素は 1 要素のまま。`includeBbox: true` で**各要素の描画位置**（ページごとに 1 矩形・`add_annotation` がそのまま取る形）を追加 |
| `extract_tables`      | Tagged PDF の `<Table>` を Markdown テーブルとして抽出。ページを跨ぐ表は 1 つの表（`pages` 配列）として返す |
| `locate_objects`      | オブジェクト番号 → ページ + 矩形。座標は [pdf-writer-mcp](https://github.com/shuji-bonji/pdf-writer-mcp) の `add_annotation` がそのまま受け取る形（PDF 座標系・左下原点・pt・正規化済み）。[pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp) の `verify_integrity` が返す「どのオブジェクトが変わったか」を「どこにあるか」に繋ぐ。各位置は根拠（`basis`）を明示する — 注釈自身の `/Rect` は正確、コンテンツストリームは「ページ全体」までしか言えない |

### Tier 3: 比較

| ツール              | 説明                                           |
| ------------------- | ---------------------------------------------- |
| `compare_structure` | 2つのPDFの構造差分比較（プロパティ＋フォント） |

`validate_tagged` と `validate_metadata` は削除しました（0.7.0 から非推奨）。本サーバは PDF に
何があるかを報告し、規格に照らした合否は返しません。PDF/UA や PDF/A への適合は
[pdf-verify-mcp](https://github.com/shuji-bonji/pdf-verify-mcp) の `validate_conformance`
（`flavour: "pdfua-1"`・`"pdfa-*"` など）で確かめてください。2 ツールが見ていた事実は、
本サーバの `inspect_tags`（構造ツリー）と `get_metadata`（メタデータの項目）で取り出せます。

### read_url と read-only の境界（#25）

`read_url` が返すのはテキストだけ。これは設計判断であり、今回それを暗黙から明文にした。
取得したバイト列は抽出後に破棄する。保存すれば reader のツールがファイルシステムに
書き込むことになり、本サーバの全 20 ツールが read-only（`readOnlyHint: true`）という
不変条件が成り立たなくなるため。

URL 上の PDF に `search_text` / `inspect_structure` / `extract_tables` / `render_page`
などを使いたい場合は、呼び出し側の環境が持つ取得手段で**先にローカルへダウンロード**し、
そのパスを渡す。取得を呼び出し側の責務とするのは意図的で、エージェント環境には必ず
ファイルを取得する手段が別にあり、ファイルを書く reader は純粋な観測者ではなくなる。

「この URL の文書には何が書いてあるか」という 1 回きりの問いには、引き続き `read_url`
がそのまま使える。

### read_url が接続する先（0.34.0）

`read_url` は、公開のアドレスにだけ接続します。接続の前に、ホストのアドレスを IANA の IPv4 / IPv6 Special-Purpose Address Registry と照らし、ループバック（`127.0.0.0/8`・`::1`）、プライベート（`10.0.0.0/8`・`172.16.0.0/12`・`192.168.0.0/16`・`fc00::/7`）、リンクローカル（`169.254.0.0/16`。クラウドの認証情報を返す `169.254.169.254` を含む。`fe80::/10`）、共有・文書用・ベンチマーク・予約・マルチキャストのブロックなら、`INVALID_ARGUMENT`（`detail.reason: "DESTINATION_NOT_PUBLIC"`）で断ります。そのホストには何も送りません。

- ホスト名は 1 回だけ名前解決し、得たアドレスを全部確かめ、確かめたアドレスにだけ接続します（確かめた後に答えを変える DNS では通り抜けられません）
- 別の書き方の IPv4（`2130706433`・`0x7f.1`）や、IPv6 に埋め込んだ IPv4（`::ffff:127.0.0.1`・NAT64・6to4）は、その IPv4 で判定します
- 転送は 1 回ずつ（20 回まで）追い、転送先も同じように確かめます
- 応答には、ホストが解決されたアドレスを書きません

自分のネットワークのホストから PDF を読むときは、そのホストを `PDF_READER_PRIVATE_HOSTS`（カンマ区切りのホスト名・IP アドレス。大文字小文字と末尾の点は区別しません）か、設定ファイル `~/.config/pdf-agent-stack/config.json`（`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`。`PDF_AGENT_STACK_CONFIG` で別の場所を指せます）の `privateHosts` に書いてください。両方あれば環境変数が優先します。plugin として入れたときは設定ファイルを使ってください。plugin のホストは、サーバーに環境変数を渡しません。

```json
{ "privateHosts": ["intranet.example.co.jp", "192.168.1.20"] }
```

これで防げないもの:

- 公開のホストへの送信。公開のホストの URL のクエリに文字列を付けたものは、今までどおり取得します。止めるには、ホストの許可リストが要ります
- HTTP のプロキシ。`read_url` は直接接続し、`HTTP_PROXY`・`HTTPS_PROXY`（`NODE_USE_ENV_PROXY`）を使いません。プロキシを通さないと外へ出られない環境では、`read_url` は取得できません
- 認証。このサーバーは stdio だけを持ちます。`supergateway` などで HTTP に公開するときは、認証を前に置いてください

### テキストが読めない文書はページを描画できる（#23）

これまで `summarize` が `hasText: false` を返すと、その先に打つ手が無かった。
`render_page` はページを PNG / JPEG にラスタライズし、MCP の image コンテンツブロックで
返す。スキャン・図面・記入済みフォーム・手書きを、視覚モデルがそのまま読める。

フォームのフィールドとほかの注釈は、外観ストリーム（`/AP`）で描きます。外観ストリームの無い注釈は描かれません。文書の JavaScript は動かしません。

```
render_page({ filePath: "/path/to/scan.pdf", pages: "1-3", format: "jpeg" })
```

`pages` は**必須**。描画はこのサーバで最も高価な処理であり、500 ページのスキャンの
「全ページ」は既定値ではなく判断であるべきだから。応答予算（4 MB）は `read_images` と
同じで、超過分は理由付きで名指しする。

描画エンジンは **PDFium の WebAssembly 版**（`@hyzyla/pdfium`・optionalDependencies）。
WASM はどのプラットフォームでも同じバイト列なので、`npx` で入る公開版の挙動が環境に
よらない — ネイティブアドオンを使わない理由がそのまま満たせる。未インストールなら
`render_page` はインストール方法を返し、他の 19 ツールは通常どおり動く。
PDFium（BSD-3-Clause）はテキスト読み取りに使っている pdf.js とは別エンジンであり、
その旨は description に明記してある（エンジン間の描画差をファイルの性質と
取り違えないため）。

> 採用前の実測: pdf.js + `@napi-rs/canvas`（1.0.7 / 0.1.80）は画像を描くページで
> プロセスごと Segmentation fault になり（このツールの対象そのもの）、
> `standardFontDataUrl` 未設定では白紙を「成功」として返した。

### 画像は画像ファイルとして返る（#22）

`read_images` は `imgData.data`（pdfjs が**デコードしたピクセル**）をそのまま base64 に
していた。8×8 RGB なら 192 バイトで、PNG/JPEG のシグネチャはどこにも無い。どのビューアも
開けず、画像を取り出す目的そのものである視覚モデルも読めなかった。

現在は PNG（既定・可逆）または JPEG（`format: "jpeg"` と `quality`）にエンコードし、
MCP の `image` コンテンツブロックで返す。メタデータは従来どおり text ブロックに併記する。
エンコーダは両方ともこのリポジトリ内に書いてある（ネイティブアドオン無し・
プラットフォーム別バイナリ無し）。

応答は 4 MB のエンコード済み画像バイトで頭打ちにする。200dpi A4 のスキャンは
それだけで約 11.6 MB のピクセルになるため、予算を超えた画像は**理由付きで名指し**し、
黙って落とさない。

```
read_images({ filePath: "/path/to/scan.pdf", pages: "1", maxWidth: 1200, format: "jpeg" })
```

`read_images` が返すのはページが描く画像 XObject であって、ページの絵ではない。
ベクタ図形やテキストはこのツールの射程外。

### テキスト抽出可能性 — 2 値ではなく 3 値（#21）

`read_text` はこれまで「抽出できたテキスト」か「空」かの 2 値しか返さず、空が 3 つの別々の
状態を指していた。ISO 32000-2 §9.10.1 はそれらを区別しているので、本サーバも区別する。
テキストを返す全ツール（`read_text` / `read_url` / `search_text` /
`extract_structured_text` / `summarize`）が、ページごとに次を返す。

| 状態 | 条件 | 次の一手 |
| --- | --- | --- |
| `extracted` | 使われた全フォントが §9.10.2 の方式のいずれかで Unicode に変換できる | そのまま使ってよい |
| `no_text_layer` | text-showing 演算子（`Tj` `TJ` `'` `"`）が無く、画像が描かれている | ページは画素。OCR かページ画像が要る（本サーバはどちらも行わない） |
| `not_extractable` | `/ToUnicode` も標準エンコーディングも既知の CID コレクションも持たないフォントが使われている | 一部または全部が欠落している。原因フォント名と根拠条項を併記する |
| `not_observed` | 暗号化されている、またはコンテンツストリームが読めない | 何も測っていない。「無い」とは別 |

`not_extractable` は**フォント単位**で報告するので、読めるフォントと読めないフォントが
同じページに混在する場合は「部分的な欠落」としてそう言う。完全な抽出結果には化けない。

判定は pdf.js の出力ではなく**ファイル**から行う。pdf.js は読み込んだ全フォントについて
`toUnicode` を合成するため、pdf.js に「このフォントは `/ToUnicode` を持つか」と尋ねると、
辞書に `/ToUnicode` が無いフォントでも「持つ」と答える。

### 途中で切れたファイルを「空」と答えない（0.44.0、pdf-agent-stack#79）

読める相互参照表が無いファイル（途中で切れて `startxref` が無いファイルなど）は、見つかったオブジェクトから表を作り直して読みます。カタログまで辿れないときは、どのツールも `INVALID_PDF` で断り、`detail.cause` に読みが止まった位置を書きます。カタログまでは辿れたが、その先のオブジェクトが欠けているときは、読めた範囲を返し、欠けたオブジェクトに左右される数を `0` ではなく `null` にします。

| ツール | `null` になる項目 | 条件 |
| --- | --- | --- |
| `inspect_signatures` | `totalFields`・`signedCount`・`unsignedCount`・`fields` | 表を作り直して読み、`/AcroForm` の `/Fields` か `/Kids` が指すオブジェクトがファイルに無い。`scope.signatureFields` は `failed` で、`missingObjects` に番号を書く。鍵を導けないとき・カタログを読めないときも `null` にする（0.53.x までは、この 2 つの場合に `0` と `[]` を返していた） |
| `inspect_form` | `totalFields`・`fields` | `inspect_signatures` と同じ条件と、鍵を導けない・カタログを読めないとき。`scope.formFields` は `failed` |
| `inspect_tags` | `rootTag`・`maxDepth`・`totalElements`・`roleCounts` | 表を作り直して読み、`/StructTreeRoot` か、そこから `/K` で辿るオブジェクトがファイルに無い。`scope.structureTree` は `failed` で、`missingObjects` に番号を書く。`isTagged` はカタログから読めた値のまま（0.49.0、#148） |
| `extract_tables` | `tables`・`totalTables` | `inspect_tags` と同じ条件。`note` に、構造木を読み切れなかったことを書く（0.49.0） |
| `extract_structured_text` | `isTagged`・`elements` | `inspect_tags` と同じ条件。`scope.textExtraction` は `failed`（0.49.0） |
| `inspect_structure` | `pageTree.totalPages` | どちらの読み手でもページの木を辿れなかった |
| `inspect_fonts` | `fonts`・`totalFontCount`・`embeddedCount`・`subsetCount`・`pagesScanned` | ページの木を辿れなかった |
| `inspect_fonts` | `fonts`・`totalFontCount`・`embeddedCount`・`subsetCount` | 表を作り直して読み、フォントの資源から辿るオブジェクト（`/Resources`、`/Font` と各フォント、`/DescendantFonts`、`/FontDescriptor`、`/FontFile*`）がファイルに無い。`scope.fonts` は `failed` で、`missingObjects` に番号を書く（0.50.0、#148） |
| `inspect_catalog` | `names.dests`・`names.javaScript` | 表を作り直して読み、名前の木の節がファイルに無い。参照先がファイルに無い項目（`outlines`・`metadata`・`embeddedFiles` など）は `{ status: "unreadable", reason, missingObjects }` になる（0.50.0） |

上の表は、作り直した表でファイルを読むツールについてのものです。pdf.js でファイルを開く必要があるツールは、カタログまで辿れたファイルでも、pdf.js が開けなければ読みません（#155）。`read_images`・`inspect_annotations`・`extract_tables`・`compare_structure` は、そのファイルを `INVALID_PDF` で断ることがあり、`detail.cause` には pdf.js の文（`Invalid Root reference.` など）が入ります。`read_text`・`search_text`・`summarize`・`extract_structured_text` は成功の応答を返し、`scope.textExtraction` が `failed` になります。

`get_page_count` と `get_metadata` は、pdf.js を使わずにカタログを読めるファイルなら、断らずに答えます。`get_page_count` はページの木をたどり、届いた葉の数を返します。このとき `scope.pageCountSource` は `"page-tree"` です（pdf.js が開けたときは `"pdfjs"`）。ページの木を最後までたどれなかったときは、`pageCount` が `null` になります。`get_metadata` は文書情報辞書・カタログ・XMP のストリームを直接読み、`scope.documentOpen` を `{ status: "failed", code, reason }` にします。`isLinearized` と `hasSignatures` は読んでいないので `null` です。

pdf.js が開けなかったのは、カタログがオブジェクトストリームの中にあり、最後の `startxref` を使えないファイル（値が誤っている、またはファイルの終わりが切れている）でした。相互参照表が従来の形のファイルは、同じ壊れ方でも pdf.js が開けました。ほかの条件があるかは分かっていません。同じファイルに `inspect_structure` を呼ぶと、カタログまで辿れたかと、ページの木のページ数が分かります。

0.50.0 から、`inspect_structure`・`inspect_catalog`・`inspect_fonts`・`locate_objects`・`read_text`・`search_text`・`summarize` は、作り直した表で読んだことを応答に書きます。`scope.crossReference` が `{ status: "rebuilt", reason }` になり（Markdown では 1 行）、結果はファイルにあったオブジェクトだけのものです。たとえば `inspect_structure` の `objectStats` は、ファイルにあったオブジェクトの数です。書かれたとおりに読めたファイルでは、この項目はありません。`locate_objects` は、このようなファイルで見つからない番号の理由に、後の版で解放されたとは書かず、ファイルが途中で切れているかもしれないことを書きます。最後の増分更新の途中で切れ、前の版の `startxref` が残っているファイルは、前の版として読み、この印は付きません（#151）。

増分更新の途中で切れたファイルは、`scope.afterEof` で分かります（#151）。最後の `startxref` が前の版のものになるので、前の版としてエラーなく読め、相互参照表は書かれたとおりに読めています。そのため `scope.crossReference` はありません。上の 7 ツールと `inspect_signatures` は、最後の `startxref` の後ろにある `%%EOF` より後ろに空白でないバイトがあるとき、`scope.afterEof: { bytes, objects, reason }` を返します（Markdown では 1 行）。`bytes` は最初の空白でないバイトからファイルの末尾までの長さ、`objects` はそこにある `N G obj` の数です。`objects` が 1 以上なら、増分更新が途中で切れた見込みがあり、結果はその前の版を読んだものです。返す数と内容は変えません。`inspect_signatures` は読んだ版の数をそのまま返し、後ろの分にある署名フィールドを数えていないことを `note` に書きます。後ろが空白だけのファイルでは、この項目はありません。ISO 32000-2 §7.5.5 は、ファイルの最後の行が `%%EOF` だけであることを求めています。これは観測で、合否ではありません。前の版の末尾ちょうどで切れたファイルは、`%%EOF` の後ろに何も無いので、完全なファイルと見分けられません。

`compare_structure` はファイルを 2 つ読むので、同じ項目を `scope.file1.afterEof`・`scope.file2.afterEof` に、当たるファイルの分だけ書きます（Markdown では当たるファイルごとに 1 行）。`Has Signatures` などの比べた値は、読んだ版の値のままです。

ファイルを受け取るツールは、結果を返すときに、この 2 つの項目をどれも書きます（#148）。残りの 11 ツール（`get_page_count`・`get_metadata`・`read_images`・`render_page`・`inspect_annotations`・`inspect_tags`・`inspect_struct_parents`・`inspect_form`・`inspect_signatures`・`extract_tables`・`extract_structured_text`）は、同じ値の `scope.crossReference` と `scope.afterEof` を返し、`compare_structure` は `scope.file1.crossReference`・`scope.file2.crossReference` を返します。`read_images` と `render_page` は JSON を返さないので、本文の文字の部分に 1 行を書きます。`get_page_count` は JSON のときだけ書き、既定の応答は数値だけのままです。ツールが返す値は、この項目によって変わりません。書かれたとおりに読めたファイルには、どちらの項目も付きません。

参照先が無いことを「欠けた」と読むのは、表を作り直したときだけです。正しく書かれたファイルでは、定義されていないオブジェクトへの参照は null オブジェクトです（ISO 32000-2 §7.3.10）。読めたカタログから読んだ値は変えません。`isTagged: false` は、カタログに `/MarkInfo`・`/StructTreeRoot` が無いという意味です。

## フォームのフィールドを読む（`inspect_form`、#83）

`inspect_form` は、フォームの終端フィールド（ISO 32000-2 §12.7.4）を並べます。各フィールドについて、完全修飾名・種類・値・既定値・選択肢・フラグ（`readOnly`・`required`・`noExport`）・`/TU` と、各ウィジェットのページ・オブジェクト番号・外観の状態（`/AS`）を返します。値は、フォームに書き込むツールに渡せる形で返すので、`pdf-writer-mcp` の `fill_form` で書いた値は同じ形で読めます。テキストは文字列、チェックボックスは `true`・`false`、ラジオボタンは `/Opt` の書き出し値（`/Opt` が無ければ状態の名前）、選択は文字列の配列です。署名とプッシュボタンには値を置きません。

フィールドの値とウィジェットの外観の状態が合っているか（ISO 32000-2 §12.7.5.2.3）は判定せず、両方を返します。フィールドを探せなかったときは、`totalFields`・`fields` を `null` にし、理由を `scope.formFields` に書きます。XFA のデータ（`hasXfa: true`）は読みません。

## 読めるフォルダー（0.35.0 から必須）

このサーバーは、**利用者が設定したフォルダーの中のローカルの PDF だけ**を読みます。0.35.0 から、この設定は**必須**です。フォルダーは目的ごとに 2 種類あり、同じ設定を pdf-reader-mcp・pdf-verify-mcp・pdf-writer-mcp の 3 つで共有します。

- **入力の置き場所**（`PDF_INPUT_DIRS`・`inputDirs`）: 読みたい PDF を置くフォルダーです。サーバーは読むだけで、書き込みません。複数指定できます。
- **出力先**（`PDF_OUTPUT_DIR`・`outputDir`）: pdf-writer-mcp が結果を書くフォルダーです。このサーバーも読めるので、pdf-writer-mcp が作った PDF をファイル名だけで読み戻せます。

`filePath`（`compare_structure` は `filePath1`・`filePath2`）には、絶対パスと相対パスのどちらも渡せます。

- **絶対パス:** シンボリックリンクを解いた実際のパスが、上のどちらかのフォルダーの中に無ければ、ファイルを開く前に（ファイルがあるかどうかも確かめずに）`INVALID_ARGUMENT`（`detail.reason: "OUTSIDE_LOCATIONS"`）で断ります。名前の前半だけが同じ隣のフォルダー（`/work` に対する `/work-other`）は外です。
- **相対パス**（例: `contracts/2026/report.pdf`）: 入力の置き場所と出力先のそれぞれを基準に探します。1 か所で見つかればそのファイルを読みます。2 か所以上で見つかったときは `detail.reason: "AMBIGUOUS_PATH"` で断り、絶対パスの候補を `detail.candidates` に返します。どこにも無ければ `DOC_NOT_FOUND`（`detail.reason: "NOT_FOUND_IN_LOCATIONS"`）を返します。`..` を含む相対パスは断ります。

断ったときの `detail` には、引数の名前（`argument`）、渡されたパス（`path`）、入力の置き場所（`inputDirs`）、出力先（`outputDir`）が入ります。0.36.x までの snake_case の名前（`input_dirs`・`output_dir`・`config_path`）は、0.37.0 から返しません。シンボリックリンクの先のパスは応答に書きません。

設定のしかたは 2 つです。

- サーバーの `env` に `PDF_INPUT_DIRS`（絶対パスのフォルダーを `:` で区切る。Windows は `;`）と `PDF_OUTPUT_DIR`（絶対パスのフォルダーを 1 つ）を書く
- 設定ファイル `~/.config/pdf-agent-stack/config.json`（`$XDG_CONFIG_HOME/pdf-agent-stack/config.json`。`PDF_AGENT_STACK_CONFIG` で別の場所を指せます）に `inputDirs` と `outputDir` を書く。**plugin として入れたときはこちらを使ってください**（plugin のホストはサーバーに環境変数を渡しません）。このファイルは 3 つのサーバーで共有するので、1 か所に書けば 3 つに効きます。両方あれば環境変数が優先します。ファイルは呼び出しのたびに読みます

```json
{ "inputDirs": ["/Users/me/Documents/pdf-in"], "outputDir": "/Users/me/Documents/pdf-out" }
```

- **どちらのフォルダーも設定していないとき:** サーバーは起動しますが、標準エラーに目立つ告知を出し、`instructions` の先頭に `IMPORTANT — NOT CONFIGURED` を置き、ファイルのパスを取る呼び出しをすべて断ります（`detail.reason: "LOCATIONS_NOT_SET"`）。`read_url` は影響を受けません
- **pdf-writer-mcp 0.34.0 の `allowedDirs` は読みません。** そのフォルダーを `inputDirs` と `outputDir` に移してください。`allowedDirs` が残っている間は、起動時に標準エラーへ警告を出します
- 対象外: 確かめてから読むまでの間にシンボリックリンクを差し替えること（同じマシンでプロセスを動かせる相手）

理由: ツールを呼ぶのは LLM で、LLM が読んだ文書の中の指示が引数を左右しえます。0.34.1 までは、サーバーのプロセスが読める `.pdf` は何でも LLM に返り、`DOC_NOT_FOUND` かどうかでファイルの有無も分かりました。

## 引数の名前（0.39.0 から camelCase）

0.39.0 から、引数の名前はすべて pdf-writer-mcp と同じ camelCase です: `filePath`・`responseFormat`・`splitColumns`・`compactWhitespace`・`contextChars`・`maxResults`・`maxWidth`・`maxHeight`・`maxOutlineItems`・`outlineStart`・`includeXmp`・`includeBbox`・`objectNumbers`、`compare_structure` の `filePath1`・`filePath2`。1 語の引数（`pages`・`query`・`format` など）は変わりません。`tools/list` には新しい名前だけが出ます。

| 0.38.0 まで | 0.39.0 から |
|---|---|
| `file_path` / `file_path_1` / `file_path_2` | `filePath` / `filePath1` / `filePath2` |
| `response_format` | `responseFormat` |
| `split_columns` / `compact_whitespace` | `splitColumns` / `compactWhitespace` |
| `context_chars` / `max_results` | `contextChars` / `maxResults` |
| `max_width` / `max_height` | `maxWidth` / `maxHeight` |
| `max_outline_items` / `outline_start` | `maxOutlineItems` / `outlineStart` |
| `include_xmp` / `include_bbox` / `object_numbers` | `includeXmp` / `includeBbox` / `objectNumbers` |

**0.41.0 から旧名を断ります。** 0.39.0・0.40.0 は旧名も受け付けていました。

- 旧名を 1 つでも渡すと、新しい名前を同じ値で一緒に渡していても、ファイルを開かずに `INVALID_ARGUMENT`（`retryable: true`）で断ります。`detail.reason` は `"RENAMED_ARGUMENT"`、`detail.argument` は新しい名前、`detail.legacyArgument` は旧名（2 つ以上あれば最初の 1 つ）です。`error` の文には、旧名と新しい名前の組をすべて書きます。
- `next_actions[0].example` には、渡した引数のキーを新しい名前に置き換えたものが入ります。そのまま呼び直せます。
- stderr に、ツール名と旧名を 1 行で書きます。
- エラーの `detail.argument`、`next_actions[].example` のキー、`truncation.hint`、切った Markdown の応答の末尾の注記には、常に新しい名前を書きます。

## インストール

Node.js 22 以降が必要です（0.25.0 から。それより前の版は Node 20 でも動きました）。

### npx（推奨）

```bash
npx @shuji-bonji/pdf-reader-mcp@latest
```

### Claude Desktop

`claude_desktop_config.json` に追加:

```json
{
  "mcpServers": {
    "pdf-reader-mcp": {
      "command": "npx",
      "args": ["-y", "@shuji-bonji/pdf-reader-mcp@latest"],
      "env": { "PDF_INPUT_DIRS": "/absolute/folder", "PDF_OUTPUT_DIR": "/absolute/output-folder" }
    }
  }
}
```

> **`@latest` を付けてください。** `npx -y <pkg>` の `-y` は**インストール確認を省くだけで、
> 更新確認はしません**。`@latest` が無いと、npx は最初に取得した版をキャッシュから使い続け、
> 新しい版を publish しても利用者には届きません。古い版が動いている疑いがあるときは
> `rm -rf ~/.npm/_npx` を実行してクライアントを再起動してください。

### Claude Code

```bash
claude mcp add pdf-reader-mcp -e PDF_INPUT_DIRS=/absolute/folder -e PDF_OUTPUT_DIR=/absolute/output-folder -- npx -y @shuji-bonji/pdf-reader-mcp@latest
```

### 環境変数

| 環境変数 | 決めるもの | 既定 |
|---|---|---|
| `PDF_INPUT_DIRS` | ツールが読んでよい入力の置き場所（`:` 区切り。Windows は `;`）。pdf-verify-mcp・pdf-writer-mcp と共通。**0.35.0 から、これか `PDF_OUTPUT_DIR` のどちらかが必須**（[読めるフォルダー](#読めるフォルダー0350-から必須)）。設定ファイルの `inputDirs` でも書けます | なし |
| `PDF_OUTPUT_DIR` | pdf-writer-mcp が書くフォルダー。このサーバーも読めます。設定ファイルの `outputDir` でも書けます | なし（どちらも無ければ、ファイルのパスを取る呼び出しはすべて断る） |
| `PDF_READER_MAX_FILE_SIZE_MB` | ツールが全体を読むローカルの PDF ファイルの大きさの上限。単位は MiB（1 MiB = 1,048,576 バイト）。0.29.0 からは、メモリーがファイルの大きさとともに増える読み（全ページを回るツール、`inspect_structure`・`compare_structure`、壊れた相互参照表の組み直し）にだけ当てます。要る範囲だけを読むツールには当てません | `200`（0.26.1 までは `50`） |
| `PDF_READER_MAX_FILE_SIZE_CEILING_MB` | `allowLargeFile: true` で読むローカルの PDF ファイルの大きさの天井。単位は MiB（0.43.0）。`PDF_READER_MAX_FILE_SIZE_MB` を超え、この天井以下のファイルは、`allowLargeFile: true` を渡した呼び出しに限り読みます。承諾はその 1 回だけに当たり、応答にそう書きます（markdown は先頭の 1 行、JSON は最上位の `largeFile`）。`PDF_READER_MAX_FILE_SIZE_MB` より小さい値のときは、その値を天井にします。ファイル全体を読む読みの 2 GiB の限界は、今までどおり当たります | `1024` |
| `PDF_READER_MAX_DOWNLOAD_SIZE_MB` | `read_url` がダウンロードする大きさの上限。単位は MiB。上の上限とは別で、ローカルの上限を上げてもこちらは変わりません | `50` |
| `PDF_READER_CONCURRENCY` | `read_url` のダウンロードを同時にいくつ行うか | `4` |
| `PDF_READER_PRIVATE_HOSTS` | `read_url` が接続してよい、公開でないアドレスのホスト（カンマ区切り。[read_url が接続する先](#read_url-が接続する先0330)）。設定ファイルの `privateHosts` でも書けます | なし（公開でないアドレスは断る） |
| `PDF_READER_RENDER_TIMEOUT_MS` | `render_page` で 1 ページの描画に許す時間（ミリ秒） | `20000` |
| `PDF_READER_STRUCT_CACHE` | `off` にすると、最後に読んだファイルの構造木を取り置かず（既定は 2 ファイル・構造要素 500,000 個まで、1 要素あたり約 350 バイト）、呼び出しのたびに読み直します。取り置いた構造木を使うのは、ファイルの実際のパス・大きさ・更新時刻がどれも変わっていない間だけです。大きさも更新時刻も同じまま中身を書き換えたファイルには、取り置いた構造木で答えます | 取り置く |

正の数でない値（数でない・`0`・負の数・空）は無視して、既定を使います。大きさの上限には小数を書けます（`53.6`）。

```json
{
  "mcpServers": {
    "pdf-reader-mcp": {
      "command": "npx",
      "args": ["-y", "@shuji-bonji/pdf-reader-mcp@latest"],
      "env": { "PDF_INPUT_DIRS": "/absolute/folder", "PDF_READER_MAX_FILE_SIZE_MB": "400" }
    }
  }
}
```

#### 上限を上げるとかかる時間とメモリー（#56）

上限はこのサーバーが決めた値です。ISO 32000-2 は PDF ファイルの大きさを制限していません（Annex C）。既定は 0.27.0 から 200 MiB です（0.26.1 までは 50 MiB）。この値は、0.25.0 で 800 MiB の詰め物のファイルを測った結果から決めました。ファイル全体を読むツールは、ファイルの大きさの約 1.2〜2.2 倍のメモリーを使いました。200 MiB 前後の実際の文書では測っていません。全ページを回るツール（`search_text`・`summarize`）は、次の表のとおり、ファイルの大きさよりページ数と中身で時間とメモリーが決まります。0.25.0 からは、`get_page_count`・`render_page` と、`pages` を渡した `read_images`・`inspect_annotations` が、要る範囲だけを読みます。0.28.0 からは、PDF のオブジェクトの構造を読むツール（`inspect_catalog`・`inspect_tags`・`inspect_fonts`・`inspect_signatures`・`locate_objects` と、ほかのツールの構造を読む部分）も、要る範囲だけを読みます。壊れていないファイルは末尾から読み、相互参照節とツールが求めるオブジェクトの範囲だけを読みます。全ページを回るツール（`pages` を渡さない `read_text`・`search_text`・`extract_structured_text`・`read_images`・`inspect_annotations`、`pages` の有無にかかわらず `extract_tables`・`summarize`）と、全オブジェクトを数える `inspect_structure` は、これまでどおりファイル全体を読みます。0.29.0 からは、大きさの上限をこの全体を読む読みと、壊れた相互参照表の組み直し（ファイル全体を読む。ISO 32000-2 Annex C.4）にだけ当てます。0.28.0 で 1 GiB と 2.5 GiB の詰め物を測ると、要る範囲だけを読むツールはどちらの大きさでも約 150 MiB、全体を読む読みはファイルの約 1.1 倍、`inspect_structure` は約 2.1 倍のメモリーを使いました。読んでいる途中でファイルが書き換わったときは、前半と後半を別のファイルから読んだ答えを返さず、`INVALID_ARGUMENT`（`detail.reason: "FILE_CHANGED"`）で断ります。次の表は、その変更の前の 0.24.0 で、約 3,600 ページの仕様書 2 つを 2026-12-05 に測った値です。環境は Linux arm64 の VM（4 コア、メモリー 3.9 GiB）、Node 22.23.5 で、1 回の呼び出しごとにサーバーを起動し直し、それぞれ 1 回ずつ測りました。

| ツール | 44.7 MiB・3,547 ページ・タグ付き | 53.5 MiB・3,700 ページ・タグなし（上限を 54 に上げた） |
|---|---|---|
| `get_page_count` | 0.2 秒、193 MiB | 0.1 秒、217 MiB |
| `get_metadata` | 0.6 秒、418 MiB | 0.3 秒、301 MiB |
| `read_text`（5 ページ） | 1.5 秒、502 MiB | 0.4 秒、373 MiB |
| `render_page`（1 ページ） | 0.3 秒、333 MiB | 0.3 秒、377 MiB |
| `inspect_structure` | 1.3 秒、566 MiB | 0.5 秒、371 MiB |
| `search_text`（文書全体） | 12.6 秒、786 MiB | 6.1 秒、423 MiB |
| `summarize` | 10.0 秒、1,245 MiB | 8.3 秒、891 MiB |

各欄は、呼び出しにかかった時間と、サーバーのプロセスのメモリーの最大値（RSS）です。数ページだけを読むツールは、どちらの大きさでも 1.5 秒以下・600 MiB 未満でした。`search_text` と `summarize` は全ページを見るので、6〜13 秒かかります。タグ付きの文書は、小さいのにタグなしの文書より時間とメモリーを使います。時間とメモリーを決めるのは、ファイルの大きさではなく、ツールが読む範囲（全ページ・構造ツリー）です。0.23.0 までの `summarize` は、1 つ目の文書で 3.0 GiB を使い、2 つ目の文書では 3.7 GiB に達して OS に強制終了されていました（#58）。0.31.0 から、`extract_structured_text` は `pages` を渡されると、返す要素が載っているページの文字だけを読みます。タグ付きの文書で `pages: "1"` は 20.0 秒・800 MiB から 6.5 秒・533 MiB になり、結果は同じでした（Linux x64・8 GB・Node 22.23.5、各 1 回）。構造木は文書全体を歩きます（この文書で約 2.4 秒）。`inspect_catalog` はしおりを項目ごとのページとともに返します。0.31.0 から、名前付きの行き先を指すしおりも解決します。2 つの文書のしおりはどちらもこの書き方で、329 項目・333 項目のすべてが解決しました。

### 長い応答

応答は最大 25,000 文字です。Markdown の応答がそれより長いときは、その長さで切り、末尾の注記に、そのツールで取れる手（`pages` を渡す・`maxOutlineItems` を減らす・`objectNumbers` を減らす、または絞る引数が無いこと）を書きます。0.31.0 から、JSON の応答（`responseFormat: "json"`）は値の途中で切りません。いちばん長い列を要素の境目で切り、先頭の `truncation` に、どの列を（`path`）、何件中何件返したか（`returned`・`total`）、次に取れる手（`hint`）を書きます。ページごとの中身を返すツールは、読んだが返していないページを `truncation.omittedPages` と `scope.notReturnedPages` に `pages` の形で書きます。0.32.0 から、ページ番号をキーに持つオブジェクト（`inspect_annotations` の `byPage`）も列と同じくキーの境目で切ります。それでも収まらない応答は短い項目を残し、外した項目の名前を `truncation.droppedKeys` に書きます。`inspect_catalog` の `hint` は、しおりの続きを取る `outlineStart` の値を書きます。0.49.0 から、`omittedPages` には、返さなかった要素があるページをすべて書きます。一部の要素を返したページも入り（そのページは `truncation.partlyReturnedPages` にも書きます。呼び直すと、返した要素がもう一度返ります）、`omittedPages` をたどれば残りの表・要素をすべて取れます。読んだページの全体が `omittedPages` と同じときは、`hint` は同じ範囲ではなく、もっと狭い呼び方を書きます。`extract_structured_text` は `elements` を先に切り、`extractability` は返した要素のページの分だけを返します。要素が全部収まり `extractability` だけを切ったときは、`hint` にそう書き、`scope.notReturnedPages` を書きません。`truncation` が無い応答は切っていません。この規則はツールの間で揃えています（#85）。`roles` を渡さない `extract_structured_text` も返していないページを書きます（`Document` のような入れ物の要素は、子孫のページを返したことに数えません）。`inspect_annotations` と `inspect_tags` は `scope` を返します（`scope.annotations` と `scope.pagesRead`、`scope.structureTree`）。`inspect_catalog` は、`maxOutlineItems` でも応答の上限でも、しおりの項目を残したときは `outlines.truncated` を `true` にし、`outlines.nextOutlineStart` に続きの `outlineStart` を書きます。

### ソースから

```bash
git clone https://github.com/shuji-bonji/pdf-reader-mcp.git
cd pdf-reader-mcp
npm install
npm run build
```

## 使用例

### ページ数の取得

```
get_page_count({ filePath: "/path/to/document.pdf" })
→ 42

get_page_count({ filePath: "/path/to/document.pdf", responseFormat: "json" })
→ { "pageCount": 42,
    "scope": { "declaredCount": 42, "pagesReached": 42, "pageTree": { "status": "read" } } }
```

`declaredCount` はページ木が宣言している `/Count`（ISO 32000-2 §7.7.3.2）、`pagesReached` はページ木を実際にたどって届いたページの数です。2 つが違うのは書き手が `/Count` を誤ったときだけで、どちらも返し、どちらが正しいかは判定しません。

### 2 つの出どころからのメタデータ

`get_metadata` は文書レベルの 8 項目（題名・作成者・主題・キーワード・作成ツール・変換ツール・作成日・更新日）を、文書情報辞書（§14.3.3）と XMP のメタデータストリーム（§14.3.2）の**両方**から読みます。両方に値があるときは、PDF 2.0 以降は XMP の値を（§14.3.3 は PDF 2.0 でこの用途の文書情報辞書を非推奨にしている）、それより前は文書情報辞書の値を使います。ただし作成日と更新日は、版にかかわらず文書情報辞書の値を使います。§14.3.3 は `CreationDate` と `ModDate` を非推奨にしておらず、§14.5 は `PieceInfo` の `LastModified` を文書情報辞書の `ModDate` と比べると定めているからです。`metadataSources` に項目ごとの出どころを、`metadataConflicts` に 2 つの値が違う項目を返します（日付は表す時刻で比べます）。値は書かれた形のまま返します。文書情報辞書の日付は `D:20260915100000+09'00'`、XMP の日付は `2026-09-15T10:00:00+09:00` の形です。

### テキスト検索

```
search_text({
  filePath: "/path/to/spec.pdf",
  query: "digital signature",
  pages: "1-20",
  maxResults: 10
})
→ Found 5 matches (page 3, 7, 12, 15, 18)
```

### PDF概要

```
summarize({ filePath: "/path/to/document.pdf" })
→ | Pages | 42 |
  | PDF Version | 2.0 |
  | Tagged | Yes |
  | Signatures | No |
  | Images | 15 |
```

### 構造比較

```
compare_structure({
  filePath1: "/path/to/v1.pdf",
  filePath2: "/path/to/v2.pdf"
})
→ | Page Count  | 10 | 12 | ❌ |
  | PDF Version | 1.7 | 2.0 | ❌ |
  | Tagged      | true | true | ✅ |
```

### 論理コンテンツ順のテキスト抽出（Tagged PDF）

```
extract_structured_text({ filePath: "/path/to/report.pdf", pages: "1-2" })
→ # Structured Text
  - **Tagged**: Yes / **Language**: en-US / **Elements**: 7

  ## Logical Content Order

  - **Document** (pages 1–2)
    - **H1** (page 1) — Quarterly Report
    - **P** (pages 1–2) — This paragraph begins on page one and continues on page two.
    - **Table** (page 1)
      | Item | Amount |
      |---|---|
      | Sales | 100 |
    - **Figure** (page 2) — *alt:* A bar chart of sales
```

「H1 の文字列は何か」に答えるツールです（座標順でフラットな `read_text` には
答えられません）。順序は構造木の深さ優先走査（ISO 32000-2 §14.8.2.5）。
`/ActualText` はグリフを置換し（§14.9.4）、`/Alt` は本文に混ぜず（§14.9.3）、
箇条書き記号は `label` に分離、項目の中の入れ子のリストは親の項目の `text` に混ぜず
項目の後に `L`・`LI` の要素として返し（親の項目の `pages`・`boxes` も入れ子の項目を
含まず、入れ子の項目の範囲は入れ子の `L` の `boxes` が持ちます）、ページ跨ぎ要素は 1 要素のまま返します。
`roles: ["H1", "H2"]` でアウトラインだけの取得も可能。タグ無し文書は座標から
推測せず `isTagged: false` と理由を返します。

#### `includeBbox`: 要素がどこに描かれているか

```
extract_structured_text({ filePath: "/doc.pdf", roles: ["P"], includeBbox: true })
→ - **P** (page 1) — Measured paragraph
    - *bbox* p1 `(50.0, 297.5, 161.4, 308.6)` — text-extent
  - **Figure** (page 1)
    - *bbox* p1 `(50.0, 150.0, 110.0, 190.0)` — layout-attribute-bbox
```

矩形は PDF default user space（左下原点・pt・正規化済み）＝
[pdf-writer-mcp](https://github.com/shuji-bonji/pdf-writer-mcp) `add_annotation`
がそのまま取る形なので、「この段落に注釈を付ける」の途中で座標系を解釈し直す
必要がありません。`/Rotate` や原点がずれた `/CropBox` の影響も受けません。

`basis` は主張の強さを表し、2 つは**種類が違う**:

| `basis` | 中身 |
| --- | --- |
| `layout-attribute-bbox` | ファイルが**宣言**している `/BBox`（ISO 32000-2 Table 379）。`/A` と `/C` + `/ClassMap` の両経路を読む。生成者の申告をそのまま返す＝**テキストを持たない内容について言える唯一の根拠** |
| `text-extent` | 要素が持つテキストからの**実測**。ベースライン原点＋フォントの ascent/descent = 行ボックスであってグリフ輪郭ではない。画像・ベクター描画は一切寄与しない |

ページを跨ぐ要素は**ページごとに 1 矩形**（1 つに潰すと、その要素が無いページに
矩形を置くことになる）。矩形が出せない要素は 0 幅の矩形ではなく `boxNote` で
理由を述べます。

`pages` も渡したときは、範囲のページの矩形だけを、そのページの内容から測って返します（0.32.0 から）。
範囲の外にも続く要素（文書全体にわたる `Document` や `Sect`、次のページに続く段落）は、
矩形を測らなかったページを `boxesOmittedPages` に `pages` の形で書きます。S1000D Issue 4.2
（タグ付き 3,547 ページ）で `pages: "1500-1502"` と `includeBbox` を渡すと、35.4 秒・1,372 MiB が
6.2 秒・562 MiB になりました（Linux x64・8 GB・Node 22.23.5、各 1 回）。返す要素と、範囲の
ページの矩形は同じです。

**宣言はそのまま返した上で、突き合わせます。** ファイルは平気で嘘を書きます —
*Well-Tagged PDF 1.0* と *Tagged PDF Best Practice Guide* の**両方**の表紙 `Figure` が
`/BBox [-32768 -32768 32767 32767]`（矩形であるべき場所に int16 のセンチネル）を
宣言しており、PDF32000_2008 は 545 件中 131 件がページの外まで届きます。
この出力は `add_annotation` にそのまま渡される前提なので、宣言は**ページボックス
（§7.7.3.3）**と**要素自身の本文**の両方に突き合わせ、どちらかと矛盾すれば
`boxNote` で報告します（矩形自体は改変せずそのまま返します）。

**独立した正解との突き合わせ**: *Well-Tagged PDF (WTPDF) 1.0* で、`Link` 構造要素
166 件の実測矩形を、生成者が同じリンクに対して置いた `Link` **注釈**の `/Rect`
173 件と比較した結果、IoU 中央値 **0.972**・完全に外れたものは 0 件。

### Tagged PDF からテーブル抽出

```
extract_tables({ filePath: "/path/to/kaisei-tsutatsu.pdf", pages: "1" })
→ # Extracted Tables
  - **Tagged**: Yes / **Pages Scanned**: 1 / **Tables Found**: 1

  ## Table 1 — Page 1

  | 改正後 | 改正前 |
  | --- | --- |
  | …第２条第 16 項《定義》… | …第２条第 15 項《定義》… |
```

ページを跨いで続く表は **1 つの表**として返します — `pages` は配列で、
見出しも `## Table 3 — Pages 5–7` のようになります。要求した `pages` 範囲に
かかる表は丸ごと返り、セルの `/ActualText` 置換も解決します。
タグ無し PDF では空結果と note を返し、下記の column-aware 抽出への
フォールバックを推奨します。

### タグなし多カラム PDF をカラム単位で読む

```
read_text({ filePath: "/path/to/older-shinkyu.pdf", splitColumns: 2 })
→ // 通常の Y ソートだとカラムが交互連結:
//   "改正後セル1   改正前セル1\n 改正後セル2   改正前セル2..."
//
// splitColumns: 2 では左カラム → 空行 → 右カラムの順:
//   "改正後セル1\n改正後セル2\n…\n\n改正前セル1\n改正前セル2\n…"
```

**タグなし** 多カラム PDF (古い 新旧対照表など) で `splitColumns: 2 \| 3` を指定。
タグ付き PDF (`<Table>` 構造あり) では `extract_tables` の方が表構造を保持できます。

### 連続する全角空白を畳み込む（日本語帳票・様式向け）

```
read_text({ filePath: "/path/to/form.pdf", compactWhitespace: true })
→ // 元 PDF が U+3000 で視覚的インデントを表現している場合:
//   " (   )   自   年   月   日   法   有 （   年   月   日）   有   有"
//
// compactWhitespace: true で:
//   "( ) 自 年 月 日 法 有 （ 年 月 日） 有 有"
//
// 国税庁の帳票 PDF で文字数が約 40% 削減できる実例あり。
```

`compactWhitespace` は `splitColumns` と直交して併用可能です。

## 技術スタック

- **TypeScript** + MCP TypeScript SDK
- **pdfjs-dist** (Mozilla) — テキスト/画像抽出、タグツリー、注釈
- **normativepdf** + **@normativepdf/recover** — COS オブジェクトの読み口。
  相互参照表が ISO 32000-2 §7.5 のとおりでないファイルも読める範囲まで読む
- **Vitest** — Unit + E2E テスト（483 tests）
- **Biome** — lint + format
- **Zod** — 入力バリデーション

## テスト

```bash
npm test              # 全テスト実行（Unit + E2E: 483 tests）
npm run test:e2e      # E2E のみ（283 tests）
npm run test:watch    # ウォッチモード
```

## アーキテクチャ

```
pdf-reader-mcp/
├── src/
│   ├── index.ts              # MCP Server エントリーポイント
│   ├── constants.ts          # 共通定数
│   ├── types.ts              # 型定義
│   ├── tools/
│   │   ├── tier1/            # 基本ツール (7)
│   │   ├── tier2/            # 構造解析 (6)
│   │   ├── tier3/            # 検証・分析 (3)
│   │   └── index.ts          # ツール登録
│   ├── services/
│   │   ├── pdfjs-service.ts        # pdfjs-dist ラッパー（並列ページ処理）
│   │   ├── recover-service.ts      # @normativepdf/recover。文書を開く口と、
│   │   │                           #   どこまで読めたかの申告（DocumentScope）
│   │   ├── structure-service.ts    # 目録・ページ木・オブジェクトの数え上げ
│   │   ├── font-service.ts         # 各ページの /Resources に載っているフォント
│   │   ├── signature-service.ts    # AcroForm の署名フィールド（構造のみ）
│   │   ├── validation-service.ts   # 検証・比較ロジック
│   │   └── url-fetcher.ts          # URL 取得
│   ├── schemas/              # Zod バリデーションスキーマ
│   └── utils/
│       ├── pdf-helpers.ts    # PDF ユーティリティ（ページ範囲パース、ファイル I/O）
│       ├── batch-processor.ts # 大規模 PDF 向けバッチ処理
│       ├── formatter.ts      # 出力整形
│       └── error-handler.ts  # エラーハンドリング
└── tests/
    ├── tier1/                # Unit tests
    └── e2e/                  # E2E tests (16 suites, 283 tests)
```

## エラー応答 (houki-hub family contract)

**v0.6.0** より、本 MCP のエラー応答は **houki-hub family 共通契約**に従う構造化レスポンスを返します。`code` 文字列は family 全体で統一された語彙を使用するため、`houki-egov-mcp` / `houki-nta-mcp` と併用しても LLM・Skill 層は一貫したロジックで解釈できます。

- [`docs/ERROR-CODES.md`](https://github.com/shuji-bonji/houki-research-skill/blob/main/docs/ERROR-CODES.md) — エラーコード語彙の正典 (houki-research-skill)
- [`docs/ERROR-HANDLING.md`](https://github.com/shuji-bonji/houki-research-skill/blob/main/docs/ERROR-HANDLING.md) — 解釈ポリシー / next_actions テンプレ

実装は **完全に独立** しており、`houki-abbreviations` 等の family パッケージに依存しません。リファレンス実装は [`houki-egov-mcp/src/errors.ts`](https://github.com/shuji-bonji/houki-egov-mcp/blob/main/src/errors.ts)、本 MCP のローカル定義は [`src/errors.ts`](./src/errors.ts) を参照してください。

エラー時は全 tool が `isError: true` を立て、`content[0].text` に `LawServiceError` を JSON 文字列化したものを入れて返します:

```json
{
  "error": "The file does not appear to be a valid PDF.",
  "code": "INVALID_PDF",
  "retryable": false,
  "hint": "The file breaks a structural rule of ISO 32000 (for example, it does not begin with %PDF- (§7.5.2), or it does not end with startxref and %%EOF (§7.5.5)), so it cannot be read as written. This is a finding about the file, not a failure of this server.",
  "next_actions": [
    {
      "action": "inspect_structure",
      "reason": "Look at the catalog and the page tree to see where the file stops following the specification."
    }
  ],
  "detail": { "cause": "The PDF file is empty, i.e. its size is zero bytes." }
}
```

どのエラーも `error`（英語の文）・`code`・`retryable` を持ちます。`hint`・`next_actions`・`detail` は任意で、最上位にこれ以外の項目は置きません（PDF family の規約 pdf-agent-stack `docs/specs/06` §2.3。v0.19.0 から）。`retryable` は code ごとに 1 つの値で、引数・フラグ・環境を変えれば同じ文書の同じ読み取りが成功しうるかを表します。`next_actions[].action` の値は変えないので、Skill はこれで分岐できます。

### 本 MCP で使用するコード

| code | 用途 | `retryable` |
|---|---|---|
| `INVALID_ARGUMENT` | パス・URL・ページ範囲などクライアント側引数の不正（Fetch Standard が接続を断るポート、たとえば 9 を指す URL を含む）。または、読んでいる途中で入力のファイルが書き換わった（`detail.reason: "FILE_CHANGED"`。0.28.0 から） | `true` |
| `DOC_NOT_FOUND` | ファイル未存在 (ENOENT) | `false` |
| `INVALID_PDF` | ISO 32000 の構造の条文に反していて読めない（0 バイト・PDF でない・途中で切れた）。文書についての所見で、サーバーの故障ではない | `false` |
| `ENCRYPTED_PDF` | 空の利用者パスワードから暗号鍵を導けない。本サーバーはパスワードを受け取らないので、復号したファイルを渡す | `false` |
| `UNSUPPORTED_PDF_FEATURE` | サポート外の PDF 機能 | `false` |
| `FILE_TOO_LARGE` | 大きさの上限を超えた。上限は、ツールが全体を読むローカルのファイルが 200 MiB、`read_url` が 50 MiB で、`PDF_READER_MAX_FILE_SIZE_MB`（ローカルのファイル）と `PDF_READER_MAX_DOWNLOAD_SIZE_MB`（`read_url`）で変えられる。`detail` に `sizeBytes`・`limitBytes`・`envVar`、ローカルのファイルでは `detail` に `ceilingBytes` も書き、`next_actions` は、同じツールに `pages` を渡す手（`read_text`・`search_text`・`read_images`・`inspect_annotations`・`extract_structured_text` を `pages` 無しで呼んだとき）、`allow_large_file`（`allowLargeFile: true` で呼び直す手。0.43.0 から）、`raise_size_limit`（このファイルが通る値を添える）の順。`allowLargeFile: true` でも天井（`PDF_READER_MAX_FILE_SIZE_CEILING_MB`）を超えるファイルは、`detail.reason` が `"OVER_CEILING"` で `ceilingBytes`・`ceilingEnvVar` を書き、`next_actions` は `raise_size_ceiling`（`pages` を渡す手があればその後）。2 GiB を超えるファイルは、上限にかかわらず全体を読めない（実行環境の限界）。このときは `detail` に `envVar` が無く、`next_actions` に `raise_size_limit` が無く、`pages` を渡す手だけを置く | `true` |
| `SOURCE_API_ERROR` | `read_url` の HTTP エラー (4xx/5xx)、または TLS の失敗（証明書の期限切れ・名前の不一致・中間証明書の欠落・信頼されていない CA や自己署名・TLS の版や暗号スイートの不一致・この端末の日時のずれ） | `false` |
| `SOURCE_TIMEOUT` | `read_url` のタイムアウト | `true` |
| `SOURCE_UNAVAILABLE` | `read_url` で接続を拒まれた・切られた、またはホスト名を引けない | `true` |
| `RENDERER_NOT_AVAILABLE` | `render_page` の任意の部品 `@hyzyla/pdfium` が無い。入れてから再度呼べばよく、再起動は要らない | `true` |
| `RENDERER_LIMIT_EXCEEDED` | `render_page` に 4 GiB 以上のファイルを渡した。描画の部品はファイルの位置を 32 ビットで扱うので描けない。大きさの上限を上げても通らず、ほかのツールには当たらない。`detail` に `sizeBytes`・`limitBytes` | `false` |
| `INTERNAL_ERROR` | サーバー内部の故障 | `false` |

### 移行ノート (v0.5.x → v0.6.0)

旧 v0.5.x までは `content[0].text` に `Error: ...\n\nSuggestion: ...` という人間可読な文字列を入れていました。v0.6.0 では同じ場所に **JSON 文字列** が入ります。LLM 側でテキスト解釈に依存していた場合は `JSON.parse(content[0].text)` での解釈に切り替えてください。`isError: true` フラグで構造化エラーかどうかを判定できます。

## pdf-spec-mcp との連携

[pdf-spec-mcp](https://github.com/shuji-bonji/pdf-spec-mcp) は PDF 仕様（ISO 32000-2 等）の知識を提供する MCP サーバーです。両方を有効にすることで、LLM は以下のような仕様知識ベースのワークフローを実行できます:

1. `summarize` で PDF の概要を把握
2. `inspect_tags` でタグ構造を確認
3. pdf-spec-mcp の `get_requirements` で PDF/UA 要件を取得
4. pdf-verify-mcp の `validate_conformance`（`flavour: "pdfua-1"`）で適合性を検証
5. `compare_structure` で修正前後の構造差分を確認

## ライセンス

MIT
