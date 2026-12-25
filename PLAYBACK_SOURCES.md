# Music Web 播放源

项目启用 **11 个在线播放音源**（默认使用 Bilibili，包含 9 个国内直连音源），外加 **6 个独立推荐歌单目录** 和 **8 个歌词补全来源**（含 5 个国内主流平台歌词源与独立接入的 LRCLIB）。本地文件和聊天室跟听走各自的播放流程。

## 在线播放音源

| 来源与插件版本 | source | 搜索范围 | 解析所需数据 |
| --- | --- | --- | --- |
| [Bilibili 0.3.0](vendor/bilibili.cjs) | `bilibili` | 歌曲、专辑、UP 主 | 保留 `bvid` 或 `aid` 和分 P 的 `cid`。优先取 DASH 音轨，缺少时尝试 `durl` |
| [QQ 音乐 0.1.0](vendor/qq.cjs) | `qq` | 歌曲、专辑、歌手、歌单、歌词 | 保留 `songmid` 与可选 `vid` / `mediaMid`。免登录默认直连官方轻量 MV 原唱音轨流，无 MV 曲目自动回退多源原唱匹配，自带官方同步 LRC 歌词与公开歌单导入（亦可选填个人网页版 Cookie 直出纯音频） |
| [网易云音乐 0.1.0](vendor/netease.cjs) | `netease` | 歌曲、专辑、歌单、歌手、歌词 | 搜索过滤非 VIP 完整可播曲目；使用 `id` 请求官方直链并拦截 30 秒试听片段，自带同步 LRC 歌词、榜单、歌单导入与评论 |
| [千千音乐 0.1.0](vendor/qianqian.cjs) | `qianqian` | 歌曲、专辑、歌手、歌词 | 搜索过滤免费完整曲目，保留 `TSID` 签名换取官方 MP3 直链与自带 LRC 歌词 |
| [5sing 原创 0.1.0](vendor/fivesing.cjs) | `fivesing` | 歌曲、歌单、歌词 | 保留 `songId` 与 `songType`（`yc`/`fc`/`bz`），按音质读取 320k/192k/128k MP3 直链与动态 LRC 歌词，支持推荐歌单与导入 |
| [酷狗 MV 0.1.0](vendor/kugou_mv.cjs) | `kugou-mv` | 歌曲 | 保留 `mvhash` 获取多清晰度官方 MV 流（优先紧凑 HD/SD 音轨流以加快起播），自带酷狗同步 LRC 歌词 |
| [猫耳 FM 0.1.4](vendor/maoerfm.cjs) | `maoerfm` | 歌曲、专辑 | `id` 对应声音 ID，按音质读取 `soundurl_128` 或 `soundurl` |
| [快手 0.0.2](vendor/kuaishou.cjs) | `kuaishou` | 歌曲 | 在 `manifest` 中按音轨码率选择，缺少音轨数据时按流带宽排序 |
| [音悦台 0.0.1](vendor/yinyuetai.cjs) | `yinyuetai` | 歌曲 | 保留 `urls`，优先高档 `streamType === 1`，其次标准档 `5` |
| [Audiomack 0.0.2](vendor/audiomack.cjs) | `audiomack` | 歌曲、专辑、歌单、歌手 | 用 `id` 换取签名地址 |
| [YouTube 0.0.1](vendor/youtube.cjs) | `youtube` | 歌曲 | 按音频码率选择 `adaptiveFormats` 纯音轨，必要时尝试含声音的 `formats` |

Bilibili、网易云音乐和 Audiomack 提供排行榜。Bilibili、网易云音乐和 5sing 原创支持导入公开歌单/收藏夹。

## 推荐歌单来源

推荐歌单聚合 **9 个来源**（8 个国内直连源优先排列）：

1. **独立歌单目录（[server/sheets.ts](server/sheets.ts)）**：
   - `netease-sheet`（网易云歌单）：官方全部分类标签与热门歌单完整曲目，播放时通过 [自动匹配](server/recording-match.ts) 在 Bilibili、网易云免费曲库、千千音乐、酷狗 MV、5sing、音悦台、猫耳 FM 中优选原唱可播版本。
   - `qq-sheet`（QQ 音乐）：官方分类歌单与完整曲目列表，播放时自动匹配可播版本。
   - `kuwo`（酷我音乐）：官方热门与分类歌单，播放时自动匹配可播版本。
   - `kugou`（酷狗音乐）：官方推荐/最热/热藏歌单，播放时自动匹配可播版本。
   - `qianqian-sheet`（千千歌单）：官方分类歌单与完整曲目，播放时自动匹配可播版本。
   - `bili-list`（Bilibili 合集）：按曲风检索分 P 与合集歌单，直接通过 Bilibili 音源播放。
2. **直连插件推荐歌单**：
   - `fivesing`（5sing 原创）、`maoerfm`（猫耳 FM，优先使用歌单内未加密 `.m4a` 直链）、`audiomack`（Audiomack），曲目直接由对应音源解析播放。
3. **歌单曲目可听性自动过滤**：打开任意推荐歌单或导入在线歌单时，前端按批并发调用 `POST /api/check-track` 实测音频流可读性，自动移除无版权、限流或未匹配到音频的不可听曲目，列表仅保留可播放歌曲。

## 从搜索到播放

以下示例使用项目的 [前端请求封装](src/api.ts)，需要先登录。页码从 1 开始。

```ts
import { api, call } from "./api"

const source = "bilibili"
const page = await call(source, "search", ["夜曲", 1, "music"])
if (!page.data?.length) throw new Error("没有搜索结果")
const item = { ...page.data[0], source }
const { url, format, bitrate, codec, fallbacks } = await api("play-url", { source, item, quality: "best" })
```

