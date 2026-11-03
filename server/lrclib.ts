import axios from "axios";
let availableAt = 0;
let queue = Promise.resolve();
const cache = new Map<string, { expires: number; data: any }>();

export async function callLrclib(method: string, input: unknown) {
  const path = method === "search" && typeof input === "string" && input.trim() && input.length <= 200
    ? `/search?q=${encodeURIComponent(input.trim())}`
    : method === "getLyric" && /^(0|[1-9]\d{0,12})$/.test(String(input))
      ? `/get/${input}` : null;
  if (!path) throw new Error("歌词请求参数错误");
  const cached = cache.get(path);
  if (cached && cached.expires > Date.now()) return cached.data;
  const task = queue.then(async () => {
    if (Date.now() < availableAt) throw new Error("LRCLIB 暂时限流，请稍后再试");
    try {
      const response = await axios.get(`https://lrclib.net/api${path}`, {
        timeout: 12000, maxContentLength: 4 * 1024 * 1024,
        headers: { "User-Agent": "CustomMusic/1.0 (https://github.com/Jasper-zzq/custom-music)" },
      });
      const map = (item: any) => ({ id: item.id, title: item.trackName, artist: item.artistName,
        album: item.albumName, duration: item.duration, source: "lrclib",
        synced: Boolean(item.syncedLyrics), instrumental: Boolean(item.instrumental) });
      if (method === "search" && !Array.isArray(response.data)) throw new Error("LRCLIB 返回格式错误");
      const data = method === "search"
        ? { data: response.data.filter((item: any) => !item.instrumental).slice(0, 20).map(map) }
        : { rawLrc: response.data.syncedLyrics || response.data.plainLyrics || "" };
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(path, { expires: Date.now() + 300000, data });
      return data;
    } catch (error) {
      if (axios.isAxiosError(error) && [429, 503].includes(error.response?.status || 0)) {
        const retry = error.response?.headers["retry-after"];
        const seconds = Number(retry);
        const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(retry)) - Date.now();
        availableAt = Date.now() + Math.max(1000, Number.isFinite(delay) ? delay : 60000);
        throw new Error("LRCLIB 暂时限流或繁忙，请稍后再试");
      }
      throw error;
    }
  });
  // Serialize requests and leave a small gap, including failed requests.
  queue = task.then(() => {}, () => {}).then(() => new Promise((resolve) => setTimeout(resolve, 250)));
  return task;
}
