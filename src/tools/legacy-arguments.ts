/**
 * 0.38.0 までの引数の名前（snake_case）を、新しい名前（camelCase）として受け付ける層（0.39.0。pdf-agent-stack#75）。
 *
 * - `tools/list` の `inputSchema` には新しい名前だけを出す（SPEC-READER-ARGUMENT-NAMES-001）
 * - 旧名だけを渡されたら新しい名前に移し、応答の `content` の最後に text の項目を 1 つ足し、
 *   stderr に 1 行書く（SPEC-READER-ARGUMENT-NAMES-002）
 * - 新しい名前と旧名を両方渡されたら、値が同じなら 002 と同じに扱い、違えばハンドラを呼ばずに
 *   `INVALID_ARGUMENT`（`detail.reason: CONFLICTING_ARGUMENTS`）で断る（SPEC-READER-ARGUMENT-NAMES-003）
 *
 * 各ツールの zod スキーマは `.strict()` で、SDK はハンドラより先にスキーマで引数を検査する
 * （`validateToolInput`）。旧名のキーはそこで断られるので、ハンドラを包むだけでは届かない。
 * そのため Standard Schema の `validate` を包み、検査の前に旧名を新しい名前に移す。
 * `jsonSchema` は元のスキーマのものをそのまま使うので、`tools/list` には旧名が出ない。
 *
 * 0.40.0 でこの層を外し、旧名を断る。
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

/** 旧名を受け付ける最後の版と、旧名を断る最初の版 */
const RENAMED_IN = '0.39.0';
const REJECTED_FROM = '0.40.0';

/** 1 回の呼び出しで、旧名をどう扱ったか */
interface LegacyUse {
  /** 新しい名前に移した旧名（値が同じで両方渡されたものも含む） */
  renamed: Array<{ legacy: string; current: string }>;
  /** 新しい名前と違う値で渡された旧名（最初の 1 つ） */
  conflict?: { legacy: string; current: string };
}

/** 検査を通った引数のオブジェクト → 旧名の扱い。検査とハンドラの間で受け渡す */
const legacyUses = new WeakMap<object, LegacyUse>();

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** 旧名を新しい名前に移した引数と、その扱いを返す。旧名が無ければ use は null */
function renameLegacyKeys(input: unknown): { value: unknown; use: LegacyUse | null } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { value: input, use: null };
  }
  const record = input as Record<string, unknown>;
  const legacyKeys = Object.keys(record).filter((key) => Object.hasOwn(LEGACY_ARGUMENT_NAMES, key));
  if (legacyKeys.length === 0) return { value: input, use: null };

  const value: Record<string, unknown> = { ...record };
  const use: LegacyUse = { renamed: [] };
  for (const legacy of legacyKeys) {
    const current = LEGACY_ARGUMENT_NAMES[legacy];
    const given = value[legacy];
    delete value[legacy];
    if (Object.hasOwn(value, current) && !sameValue(value[current], given)) {
      use.conflict ??= { legacy, current };
      continue;
    }
    value[current] = given;
    use.renamed.push({ legacy, current });
  }
  return { value, use };
}

interface StandardProps {
  version: 1;
  vendor: string;
  validate: (value: unknown) => unknown;
  jsonSchema?: unknown;
  types?: unknown;
}

/** Standard Schema の `validate` だけを包んだスキーマを返す */
function acceptingLegacyKeys(schema: unknown): unknown {
  if (typeof schema !== 'object' || schema === null || !('~standard' in schema)) return schema;
  const inner = (schema as { '~standard': StandardProps })['~standard'];
  const remember = (result: unknown, use: LegacyUse | null): unknown => {
    const r = result as { value?: unknown; issues?: unknown[] };
    if (use && !r.issues?.length && typeof r.value === 'object' && r.value !== null) {
      legacyUses.set(r.value, use);
    }
    return result;
  };
  const standard: StandardProps = {
    version: 1,
    vendor: inner.vendor,
    validate: (input: unknown) => {
      const { value, use } = renameLegacyKeys(input);
      const result = inner.validate(value);
      return result instanceof Promise
        ? result.then((r) => remember(r, use))
        : remember(result, use);
    },
    jsonSchema: inner.jsonSchema,
  };
  return { '~standard': standard };
}

function conflictResult(conflict: { legacy: string; current: string }) {
  const err = makeError(
    'INVALID_ARGUMENT',
    `Both "${conflict.current}" and its former name "${conflict.legacy}" were given with different values.`,
    {
      hint: `Pass only "${conflict.current}". "${conflict.legacy}" is the name used up to 0.38.0.`,
      detail: {
        reason: 'CONFLICTING_ARGUMENTS',
        argument: conflict.current,
        legacyArgument: conflict.legacy,
      },
    },
  );
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(err, null, 2) }],
    isError: true,
  };
}

/** 応答の最後に足す text の項目（英語。SPEC-READER-ARGUMENT-NAMES-002） */
export function legacyNote(renamed: LegacyUse['renamed']): string {
  const pairs = renamed.map(({ legacy, current }) => `"${legacy}" → "${current}"`).join(', ');
  return (
    `Note: argument names were renamed to camelCase in ${RENAMED_IN} (${pairs}). ` +
    `The former names are still accepted in this version, but will be rejected from ${REJECTED_FROM}. ` +
    'Use the new names.'
  );
}

function withNote(result: unknown, note: string): unknown {
  if (typeof result !== 'object' || result === null) return result;
  const r = result as { content?: unknown[] };
  if (!Array.isArray(r.content)) return result;
  return { ...r, content: [...r.content, { type: 'text' as const, text: note }] };
}

/**
 * `registerTool` を包み、旧名を受け付ける。ほかの包み（パスの解決など）より先に動くよう、
 * サーバーにいちばん近い側に置く。
 */
export function acceptingLegacyNames(server: McpServer): McpServer {
  const scoped: McpServer = Object.create(server);
  // biome-ignore lint/suspicious/noExplicitAny: ツールごとに違うハンドラの型を、そのまま通す
  scoped.registerTool = ((name: string, config: any, handler: (...args: any[]) => unknown) =>
    (server.registerTool as (...args: unknown[]) => unknown)(
      name,
      config && typeof config === 'object' && 'inputSchema' in config
        ? { ...config, inputSchema: acceptingLegacyKeys(config.inputSchema) }
        : config,
      // biome-ignore lint/suspicious/noExplicitAny: 同上
      (...args: any[]) => {
        const input = args[0];
        const use = typeof input === 'object' && input !== null ? legacyUses.get(input) : undefined;
        if (!use) return handler(...args);
        if (use.conflict) return conflictResult(use.conflict);
        const legacyNames = use.renamed.map((r) => r.legacy).join(', ');
        console.error(`[${name}] deprecated argument names: ${legacyNames}`);
        const note = legacyNote(use.renamed);
        const result = handler(...args);
        return result instanceof Promise
          ? result.then((r) => withNote(r, note))
          : withNote(result, note);
      },
    )) as McpServer['registerTool'];
  return scoped;
}
