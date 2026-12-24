import assert from "node:assert/strict";
import test from "node:test";
import {
  extractMediaExtension,
  isHlsMimeOrUrl,
  isSupportedLocalFile,
  isSupportedUploadMime,
  mediaFormatBadge,
  normalizeMediaMime,
} from "../shared/media-formats.js";
import { assertSafeExternalUrl, isBlockedIpAddress } from "../server/ssrf.js";
import {
  detectMagicMediaMime,
  extractCandidatesFromHtml,
  normalizeUserSubmittedUrl,
} from "../server/web-extractor.js";

test("本地音乐与共享上传支持 MP4 / MP3 / M4A / FLAC / WAV / OGG / OPUS / WebM / MOV / MKV / AIFF 多格式", () => {
  for (const name of [
    "live.mp4",
    "song.mp3",
    "track.m4a",
    "lossless.flac",
    "master.wav",
    "voice.ogg",
    "podcast.opus",
    "clip.webm",
    "concert.mkv",
    "stage.mov",
    "studio.aiff",
    "memo.caf",
    "mobile.3gp",
    "radio.aac",
  ]) {
    assert.equal(isSupportedLocalFile({ name, type: "" }), true, `应支持 ${name}`);
  }

  assert.equal(isSupportedLocalFile({ name: "readme.pdf", type: "application/pdf" }), false);
  assert.equal(isSupportedLocalFile({ name: "cover.png", type: "image/png" }), false);
  assert.equal(isSupportedLocalFile({ name: "page.html", type: "text/html" }), false);

  // Preserve real container MIME so X-Content-Type-Options: nosniff never breaks MP4/WebM playback
  assert.equal(normalizeMediaMime("video/mp4", "mv.mp4"), "video/mp4");
  assert.equal(normalizeMediaMime("", "mv.mp4"), "video/mp4");
  assert.equal(normalizeMediaMime("video/mp4", "voice.m4a"), "audio/mp4");
  assert.equal(normalizeMediaMime("application/octet-stream", "clip.webm"), "video/webm");
  assert.equal(normalizeMediaMime("application/ogg", "bgm.ogg"), "audio/ogg");
  assert.equal(isSupportedUploadMime("video/mp4"), true);
  assert.equal(isSupportedUploadMime("video/webm"), true);
  assert.equal(isSupportedUploadMime("video/quicktime"), true);
  assert.equal(isSupportedUploadMime("audio/flac"), true);
  assert.equal(isSupportedUploadMime("application/vnd.apple.mpegurl"), false);

  assert.equal(mediaFormatBadge("video/mp4", "https://cdn.example.com/a/b.mp4?token=1"), "MP4");
  assert.equal(mediaFormatBadge("audio/mp4", "https://cdn.example.com/a/b.m4a"), "M4A");
  assert.equal(mediaFormatBadge("audio/flac", "demo.flac"), "FLAC");
  assert.equal(isHlsMimeOrUrl("application/vnd.apple.mpegurl", "https://example.com/live"), true);
  assert.equal(extractMediaExtension("https://example.com/path/stream.m3u8?auth=xyz"), "m3u8");
});

test("SSRF 零信任守卫拦截本机、内网 IPv4/IPv6、云元数据与 DNS 重绑定", async () => {
  for (const blocked of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.100",
    "169.254.169.254",
    "100.64.10.2",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:192.168.0.1",
    "64:ff9b::7f00:1",
  ]) {
    assert.equal(isBlockedIpAddress(blocked), true, `应拦截 ${blocked}`);
  }

  assert.equal(isBlockedIpAddress("93.184.216.34"), false);
  assert.equal(isBlockedIpAddress("2606:2800:220:1:248:1893:25c8:1946"), false);

  await assert.rejects(() => assertSafeExternalUrl("http://localhost:3000/a.mp3"));
  await assert.rejects(() => assertSafeExternalUrl("http://127.0.0.1/a.mp3"));
  await assert.rejects(() => assertSafeExternalUrl("http://169.254.169.254/latest/meta-data/"));
  await assert.rejects(() => assertSafeExternalUrl("http://nas.local/music.flac"));
  await assert.rejects(() => assertSafeExternalUrl("http://2130706433/secret"));
  await assert.rejects(() => assertSafeExternalUrl("file:///etc/passwd"));
  await assert.rejects(() => assertSafeExternalUrl("https://user:pass@example.com/a.mp3"));

  // Simulate DNS rebinding where a public domain resolves to a private IP
  await assert.rejects(() =>
    assertSafeExternalUrl("https://rebind.example.com/song.mp3", async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "192.168.1.5", family: 4 },
    ]),
  );

  const ok = await assertSafeExternalUrl("https://media.example.com/song.mp4", async () => [
    { address: "93.184.216.34", family: 4 },
  ]);
  assert.equal(ok.url.href, "https://media.example.com/song.mp4");
  assert.equal(ok.addresses[0].address, "93.184.216.34");
});

