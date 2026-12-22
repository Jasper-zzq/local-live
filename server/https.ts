import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createTcpServer } from "node:net";
import { join } from "node:path";
import { X509Certificate } from "node:crypto";
import { allowedClient } from "./access.js";
import { legacyPage } from "./legacy-page.js";

// Certificate volumes are mounted read-only. Never serve a different hostname,
// or fall back to plain HTTP if the certificate or private key is missing.
export function secureListener(host: string, ip: string, port: number, directory: string) {
  if (!/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(host) || !ip)
    throw new Error("请配置有效的 HTTPS 主机名和内网 IP");
  const address = host + (port === 443 ? "" : ":" + port);
  const destination = "https://" + address + "/";
  const readPair = () => {
    const cert = readFileSync(join(directory, "fullchain.pem"));
    const leaf = new X509Certificate(cert);
    if (!leaf.checkHost(host) || Date.parse(leaf.validTo) <= Date.now())
      throw new Error("证书已过期或域名不匹配");
    return { cert, key: readFileSync(join(directory, "privkey.pem")), minVersion: "TLSv1.2" as const };
  };
  let pair = readPair();
  const server = createHttpsServer(pair);
  const reload = setInterval(() => {
    try {
      const next = readPair();
      if (next.cert.equals(pair.cert) && next.key.equals(pair.key)) return;
      server.setSecureContext(next);
      pair = next;
      console.log("HTTPS 证书已更新");
    } catch { console.error("无法更新 HTTPS 证书，继续使用上一份证书"); }
  }, 15 * 60 * 1000);
  reload.unref();

  // Only the former IP origin can read its localStorage. No application
  // handlers, API routes or WebSocket upgrades are attached to this listener.
  const page = legacyPage(destination);
  const legacy = createHttpServer({ headersTimeout: 10000 }, (req, res) => {
    res.setHeader("Connection", "close");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (req.method !== "GET" || req.headers.upgrade || (req.url !== "/" && req.url !== "/backup"))
      return res.writeHead(404).end();
    if (req.headers.host === address) return res.writeHead(302, { Location: destination }).end();
    if (req.headers.host !== ip + ":" + port) return res.writeHead(403).end();
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "X-Content-Type-Options": "nosniff",
    }).end(page);
  });
  // The old bookmarks and the TLS endpoint share one published port. Replay
  // the first chunk to the selected native parser, including partial handshakes.
  const listener = createTcpServer(socket => {
    if (!allowedClient(socket.remoteAddress || "")) return socket.destroy();
    const drop = () => socket.destroy();
    socket.once("error", drop);
    socket.setTimeout(10000, drop);
    socket.once("data", chunk => {
      socket.setTimeout(0);
      socket.off("timeout", drop);
      socket.pause();
      socket.unshift(chunk);
      if (chunk[0] === 0x16) server.emit("connection", socket);
      else {
        legacy.emit("connection", socket);
        socket.resume();
      }
    });
  });
  listener.on("close", () => {
    clearInterval(reload);
    legacy.close();
    server.close();
  });
  return { server, listener, destination };
}
