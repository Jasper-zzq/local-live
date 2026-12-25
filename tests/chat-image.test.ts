import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "../server/app.js";
import { sniffChatImageMime } from "../server/room-image.js";
import { createChatKeys } from "../src/chat-crypto.js";
import { extractClipboardOrDropImages } from "../src/chat-image.js";
import { authenticatedRequest } from "./session-helper.js";

// Minimal valid 1x1 PNG binary
const MINI_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89,
]);

const MINI_WEBP = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46,
  0x1a, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50,
  0x56, 0x50, 0x38, 0x4c,
]);

test("sniffChatImageMime 严格识别 PNG / JPEG / GIF / WebP 魔数并拒绝 SVG 与 HTML", () => {
  assert.equal(sniffChatImageMime(MINI_PNG), "image/png");
  assert.equal(sniffChatImageMime(MINI_WEBP), "image/webp");
  assert.equal(
    sniffChatImageMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])),
    "image/jpeg",
  );
  assert.equal(
    sniffChatImageMime(new TextEncoder().encode("GIF89a\x01\x00\x01\x00\x80\x00\x00")),
    "image/gif",
  );

  // SVG / HTML / script payloads must never pass as chat images
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const html = new TextEncoder().encode("<!doctype html><html><body>xss</body></html>");
  assert.equal(sniffChatImageMime(svg), null);
  assert.equal(sniffChatImageMime(html), null);
  assert.equal(sniffChatImageMime(new Uint8Array([0x89, 0x50, 0x4e])), null);
});

test("聊天图片上传与读取接口鉴权、魔数拦截与安全响应头校验", async () => {
  // Unauthenticated upload rejected with 401
  const unauth = await app.request("http://localhost/api/room/image", {
    method: "POST",
    body: MINI_PNG,
  });
  assert.equal(unauth.status, 401);

  // SVG upload disguised as image/png rejected with 415
  const svgRes = await authenticatedRequest("http://localhost/api/room/image", {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
  });
  assert.equal(svgRes.status, 415);

  // Valid PNG upload succeeds (>1MB bodyLimit middleware does not block /api/room/image)
  const upRes = await authenticatedRequest("http://localhost/api/room/image", {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: MINI_PNG,
  });
  assert.equal(upRes.status, 200);
  const meta = (await upRes.json()) as { id: string; url: string; mime: string; size: number };
  assert.match(meta.url, /^\/api\/room\/image\/[a-f0-9-]{36}$/);
  assert.equal(meta.mime, "image/png");
  assert.equal(meta.size, MINI_PNG.byteLength);

  // Reading uploaded image returns exact bytes + nosniff + sandbox CSP
  const getRes = await authenticatedRequest(`http://localhost${meta.url}`);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get("content-type"), "image/png");
  assert.equal(getRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(getRes.headers.get("content-security-policy") || "", /sandbox/);
  const downloaded = new Uint8Array(await getRes.arrayBuffer());
  assert.deepEqual(downloaded, MINI_PNG);
});

test("端到端加密聊天支持纯截图、图文混排及向后兼容纯文本，并拦截非法外链图片", () => {
  const alice = createChatKeys();
  const bob = createChatKeys();
  const validImg = {
    url: "/api/room/image/123e4567-e89b-12d3-a456-426614174000",
    width: 1440,
    height: 900,
  };

  // 1. Pure screenshot (no text caption)
  const pureImgBox = alice.sealRich({ text: "", images: [validImg] }, bob.publicKey);
  const openedPure = bob.openRich(pureImgBox, alice.publicKey);
  assert.deepEqual(openedPure, { text: "", images: [validImg] });
  assert.equal(bob.open(pureImgBox, alice.publicKey), "[图片]");

  // 2. Screenshot + caption with @mention
  const mixedBox = alice.sealRich({ text: "  @科学家 帮我看下这张截图  ", images: [validImg] }, bob.publicKey);
  const openedMixed = bob.openRich(mixedBox, alice.publicKey);
  assert.deepEqual(openedMixed, {
    text: "@科学家 帮我看下这张截图",
    images: [validImg],
  });

  // 3. Plain text backwards compatibility
  const textBox = alice.seal("晚上好", bob.publicKey);
  assert.deepEqual(bob.openRich(textBox, alice.publicKey), { text: "晚上好" });
  assert.equal(bob.open(textBox, alice.publicKey), "晚上好");

  // 4. Forged external URL or oversized image array inside ciphertext must be rejected
  const forgedExternal = alice.seal(
    `\0IMG:${JSON.stringify({ text: "hi", images: [{ url: "https://evil.example/a.png", width: 100, height: 100 }] })}`,
    bob.publicKey,
  );
  assert.equal(bob.openRich(forgedExternal, alice.publicKey), null);

  const tooManyImages = alice.seal(
    `\0IMG:${JSON.stringify({ text: "", images: [validImg, validImg, validImg, validImg, validImg] })}`,
    bob.publicKey,
  );
  assert.equal(bob.openRich(tooManyImages, alice.publicKey), null);
});

test("extractClipboardOrDropImages 从粘贴或拖拽 DataTransfer 提取截图文件", () => {
  const screenshot = new File([MINI_PNG], "clipboard.png", { type: "image/png" });
  const txtFile = new File(["hello"], "note.txt", { type: "text/plain" });

  const fromItems = extractClipboardOrDropImages({
    items: [
      { kind: "string", type: "text/plain", getAsFile: () => null },
      { kind: "file", type: "image/png", getAsFile: () => screenshot },
    ],
    files: [],
  } as unknown as DataTransfer);
  assert.equal(fromItems.length, 1);
  assert.equal(fromItems[0]?.name, "clipboard.png");

  const fromFiles = extractClipboardOrDropImages({
    items: [],
    files: [txtFile, screenshot],
  } as unknown as DataTransfer);
  assert.equal(fromFiles.length, 1);
  assert.equal(fromFiles[0]?.name, "clipboard.png");
});
