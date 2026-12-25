/**
 * 応答の長さの上限を、JSON を壊さずに守る（openspec/specs/response-limit・#69）
 */
import { describe, expect, it } from 'vitest';
import {
  type Cuttable,
  findCuttables,
  formatJsonWithinLimit,
  type Json,
  noNarrowingHint,
  pagesHint,
  serialize,
  serializedLength,
  toPageRange,
  truncateMarkdown,
} from '../../src/utils/response-limit.js';

const LIMIT = 2_000;

describe('toPageRange', () => {
  it('pages の引数の形にする', () => {
    expect(toPageRange([5, 1, 2, 3, 9, 9])).toBe('1-3,5,9');
    expect(toPageRange([])).toBe('');
  });
});

describe('formatJsonWithinLimit', () => {
  it('SPEC-READER-RESPONSE-LIMIT-009: 上限に収まる応答は切らず truncation を書かない', () => {
    const value = { scope: { a: 1 }, pages: [{ page: 1, text: 'hello' }] };
    const out = formatJsonWithinLimit(value, { hint: pagesHint('read_text'), limit: LIMIT });
    expect(out).toBe(JSON.stringify(value, null, 2));
    expect(JSON.parse(out).truncation).toBeUndefined();
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 値だけの配列を 1 行に書けば収まる応答は切らない', () => {
    const value = {
      elements: [{ role: 'Document', pages: Array.from({ length: 300 }, (_, i) => i + 1) }],
    };
    expect(JSON.stringify(value, null, 2).length).toBeGreaterThan(LIMIT);
    const out = formatJsonWithinLimit(value, {
      hint: pagesHint('extract_structured_text'),
      limit: LIMIT,
    });
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    expect(JSON.parse(out)).toEqual(value);
    expect(out).toContain('"pages": [1, 2, 3,');
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 上限を超える JSON は要素の境目で切り、JSON として読める', () => {
    const pages = Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: 'x'.repeat(100) }));
    const out = formatJsonWithinLimit(
      { scope: { textExtraction: { status: 'read' } }, pages },
      { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
    );
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(Object.keys(body)[0]).toBe('truncation');
    expect(body.truncation.truncated).toBe(true);
    expect(body.truncation.path).toBe('pages');
    expect(body.truncation.total).toBe(40);
    expect(body.truncation.returned).toBe(body.pages.length);
    expect(body.pages.length).toBeGreaterThan(0);
    expect(body.pages.length).toBeLessThan(40);
    // 返した要素は丸ごと（中身を削っていない）
    for (const p of body.pages) expect(p.text).toHaveLength(100);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 読んだが返していないページを omittedPages と射程に書き、案内に同じ範囲を書く', () => {
    const pages = Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: 'x'.repeat(100) }));
    const body = JSON.parse(
      formatJsonWithinLimit(
        { scope: { textExtraction: { status: 'read' } }, pages },
        { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
      ),
    );
    const n = body.pages.length;
    expect(body.truncation.omittedPages).toBe(`${n + 1}-40`);
    expect(body.scope.notReturnedPages).toBe(`${n + 1}-40`);
    expect(body.scope.textExtraction).toEqual({ status: 'read' });
    expect(body.truncation.hint).toContain(`pages: "${n + 1}-40"`);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 返した要素と返さなかった要素の両方があるページは omittedPages と partlyReturnedPages に入る', () => {
    const elements = [
      { role: 'P', text: 'a'.repeat(600), pages: [1] },
      { role: 'P', text: 'b'.repeat(600), pages: [2] },
      { role: 'P', text: 'c'.repeat(600), pages: [2] },
      { role: 'P', text: 'd'.repeat(600), pages: [3] },
    ];
    const body = JSON.parse(
      formatJsonWithinLimit(
        { scope: {}, elements },
        { hint: pagesHint('extract_structured_text'), pageKeyed: true, limit: LIMIT },
      ),
    );
    // 2 ページの途中で切れる。0.48.x までは omittedPages が "3" で、2 ページの残りを取りこぼした
    expect(body.elements).toHaveLength(2);
    expect(body.truncation.omittedPages).toBe('2-3');
    expect(body.truncation.partlyReturnedPages).toBe('2');
    expect(body.scope.notReturnedPages).toBe('2-3');
    expect(body.truncation.hint).toContain('pages: "2-3"');
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: ページの境目で切ったときは partlyReturnedPages を書かない', () => {
    const pages = Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: 'x'.repeat(100) }));
    const body = JSON.parse(
      formatJsonWithinLimit(
        { pages },
        { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
      ),
    );
    expect(body.truncation.omittedPages).toBe(`${body.pages.length + 1}-40`);
    expect(body.truncation.partlyReturnedPages).toBeUndefined();
  });

  it('SPEC-READER-RESPONSE-LIMIT-006: 読んだページの全体が omittedPages になるときは、同じ範囲を渡す手を案内しない', () => {
    // 1 ページ目の途中で切れる
    const elements = [
      { role: 'P', text: 'a'.repeat(600), pages: [1] },
      { role: 'P', text: 'b'.repeat(600), pages: [1] },
      { role: 'P', text: 'c'.repeat(600), pages: [1] },
      { role: 'P', text: 'd'.repeat(600), pages: [2] },
    ];
    const body = JSON.parse(
      formatJsonWithinLimit(
        { elements },
        { hint: pagesHint('extract_tables'), pageKeyed: true, limit: LIMIT },
      ),
    );
    expect(body.truncation.omittedPages).toBe('1-2');
    expect(body.truncation.hint).toContain('one page at a time');
    expect(body.truncation.hint).toContain('starting with pages: "1"');
    expect(body.truncation.hint).not.toMatch(/^Call extract_tables again with pages: "1-2"/);
  });

  it('SPEC-READER-RESPONSE-LIMIT-006: 1 ページの要素だけで上限を超えるときは、pages では残りを取れないと書く', () => {
    const elements = Array.from({ length: 4 }, (_, i) => ({
      role: 'P',
      text: String(i).repeat(600),
      pages: [7],
    }));
    const withRoles = JSON.parse(
      formatJsonWithinLimit(
        { elements },
        {
          hint: pagesHint('extract_structured_text', 'pass roles to return fewer elements'),
          pageKeyed: true,
          limit: LIMIT,
        },
      ),
    );
    expect(withRoles.truncation.omittedPages).toBe('7');
    expect(withRoles.truncation.hint).toContain('Page 7 alone does not fit');
    expect(withRoles.truncation.hint).toContain('pass roles');
    expect(withRoles.truncation.hint).not.toContain('pages: "7"');
    const noOther = JSON.parse(
      formatJsonWithinLimit(
        { elements },
        { hint: pagesHint('extract_tables'), pageKeyed: true, limit: LIMIT },
      ),
    );
    expect(noOther.truncation.hint).toContain('no other argument');
  });

  it('SPEC-READER-RESPONSE-LIMIT-005: 深さで平らに並べた木では、入れ物の pages を返した側に数えない', () => {
    // 根の Document は全ページ（1〜4）を束ねる。0.39.0 はこれを返した側に数え、omittedPages を書かなかった
    const elements = [
      { role: 'Document', depth: 0, pages: [1, 2, 3, 4] },
      { role: 'P', depth: 1, text: 'a'.repeat(600), pages: [1] },
      { role: 'Sect', depth: 1, pages: [2, 3] },
      { role: 'P', depth: 2, text: 'b'.repeat(600), pages: [2] },
      { role: 'P', depth: 2, text: 'c'.repeat(600), pages: [3] },
      { role: 'P', depth: 1, text: 'd'.repeat(600), pages: [4] },
    ];
    const body = JSON.parse(
      formatJsonWithinLimit(
        { scope: {}, elements },
        { hint: pagesHint('extract_structured_text'), pageKeyed: true, limit: LIMIT },
      ),
    );
    // 返るのは Document・P(1)・Sect・P(2) まで。Sect は入れ物なので、3 は返していない
    expect(body.elements).toHaveLength(4);
    expect(body.truncation.omittedPages).toBe('3-4');
    expect(body.scope.notReturnedPages).toBe('3-4');
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: ページを読んだことを言わない要素では omittedPages を書かない', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ title: `Item ${i}`, page: i + 1 }));
    const body = JSON.parse(
      formatJsonWithinLimit(
        { outlines: { count: 60, items } },
        { hint: noNarrowingHint('inspect_catalog'), limit: LIMIT },
      ),
    );
    expect(body.truncation.path).toBe('outlines.items');
    expect(body.truncation.omittedPages).toBeUndefined();
    expect(body.outlines.count).toBe(60);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 要素 1 つでも収まらないときは、その 1 つを残し文字列を短くした長さを書く', () => {
    const text = 'y'.repeat(10_000);
    const out = formatJsonWithinLimit(
      {
        scope: {},
        pages: [
          { page: 1, text },
          { page: 2, text },
        ],
      },
      { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
    );
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(body.pages).toHaveLength(1);
    expect(body.truncation.returned).toBe(1);
    expect(body.truncation.omittedPages).toBe('2');
    expect(body.truncation.cutStrings).toEqual([
      { path: 'pages[0].text', returnedChars: body.pages[0].text.length, totalChars: 10_000 },
    ]);
    expect(body.pages[0].text.length).toBeGreaterThan(0);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 入れ子の木は、外側を 1 要素まで減らしたうえで内側の配列を切る', () => {
    const leaf = (i: number) => ({ type: 'P', id: i, children: [] as unknown[] });
    const tree = {
      root: [
        { type: 'Document', children: Array.from({ length: 200 }, (_, i) => leaf(i)) },
        { type: 'Document', children: Array.from({ length: 200 }, (_, i) => leaf(i)) },
      ],
    };
    const out = formatJsonWithinLimit(tree, {
      hint: noNarrowingHint('inspect_tags'),
      limit: LIMIT,
    });
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(body.truncation.path).toBe('root');
    expect(body.truncation.returned).toBe(1);
    expect(body.truncation.total).toBe(2);
    expect(body.truncation.nestedCuts[0].path).toBe('root[0].children');
    expect(body.truncation.nestedCuts[0].total).toBe(200);
    expect(body.root[0].children.length).toBe(body.truncation.nestedCuts[0].returned);
  });

  it('SPEC-READER-RESPONSE-LIMIT-002: 出力を絞る引数を持たないツールは、取る手が無いことを案内に書く', () => {
    const body = JSON.parse(
      formatJsonWithinLimit(
        { fonts: Array.from({ length: 100 }, (_, i) => ({ name: `F${i}`, pad: 'z'.repeat(40) })) },
        { hint: noNarrowingHint('inspect_fonts'), limit: LIMIT },
      ),
    );
    expect(body.truncation.hint).toContain('no argument');
    expect(body.truncation.hint).not.toContain('pages');
  });
});