test("网页分享文案 URL 提取、文件头 Magic Bytes 嗅探与 HTML 五层音视频提取", () => {
  assert.equal(
    normalizeUserSubmittedUrl("【现场版晴天】 https://cdn.example.com/live/sunny.mp4?hq=1，快听！"),
    "https://cdn.example.com/live/sunny.mp4?hq=1",
  );
  assert.equal(
    normalizeUserSubmittedUrl("分享链接：https://cdn.example.com/music/晴天-现场.mp3。"),
    "https://cdn.example.com/music/晴天-现场.mp3",
  );
  assert.equal(
    normalizeUserSubmittedUrl("media.example.com/audio/track.mp3"),
    "https://media.example.com/audio/track.mp3",
  );

  assert.equal(detectMagicMediaMime(Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00")), "audio/mpeg");
  assert.equal(detectMagicMediaMime(Buffer.from("fLaC\x00\x00\x00\x22")), "audio/flac");
  assert.equal(detectMagicMediaMime(Buffer.from("OggS\x00\x02\x00\x00")), "audio/ogg");
  assert.equal(detectMagicMediaMime(Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ")), "audio/wav");
  assert.equal(detectMagicMediaMime(Buffer.from("\x00\x00\x00\x18ftypM4A \x00\x00")), "audio/mp4");
  assert.equal(detectMagicMediaMime(Buffer.from("\x00\x00\x00\x18ftypisom\x00\x00")), "video/mp4");
  assert.equal(detectMagicMediaMime(Buffer.from("#EXTM3U\n#EXT-X-VERSION:3")), "application/vnd.apple.mpegurl");
  assert.equal(detectMagicMediaMime(Buffer.from("<!DOCTYPE html><html>")), "text/html");

  const sampleHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>深夜电台 · 独立音乐特辑</title>
        <meta property="og:site_name" content="星河播客" />
        <meta property="og:image" content="/covers/ep42.jpg" />
        <meta property="og:audio" content="https://audio.example.com/ep42-main.m4a" />
        <meta property="og:video" content="https://example.com/embed/player" />
        <meta property="og:video:type" content="text/html" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "PodcastEpisode",
            "name": "第42期：海风与合成器",
            "duration": "PT4M15S",
            "author": { "@type": "Person", "name": "DJ Nova" },
            "contentUrl": "https://audio.example.com/ep42-hq.mp3"
          }
        </script>
      </head>
      <body>
        <video poster="/covers/mv.jpg" title="现场版 MV">
          <source src="/media/live-session.mp4?quality=1080" type="video/mp4" />
        </video>
        <a href="https://dl.example.com/bonus-track.flac">无损花絮下载</a>
        <script>
          window.__INITIAL_DATA__ = {
            "playUrl": "https:\\/\\/stream.example.com\\/encore.webm?sig=abc\\u0026exp=999",
            "hls": "https://stream.example.com/live/index.m3u8"
          };
        </script>
      </body>
    </html>
  `;

  const parsed = extractCandidatesFromHtml(sampleHtml, "https://podcast.example.com/episodes/42");
  assert.equal(parsed.pageTitle, "深夜电台 · 独立音乐特辑");
  assert.equal(parsed.siteName, "星河播客");
  assert.equal(parsed.pageArtwork, "https://podcast.example.com/covers/ep42.jpg");

  const urls = parsed.candidates.map((c) => c.url);
  assert.ok(urls.includes("https://audio.example.com/ep42-main.m4a"), "应提取 og:audio");
  assert.ok(!urls.includes("https://example.com/embed/player"), "应过滤 text/html 嵌入播放器");
  assert.ok(urls.includes("https://audio.example.com/ep42-hq.mp3"), "应提取 JSON-LD contentUrl");
  assert.ok(
    urls.includes("https://podcast.example.com/media/live-session.mp4?quality=1080"),
    "应提取 <video><source> 相对路径 MP4",
  );
  assert.ok(urls.includes("https://dl.example.com/bonus-track.flac"), "应提取 <a href> FLAC 链接");
  assert.ok(
    urls.includes("https://stream.example.com/encore.webm?sig=abc&exp=999"),
    "应提取内联脚本转义 playUrl WebM",
  );
  assert.ok(urls.includes("https://stream.example.com/live/index.m3u8"), "应提取内联脚本 HLS .m3u8");

  const ldItem = parsed.candidates.find((c) => c.url === "https://audio.example.com/ep42-hq.mp3");
  assert.equal(ldItem?.title, "第42期：海风与合成器");
  assert.equal(ldItem?.artist, "DJ Nova");
  assert.equal(ldItem?.duration, 255);
});
