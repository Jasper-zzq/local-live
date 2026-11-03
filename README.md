# Custom Music

本地自用音乐播放器：Vue 3 + TypeScript + Vite + Hono，启动时自动识别系统：macOS 使用 Swift 菜单栏歌词，Windows 使用 C# / WPF 悬浮歌词，Linux 仅运行 Web。音频始终由 Web 播放，原生程序只显示歌词。

## 环境要求

- Node.js **22.12+**（已在 Node.js 22.22.2 上验证）。
- pnpm **11.9.0**，版本由 `package.json` 固定。
- macOS 菜单栏歌词额外需要 Xcode 或 Xcode Command Line Tools；只使用 Web 时不需要 Swift。
- Windows 悬浮歌词使用系统自带的 .NET Framework 4.x 编译器与 WPF（建议 Windows 10 / 11），无需安装 Visual Studio 或额外的 .NET SDK。缺少组件时提示修复，Web 仍可使用。
- `pnpm dev`、`pnpm build`、`pnpm start` 同时支持 macOS、Windows 和 Linux。

## 首次运行

```sh
git clone git@github.com:Jasper-zzq/custom-music.git
cd custom-music

# 已有 pnpm 11.9.0 时可以跳过这两步
corepack enable
corepack prepare pnpm@11.9.0 --activate

pnpm install --frozen-lockfile
pnpm dev
```

