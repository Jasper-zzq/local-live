// A host may send a cover from a supported music CDN, never an arbitrary
// address for listeners to load from their own network.
const coverDomains = [
  "hdslb.com", "biliimg.com", "music.126.net", "music.163.com", "gtimg.cn", "qpic.cn",
  "kugou.com", "kgimg.com", "kuwo.cn", "5sing.com", "qianqian.com", "taihe.com",
  "missevan.com", "maoer.com", "ksapisrv.com", "kwaicdn.com", "yximgs.com", "gifshow.com",
  "yinyuetai.com", "audiomack.com", "audiomackcdn.com", "ytimg.com", "ggpht.com",
];

export function studioArtwork(item: { artwork?: unknown; coverImg?: unknown; avatar?: unknown }) {
  const raw = item.artwork || item.coverImg || item.avatar;
  if (typeof raw !== "string" || raw.length > 2048 || !/^(https?:)?\/\//i.test(raw)) return;
  try {
    const url = new URL(raw.replace("{size}", "400").replace(/^\/\//, "https://"));
    if (url.username || url.password || url.port) return;
    if (!coverDomains.some(domain => url.hostname === domain || url.hostname.endsWith("." + domain))) return;
    url.protocol = "https:";
    return url.href;
  } catch {
    return;
  }
}
