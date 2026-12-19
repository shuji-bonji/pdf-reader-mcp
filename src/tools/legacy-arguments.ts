/**
 * 0.38.0 までの引数の名前（snake_case）を断る層（0.41.0。pdf-agent-stack#75 の第 2 段）。
 *
 * 0.39.0・0.40.0 では旧名を新しい名前として受け付けていた。0.41.0 からは、旧名が 1 つでも
 * あれば、新しい名前を同じ値で一緒に渡されていても、ハンドラを呼ばずに `INVALID_ARGUMENT`
 * （`detail.reason: RENAMED_ARGUMENT`）で断る（SPEC-READER-ARGUMENT-NAMES-005）。
 *
 * 各ツールの zod スキーマは `.strict()` で、SDK はハンドラより先にスキーマで引数を検査する
 * （`validateToolInput`）。そのままでは旧名は「知らないキー」として SDK の検査で断られ、
 * どの名前に変わったかを返せない。そのため Standard Schema の `validate` を包み、旧名が
 * あれば検査を通さずに覚えておき、ハンドラの前で断る。存在しないファイルでも、ファイルの
 * 検査より先に断る。`jsonSchema` は元のスキーマのものをそのまま使うので、`tools/list` には
 * 旧名が出ない。
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { makeError } from '../errors.js';

/** 0.38.0 までの名前 → 新しい名前（SPEC-READER-ARGUMENT-NAMES-001 の表） */
export const LEGACY_ARGUMENT_NAMES: Readonly<Record<string, string>> = {
  file_path: 'filePath',
  file_path_1: 'filePath1',
  file_path_2: 'filePath2',
  response_format: 'responseFormat',
  split_columns: 'splitColumns',
  compact_whitespace: 'compactWhitespace',
  context_chars: 'contextChars',
  max_results: 'maxResults',
  max_width: 'maxWidth',
  max_height: 'maxHeight',
  max_outline_items: 'maxOutlineItems',
  outline_start: 'outlineStart',
  include_xmp: 'includeXmp',
  include_bbox: 'includeBbox',
  object_numbers: 'objectNumbers',
};

/** 旧名を断るようにした版 */
const REJECTED_FROM = '0.41.0';

/** 1 回の呼び出しで渡された旧名 */
interface LegacyUse {
  /** 渡された旧名と新しい名前の組（渡された順） */
  renamed: Array<{ legacy: string; current: string }>;
  /** 渡された引数のキーを新しい名前に置き換えたもの（新しい名前も渡されていればその値を使う） */
  example: Record<string, unknown>;
}

/** 検査を通した引数のオブジェクト → 旧名の扱い。検査とハンドラの間で受け渡す */
const legacyUses = new WeakMap<object, LegacyUse>();

/** 旧名があれば、その組と、新しい名前に置き換えた引数を返す。無ければ null */
export function findLegacyKeys(input: unknown): LegacyUse | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const legacyKeys = Object.keys(record).filter((key) => Object.hasOwn(LEGACY_ARGUMENT_NAMES, key));
  if (legacyKeys.length === 0) return null;

  const example: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    const current = Object.hasOwn(LEGACY_ARGUMENT_NAMES, key) ? LEGACY_ARGUMENT_NAMES[key] : key;
    if (current !== key && Object.hasOwn(record, current)) continue;
    example[current] = value;
  }
  const renamed = legacyKeys.map((legacy) => ({ legacy, current: LEGACY_ARGUMENT_NAMES[legacy] }));
  return { renamed, example };
}

interface StandardProps {
  version: 1;
  vendor: string;
  validate: (value: unknown) => unknown;
  jsonSchema?: unknown;
  types?: unknown;
}

/** Standard Schema の `validate` だけを包んだスキーマを返す */
function rejectingLegacyKeys(schema: unknown): unknown {
  if (typeof schema !== 'object' || schema === null || !('~standard' in schema)) return schema;
  const inner = (schema as { '~standard': StandardProps })['~standard'];
  const standard: StandardProps = {
    version: 1,
    vendor: inner.vendor,
    validate: (input: unknown) => {
      const use = findLegacyKeys(input);
      if (!use) return inner.validate(input);
      // 検査は通さない。ハンドラの前で RENAMED_ARGUMENT として断るため、印だけ付けて渡す
      const value = {};
      legacyUses.set(value, use);
      return { value };
    },
    jsonSchema: inner.jsonSchema,
  };
  return { '~standard': standard };
}

/** 旧名を断る応答（SPEC-READER-ARGUMENT-NAMES-005） */
export function renamedResult(toolName: string, use: LegacyUse) {
  const first = use.renamed[0];
  const pairs = use.renamed.map(({ legacy, current }) => `"${legacy}" → "${current}"`).join(', ');
  const err = makeError(
    'INVALID_ARGUMENT',
    `Argument names were renamed to camelCase in 0.39.0, and the former names are rejected from ${REJECTED_FROM}: ${pairs}.`,
    {
      hint: 'Call the tool again with the new names. next_actions[0].example has the same arguments with the new names.',
      next_actions: [
        {
          action: toolName,
          reason: 'Call the same tool again with the new argument names.',
          example: use.example,
        },
      ],
      detail: {
        reason: 'RENAMED_ARGUMENT',
        argument: first.current,
        legacyArgument: first.legacy,
      },
    },
  );
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(err, null, 2) }],
    isError: true,
  };
}

/**
 * `registerTool` を包み、旧名を断る。ほかの包み（パスの解決など）より先に動くよう、
 * サーバーにいちばん近い側に置く。
 */
export function rejectingLegacyNames(server: McpServer): McpServer {
  const scoped: McpServer = Object.create(server);
  // biome-ignore lint/suspicious/noExplicitAny: ツールごとに違うハンドラの型を、そのまま通す
  scoped.registerTool = ((name: string, config: any, handler: (...args: any[]) => unknown) =>
    (server.registerTool as (...args: unknown[]) => unknown)(
      name,
      config && typeof config === 'object' && 'inputSchema' in config
        ? { ...config, inputSchema: rejectingLegacyKeys(config.inputSchema) }
        : config,
      // biome-ignore lint/suspicious/noExplicitAny: 同上
      (...args: any[]) => {
        const input = args[0];
        const use = typeof input === 'object' && input !== null ? legacyUses.get(input) : undefined;
        if (!use) return handler(...args);
        const legacyNames = use.renamed.map((r) => r.legacy).join(', ');
        console.error(`[${name}] rejected former argument names: ${legacyNames}`);
        return renamedResult(name, use);
      },
    )) as McpServer['registerTool'];
  return scoped;
}
