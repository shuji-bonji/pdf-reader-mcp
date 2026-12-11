/**
 * Remote PDF fetcher service.
 *
 * v0.6.1+ では module-level の shared limiter で同時 fetch 数を制限する。
 * 上限は `PDF_READER_CONCURRENCY` 環境変数で上書き可能（既定 4）。
 *
 * テスト用に制限なしで呼びたい場合は `fetchPdfFromUrlUnlimited()` を使う。
 */

import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';
import {
  FETCH_CONCURRENCY,
  MAX_DOWNLOAD_SIZE_ENV,
  maxDownloadSizeBytes,
  SERVER_NAME,
  SERVER_VERSION,
} from '../constants.js';
import { NEXT_ACTIONS } from '../errors.js';
import { createLimit } from '../utils/concurrency.js';
import { fileTooLargeError, PdfReaderError } from '../utils/error-handler.js';
import {
  isPublicAddress,
  normalizeHost,
  PRIVATE_HOSTS_ENV,
  resolvePrivateHosts,
} from './destination-check.js';

/** module-level shared limiter — 全 read_url 呼び出しが同じ limiter を経由する */
const fetchLimit = createLimit(FETCH_CONCURRENCY);

/**
 * Fetch a PDF from a URL and return it as Uint8Array.
 *
 * 同時実行数は `FETCH_CONCURRENCY` で制限される。LLM が複数 `read_url` を
 * 並列に呼んでも、リモートホストへの過剰負荷とレート制限を防ぐ。
 */
export async function fetchPdfFromUrl(url: string): Promise<Uint8Array> {
  return fetchLimit(() => fetchPdfFromUrlUnlimited(url));
}

/**
 * Limit を経由しない素の fetch 実装。
 * テスト用、または limit 経由がすでに保証されている呼び出し側用。
 */
export async function fetchPdfFromUrlUnlimited(
  url: string,
  options: { timeoutMs?: number } = {},
): Promise<Uint8Array> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new PdfReaderError(
      `Invalid URL: ${url}`,
      'INVALID_URL',
      'Provide a valid HTTP or HTTPS URL pointing to a PDF file.',
    );
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new PdfReaderError(
      `Unsupported protocol: ${parsedUrl.protocol}`,
      'UNSUPPORTED_PROTOCOL',
      'Only HTTP and HTTPS URLs are supported.',
    );
  }

  // 🔴 本文の受信（arrayBuffer）も同じ signal の下にあり、そこでも時間切れ・切断が起きる。
  // 両方を包む。
  try {
    return await fetchBody(url, options.timeoutMs ?? FETCH_TIMEOUT_MS);
  } catch (error) {
    throw classifyNetworkError(error) ?? error;
  }
}

/** `read_url` の時間切れ（ミリ秒）。 */
const FETCH_TIMEOUT_MS = 30_000;

/** 追う転送の上限（0.32.0 の `fetch` の既定と同じ。SPEC-READER-READ-URL-003） */
const MAX_REDIRECTS = 20;

/** 名前解決の関数（テストで差し替える）。`all: true` の形で答える */
type Resolver = (
  hostname: string,
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

const systemResolver: Resolver = (hostname, callback) =>
  dnsLookup(hostname, { all: true }, (error, addresses) => callback(error, addresses ?? []));

let resolver: Resolver = systemResolver;

/** テスト用: 名前解決を差し替える。引数なしで元に戻す */
export function setResolverForTesting(next?: Resolver): void {
  resolver = next ?? systemResolver;
  checkedAgent?.close().catch(() => {});
  checkedAgent = undefined;
}

/** 公開でないアドレスに解決されたことを、接続の層から伝える例外 */
class DestinationNotPublic extends Error {
  constructor(readonly host: string) {
    super(`destination not public: ${host}`);
    this.name = 'DestinationNotPublic';
  }
}

/**
 * 接続のときの名前解決で、解決したアドレスを全部判定し、通ったアドレスだけを返す
 * （SPEC-READER-READ-URL-002）。判定したアドレスと接続するアドレスが同じになる。
 */
function checkedLookup(
  hostname: string,
  options: { all?: boolean } | number | undefined,
  callback: (...args: unknown[]) => void,
): void {
  resolver(hostname, (error, addresses) => {
    if (error) {
      callback(error);
      return;
    }
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      callback(new DestinationNotPublic(hostname));
      return;
    }
    if (typeof options === 'object' && options?.all) callback(null, addresses);
    else callback(null, addresses[0]?.address, addresses[0]?.family);
  });
}

