import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { app } from "./app.js";
import { secureListener } from "./https.js";
import { allowedClient, externalHost, httpsHost, lanAddresses, lanEnabled } from "./access.js";
import { attachRoom } from "./room.js";
import { startMenuLyrics } from "./menu-lyrics-native.js";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const port = Number(process.env.PORT || 3210);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.once(signal, () => process.exit(0));

const secure = httpsHost ? secureListener(httpsHost, externalHost, Number(process.env.MUSIC_PORT || port),
  process.env.MUSIC_TLS_DIR || "/run/music-tls") : null;
const server = secure?.server ?? createServer();
if (!secure) server.on("connection", (socket) => {
  if (!allowedClient(socket.remoteAddress || "")) socket.destroy();
});
const api = getRequestListener(app.fetch);
if (process.env.NODE_ENV === "production") {
  app.use("/*", serveStatic({ root: "./dist" }));
  server.on("request", api);
} else {
  const { createServer: createVite } = await import("vite");
  const vite = await createVite({
    server: { middlewareMode: true, hmr: { server } },
    appType: "spa",
  });
  server.on("request", (req, res) => {
    if (req.url?.startsWith("/api/")) void api(req, res);
    else vite.middlewares(req, res);
  });
}
attachRoom(server);
(secure?.listener ?? server).listen(port, lanEnabled ? "0.0.0.0" : "127.0.0.1", () => {
  if (secure) return console.log(`Music Web: ${secure.destination}`);
  console.log(`Music Web: http://127.0.0.1:${port}`);
  for (const address of lanAddresses) console.log(`局域网一起听: http://${address}:${port}`);
  startMenuLyrics(port);
});