describe('truncateMarkdown', () => {
  it('SPEC-READER-RESPONSE-LIMIT-002: Markdown は上限で切り、そのツールで取れる手を注記に書く', () => {
    const { text, truncated } = truncateMarkdown(
      'x'.repeat(LIMIT + 10),
      'Pass a smaller maxOutlineItems.',
      LIMIT,
    );
    expect(truncated).toBe(true);
    expect(text.startsWith('x'.repeat(LIMIT))).toBe(true);
    expect(text).toContain('Pass a smaller maxOutlineItems.');
    expect(text).not.toContain('Use page range parameters');
  });

  it('上限に収まる Markdown はそのまま', () => {
    expect(truncateMarkdown('hello', 'x', LIMIT)).toEqual({ text: 'hello', truncated: false });
  });
});

describe('formatJsonWithinLimit — キーが整数のオブジェクトと、切れない項目（#79）', () => {
  it('SPEC-READER-RESPONSE-LIMIT-003: ページ番号をキーに持つオブジェクトはキーの境目で切り、ほかの項目を返す', () => {
    const byPage: Record<number, number> = {};
    for (let p = 1; p <= 400; p++) byPage[p] = p % 3;
    const value = { totalAnnotations: 0, bySubtype: {}, byPage, annotations: [], hasLinks: false };
    const out = formatJsonWithinLimit(value, {
      hint: pagesHint('inspect_annotations'),
      pageKeyed: true,
      limit: LIMIT,
    });
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(body.totalAnnotations).toBe(0);
    expect(body.bySubtype).toEqual({});
    expect(body.hasLinks).toBe(false);
    expect(body.truncation.path).toBe('byPage');
    expect(body.truncation.total).toBe(400);
    const keys = Object.keys(body.byPage).map(Number);
    expect(body.truncation.returned).toBe(keys.length);
    expect(keys).toEqual(Array.from({ length: keys.length }, (_, i) => i + 1));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.length).toBeLessThan(400);
    // 返したキーの値は元のまま
    for (const k of keys) expect(body.byPage[k]).toBe(byPage[k]);
  });

  it('SPEC-READER-RESPONSE-LIMIT-003: 返していないキーを omittedPages に書き、案内に同じ範囲を書く', () => {
    const byPage: Record<number, number> = {};
    for (let p = 1; p <= 400; p++) byPage[p] = 0;
    const out = formatJsonWithinLimit(
      { scope: { requestedPages: 'all' }, byPage },
      { hint: pagesHint('inspect_annotations'), pageKeyed: true, limit: LIMIT },
    );
    const body = JSON.parse(out);
    const n = Object.keys(body.byPage).length;
    expect(body.truncation.omittedPages).toBe(`${n + 1}-400`);
    expect(body.scope.notReturnedPages).toBe(`${n + 1}-400`);
    expect(body.truncation.hint).toContain(`pages: "${n + 1}-400"`);
  });

  it('SPEC-READER-RESPONSE-LIMIT-003: キーが整数でないオブジェクトは切らない', () => {
    const names: Record<string, string> = {};
    for (let i = 0; i < 300; i++) names[`name${i}`] = 'x'.repeat(5);
    const value = { names, items: [{ v: 'a'.repeat(30) }, { v: 'b'.repeat(30) }] };
    const out = formatJsonWithinLimit(value, {
      hint: noNarrowingHint('inspect_fonts'),
      limit: LIMIT,
    });
    const body = JSON.parse(out);
    expect(body.truncation.path).not.toBe('names');
    // 残した names は元のキーを全部持つか、項目ごと外されている（キーの境目で切っていない）
    if (body.names !== undefined) expect(Object.keys(body.names).length).toBe(300);
  });

  it('SPEC-READER-RESPONSE-LIMIT-004: 切れない大きな項目を外し、短い項目を残す', () => {
    const names: Record<string, number> = {};
    for (let i = 0; i < 3_000; i++) names[`k${i}`] = i;
    const value = { count: 3, ok: true, empty: [], none: null, names };
    const out = formatJsonWithinLimit(value, {
      hint: noNarrowingHint('inspect_fonts'),
      limit: LIMIT,
    });
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(body.count).toBe(3);
    expect(body.ok).toBe(true);
    expect(body.empty).toEqual([]);
    expect(body.none).toBeNull();
    expect(body.names).toBeUndefined();
    expect(body.truncation.droppedKeys).toEqual(['names']);
  });

  it('SPEC-READER-RESPONSE-LIMIT-004: 何も返せなかったとき、pages を持つツールの案内は狭い pages を渡す手を書く', () => {
    const hint = pagesHint('inspect_annotations')({
      truncated: true,
      limitChars: LIMIT,
      droppedKeys: ['byPage'],
    });
    expect(hint).toContain('narrower pages range');
    expect(hint).not.toContain('items above');
  });
});