let checkedAgent: Agent | undefined;
let uncheckedAgent: Agent | undefined;

/** 接続先を確かめる dispatcher と、許可したホスト用の dispatcher */
function dispatcherFor(privateHostAllowed: boolean): Agent {
  if (privateHostAllowed) {
    uncheckedAgent ??= new Agent();
    return uncheckedAgent;
  }
  checkedAgent ??= new Agent({
    connect: { lookup: checkedLookup as never },
  });
  return checkedAgent;
}

/** 公開でない接続先を断るときの例外（エラーの形は proposal.md の「エラーの形」） */
function destinationNotPublicError(host: string, redirectedFrom?: string): PdfReaderError {
  return new PdfReaderError(
    `read_url does not connect to "${host}": it is not a public address.`,
    'DESTINATION_NOT_PUBLIC',
    'This server only fetches PDFs from public addresses. To read a PDF on a private host, ' +
      'download it and pass the file path to read_text, or ask the operator to list the host in ' +
      `${PRIVATE_HOSTS_ENV} (or "privateHosts" in the config file).`,
    'INVALID_ARGUMENT',
    undefined,
    {
      reason: 'DESTINATION_NOT_PUBLIC',
      host,
      ...(redirectedFrom !== undefined ? { redirected_from: redirectedFrom } : {}),
      env_var: PRIVATE_HOSTS_ENV,
    },
  );
}

/** 例外の cause をたどって、接続の層で断った印を探す */
function findDestinationNotPublic(error: unknown): DestinationNotPublic | undefined {
  let current: unknown = error;
  for (let i = 0; i < 5 && current instanceof Error; i++) {
    if (current instanceof DestinationNotPublic) return current;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

async function fetchBody(url: string, timeoutMs: number): Promise<Uint8Array> {
  const signal = AbortSignal.timeout(timeoutMs);
  const privateHosts = resolvePrivateHosts().hosts;
  const firstHost = normalizeHost(new URL(url).hostname);
  let current = new URL(url);
  let response: Awaited<ReturnType<typeof undiciFetch>> | undefined;

  for (let hop = 0; ; hop++) {
    if (hop > MAX_REDIRECTS) {
      // 0.32.0 の `fetch` が転送の上限で投げたものと同じ形にし、同じ code で返す
      throw new TypeError('fetch failed', { cause: new Error('redirect count exceeded') });
    }
    if (!['http:', 'https:'].includes(current.protocol)) {
      throw new PdfReaderError(
        `Unsupported protocol: ${current.protocol}`,
        'UNSUPPORTED_PROTOCOL',
        'Only HTTP and HTTPS URLs are supported.',
      );
    }
    const host = normalizeHost(current.hostname);
    const redirectedFrom = hop > 0 ? firstHost : undefined;
    const allowed = privateHosts.has(host);
    // ホストが IP アドレスの文字列のときは、接続の層の名前解決が呼ばれないので、ここで判定する
    if (!allowed && isIP(host) !== 0 && !isPublicAddress(host)) {
      throw destinationNotPublicError(host, redirectedFrom);
    }

    try {
      response = await undiciFetch(current, {
        headers: {
          Accept: 'application/pdf',
          'User-Agent': `${SERVER_NAME}/${SERVER_VERSION}`,
        },
        redirect: 'manual',
        signal,
        dispatcher: dispatcherFor(allowed),
      });
    } catch (error) {
      if (findDestinationNotPublic(error)) throw destinationNotPublicError(host, redirectedFrom);
      throw error;
    }

    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => {});
      current = new URL(location, current);
      continue;
    }
    break;
  }

  if (!response.ok) {
    throw new PdfReaderError(
      `Failed to fetch PDF: HTTP ${response.status} ${response.statusText}`,
      'FETCH_FAILED',
      'Check the URL is correct and accessible.',
    );
  }

  // SPEC-READER-COMMON-ERRORS-009: ダウンロードの上限は、ローカルのファイルの上限とは
  // 別の環境変数で決まる（URL は取得先しだいで大きさが決まる）。
  const limit = maxDownloadSizeBytes();
  const declared = Number.parseInt(response.headers.get('content-length') ?? '', 10);
  if (declared > limit) {
    throw fileTooLargeError({
      subject: 'The remote PDF',
      sizeBytes: declared,
      limitBytes: limit,
      envVar: MAX_DOWNLOAD_SIZE_ENV,
    });
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > limit) {
    throw fileTooLargeError({
      subject: 'The downloaded PDF',
      sizeBytes: buffer.byteLength,
      limitBytes: limit,
      envVar: MAX_DOWNLOAD_SIZE_ENV,
    });
  }

  return new Uint8Array(buffer);
}

