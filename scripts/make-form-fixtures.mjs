/**
 * tests/fixtures/forms/ の検体と、pdf-writer-mcp の listFields が返した値（*.listFields.json）を作る
 * （SPEC-READER-INSPECT-FORM-003、proposal の判断 2）。reader は writer に依存しないので、
 * writer を別のフォルダーに入れて動かす。writer の読み方が変わったら作り直す。
 *
 *   mkdir /tmp/wr && cd /tmp/wr && npm init -y && npm i @shuji-bonji/pdf-writer-mcp @modelcontextprotocol/client
 *   WRITER_DIR=/tmp/wr node scripts/make-form-fixtures.mjs
 *
 * 入力の form-basic.pdf は pdf-writer-mcp の scripts/uc-oracle/inputs/form-basic.pdf（pdf-lib 製）。
 * 2026-12-20 に pdf-writer-mcp 0.42.1 で作った。
 */
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const writerDir = process.env.WRITER_DIR;
if (!writerDir) throw new Error('Set WRITER_DIR to a folder where @shuji-bonji/pdf-writer-mcp is installed');
const require = createRequire(join(writerDir, 'package.json'));
const imp = (spec) => import(pathToFileURL(require.resolve(spec)).href);
const pkg = join(writerDir, 'node_modules/@shuji-bonji/pdf-writer-mcp');
const { Client } = await imp('@modelcontextprotocol/client');
const { StdioClientTransport } = await imp('@modelcontextprotocol/client/stdio');
const { PdfDocumentEditor } = await import(pathToFileURL(require.resolve('normativepdf', { paths: [pkg] })).href);
const { listFields } = await import(pathToFileURL(join(pkg, 'dist/services/acroform-read.js')).href);

const out = resolve(import.meta.dirname, '../tests/fixtures/forms');
const work = mkdtempSync(join(tmpdir(), 'form-fixtures-'));
copyFileSync(join(out, 'form-basic.pdf'), join(work, 'form-basic.pdf'));

const client = new Client({ name: 'make-form-fixtures', version: '0' });
await client.connect(
  new StdioClientTransport({
    command: 'node',
    args: [join(pkg, 'dist/index.js')],
    stderr: 'ignore',
    env: { ...process.env, PDF_INPUT_DIRS: work, PDF_OUTPUT_DIR: work },
  }),
);
const runs = [
  ['form-basic.pdf', 'form-filled.pdf', { 'user.name': 'Taro Yamada', agree: true, plan: 'Pro', color: 'blue' }],
  ['form-filled.pdf', 'form-refilled.pdf', { 'user.name': 'Hanako Sato', agree: false, plan: 'Basic', color: 'red' }],
];
for (const [input, output, fields] of runs) {
  const r = await client.callTool({
    name: 'fill_form',
    arguments: { inputPath: join(work, input), outputFile: output, fields, overwrite: true },
  });
  if (r.isError) throw new Error(r.content[0].text);
  copyFileSync(join(work, output), join(out, output));
}
await client.close();

for (const name of ['form-basic', 'form-filled', 'form-refilled']) {
  const editor = await PdfDocumentEditor.open(new Uint8Array(readFileSync(join(out, `${name}.pdf`))));
  writeFileSync(join(out, `${name}.listFields.json`), `${JSON.stringify(await listFields(editor), null, 2)}\n`);
}
console.log(`wrote ${out}`);
