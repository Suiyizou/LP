import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { OFFICIAL_HOSTS } from "../carriers.js";

export interface NavigationPolicyOptions {
  mode: "official-only" | "public-https";
  allowLocalhost?: boolean;
  extraHosts?: string[];
}

export async function assertNavigableUrl(rawUrl: string, options: NavigationPolicyOptions): Promise<URL> {
  const url = new URL(rawUrl);
  if (options.allowLocalhost && ["http:", "https:"].includes(url.protocol) && isLoopbackName(url.hostname)) {
    return url;
  }
  if (url.protocol !== "https:") {
    throw new Error("Browser navigation only allows public HTTPS URLs");
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (isLocalName(hostname)) throw new Error("Local and private hosts are blocked");
  if (options.mode === "official-only" && !hostMatches(hostname, [...OFFICIAL_HOSTS, ...(options.extraHosts ?? [])])) {
    throw new Error(`Host is outside the official carrier allowlist: ${hostname}`);
  }
  const addresses = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error(`Host resolves to a private or unavailable address: ${hostname}`);
  }
  return url;
}

function hostMatches(hostname: string, allowed: string[]): boolean {
  return allowed.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

function isLocalName(hostname: string): boolean {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local") || isPrivateAddress(hostname);
}

function isLoopbackName(hostname: string): boolean {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1" || hostname === "::1";
}

function isPrivateAddress(address: string): boolean {
  const value = address.toLowerCase();
  if (value === "::1" || value === "0:0:0:0:0:0:0:1") return true;
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80:")) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (!match) return false;
  const first = Number(match[1]);
  const second = Number(match[2]);
  return first === 10
    || first === 127
    || first === 0
    || (first === 169 && second === 254)
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 100 && second >= 64 && second <= 127);
}
