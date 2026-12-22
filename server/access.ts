import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";

export const lanEnabled = process.env.NODE_ENV === "production" && process.env.MUSIC_LAN === "1";
function privateAddress(address: string) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
}

export const lanAddresses = lanEnabled
  ? Object.values(networkInterfaces()).flatMap((entries) =>
      (entries || []).filter(({ family, internal, address }) =>
        family === "IPv4" && !internal && privateAddress(address)
      ).map(({ address }) => address))
  : [];

// Docker sees its bridge address. Accept the explicitly published LAN host as well.
export const httpsHost = lanEnabled ? process.env.MUSIC_HTTPS_HOST || "" : "";
export const externalHost = process.env.MUSIC_LAN_HOST || "";
if (lanEnabled && isIPv4(externalHost) && privateAddress(externalHost) && !lanAddresses.includes(externalHost))
  lanAddresses.push(externalHost);

export function isLocal(host: string) {
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost", "[::1]"].includes(host);
}

export function allowedHost(host: string) {
  return httpsHost ? host === httpsHost : isLocal(host) || lanAddresses.includes(host);
}

export function allowedClient(address: string) {
  return isLocal(address) || (lanEnabled && privateAddress(address));
}
