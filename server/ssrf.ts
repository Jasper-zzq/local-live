import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import type { Readable } from "node:stream";
import axios, { type AxiosResponse } from "axios";

export type DnsLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

function isBlockedIpv4Parts(a: number, b: number, c: number, _d: number): boolean {
  if ([a, b, c, _d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT & cloud metadata)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved/broadcast
  return false;
}

function expandIpv6ToWords(rawIp: string): number[] | null {
  const zoneStripped = rawIp.split("%")[0].toLowerCase();
  // Handle dotted IPv4 tail in IPv6 (e.g., ::ffff:127.0.0.1)
  let working = zoneStripped;
  const lastColon = working.lastIndexOf(":");
  if (lastColon >= 0 && working.slice(lastColon + 1).includes(".")) {
    const v4Part = working.slice(lastColon + 1);
    const nums = v4Part.split(".").map(Number);
    if (nums.length !== 4 || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((nums[0] << 8) | nums[1]).toString(16);
    const lo = ((nums[2] << 8) | nums[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const doubleParts = working.split("::");
  if (doubleParts.length > 2) return null;
  const head = doubleParts[0] ? doubleParts[0].split(":") : [];
  const tail = doubleParts.length === 2 && doubleParts[1] ? doubleParts[1].split(":") : [];
  const missing = doubleParts.length === 2 ? 8 - (head.length + tail.length) : 0;
  if (missing < 0 || (doubleParts.length === 1 && head.length !== 8)) return null;

  const full = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (full.length !== 8) return null;
  const words = full.map((part) => (/^[0-9a-f]{1,4}$/.test(part) ? parseInt(part, 16) : NaN));
  return words.some(Number.isNaN) ? null : words;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const clean = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const family = isIP(clean);
  if (family === 4) {
    const parts = clean.split(".").map(Number);
    if (parts.length !== 4) return true;
    return isBlockedIpv4Parts(parts[0], parts[1], parts[2], parts[3]);
  }
  if (family === 6) {
    const words = expandIpv6ToWords(clean);
    if (!words) return true;
    const allZero = words.slice(0, 7).every((w) => w === 0);
    if (allZero && (words[7] === 0 || words[7] === 1)) return true; // :: or ::1
    // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
    const isV4Mapped =
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      (words[5] === 0xffff || words[5] === 0);
    // NAT64 well-known prefix 64:ff9b::/96
    const isNat64 =
      words[0] === 0x0064 &&
      words[1] === 0xff9b &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0;
    if (isV4Mapped || isNat64) {
      const a = (words[6] >> 8) & 0xff;
      const b = words[6] & 0xff;
      const c = (words[7] >> 8) & 0xff;
      const d = words[7] & 0xff;
      return isBlockedIpv4Parts(a, b, c, d);
    }
    if ((words[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local
    if ((words[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
    if ((words[0] & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    if (words[0] === 0x2001 && words[1] === 0x0db8) return true; // 2001:db8::/32 Documentation
    return false;
  }
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!lower) return true;
  if (BLOCKED_HOSTNAMES.has(lower)) return true;
  if (
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".lan") ||
    lower.endsWith(".home.arpa")
  ) {
    return true;
  }
  // Block numeric/octal/hex IPv4 obfuscation like 2130706433 or 0x7f000001
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(lower)) return true;
  return false;
}

const defaultDnsLookup: DnsLookupFn = (hostname) =>
  dns.lookup(hostname, { all: true, verbatim: true });

export async function assertSafeExternalUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<{ url: URL; addresses: Array<{ address: string; family: 4 | 6 }> }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("请输入完整的 http:// 或 https:// 网址");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("仅支持 http:// 或 https:// 网页与媒体链接");
  }
  if (url.username || url.password) {
    throw new Error("链接不能包含账号或密码信息");
  }

  const rawHost = url.hostname.replace(/^\[|\]$/g, "");
  if (isBlockedHostname(rawHost)) {
    throw new Error("禁止访问本机或内网受保护地址");
  }

  const literalFamily = isIP(rawHost);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIpAddress(rawHost)) {
      throw new Error("禁止访问本机或内网 IP 地址");
    }
    return {
      url,
      addresses: [{ address: rawHost, family: literalFamily as 4 | 6 }],
    };
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await lookupFn(rawHost);
  } catch {
    throw new Error(`无法解析域名 ${rawHost}，请检查网址是否正确`);
  }
  if (!resolved.length) {
    throw new Error(`域名 ${rawHost} 未返回有效地址`);
  }

  const safeAddresses: Array<{ address: string; family: 4 | 6 }> = [];
  for (const entry of resolved) {
    const family = (entry.family === 6 || isIP(entry.address) === 6 ? 6 : 4) as 4 | 6;
    if (isBlockedIpAddress(entry.address)) {
      throw new Error("该域名指向内网或受保护地址，已拦截访问");
    }
    safeAddresses.push({ address: entry.address, family });
  }

  return { url, addresses: safeAddresses };
}

function createPinnedAgents(addresses: Array<{ address: string; family: 4 | 6 }>) {
  const pinnedLookup = (
    _hostname: string,
    options: unknown,
    callback?: (
      err: NodeJS.ErrnoException | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number,
    ) => void,
  ) => {
    const cb = typeof options === "function" ? (options as typeof callback) : callback;
    const opts = typeof options === "object" && options !== null ? (options as { all?: boolean; family?: number }) : {};
    const filtered =
      opts.family === 4 || opts.family === 6
        ? addresses.filter((a) => a.family === opts.family)
        : addresses;
    const pool = filtered.length ? filtered : addresses;
    if (opts.all) {
      cb?.(null, pool);
    } else {
      cb?.(null, pool[0].address, pool[0].family);
    }
  };

  return {
    httpAgent: new http.Agent({ lookup: pinnedLookup as any, keepAlive: false }),
    httpsAgent: new https.Agent({ lookup: pinnedLookup as any, keepAlive: false }),
  };
}

export interface SafeStreamOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRedirects?: number;
  decompress?: boolean;
  lookupFn?: DnsLookupFn;
}

export async function safeUpstreamGetStream(
  initialUrl: string,
  options: SafeStreamOptions = {},
): Promise<{ response: AxiosResponse<Readable>; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 15000;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { url, addresses } = await assertSafeExternalUrl(currentUrl, options.lookupFn);
    const { httpAgent, httpsAgent } = createPinnedAgents(addresses);

    const response = await axios.get<Readable>(url.href, {
      responseType: "stream",
      signal: options.signal,
      timeout: timeoutMs,
      decompress: options.decompress ?? true,
      maxRedirects: 0,
      maxContentLength: Infinity,
      httpAgent,
      httpsAgent,
      headers: options.headers,
      validateStatus: () => true,
    });

    if (
      response.status >= 300 &&
      response.status < 400 &&
      typeof response.headers.location === "string" &&
      response.headers.location.trim()
    ) {
      response.data?.destroy?.();
      if (hop === maxRedirects) {
        throw new Error("网页重定向次数过多");
      }
      currentUrl = new URL(response.headers.location.trim(), url.href).href;
      continue;
    }

    return { response, finalUrl: url.href };
  }

  throw new Error("无法连接到目标地址");
}