/** 時間切れを表す `cause.code`（undici と Node の net）。 */
const TIMEOUT_CODES = new Set([
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'ETIMEDOUT',
]);

/** TLS の失敗を表す `cause.code` のうち、接頭辞で括れないもの。 */
const TLS_CODES = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
]);

function isTlsCode(code: string): boolean {
  return (
    TLS_CODES.has(code) ||
    code.startsWith('CERT_') ||
    code.startsWith('ERR_TLS_') ||
    code.startsWith('ERR_SSL_')
  );
}

/**
 * `fetch` のネットワークの失敗を、**例外の名前と `cause.code`** で family の code に分ける
 * （#46・SPEC-READER-COMMON-ERRORS-007）。
 *
 * Node の `fetch` は、接続を拒まれても・名前を引けなくても・証明書を検証できなくても、
 * 文が `fetch failed` の `TypeError` を投げる。理由は `error.cause.code` にしか無い。
 * 時間切れは `AbortSignal.timeout` の `DOMException` で、名前が `TimeoutError`。
 * 0.19.0 は文で分けていたので、どれも INTERNAL_ERROR（この server の故障）になっていた。
 *
 * 分けられないものは `undefined` を返し、呼び出し側は元の例外を投げ直す。
 */
export function classifyNetworkError(error: unknown): PdfReaderError | undefined {
  if (error instanceof PdfReaderError || !(error instanceof Error)) return undefined;

  const cause = (error as { cause?: unknown }).cause;
  const causeCode =
    typeof cause === 'object' &&
    cause !== null &&
    typeof (cause as { code?: unknown }).code === 'string'
      ? (cause as { code: string }).code
      : undefined;
  const causeMessage =
    cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined;
  const detail = {
    cause: `${error.message}${causeCode ? ` (${causeCode})` : ''}${causeMessage ? `: ${causeMessage}` : ''}`,
  };

  if (error.name === 'TimeoutError' || (causeCode && TIMEOUT_CODES.has(causeCode))) {
    return new PdfReaderError(
      'Request to remote PDF timed out.',
      'FETCH_TIMEOUT',
      'The network is slow, or the remote server did not respond in time.',
      'SOURCE_TIMEOUT',
      [NEXT_ACTIONS.retryLater()],
      detail,
    );
  }

  // それ以外の TypeError（引数の誤りなど）は、ネットワークの失敗ではないので分けない。
  if (error.name !== 'TypeError' || error.message !== 'fetch failed') return undefined;

  if (causeCode && isTlsCode(causeCode)) {
    return new PdfReaderError(
      'The TLS connection to the remote host failed.',
      'FETCH_TLS',
      "The server's certificate could not be verified, or the TLS handshake failed " +
        '(an expired certificate, a name that does not match, a missing intermediate ' +
        'certificate, an untrusted or self-signed CA, or no TLS version or cipher in common). ' +
        'This is usually the configuration of the remote server, but a wrong clock on this ' +
        'machine also causes it. Trying the same URL again will not change the result.',
      'SOURCE_API_ERROR',
      [NEXT_ACTIONS.checkUrl()],
      detail,
    );
  }

  // Fetch Standard の「bad port」（port blocking）。fetch が接続を試みずに断る。URL を直すしかない。
  if (causeMessage === 'bad port') {
    return new PdfReaderError(
      `The URL uses a port that fetch refuses to connect to: ${error.message}.`,
      'BAD_PORT',
      'The Fetch Standard blocks this port ("bad port"). Use a URL with a different port.',
      'INVALID_ARGUMENT',
      [NEXT_ACTIONS.checkUrl()],
      detail,
    );
  }

  return new PdfReaderError(
    'Failed to reach the remote host.',
    'FETCH_UNREACHABLE',
    'The host refused the connection, closed it, or its name could not be resolved.',
    'SOURCE_UNAVAILABLE',
    [NEXT_ACTIONS.checkUrl(), NEXT_ACTIONS.retryLater()],
    detail,
  );
}
