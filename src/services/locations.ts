/**
 * 読み書きしてよい場所（PDF family 共通。pdf-reader-mcp・pdf-verify-mcp・pdf-writer-mcp で同じ内容）。
 *
 * 🔴 このファイルは 3 つのリポジトリに同じ内容で置いてある。直すときは 3 つとも同じに直すこと。
 *
 * s1000d-stack（core 0.32.0）と同じ考え方で、場所の設定を目的ごとに分け、設定した場所を
 * そのまま許可範囲にする。どちらも、サーバーを起動した人が環境変数か設定ファイル
 * `$XDG_CONFIG_HOME/pdf-agent-stack/config.json`（`PDF_AGENT_STACK_CONFIG` で場所を変えられる）に
 * 書く。環境変数が優先する。呼び出しのたびに読み直す。
 *
 * | 目的 | 環境変数 | 設定ファイルのキー | 読む / 書く |
 * | --- | --- | --- | --- |
 * | 入力の置き場所 | `PDF_INPUT_DIRS`（OS のパスの区切り文字で区切る） | `inputDirs` | 読むだけ |
 * | 出力先 | `PDF_OUTPUT_DIR`（1 つ） | `outputDir` | writer が書く。3 サーバーとも読める |
 *
 * 読むパスの引数は、絶対パスなら、シンボリックリンクを解いた実際のパスが入力の置き場所か
 * 出力先の中にあるときだけ通す。相対パスなら、入力の置き場所と出力先のそれぞれを基準に解決し、
 * 1 か所でだけ見つかったときに通す（2 か所以上なら候補を示して断る）。
 *
 * writer の書く引数（`outputFile`・`outputFolder`）は、出力先からの相対パスだけを受け取る。
 *
 * pdf-writer-mcp 0.34.0 の `allowedDirs`（`PDF_WRITER_ALLOWED_DIRS`）は読み替えない。
 * 書かれていたら、起動時に警告する。
 *
 * 対象外: 確かめてから読み書きするまでの間にシンボリックリンクの先を差し替えること
 * （同じマシンで別のプロセスを動かせる相手）。
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export const INPUT_DIRS_ENV = 'PDF_INPUT_DIRS';
export const OUTPUT_DIR_ENV = 'PDF_OUTPUT_DIR';
export const INPUT_DIRS_KEY = 'inputDirs';
export const OUTPUT_DIR_KEY = 'outputDir';
/** 設定ファイルの場所を変える環境変数 */
export const CONFIG_PATH_ENV = 'PDF_AGENT_STACK_CONFIG';
/** pdf-writer-mcp 0.34.0 の設定（読み替えずに警告する） */
export const LEGACY_ALLOWED_DIRS_ENV = 'PDF_WRITER_ALLOWED_DIRS';
export const LEGACY_ALLOWED_DIRS_KEY = 'allowedDirs';

/** 断るときの理由（`detail.reason`） */
export type LocationReason =
  | 'LOCATIONS_NOT_SET'
  | 'OUTSIDE_LOCATIONS'
  | 'AMBIGUOUS_PATH'
  | 'NOT_FOUND_IN_LOCATIONS'
  | 'OUTPUT_DIR_NOT_SET'
  | 'OUTSIDE_OUTPUT_DIR'
  | 'OUTPUT_EXISTS'
  | 'INVALID_OUTPUT_NAME';

/**
 * 場所の検査で断ったことを伝える例外。各サーバーのエラー処理が、family の形
 * （`code`・`hint`・`detail`）に写す。`code` は `NOT_FOUND_IN_LOCATIONS` だけ `DOC_NOT_FOUND`、
 * ほかは `INVALID_ARGUMENT`。
 */
export class LocationError extends Error {
  constructor(
    message: string,
    readonly reason: LocationReason,
    readonly hint: string,
    readonly detail: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'LocationError';
  }

  get code(): 'INVALID_ARGUMENT' | 'DOC_NOT_FOUND' {
    return this.reason === 'NOT_FOUND_IN_LOCATIONS' ? 'DOC_NOT_FOUND' : 'INVALID_ARGUMENT';
  }
}

