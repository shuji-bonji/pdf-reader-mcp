#!/usr/bin/env node
/**
 * 描画が終わらないページを持つ検体（#27）。
 *
 * 🔴 2026-12-05（#59 の段階 3）: 描画の部品を @hyzyla/pdfium 3.0.1 に上げると、
 * 下のタイリングパターンの検体は 2 ページ目を **4 ミリ秒で、何も描かずに**返すように
 * なった（インク 0。/YStep が 1e-3 でも同じ。0.01 なら描く）。PDFium がタイルの数に
 * 上限を設け、越えたら敷かないようにしたと見られる。条文（§8.7.3.1）にそういう定めは
 * 無いので、これは部品の作りである。そのため時間切れの試験には、もう 1 つの検体
 * `render-page2-exceeds-timeout.pdf` を使う。こちらは関数型シェーディング
 * （§8.7.4.5.2）の色を、命令を 30 万個並べた PostScript 計算機関数（§7.10.5）で
 * 決める。シェーディングは描く画素ごとに関数を評価するので、時間は命令の数 ×
 * 画素の数に比例する。§7.10.5.1 はプログラムの長さに上限を書いていない。
 *
 * 実測（3.0.1、Linux arm64、500 ポイント四方を 36 dpi 相当）: 1,000 命令で 0.19 秒、
 * 10,000 命令で 1.6 秒、100,000 命令で 15 秒を越える、1,000,000 命令で 60 秒を越える
 * （メモリーは 141 MB で増えない）。30 万命令なら 36 dpi でも 45 秒ほどかかる見込み。
 * 入れ子のフォーム XObject で時間をかける形は、3.0.1 では時間より先に WASM の
 * メモリー（2 GiB）を使い切って abort したので使わない。
 *
 * ---
 *
 * 以下は最初の検体（タイリングパターン）の説明。
 * veraPDF コーパスの `TWG test suite A018-pdfa2-pass-b.pdf`（3,461 バイト）と
 * `...-fail-b.pdf` は、`render_page` が返らない。20 分待っても終わらず、
 * プロセスごと落とすしかなかった。検体自身が理由を書いている。
 *
 * ```
 * /Title (expected message: Colored Pattern contains entry /YStep operator
 *         with value -1.175e-38)
 * ```
 *
 * ISO 32000-2 §8.7.3.1 の Table 74 は、タイリングパターンの `XStep` / `YStep` に
 * ついて「正でも負でもよいが、**0 であってはならない**」と書いている。
 * -1.175e-38 は 0 ではないので条文には反しない。ただし 1.175e-38 は float32 で
 * 表せる最小の大きさで、その間隔で 500 ポイントを敷き詰めると 10^38 枚を超える
 * タイルになる。ラスタライザは条文どおりに敷こうとして戻ってこない。
 *
 * ここで作るのはコーパスの写しではなく、**同じ形を最小限で組んだもの**である。
 * 1 ページ目は普通に描け、2 ページ目だけが終わらない —— 途中まで描けたものを
 * 返すかどうかを測るには、その 2 つが 1 つのファイルに要る。
 *
 * 使い方: node scripts/golden-specimens-render.mjs [--out <dir>]
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const L = (s) => Buffer.from(s, 'latin1');
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 32);

/** 間接オブジェクトを 1 から連番で書き、相互参照表を `0 N` の 1 節で書く（§7.5.4）。 */
function buildPdf(objects, header = '%PDF-1.7') {
  const chunks = [];
  let offset = 0;
  const push = (b) => {
    chunks.push(b);
    offset += b.length;
  };
  const offsets = [];
  push(L(`${header}\n%\xE2\xE3\xCF\xD3\n`));
  objects.forEach((body, i) => {
    offsets.push(offset);
    push(L(`${i + 1} 0 obj\n`));
    push(Buffer.isBuffer(body) ? body : L(body));
    push(L('\nendobj\n'));
  });
  const xrefAt = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) xref += `${String(o).padStart(10, '0')} 00000 n \n`;
  push(L(xref));
  push(L(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

const stream = (dict, data) => {
  const body = Buffer.isBuffer(data) ? data : L(data);
  return Buffer.concat([
    L(`<< ${dict}${dict ? ' ' : ''}/Length ${body.length} >>\nstream\n`),
    body,
    L('\nendstream'),
  ]);
};

/** PostScript 計算機関数の命令の数（上の説明を参照） */
const PS_OPERATIONS = 300_000;

const specimens = [
  {
    name: 'render-page2-exceeds-timeout.pdf',
    axes: ['render:page-does-not-finish', 'function-shading', 'postscript-calculator-function'],
    note:
      '3 ページの文書。1 ページ目は普通に描ける。2 ページ目は関数型シェーディング' +
      '（§8.7.4.5.2）で塗られており、色を決める PostScript 計算機関数（§7.10.5）が' +
      `命令を ${PS_OPERATIONS.toLocaleString()} 個持つ。画素ごとにそれを評価するので、` +
      '36 dpi でも数十秒かかる。3 ページ目は普通に描けるが、2 ページ目で止まるので' +
      '**始まらない** —— 「描けなかった」と「始めなかった」を分けて申告できるかを測る。' +
      '@hyzyla/pdfium 3.x の時間切れの試験はこちらを使う',
    build: () =>
      buildPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 5 0 R 9 0 R] /Count 3 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] ' +
          '/Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>',
        stream('', 'BT /F1 12 Tf 40 440 Td (Page one renders normally) Tj ET\n'),
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] ' +
          '/Resources << /Shading << /Sh1 8 0 R >> >> /Contents 6 0 R >>',
        stream('', '/Sh1 sh\n'),
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        // Domain [0 1 0 1] をページ全体（500 ポイント四方）へ写す（Table 78 の Matrix）
        '<< /ShadingType 1 /ColorSpace /DeviceGray /Domain [0 1 0 1] ' +
          '/Matrix [500 0 0 500 0 0] /Function 10 0 R >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] ' +
          '/Resources << /Font << /F1 7 0 R >> >> /Contents 11 0 R >>',
        // 2 入力 1 出力。x を捨て、y に 1 を 30 万回掛ける（値は y のまま）
        stream(
          '/FunctionType 4 /Domain [0 1 0 1] /Range [0 1] /Filter /FlateDecode',
          deflateSync(L(`{ pop ${'1 mul '.repeat(PS_OPERATIONS)}}`), { level: 9 }),
        ),
        stream('', 'BT /F1 12 Tf 40 440 Td (Page three would render too) Tj ET\n'),
      ]),
  },
  {
    name: 'render-page2-never-finishes.pdf',
    axes: ['render:page-does-not-finish', 'tiling-pattern', 'ystep-smallest-float'],
    note:
      '3 ページの文書。1 ページ目は普通に描ける。2 ページ目はタイリングパターン' +
      '（§8.7.3.1）で塗られており、その /YStep が -1.175e-38 —— float32 で表せる' +
      '最小の大きさ。条文の「0 であってはならない」には反しないが、敷き詰めが終わらない。' +
      '3 ページ目は普通に描けるが、2 ページ目で止まるので**始まらない** —— ' +
      '「描けなかった」と「始めなかった」を分けて申告できるかを測る。' +
      '🔴 @hyzyla/pdfium 3.0.1 では 2 ページ目を何も描かずに 4 ミリ秒で返す' +
      '（2026-12-05 実測）。時間切れの試験には使えない',
    build: () =>
      buildPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 5 0 R 9 0 R] /Count 3 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] ' +
          '/Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>',
        stream('', 'BT /F1 12 Tf 40 440 Td (Page one renders normally) Tj ET\n'),
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] ' +
          '/Resources << /Pattern << /P1 8 0 R >> >> /Contents 6 0 R >>',
        stream('', '/Pattern cs /P1 scn 0 0 500 500 re f\n'),
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        stream(
          '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 ' +
            '/BBox [0 0 10 10] /XStep 10 /YStep -1.175e-38 /Resources << >>',
          '0 0 0 rg 0 0 5 5 re f\n',
        ),
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] ' +
          '/Resources << /Font << /F1 7 0 R >> >> /Contents 10 0 R >>',
        stream('', 'BT /F1 12 Tf 40 440 Td (Page three would render too) Tj ET\n'),
      ]),
  },
];