/** 種を決めた乱数（mulberry32）。テストの値が実行ごとに変わらないようにする。 */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 入れ子の配列・オブジェクト・値を取り混ぜた値を作る。 */
function randomValue(next: () => number, depth: number): unknown {
  const pick = next();
  if (depth === 0 || pick < 0.3) {
    const scalars = [
      null,
      true,
      0,
      -12.5,
      1e21,
      '',
      'a"b\\c',
      '改行\nと\tタブ',
      '\u2028',
      'x'.repeat(40),
    ];
    return scalars[Math.floor(next() * scalars.length)];
  }
  const size = Math.floor(next() * 5);
  if (pick < 0.65) {
    return Array.from({ length: size }, () => randomValue(next, depth - 1));
  }
  const keys = ['role', 'children', '1', '2', '10', 'a"b', '日本語', ''];
  return Object.fromEntries(
    Array.from({ length: size }, () => [
      keys[Math.floor(next() * keys.length)],
      randomValue(next, depth - 1),
    ]),
  );
}

describe('serializedLength（#145）', () => {
  it('serialize が書く文字列の長さと同じ数を返す（字下げ 0・2・7）', () => {
    const next = seeded(20261224);
    const values: unknown[] = [
      null,
      'text',
      [],
      {},
      [1, 'a', null, true],
      [[1, 2], [3]],
      [{}, []],
      { a: [], b: {}, c: [[]] },
      { a: undefined, b: () => 0, c: 1 },
      [undefined, () => 0],
      { '1': { page: 1 }, '2': { page: 2 } },
    ];
    for (let i = 0; i < 400; i++) values.push(randomValue(next, 5));
    for (const value of values) {
      for (const indent of [0, 2, 7]) {
        expect(serializedLength(value, indent)).toBe(serialize(value, ' '.repeat(indent)).length);
      }
    }
  });

  it('budget を超える値では budget より大きい数を返し、収まる値では長さをそのまま返す', () => {
    const next = seeded(77);
    for (let i = 0; i < 400; i++) {
      const value = randomValue(next, 5);
      const length = serialize(value).length;
      for (const budget of [0, 1, length - 1, length, length + 1, 10 * length]) {
        const counted = serializedLength(value, 0, budget);
        if (length <= budget) expect(counted).toBe(length);
        else expect(counted).toBeGreaterThan(budget);
      }
    }
  });

  it('budget を超えたら、残りの要素を辿らない', () => {
    let visited = 0;
    const element = () =>
      new Proxy(
        { text: 'x'.repeat(50) },
        {
          ownKeys(target) {
            visited++;
            return Reflect.ownKeys(target);
          },
        },
      );
    const list = Array.from({ length: 10_000 }, element);
    expect(serializedLength(list, 0, 1_000)).toBeGreaterThan(1_000);
    expect(visited).toBeLessThan(50);
  });
});

