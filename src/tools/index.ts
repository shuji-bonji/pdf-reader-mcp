/**
 * Tool registration entry point.
 * Registers all available tools with the MCP server.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { resolveReadPath } from '../services/locations.js';
import { handleStructuredError } from '../utils/error-handler.js';
import { callStore, type LargeFileConsent, withSharedReads } from '../utils/pdf-helpers.js';
import { rejectingLegacyNames } from './legacy-arguments.js';
import { registerGetMetadata } from './tier1/get-metadata.js';
// Tier 1: Basic tools
import { registerGetPageCount } from './tier1/get-page-count.js';
import { registerReadImages } from './tier1/read-images.js';
import { registerReadText } from './tier1/read-text.js';
import { registerReadUrl } from './tier1/read-url.js';
import { registerRenderPage } from './tier1/render-page.js';
import { registerSearchText } from './tier1/search-text.js';
import { registerSummarize } from './tier1/summarize.js';
// Tier 2: Structure analysis
import { registerExtractStructuredText } from './tier2/extract-structured-text.js';
import { registerExtractTables } from './tier2/extract-tables.js';
import { registerInspectAnnotations } from './tier2/inspect-annotations.js';
import { registerInspectCatalog } from './tier2/inspect-catalog.js';
import { registerInspectFonts } from './tier2/inspect-fonts.js';
import { registerInspectForm } from './tier2/inspect-form.js';
import { registerInspectSignatures } from './tier2/inspect-signatures.js';
import { registerInspectStructParents } from './tier2/inspect-struct-parents.js';
import { registerInspectStructure } from './tier2/inspect-structure.js';
import { registerInspectTags } from './tier2/inspect-tags.js';
import { registerLocateObjects } from './tier2/locate-objects.js';
// Tier 3: Validation & analysis
import { registerCompareStructure } from './tier3/compare-structure.js';

/**
 * `registerTool` に渡るハンドラを、1 回の呼び出しごとに `withSharedReads` で包む（#61）。
 * 同じ呼び出しの中で同じファイルを何度も読む読み口が、1 回だけ読むようになる。
 * ツールの定義（名前・説明・スキーマ）には触れない。
 */
function sharingReads(server: McpServer): McpServer {
  const scoped: McpServer = Object.create(server);
  // biome-ignore lint/suspicious/noExplicitAny: ツールごとに違うハンドラの型を、そのまま通す
  scoped.registerTool = ((name: string, config: unknown, handler: (...args: any[]) => unknown) =>
    (server.registerTool as (...args: unknown[]) => unknown)(
      name,
      config,
      // biome-ignore lint/suspicious/noExplicitAny: 同上
      (...args: any[]) =>
        withSharedReads(
          async () => withLargeFileNote(await handler(...args), callStore()?.largeFile),
          {
            name,
            args: typeof args[0] === 'object' && args[0] !== null ? args[0] : {},
          },
        ),
    )) as McpServer['registerTool'];
  return scoped;
}

/** 大きさをバイト数（3 桁ごとのコンマ）で書く */
function bytes(n: number): string {
  return `${n.toLocaleString('en-US')} bytes`;
}

/**
 * 基準を超えるファイルを `allowLargeFile: true` で読んだ呼び出しの応答に、そのことを書く
 * （SPEC-READER-COMMON-ERRORS-014）。JSON の本文は最上位に `largeFile` を置き、markdown の
 * 本文は先頭に 1 行を足す。エラーの応答と、基準以下で読んだ応答には何も足さない。
 */
export function withLargeFileNote(
  result: unknown,
  largeFile: LargeFileConsent | undefined,
): unknown {
  if (!largeFile || typeof result !== 'object' || result === null) return result;
  const r = result as { isError?: boolean; content?: Array<{ type: string; text?: string }> };
  if (r.isError === true || !Array.isArray(r.content)) return result;
  const line =
    `allowLargeFile: this file is ${bytes(largeFile.sizeBytes)}, over the size limit of ` +
    `${bytes(largeFile.limitBytes)}, and was read in this call only with the caller's consent ` +
    `(ceiling ${bytes(largeFile.ceilingBytes)}).`;
  const content = [...r.content];
  const first = content[0];
  if (first?.type === 'text' && typeof first.text === 'string') {
    const parsed = parseObject(first.text);
    content[0] = parsed
      ? { ...first, text: JSON.stringify({ largeFile, ...parsed }, null, 2) }
      : { ...first, text: `${line}\n\n${first.text}` };
  } else {
    content.unshift({ type: 'text', text: line });
  }
  return { ...r, content };
}

/** JSON の本文なら、その最上位のオブジェクト。markdown の本文なら `undefined`。 */
function parseObject(text: string): Record<string, unknown> | undefined {
  if (!text.startsWith('{')) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** ファイルのパスを取る引数（0.35.0） */
const PATH_ARGUMENTS = ['filePath', 'filePath1', 'filePath2'] as const;

/**
 * ハンドラを呼ぶ前に、パスの引数を読める場所（入力の置き場所と出力先）に照らして解決する（0.35.0）。
 * 相対パスはそれぞれの場所を基準に探し、見つかった絶対パスに置き換える。外のパス・2 か所で
 * 見つかる名前・見つからない名前は、ハンドラを呼ばずに構造化エラーで返す。
 */
function resolvingPaths(server: McpServer): McpServer {
  const scoped: McpServer = Object.create(server);
  // biome-ignore lint/suspicious/noExplicitAny: ツールごとに違うハンドラの型を、そのまま通す
  scoped.registerTool = ((name: string, config: unknown, handler: (...args: any[]) => unknown) =>
    (server.registerTool as (...args: unknown[]) => unknown)(
      name,
      config,
      // biome-ignore lint/suspicious/noExplicitAny: 同上
      (...args: any[]) => {
        const input = args[0];
        if (typeof input === 'object' && input !== null) {
          const record = input as Record<string, unknown>;
          try {
            for (const key of PATH_ARGUMENTS) {
              const value = record[key];
              if (typeof value === 'string' && value !== '') {
                record[key] = resolveReadPath(key, value);
              }
            }
          } catch (error) {
            const err = handleStructuredError(error);
            return {
              content: [{ type: 'text' as const, text: JSON.stringify(err, null, 2) }],
              isError: true,
            };
          }
        }
        return handler(...args);
      },
    )) as McpServer['registerTool'];
  return scoped;
}

/**
 * Register all tools with the MCP server.
 */
export function registerAllTools(target: McpServer): void {
  // 旧名を断る層（0.41.0）がいちばん先に動き、次にパスの解決、最後に読み取りの共有が動く
  const server = sharingReads(resolvingPaths(rejectingLegacyNames(target)));
  // Tier 1: Basic PDF operations
  registerGetPageCount(server);
  registerGetMetadata(server);
  registerReadText(server);
  registerSearchText(server);
  registerReadImages(server);
  registerReadUrl(server);
  registerRenderPage(server);
  registerSummarize(server);

  // Tier 2: Structure analysis
  registerInspectStructure(server);
  registerInspectCatalog(server);
  registerInspectTags(server);
  registerInspectStructParents(server);
  registerInspectFonts(server);
  registerInspectAnnotations(server);
  registerInspectSignatures(server);
  registerInspectForm(server);
  registerExtractTables(server);
  registerExtractStructuredText(server);
  registerLocateObjects(server);

  // Tier 3: Validation & analysis
  registerCompareStructure(server);
}
