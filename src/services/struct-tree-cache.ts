/**
 * 読んだ構造木を、ファイルごとに取り置く（SPEC-READER-STRUCT-TREE-003・004、#77 の段 2）。
 *
 * reader は呼び出しのたびに文書を開き直し、構造木（ISO 32000-2 §14.7）を文書全体まで歩く。
 * S1000D Issue 4.2（構造要素 202,559 個）ではこの歩きが 1.6〜2.2 秒で、`pages` に 1 ページを
 * 渡しても減らない。同じファイルを続けて読むあいだは、歩いて作った要素の木を使い回す。
 *
 * 取り置くのは要素の木だけで、文書本体は持たない（同じ文書で木が約 68 MiB、文書本体も
 * 持つと約 222 MiB）。
 *
 * 🔴 **取り置いた木は凍らせる。** 呼び出し側が配列に `push` したり項目を書き換えたりすると、
 * 次の呼び出しの応答が、呼ぶ順と回数で変わる（pdf-spec-mcp 0.4.0 で実際に起きた形）。
 * 凍らせてあれば、書き換えはその場で `TypeError` になる。
 */

import { realpath, stat } from 'node:fs/promises';
import type { StructElement } from './struct-tree-walker.js';

/** 取り置く構造木の数の上限（最後に使ったファイルから数える）。 */
export const STRUCT_CACHE_MAX_FILES = 2;

/** 取り置く構造要素の合計の上限。1 ファイルでこれを超える文書は取り置かない。 */
export const STRUCT_CACHE_MAX_ELEMENTS = 500_000;

/** `off` にすると取り置かず、呼び出しのたびに読む。 */
export const STRUCT_CACHE_ENV = 'PDF_READER_STRUCT_CACHE';

/** ファイルが同じで、変わっていないことを見分ける 3 つの値。 */
export interface FileIdentity {
  /** リンクを解いた後の実際のパス */
  realPath: string;
  size: number;
  mtimeMs: number;
}

/** いまのファイルの 3 つの値。読めなければ `null`（そのファイルの木は取り置かない）。 */
export async function fileIdentityOf(filePath: string): Promise<FileIdentity | null> {
  try {
    const realPath = await realpath(filePath);
    const stats = await stat(realPath);
    return { realPath, size: stats.size, mtimeMs: stats.mtimeMs };
  } catch {
    return null;
  }
}

const origins = new WeakMap<object, FileIdentity>();

/** 開いた文書が、どのファイルのどの時点のものかを覚える（`openPdf` が呼ぶ）。 */
export function noteDocumentOrigin(doc: object, identity: FileIdentity | null): void {
  if (identity) origins.set(doc, identity);
}

/** `noteDocumentOrigin` で覚えた値。バイト列から開いた文書（`read_url`）には無い。 */
export function documentOrigin(doc: object): FileIdentity | undefined {
  return origins.get(doc);
}

export function structCacheEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[STRUCT_CACHE_ENV]?.trim().toLowerCase() !== 'off';
}

interface Entry {
  identity: FileIdentity;
  lockedOut: boolean;
  roots: readonly StructElement[] | null;
  elements: number;
}

/** 木を凍らせながら要素を数える。再帰しない（深さは 200 まであり得る）。 */
function freezeAndCount(roots: readonly StructElement[] | null): number {
  if (roots === null) return 0;
  let count = 0;
  const stack: StructElement[] = [...roots];
  Object.freeze(roots);
  for (let element = stack.pop(); element !== undefined; element = stack.pop()) {
    count++;
    for (const ref of element.contentRefs) Object.freeze(ref);
    Object.freeze(element.contentRefs);
    if (element.layoutBBox) Object.freeze(element.layoutBBox);
    for (const child of element.children) stack.push(child);
    Object.freeze(element.children);
    Object.freeze(element);
  }
  return count;
}

function sameFile(a: FileIdentity, b: FileIdentity): boolean {
  return a.realPath === b.realPath && a.size === b.size && a.mtimeMs === b.mtimeMs;
}

/**
 * 最後に使った順に並べた取り置き。数は小さい（既定 2）ので配列で持つ。
 * 先頭がいちばん最近に使ったもの。
 */
export class StructTreeCache {
  private entries: Entry[] = [];

  constructor(
    private readonly maxFiles: number = STRUCT_CACHE_MAX_FILES,
    private readonly maxElements: number = STRUCT_CACHE_MAX_ELEMENTS,
  ) {}

  /** 取り置きがあれば返す（`{ roots }`。`roots` が `null` は「構造木の無い文書」）。 */
  get(
    identity: FileIdentity,
    lockedOut: boolean,
  ): { roots: readonly StructElement[] | null } | undefined {
    const at = this.entries.findIndex(
      (e) => e.lockedOut === lockedOut && sameFile(e.identity, identity),
    );
    if (at === -1) return undefined;
    const [entry] = this.entries.splice(at, 1);
    if (!entry) return undefined;
    this.entries.unshift(entry);
    return { roots: entry.roots };
  }

  /**
   * 取り置く。同じパスの古い分（大きさか更新時刻が違う）は捨てる。上限を超える分は、
   * 最後に使ったのが古い方から捨てる。1 つで要素の上限を超える木は取り置かない。
   */
  set(identity: FileIdentity, lockedOut: boolean, roots: StructElement[] | null): void {
    const elements = freezeAndCount(roots);
    this.entries = this.entries.filter((e) => e.identity.realPath !== identity.realPath);
    if (elements > this.maxElements) return;
    this.entries.unshift({ identity, lockedOut, roots, elements });
    while (
      this.entries.length > this.maxFiles ||
      this.entries.reduce((sum, e) => sum + e.elements, 0) > this.maxElements
    ) {
      this.entries.pop();
    }
  }

  clear(): void {
    this.entries = [];
  }

  /** 取り置いているファイルの実際のパス（最近に使った順）と、要素の合計。 */
  stats(): { files: string[]; elements: number } {
    return {
      files: this.entries.map((e) => e.identity.realPath),
      elements: this.entries.reduce((sum, e) => sum + e.elements, 0),
    };
  }
}

/** プロセスに 1 つの取り置き。 */
export const structTreeCache = new StructTreeCache();