export interface Locations {
  /** 使える入力の置き場所（実際のパス） */
  inputDirs: string[];
  /** 使える出力先（実際のパス） */
  outputDir?: string;
  /** 使えない項目（相対パス・存在しない・フォルダーでない）。書かれたまま */
  ignored: string[];
  inputSource?: 'env' | 'config';
  outputSource?: 'env' | 'config';
  configPath: string;
  configError?: string;
  /** 0.34.0 の allowedDirs が書かれていた場所（環境変数の名前か設定ファイルのキー） */
  legacy: string[];
}

function expandHome(p: string): string {
  if (p === '~') return homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) return join(homedir(), p.slice(2));
  return p;
}

/** 設定ファイルの場所 */
export function configFilePath(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env[CONFIG_PATH_ENV]?.trim();
  if (explicit) return expandHome(explicit);
  const base = env.XDG_CONFIG_HOME?.trim() || join(homedir(), '.config');
  return join(base, 'pdf-agent-stack', 'config.json');
}

/** ホストが置き換えなかった `${VAR}` がそのまま渡ってきたか */
function isUnexpanded(v: string): boolean {
  return /^\$\{[^}]*\}$|^\$[A-Za-z_][A-Za-z0-9_]*$/.test(v.trim());
}

function envValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const raw = env[name];
  return raw !== undefined && raw.trim() !== '' && !isUnexpanded(raw) ? raw : undefined;
}

function stringList(v: unknown): string[] | undefined {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  return undefined;
}

/** 絶対パスの既存のフォルダーなら実際のパス、そうでなければ undefined */
function usableDir(item: string): string | undefined {
  const d = expandHome(item.trim());
  try {
    if (!isAbsolute(d) || !statSync(d).isDirectory()) return undefined;
    return realpathSync(d);
  } catch {
    return undefined;
  }
}

/** 環境変数 → 設定ファイルの順に読む。呼ぶたびに読み直す */
export function resolveLocations(env: NodeJS.ProcessEnv = process.env): Locations {
  const configPath = configFilePath(env);
  let config: Record<string, unknown> | undefined;
  let configError: string | undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      config = parsed as Record<string, unknown>;
    } else {
      configError = 'the config file is not a JSON object';
    }
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code !== 'ENOENT') configError = err.message;
  }

  const ignored: string[] = [];
  let inputItems: string[] | undefined;
  let inputSource: Locations['inputSource'];
  const inputEnv = envValue(env, INPUT_DIRS_ENV);
  if (inputEnv !== undefined) {
    inputItems = inputEnv.split(delimiter).filter((s) => s.trim() !== '');
    inputSource = 'env';
  } else {
    inputItems = stringList(config?.[INPUT_DIRS_KEY]);
    if (inputItems !== undefined) inputSource = 'config';
  }
  const inputDirs: string[] = [];
  for (const item of inputItems ?? []) {
    const real = usableDir(item);
    if (real === undefined) ignored.push(item);
    else if (!inputDirs.includes(real)) inputDirs.push(real);
  }

  let outputItem: string | undefined;
  let outputSource: Locations['outputSource'];
  const outputEnv = envValue(env, OUTPUT_DIR_ENV);
  if (outputEnv !== undefined) {
    outputItem = outputEnv;
    outputSource = 'env';
  } else if (typeof config?.[OUTPUT_DIR_KEY] === 'string') {
    outputItem = config[OUTPUT_DIR_KEY] as string;
    outputSource = 'config';
  }
  let outputDir: string | undefined;
  if (outputItem !== undefined) {
    outputDir = usableDir(outputItem);
    if (outputDir === undefined) ignored.push(outputItem);
  }

  const legacy: string[] = [];
  if (envValue(env, LEGACY_ALLOWED_DIRS_ENV) !== undefined) legacy.push(LEGACY_ALLOWED_DIRS_ENV);
  if (config && LEGACY_ALLOWED_DIRS_KEY in config) legacy.push(`"${LEGACY_ALLOWED_DIRS_KEY}"`);

  return {
    inputDirs,
    ...(outputDir !== undefined ? { outputDir } : {}),
    ignored,
    ...(inputSource !== undefined ? { inputSource } : {}),
    ...(outputSource !== undefined ? { outputSource } : {}),
    configPath,
    ...(configError !== undefined ? { configError } : {}),
    legacy,
  };
}

