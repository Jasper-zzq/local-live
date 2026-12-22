// Keep existing browser data on-device. The generated JSON is compatible with
// parseLibraryBackup, including lyric bindings, without booting the old app.
export function legacyPage(destination: string) {
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>音乐室已启用 HTTPS</title>
<style>
body{margin:0;background:#191a1c;color:#fafafa;font:16px/1.65 system-ui,sans-serif}
main{max-width:460px;margin:12vh auto;padding:24px}small{font-weight:750;letter-spacing:2px;color:#ff826c}
h1{font-size:26px}p{color:#c4c4c5}a,button{display:inline-block;margin:8px 8px 0 0;border-radius:8px;border:0;
font:inherit;font-weight:600;cursor:pointer;padding:10px 16px;text-decoration:none;background:#ff755e;color:#151515}
button{background:#37383a;color:white}button[hidden]{display:none}
</style>
<main><small>MUSIC WEB</small><h1>音乐室已启用 HTTPS</h1>
<p id="help">正在检查这个浏览器的旧歌单…</p>
<button id="download" hidden>导出旧歌单</button><a href="${destination}">进入音乐室 →</a>
</main>
<script>
const help = document.getElementById("help");
const download = document.getElementById("download");
try {
  const library = JSON.parse(localStorage.getItem("music-web:library:v1") || "null");
  const prefs = JSON.parse(localStorage.getItem("music-web:lyric-preferences:v1") || "null");
  const lyricBindings = prefs?.bindings || {};
  if (!library && !Object.keys(lyricBindings).length) {
    help.textContent = "这个浏览器里没有旧歌单。";
    if (location.pathname === "/") location.replace("${destination}");
  } else {
    help.textContent = "先导出歌单、收藏、队列和关联歌词，再进入新地址，打开「设置 → 数据与备份 → 恢复备份」。本地音频需要重新导入。旧数据会留在此浏览器中。";
    download.hidden = false;
    download.onclick = () => {
      const data = {version:1,playlists:[],...library,lyricBindings};
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
      a.download = "music-web-http-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href),30000);
    };
  }
} catch { help.textContent = "旧数据暂时无法读取，请保留浏览器中的网站数据。"; }
</script></html>`;
}