const outDir = (() => {
  const i = process.argv.indexOf('--out');
  return resolve(i > 0 ? process.argv[i + 1] : join(ROOT, '.golden/specimens'));
})();
mkdirSync(outDir, { recursive: true });

const manifestPath = join(outDir, 'manifest.json');
const manifest = existsSync(manifestPath)
  ? JSON.parse(readFileSync(manifestPath, 'utf8'))
  : { specimens: [] };
const bySpecimen = new Map((manifest.specimens ?? []).map((s) => [s.name, s]));

console.log(`検体を書く -> ${outDir}`);
for (const s of specimens) {
  const a = s.build();
  const b = s.build();
  if (!a.equals(b)) {
    console.error(`🔴 ${s.name}: 2 回作ったら別のバイト列になった。基準に使えない`);
    process.exit(2);
  }
  const p = join(outDir, s.name);
  const before = existsSync(p) ? sha(readFileSync(p)) : null;
  writeFileSync(p, a);
  const now = sha(a);
  console.log(
    `  ${s.name.padEnd(38)} ${String(a.length).padStart(6)} バイト  ${now}` +
      (before && before !== now ? '  🔴 前と違うバイト列' : before ? '  （前と同じ）' : '  （新規）'),
  );
  bySpecimen.set(s.name, {
    name: s.name,
    axes: s.axes,
    note: s.note,
    sha256: now,
    generatedBy: 'scripts/golden-specimens-render.mjs',
  });
}

manifest.specimens = [...bySpecimen.values()].sort((x, y) => x.name.localeCompare(y.name));
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`  manifest.json に ${manifest.specimens.length} 件`);