/** 読んでよい場所（入力の置き場所と出力先） */
export function readableRoots(loc: Locations): string[] {
  return loc.outputDir !== undefined && !loc.inputDirs.includes(loc.outputDir)
    ? [...loc.inputDirs, loc.outputDir]
    : [...loc.inputDirs];
}

/**
 * パスの実際の場所。存在しなければ、存在する最も近い親の実際のパスに残りをつなぐ。
 * 比べるためだけの値で、応答には書かない（リンクの先をもらさないため）
 */
function realLocation(p: string): string {
  let current = resolve(p);
  const rest: string[] = [];
  for (;;) {
    if (existsSync(current)) {
      try {
        return join(realpathSync(current), ...rest);
      } catch {
        return join(current, ...rest);
      }
    }
    const parent = dirname(current);
    if (parent === current) return join(current, ...rest);
    rest.unshift(basename(current));
    current = parent;
  }
}

function isWithin(child: string, parent: string): boolean {
  if (child === parent) return true;
  const rel = relative(parent, child);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function hasDotDot(p: string): boolean {
  return p.split(/[/\\]+/).includes('..');
}

function howToSetInputs(loc: Locations): string {
  return (
    `Set ${INPUT_DIRS_ENV} (absolute folders separated by "${delimiter}") and/or ${OUTPUT_DIR_ENV} when starting the server, ` +
    `or write {"${INPUT_DIRS_KEY}": ["/absolute/folder"], "${OUTPUT_DIR_KEY}": "/absolute/folder"} to ${loc.configPath} ` +
    '(use the config file when the server is installed as a plugin; the file is shared by pdf-reader-mcp, pdf-verify-mcp and pdf-writer-mcp).'
  );
}

/**
 * 読むパスの引数を、読んでよい場所の中の絶対パスにする。外なら LocationError を投げる。
 * 絶対パスは、存在するかどうかを確かめる前に場所を判定する（外のファイルの有無を明かさない）。
 */
export function resolveReadPath(
  argument: string,
  value: string,
  loc: Locations = resolveLocations(),
): string {
  const roots = readableRoots(loc);
  if (roots.length === 0) {
    throw new LocationError(
      `${argument} "${value}" was refused: no folder is set for this server to read.`,
      'LOCATIONS_NOT_SET',
      `Files are read only inside the input folders and the output folder the user sets. None is set. ${howToSetInputs(loc)} Ask the user to do this; do not look for another path.`,
      {
        reason: 'LOCATIONS_NOT_SET',
        argument,
        path: value,
        inputDirs: [],
        configPath: loc.configPath,
      },
    );
  }
  if (isAbsolute(value)) {
    const real = realLocation(value);
    if (roots.some((r) => isWithin(real, r))) return resolve(value);
    throw new LocationError(
      `${argument} "${value}" is outside the folders this server may read.`,
      'OUTSIDE_LOCATIONS',
      `Pass a path inside ${INPUT_DIRS_ENV} / ${OUTPUT_DIR_ENV} (absolute, or relative to one of them), or ask the user to add the folder; do not look for another path to get around it.`,
      {
        reason: 'OUTSIDE_LOCATIONS',
        argument,
        path: value,
        inputDirs: loc.inputDirs,
        ...(loc.outputDir ? { outputDir: loc.outputDir } : {}),
      },
    );
  }
  if (hasDotDot(value)) {
    throw new LocationError(
      `${argument} "${value}" must not contain ".." segments.`,
      'OUTSIDE_LOCATIONS',
      `Pass a path relative to one of the folders in ${INPUT_DIRS_ENV} / ${OUTPUT_DIR_ENV}, without "..".`,
      {
        reason: 'OUTSIDE_LOCATIONS',
        argument,
        path: value,
        inputDirs: loc.inputDirs,
        ...(loc.outputDir ? { outputDir: loc.outputDir } : {}),
      },
    );
  }
  const matches: string[] = [];
  // 場所の中のシンボリックリンクが外を指していた。リンクの先が存在するかは確かめない
  // （外のファイルの有無を明かさない）。リンクの先は応答に書かない
  let leadsOutside = false;
  for (const root of roots) {
    const candidate = resolve(root, value);
    if (!isWithin(realLocation(candidate), root)) {
      leadsOutside = true;
      continue;
    }
    if (existsSync(candidate)) matches.push(candidate);
  }
  if (matches.length === 1) return matches[0] as string;
  if (matches.length > 1) {
    throw new LocationError(
      `${argument} "${value}" matches a file in more than one folder.`,
      'AMBIGUOUS_PATH',
      'Pass one of the candidates (absolute path) instead.',
      { reason: 'AMBIGUOUS_PATH', argument, path: value, candidates: matches },
    );
  }
  if (leadsOutside) {
    throw new LocationError(
      `${argument} "${value}" is a symbolic link (or is inside one) that leads outside the folders this server may read.`,
      'OUTSIDE_LOCATIONS',
      `A symbolic link inside ${INPUT_DIRS_ENV} / ${OUTPUT_DIR_ENV} points outside them, so it is not followed. Ask the user to copy the file into one of the folders or to add the folder it points to; do not look for another path to get around it.`,
      {
        reason: 'OUTSIDE_LOCATIONS',
        argument,
        path: value,
        inputDirs: loc.inputDirs,
        ...(loc.outputDir ? { outputDir: loc.outputDir } : {}),
      },
    );
  }
  throw new LocationError(
    `${argument} "${value}" was not found in the folders this server may read.`,
    'NOT_FOUND_IN_LOCATIONS',
    `A relative path is looked up in each folder of ${INPUT_DIRS_ENV} and in ${OUTPUT_DIR_ENV}. Check the name, or pass an absolute path inside one of them.`,
    {
      reason: 'NOT_FOUND_IN_LOCATIONS',
      argument,
      path: value,
      inputDirs: loc.inputDirs,
      ...(loc.outputDir ? { outputDir: loc.outputDir } : {}),
    },
  );
}

function outputDirNotSet(argument: string, value: string, loc: Locations): LocationError {
  return new LocationError(
    `${argument} "${value}" was refused: no output folder is set for this server.`,
    'OUTPUT_DIR_NOT_SET',
    `Set ${OUTPUT_DIR_ENV} (an absolute folder) when starting the server, or write {"${OUTPUT_DIR_KEY}": "/absolute/folder"} to ${loc.configPath}. Ask the user to do this. Omit ${argument} to receive the PDF as base64 instead.`,
    { reason: 'OUTPUT_DIR_NOT_SET', argument, path: value, configPath: loc.configPath },
  );
}

/** 出力先からの相対パスを、出力先の中の絶対パスにする（`outputFile`・`outputFolder`） */
function resolveUnderOutput(argument: string, value: string, loc: Locations): string {
  if (loc.outputDir === undefined) throw outputDirNotSet(argument, value, loc);
  if (isAbsolute(value) || hasDotDot(value) || value.trim() === '') {
    throw new LocationError(
      `${argument} "${value}" must be a path relative to the output folder, without "..".`,
      'INVALID_OUTPUT_NAME',
      `${argument} is relative to ${OUTPUT_DIR_ENV} (for example "report.pdf" or "2026/report.pdf"). Absolute paths are not accepted.`,
      { reason: 'INVALID_OUTPUT_NAME', argument, path: value, outputDir: loc.outputDir },
    );
  }
  const target = resolve(loc.outputDir, value);
  if (!isWithin(realLocation(target), loc.outputDir)) {
    throw new LocationError(
      `${argument} "${value}" resolves outside the output folder.`,
      'OUTSIDE_OUTPUT_DIR',
      `A symbolic link inside ${OUTPUT_DIR_ENV} points outside it. Use another name.`,
      { reason: 'OUTSIDE_OUTPUT_DIR', argument, path: value, outputDir: loc.outputDir },
    );
  }
  return target;
}

/** 既存のファイルを、overwrite が true でなければ断る */
export function assertCanWrite(
  argument: string,
  value: string,
  target: string,
  overwrite: boolean,
): void {
  if (!overwrite && existsSync(target)) {
    throw new LocationError(
      `${argument} "${value}" already exists in the output folder.`,
      'OUTPUT_EXISTS',
      'Pass overwrite: true to replace it, or choose another name.',
      { reason: 'OUTPUT_EXISTS', argument, path: value },
    );
  }
}

/** `outputFile`: 出力先からの相対パス（`.pdf`）。既存なら overwrite が要る */
export function resolveOutputFile(
  argument: string,
  value: string,
  overwrite: boolean,
  loc: Locations = resolveLocations(),
): string {
  const target = resolveUnderOutput(argument, value, loc);
  if (!target.toLowerCase().endsWith('.pdf')) {
    throw new LocationError(
      `${argument} "${value}" must end with ".pdf".`,
      'INVALID_OUTPUT_NAME',
      `Name the output file with a .pdf extension, relative to ${OUTPUT_DIR_ENV}.`,
      { reason: 'INVALID_OUTPUT_NAME', argument, path: value },
    );
  }
  assertCanWrite(argument, value, target, overwrite);
  return target;
}

/** `outputFolder`: 出力先からの相対パスのフォルダー（`split_pdf`） */
export function resolveOutputFolder(
  argument: string,
  value: string,
  loc: Locations = resolveLocations(),
): string {
  return resolveUnderOutput(argument, value, loc);
}

/** 起動時に標準エラーへ書く文 */
export function locationsStartupNote(
  loc: Locations = resolveLocations(),
  options: { writes: boolean } = { writes: false },
): string {
  const lines: string[] = [];
  const roots = readableRoots(loc);
  if (roots.length === 0) {
    lines.push(
      '',
      '================================================================',
      `!! Neither ${INPUT_DIRS_ENV} nor ${OUTPUT_DIR_ENV} is set (or "${INPUT_DIRS_KEY}" / "${OUTPUT_DIR_KEY}" in ${loc.configPath}).`,
      '!! Every tool call that takes a file path will be REFUSED.',
      `!! Set ${INPUT_DIRS_ENV}=/absolute/folder${delimiter}/another/folder and ${OUTPUT_DIR_ENV}=/absolute/folder`,
      `!! in the server's env, or write them to ${loc.configPath} (plugin installs: use the config file).`,
      '================================================================',
      '',
    );
  } else {
    lines.push(
      `Input folders (read only): ${loc.inputDirs.length > 0 ? loc.inputDirs.join(', ') : '(none)'}.`,
    );
    lines.push(`Output folder: ${loc.outputDir ?? '(none)'}.`);
  }
  if (options.writes && loc.outputDir === undefined) {
    lines.push(
      `!! ${OUTPUT_DIR_ENV} is not set: outputFile / outputFolder are refused; results are returned as base64.`,
    );
  }
  if (loc.ignored.length > 0) {
    lines.push(
      `!! Ignored (not an absolute path to an existing folder): ${loc.ignored.join(', ')}.`,
    );
  }
  if (loc.configError) lines.push(`!! The config file could not be read: ${loc.configError}`);
  if (loc.legacy.length > 0) {
    lines.push(
      `!! ${loc.legacy.join(' and ')} (pdf-writer-mcp 0.34.0) is no longer read. Move the folders to ${INPUT_DIRS_ENV} / "${INPUT_DIRS_KEY}" (read) and ${OUTPUT_DIR_ENV} / "${OUTPUT_DIR_KEY}" (write).`,
    );
  }
  return lines.join('\n');
}

/** `initialize` の instructions の先頭に置く文。読める場所があれば空 */
export function locationsNotice(loc: Locations = resolveLocations()): string {
  if (readableRoots(loc).length > 0) return '';
  return `IMPORTANT — NOT CONFIGURED: no input folder or output folder is set for this server, so every tool call that takes a file path will be refused. Tell the user to set ${INPUT_DIRS_ENV} (absolute folders to read) and ${OUTPUT_DIR_ENV} (absolute folder to write) in the server's env, or to write {"${INPUT_DIRS_KEY}": ["/absolute/folder"], "${OUTPUT_DIR_KEY}": "/absolute/folder"} to ${loc.configPath} (plugin installs: use the config file; it is shared by pdf-reader-mcp, pdf-verify-mcp and pdf-writer-mcp), then restart the client.

`;
}