describe('findCuttables（#145）', () => {
  it('入れ物ごとの大きさは、その入れ物を serialize した長さと同じ', () => {
    const next = seeded(145);
    let checked = 0;
    for (let i = 0; i < 300; i++) {
      const value = JSON.parse(JSON.stringify(randomValue(next, 6) ?? null)) as Json;
      const found: Cuttable[] = [];
      const whole = findCuttables(value, [], found);
      expect(whole.length).toBe(serialize(value).length);
      for (const c of found) {
        const at = c.path.reduce<Json>((v, k) => (v as Record<string, Json>)[k], value);
        expect(c.size).toBe(serialize(at).length);
        expect(c.keyed).toBe(!Array.isArray(at));
        expect(c.length).toBe(Array.isArray(at) ? at.length : Object.keys(at as object).length);
        checked++;
      }
      // 行きがけ順（親が子より先）
      for (let j = 1; j < found.length; j++) {
        const prev = found[j - 1].path.join('/');
        const cur = found[j].path.join('/');
        expect(prev.startsWith(`${cur}/`)).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(1_000);
  });
});

describe('formatJsonWithinLimit: 大きな入れ子の木（#145）', () => {
  /** 幅 `width`・深さ `depth` の木。inspect_tags の tree と同じ形。 */
  const tree = (width: number, depth: number, page: { n: number }): unknown => ({
    role: depth === 0 ? 'P' : 'Sect',
    page: depth === 0 ? page.n++ : undefined,
    children: depth === 0 ? [] : Array.from({ length: width }, () => tree(width, depth - 1, page)),
  });

  it('切った結果は、上限に収まる最大の要素数である（1 つ増やすと上限を超える）', () => {
    const value = { isTagged: true, tree: [tree(6, 4, { n: 1 })] };
    for (const limit of [2_000, 5_000, 20_000]) {
      const out = formatJsonWithinLimit(value, { hint: noNarrowingHint('inspect_tags'), limit });
      expect(out.length).toBeLessThanOrEqual(limit);
      const parsed = JSON.parse(out);
      expect(parsed.truncation.truncated).toBe(true);
      // 最後に切った配列に 1 要素を足した応答は、上限を超える
      const cuts = [
        { path: parsed.truncation.path, returned: parsed.truncation.returned },
        ...(parsed.truncation.nestedCuts ?? []),
      ];
      const last = cuts[cuts.length - 1];
      if (last.path === undefined || last.returned === 0) continue;
      const at = (root: unknown, path: string): unknown =>
        path
          .split(/[.[\]]+/)
          .filter((k) => k !== '')
          .reduce((v, k) => (v as Record<string, unknown>)[k], root);
      const full = at(JSON.parse(JSON.stringify(value)), last.path) as unknown[];
      const kept = at(parsed, last.path) as unknown[];
      expect(kept).toHaveLength(last.returned);
      kept.push(full[last.returned]);
      parsed.truncation.returned = last.returned + 1;
      expect(serialize(parsed).length).toBeGreaterThan(limit);
    }
  });
});