如果系统未提供 Corepack，请先按 [Corepack 官方说明](https://github.com/nodejs/corepack#how-to-install)安装。项目只使用 pnpm，保留 `pnpm-lock.yaml`。

浏览器打开 **http://127.0.0.1:3210**。页面和 API 共用端口，仅监听本机，不需要单独启动后端。

停止：在启动终端按 **Ctrl+C**。

## 日常使用

```sh
pnpm build
pnpm start
```

macOS 也可以双击仓库中的 **`启动音乐.command`**：缺少依赖时自动安装，没有构建产物时自动构建，然后启动服务。若文件没有执行权限，先执行 `chmod +x 启动音乐.command`。

Windows 可以双击 **`启动音乐.cmd`**，同样会按需安装依赖、构建并启动服务。脚本支持带空格路径及 UNC 路径。

Mac 和 Windows 请分别克隆项目、安装依赖，不共用 `node_modules`；其中的 esbuild 等包含平台相关程序。Parallels 中建议把 Windows 副本放在 `C:\Projects\custom-music`，不要直接复用 Mac 已安装依赖的目录。

更新代码后先停止旧服务，再执行：

```sh
git pull
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

更新后刷新浏览器。启动脚本发现已有 `dist/` 时不会自动重新构建。

## 原生歌词：自动识别系统

两端沿用同一份 Web 歌曲和歌词状态。无需手动选择平台，也不用单独启动原生程序；停止服务时原生程序自动退出。

### macOS 菜单栏歌词

安装编译工具（已经安装 Xcode 或 Command Line Tools 可跳过）：

```sh
xcode-select --install
```

运行 `xcrun --find swiftc` 可以检查编译器是否可用。

- 启动 Web 服务后自动启动歌词小程序。首次编译，之后复用缓存；Swift 源码修改后，下次启动会重新编译。
- 当前歌词实时显示；没有同步歌词时显示歌名，暂停时显示暂停标记。
- 固定 **320pt** 宽度、文字左对齐，长句省略，悬停查看完整内容。位置由 macOS 管理，保存用户调整的位置。
- 点击菜单栏可打开播放器或单独退出歌词程序；不显示 Dock 图标。
- 停止 Web 服务时自动退出；服务异常结束时也会随管道关闭而退出。
- 关闭播放网页会清空歌词，Web 服务和菜单栏仍保留。异常连接未及时断开时，旧状态在约 90–105 秒后清空。
- 编译失败不影响 Web 播放。单独退出歌词程序后，下次启动 Web 服务会再次启动。

### Windows 悬浮歌词

- 启动服务时自动编译并启动 C# / WPF 小程序，之后复用源码缓存。
- 固定 620 DIP 宽度，透明背景、白色歌词、文字阴影、始终置顶；默认显示在主屏幕下方，不占任务栏。
- 默认锁定并启用鼠标穿透。右键系统托盘图标，取消「锁定位置（鼠标穿透）」后可拖动歌词；重新锁定后点击会落到后面的窗口。
- 托盘菜单支持显示/隐藏、重置位置、打开播放器和退出歌词。图标可能收纳在任务栏的隐藏图标区域。
- 保存位置和锁定状态；重启后恢复，保存的位置已不在可用显示器上时回到主屏幕。
- 没有同步歌词时显示歌名；暂停显示暂停标记；关闭播放网页显示等待状态。
- 服务退出或崩溃时自动关闭，单独退出歌词不会停止 Web。

### 临时禁用原生歌词

macOS / Linux：

```sh
MUSIC_MENU_LYRICS=0 pnpm dev
# 或生产模式
MUSIC_MENU_LYRICS=0 pnpm start
```

Windows PowerShell：

```powershell
$env:MUSIC_MENU_LYRICS = "0"
pnpm start
# 恢复自动启动
Remove-Item Env:MUSIC_MENU_LYRICS
```

Windows CMD：`set MUSIC_MENU_LYRICS=0` 后运行 `pnpm start`；恢复使用 `set MUSIC_MENU_LYRICS=`。

## 基础使用

- 搜索歌曲、歌手、专辑或歌单；开启「并行搜索」后勾选参与搜索的音源。
- 点击歌曲播放；支持暂停、上下首、进度拖动、音量及列表循环等模式。
- 点击 ❤️ 先检查当前歌曲播放资源，通过后才加入「我爱听的」；失败显示原因，取消收藏不检查。支持自建歌单和 JSON 导入/导出。
- 播放页用封面作背景，显示滚动歌词。原源没有歌词时联动歌词网、歌词千寻；不确定的版本可以手动匹配，支持歌词时间微调。
- 支持导入本地音频、播放队列、排行榜、推荐歌单和来源标注。
- 「音源管理」显示搜索、播放和歌词等请求的实际状态。

当前启用 Audiomack、Bilibili、歌词网、歌词千寻、快手、猫耳 FM、音悦台、YouTube，共 8 个来源。QQ、网易云、酷我、酷狗、咪咕已从运行目录及搜索/歌词选项移除；历史歌单和已关联歌词正文保留，旧记录仍可取消收藏或导出。其中两个歌词源只提供歌词；各来源支持的功能不同，以页面展示为准。

## 歌词源与歌曲关联

在播放页或侧栏点击「匹配歌词 / 更换歌词」，可以勾选歌词网、歌词千寻、LRCLIB，共 3 个歌词来源。默认全部勾选；勾选会保存，也用于歌曲缺少原生歌词时的自动补全。LRCLIB 通过[公开 API](https://lrclib.net/docs)接入；源失败会单独显示，不保证各平台始终可用。

点击搜索结果先预览歌词，再选择「仅本次使用」或「使用并关联此歌曲」。也可以把当前已显示的歌词直接关联。关联优先级为：**已保存的歌曲关联 → 当前会话缓存 / 原音源歌词 → 所选源自动补全**。手动搜索仍可查看其他版本，只有名称和歌手都明确匹配时才自动补全。

关联按歌曲来源与 ID 区分，保存歌词正文、来源、版本名称和时间偏移；刷新或下次播放时直接恢复，无需重新请求网站。同名的不同来源或不同版本不自动共用关联。调整时间后点击「更新关联与偏移」保存；「取消关联」恢复后续的正常匹配流程，当前显示暂时保留。

歌词源勾选和关联保存在当前浏览器的 `music-web:lyric-preferences:v1` localStorage，最多 300 首；保存失败会提示，不会误报关联成功。单歌单/收藏 JSON 导出会携带该歌单歌曲的关联正文、来源、版本名称和时间偏移；「导出全部备份」携带全部已保存关联（包括暂不在歌单中的歌曲）。导入歌单时合并关联，同一歌曲以导入版本为准；恢复整库时替换为备份内关联。旧 JSON 没有 `lyricBindings` 字段时保留当前关联；新备份显式空对象表示清空关联。歌词源勾选保持当前浏览器配置，不随导入改变。损坏的关联数据或超过 300 首会拒绝导入；保存失败会回滚，避免只导入歌单却丢失歌词。清除网站数据前请导出备份。取消全部源只关闭外部自动补全，不关闭已关联或原音源歌词。

## 可听排行榜与收藏检查

排行榜使用 Bilibili 音乐榜和 Audiomack 热门音乐分类。进入榜单时每批检查 20 首，同时最多检查两首，只展示通过检查的结果并保持原排名顺序；失败项计入跳过数量。可以继续检查后续歌曲，离开页面后停止后续检查。

收藏（包括「加入歌单」选择「我爱听的」）会重新解析该歌曲的地址并读取首块音频；HLS 验证清单、密钥/初始化资源和首个分片。检查不播放声音，不创建第二个播放器，不下载整首歌曲。本地文件确认 IndexedDB 文件存在且非空。检查只代表当时资源可读，不保证完整音频解码、后续网络或上游永久可用。批量收藏显示逐首检查进度，可通过取消、关闭或 Esc 中止，已经加入的歌曲保留。已有收藏、导入备份不会自动删除或重新批量检查。

## 数据

剩余音源使用各自独立解析接口，不再依赖 Huibq 共享解析服务。本地音频不依赖在线接口。第三方平台仍可能失效、限流或要求授权，状态以实际请求为准。插件快照和来源记录保留在 `vendor/` 与 [THIRD_PARTY.md](THIRD_PARTY.md)，被移除的快照不再加载。

| 数据 | 保存位置 |
| --- | --- |
| 歌单、收藏、队列、播放设置 | 浏览器 localStorage |
| 导入的本地音频 | 浏览器 IndexedDB |
| 历史解析服务设置（不再使用） | `.local/settings.json` |
| Mac / Windows 原生程序编译缓存 | `.local/native/`（按平台与源码指纹区分） |
| Windows 歌词位置和锁定状态 | `%LOCALAPPDATA%\CustomMusic\lyrics-window.json` |

`.local/`、依赖和构建产物不提交 Git。换浏览器、端口或主机名会使用不同的浏览器存储；建议固定使用 `127.0.0.1:3210`。清除网站数据前请导出备份；**JSON 备份不包含音频文件**。

## 常见问题

**`EADDRINUSE` / 3210 端口被占用**

通常是之前的服务仍在运行。先回到原启动终端按 Ctrl+C，或者继续使用已经运行的服务。需要另一个端口时使用 `PORT=3211 pnpm dev`，访问对应端口；浏览器中的歌单数据不会自动迁移。Windows PowerShell 使用 `$env:PORT = "3211"` 后运行 `pnpm dev`；CMD 使用 `set PORT=3211`。

**`ECONNRESET` / `Error: aborted`**

表示网络连接中途断开。切歌、拖动进度或关闭网页时可能是旧请求取消；若伴随播放中断，重试歌曲或切换来源。只有堆栈不能确定具体请求，结合页面状态判断。

**菜单栏没有歌词**

确认终端已显示 Swift 启动成功，浏览器已刷新，歌曲存在带时间轴的歌词。编译报错时检查 `xcrun --find swiftc`；源码更新后需要重启服务。菜单栏空间不足时，macOS 可能隐藏状态项。

**Windows 歌词没有出现**

检查终端是否显示「Windows 悬浮歌词已启动」，以及系统托盘是否存在图标；在托盘菜单勾选「显示歌词」或使用「重置位置」。若编译器缺失，检查 `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe` 或 `Framework` 对应目录；需要修复系统 .NET Framework，Web 播放不受影响。

## 开发检查

```sh
pnpm test
pnpm build
```

`src/` 为前端和播放器，`server/` 为本地 API 与音源适配，`shared/` 为来源定义，`native/MenuLyrics/` 为 Swift 菜单栏程序，`native/WindowsLyrics/` 为 Windows WPF 悬浮歌词，`tests/` 为回归测试。
