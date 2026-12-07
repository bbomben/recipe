import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_BYTES = 3_000_000;

/** The site put a bot check (Cloudflare and the like) in front of the page. */
export class BlockedError extends Error {
  constructor() {
    super("This site blocks automatic imports.");
  }
}

/** Not a public web address; nobody should fetch it. */
export class NotPublicError extends Error {}

/** Bot walls that answer with an ordinary status but no recipe. */
const CHALLENGE = /<title>\s*(just a moment|attention required|access denied|verifying you are human|are you a robot|pardon our interruption)|captcha-delivery\.com|_incapsula_resource|px-captcha|cf-chl-|challenge-platform/i;

function isPrivate(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivate(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

async function assertPublic(url: URL) {
  if (!/^https?:$/.test(url.protocol)) throw new NotPublicError("Only web links are supported.");
  const addrs = await lookup(url.hostname, { all: true }).catch(() => {
    throw new NotPublicError("Couldn't find that site.");
  });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address))) {
    throw new NotPublicError("That address isn't reachable.");
  }
}

/** Fetch a public web page's HTML, following up to 5 redirects. */
export async function fetchPage(input: string): Promise<{ html: string; finalUrl: string }> {
  let url = new URL(input);
  for (let hop = 0; hop < 6; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36",
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-US,en;q=0.9",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("The site redirected nowhere.");
      url = new URL(loc, url);
      continue;
    }
    // Cloudflare, Akamai, DataDome, Sucuri and the like answer bots with
    // 401/403/429, or 503 with a challenge page.
    if (res.headers.get("cf-mitigated") === "challenge" || [401, 403, 429].includes(res.status)) {
      throw new BlockedError();
    }
    if (res.status === 503 && /cloudflare|akamai|sucuri|datadome/i.test(res.headers.get("server") ?? "")) {
      throw new BlockedError();
    }
    if (!res.ok) throw new Error(`The site answered ${res.status}.`);
    const reader = res.body?.getReader();
    if (!reader) throw new Error("Empty page.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) break;
      chunks.push(value);
    }
    reader.cancel().catch(() => {});
    const html = new TextDecoder().decode(Buffer.concat(chunks));
    if (CHALLENGE.test(html.slice(0, 20_000)) && !/application\/ld\+json/i.test(html)) throw new BlockedError();
    return { html, finalUrl: url.toString() };
  }
  throw new Error("Too many redirects.");
}