1. `GET /api/providers` 列出 16 个启用的插件（10 个播放源 + 6 个纯歌词插件）。`playable` 表示插件实现了播放解析，具体歌曲能否播放还取决于上游服务。
2. `POST /api/call` 接受 `{ source, method, args }`。搜索结果位于响应的 `data.data`，上例的 `call` 已解开外层 `data`。
3. **歌单保存完整搜索项和 source**。播放器按 `source + ":" + (songmid ?? id)` 识别歌曲。只存标题和 ID 会丢失快手、音悦台、5sing 等插件需要的数据。
4. `POST /api/play-url` 默认选择最高可用音质 `best`，返回同源临时地址 `/api/media/:token` 和剩余档位 `fallbacks`。旧版默认设置 `320k` 自动升级为 `best`，手动选过的 `128k` 保留为省流量模式。旧客户端仍可向接口传入 `320k`。
5. [播放器](src/player.ts) 用 Audio 播放普通音频。支持 hls.js 的浏览器按偏好选择 HLS 起始档位，之后自适应调整。仅支持原生 HLS 时由浏览器决定档位。[媒体代理](server/media.ts) 处理上游请求头、Range 和 HLS 清单。临时地址会过期，遇到 HTTP 410 需重新解析。
6. 收藏和榜单使用 `POST /api/check-track` 检查媒体是否可读。检查通过后仍可能遇到地址失效或浏览器解码失败。

### 音质与降档

- 播放器显示当前音轨的码率和编码。优先使用音源提供的音轨参数，缺少数据时从媒体代理已转发的前 128 KiB 或本地文件中读取。只显示可确认的字段，缺失部分标为未知。可变码率显示音轨平均值或音源声明值，视频总带宽不作为音频码率。
- 加载或解码失败时，按顺序尝试同一首歌剩余的地址，尽量从失败位置继续。各地址只试一次。浏览器阻止自动播放时等待用户点击，手动切歌会取消旧曲目的重试。
- 跟听、点歌和刷新后可通过 `GET /api/media/:token/info` 获取当前音轨参数和其余档位。跟听端独立降档，仍跟随房主的进度。本地文件保持原音质，跟听端通过 `GET /api/room/audio/:id/info` 读取其音轨参数。

## 歌词来源

| 服务 | 标识 | 接入方式 |
| --- | --- | --- |
| [网易云音乐](vendor/netease.cjs) | `netease` | 综合音源插件，支持 `lyric` 搜索与原生 `getLyric` 同步 LRC |
| [QQ 音乐](vendor/qq_lyric.cjs) | `qq-lyric` | 歌词插件，搜索类型为 `lyric`，读取官方同步 LRC |
| [酷狗音乐](vendor/kugou_lyric.cjs) | `kugou-lyric` | 歌词插件，搜索类型为 `lyric`，读取官方同步 LRC |
| [酷我音乐](vendor/kuwo_lyric.cjs) | `kuwo-lyric` | 歌词插件，搜索类型为 `lyric`，秒级时间轴转换为标准 LRC |
| [咪咕音乐](vendor/migu_lyric.cjs) | `migu-lyric` | 歌词插件，搜索类型为 `lyric`，白名单校验官方 `.migu.cn` LRC |
| [歌词网](vendor/geciwang.cjs) | `geciwang` | 歌词插件，搜索类型为 `lyric`，读取 `getLyric` |
| [歌词千寻](vendor/geciqianxun.cjs) | `geciqianxun` | 歌词插件，搜索类型为 `lyric`，读取 `getLyric` |
| [LRCLIB](server/lrclib.ts) | `lrclib` | 独立接口 `POST /api/lyrics/lrclib`，优先使用同步歌词，缺失时使用纯文本 |

[歌词匹配](src/lyric-matching.ts) 优先读取当前浏览器保存的歌曲关联，再检查会话缓存和音源自带歌词（网易云音乐、千千音乐、5sing 原创、酷狗 MV 均已实现原生 `getLyric`）。补全时并行搜索[已勾选的歌词源](shared/lyric-sources.ts)，结合歌名、歌手与时长差自动优选同步歌词。手动关联会保存正文、来源、版本名称和时间偏移。

## 本地文件和跟听

- `local` 从 [IndexedDB](src/local-audio.ts) 读取音频文件，用对象 URL 播放。JSON 备份只含文件记录，不含音频本身。
- 播放本地文件时，房主浏览器通过 `PUT /api/room/audio` 临时上传当前曲目。单曲上限 128 MiB，服务端临时空间总计 512 MiB。切歌、停止或断线后释放，详见[共享音频管理](server/room-audio.ts)。
- `room` 为跟听期间的临时曲目。[聊天室](server/room.ts) 通过 `/api/room/ws` 同步曲目、队列、进度和歌词。在线歌曲复用房主的媒体地址，本地歌曲使用 `/api/room/audio/:id`。房主可分别隐藏歌名和歌词。

## 维护入口

启用列表见 [shared/sources.ts](shared/sources.ts) 与 [shared/lyric-sources.ts](shared/lyric-sources.ts)，加载和能力识别见 [server/providers.ts](server/providers.ts)，推荐歌单目录见 [server/sheets.ts](server/sheets.ts)，接口见 [server/app.ts](server/app.ts)。

历史标识 `tx`、`wy`、`kw`、`kg`、`mg`、`navidrome`、`webdav` 仅用于兼容旧歌单，当前不提供搜索或解析。
