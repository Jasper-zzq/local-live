<div align="center">
  <img src="public/room-icon.svg" width="84" height="84" alt="Local Live Logo" />

  <h1>Local Live</h1>

  <p>
    <strong>面向团队与局域网的实时「一起听」音乐室</strong><br />
    多源音乐聚合 · 实时演播厅电台 · 端到端加密聊天 · Liquid Glass 跨端体验
  </p>

  <p>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.12-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js" />
    <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3.5" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Hono-4.x-E36002?style=flat-square&logo=hono&logoColor=white" alt="Hono" />
    <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
    <img src="https://img.shields.io/badge/Platform-Web%20%7C%20H5%20%7C%20macOS%20%7C%20Windows-64748B?style=flat-square" alt="Platform" />
  </p>

  <p>
    <a href="#features">核心特性</a> ·
    <a href="#quickstart">快速开始</a> ·
    <a href="#docker">Docker 部署</a> ·
    <a href="#config">配置与数据</a> ·
    <a href="#structure">项目结构</a> ·
    <a href="#faq">常见问题</a> ·
    <a href="PLAYBACK_SOURCES.md">播放源文档</a>
  </p>
</div>

---

**Local Live** 是一款专为公司内网与小团队打造的自托管音乐协作 Web 应用。无需注册账号，打开浏览器输入**昵称、团队口令与个人 PIN**，即可与同事实时同步听歌、点歌投票、分享本地曲库并在端到端加密聊天室互动。

<a id="features"></a>

## ✨ 核心特性

- **📻 实时演播厅与一起听**
  - 点击在线成员即可加入演播厅同步收听（服务端 3 秒级进度校准），退出后自动恢复个人播放队列与进度。
  - 支持**独立播放**、**无人值守电台**、**猜歌模式**（独立隐藏歌名或歌词）、**一键发送演播厅邀请卡**及**群聊点歌投票**。
  - 支持**本地音乐实时同听**与**团队歌单共享**；跟听时自动同步房主背景壁纸，同时保留听众自己的界面主题。
- **🎵 多源聚合与智能对词**
  - 内置 **11 个在线播放音源**（含 9 个国内直连源）与 **9 个推荐歌单目录**，加载歌单与排行榜时自动实测流可读性并剔除失效曲目。
  - 聚合 **8 大同步歌词源**，歌单播放与跟听均支持「**时长优先 + 歌名/歌手**」自动匹配同步 LRC，支持时间轴微调与歌曲持久化关联。
  - 支持拖拽导入本地多格式音视频，以及通过**网页链接自动提取** MP3 / MP4 / M4A 等主流媒体流。
- **💬 端到端加密聊天室**
  - 聊天正文基于 `TweetNaCl.js` 在浏览器端加密，服务端仅转发密文、不落盘聊天记录。
  - 支持**剪贴板截图即贴即发 / 多图消息**、**富文本与 Markdown 渲染**、`@` 提及、**20 款 SVGA 连击动画礼物**，以及系统桌面通知与 Web Push 离线提醒。
- **🏅 30 阶 · 150 级成长体系**
  - 从 `Lv.1 音乐小白` 进阶至 `Lv.150+` 传奇头衔；在线挂机即可积累经验，**听歌状态享 2× 双倍经验加速**。
  - 配备 **Top 10 等级排行榜**、阶位专属聊天气泡与进入演播厅播报特效（可在设置中按需开关动效消息）。
- **🪟 Liquid Glass 视觉与跨端歌词**
  - 采用 Apple 风格液态玻璃视觉语言，内置**深空钛灰、冰透云白、天光雾银、曜黑素白** 4 套主题、**自定义壁纸引擎**与全屏沉浸**纯享模式**（毛玻璃歌词 + 鼠标唤醒悬浮播放栏）。
  - 自适应桌面宽屏与**移动端 H5**，支持浏览器画中画歌词、**macOS 原生菜单栏歌词（Swift）** 与 **Windows 桌面悬浮歌词（WPF）**。
- **🔐 零负担跨端身份**
  - 采用「**昵称 + 4 位团队口令 + 4 位个人 PIN**」轻量认证，跨浏览器或更换设备也能无缝接续个人等级、头像与分享歌单。

---

<a id="quickstart"></a>

## 🚀 快速开始

### 环境要求

- **Node.js** `>= 22.12`
- **pnpm** `11.9.0`（可通过 Corepack 一键启用）

### 本地一键运行

```sh
git clone https://github.com/Jasper-zzq/local-live.git
cd local-live

# 启用项目锁定的 pnpm 版本（已安装可跳过）
corepack enable && corepack prepare pnpm@11.9.0 --activate

# 安装依赖并初始化 4 位团队口令
pnpm install --frozen-lockfile
pnpm setup:login

# 启动开发服务
pnpm dev
```

启动后浏览器访问 **http://127.0.0.1:3210**（Web 页面、API 与 WebSocket 共用单端口）。

### 常用运行模式

| 场景 | 命令 / 方式 | 说明 |
| --- | --- | --- |
| **本地开发** | `pnpm dev` | 仅监听本机 `127.0.0.1:3210`，支持热重载 |
| **本机生产运行** | `pnpm build && pnpm start` | 构建前端产物并以生产模式运行 |
| **局域网共享运行** | `pnpm build && MUSIC_LAN=1 pnpm start` | 开放局域网 IPv4 访问（Windows PowerShell 先执行 `$env:MUSIC_LAN="1"`） |
| **桌面双击启动** | macOS 双击 `启动音乐.command`<br />Windows 双击 `启动音乐.cmd` | 自动按需安装依赖、完成构建并启动服务 |

> [!TIP]
> macOS 与 Windows 的 `node_modules` 含平台相关二进制（如 `esbuild`），双系统或虚拟机请分别克隆并独立安装依赖。

---

<a id="docker"></a>

## 🐳 Docker 内网部署

生产环境推荐使用 Docker Compose 部署：容器默认启用只读根文件系统（`read_only: true`）与最小权限（`cap_drop: ALL`），在 `3210` 端口同时承载 **HTTPS + WSS**，并配合 `renew` 容器自动续期内网证书。

### 打包与更新服务

在开发机（macOS / Linux）构建离线运行包：

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm docker:pack
```

将 `deploy/` 目录下的 `Dockerfile`、`compose.yaml`、`.dockerignore` 与生成的 `music-runtime.tar.gz` 同步至目标服务器部署目录（保留服务器原有的 `.env` 与数据卷），执行：

```sh
docker build --pull=false --network=none -t music-web:local .
docker compose up -d --no-build --pull never --wait
docker compose ps
```

<details>
<summary><strong>首次部署：签发内网 HTTPS 证书与初始化口令（点击展开）</strong></summary>

1. **签发 Lancert 内网证书**（每台宿主机仅需首次执行，将 `192.168.1.100` 替换为服务器实际内网 IP）：
   - 复制 `deploy/issuer/Dockerfile`，从 [Lancert CLI v0.7.0](https://github.com/lucor/lancert-cli/releases/tag/v0.7.0) 下载 `lancert_0.7.0_linux_amd64.tar.gz` 放入部署机 `issuer/` 目录。
   ```sh
   docker build --pull=false --network=none -t music-web:lancert-0.7.0 issuer
   docker volume create music-web_lancert
   docker run --rm -it --read-only --cap-drop ALL \
     -v music-web_lancert:/var/lib/music-certs \
     music-web:lancert-0.7.0 lancert 192.168.1.100
   ```
2. **配置 `.env` 文件**：将签发得到的域名与内网 IP 写入部署目录 `.env`：
   ```dotenv
   MUSIC_HTTPS_HOST=分配的内网域名（不含协议与端口）
   MUSIC_LAN_HOST=192.168.1.100
   MUSIC_PORT=3210
   ```
3. **初始化团队口令**：首次启动前在数据卷中设置 4 位共享口令：
   ```sh
   docker compose run --rm --no-deps music-web node server/setup-login.mjs
   ```
4. 按上方「打包与更新服务」命令启动容器后，即可将 `https://<MUSIC_HTTPS_HOST>:3210/` 分享给团队成员。

</details>

---

<a id="config"></a>

## ⚙️ 配置与数据

### 环境变量

| 变量名 | 默认值 | 作用 |
| --- | --- | --- |
| `PORT` / `MUSIC_PORT` | `3210` | HTTP(S) 与 WebSocket 监听端口 |
| `MUSIC_PASSCODE` | 读取 `.local/login.json` | 直接通过环境变量指定 4 位数字团队口令（优先级高于本地配置文件） |
| `MUSIC_LAN` | `0` | 生产模式下设为 `1` 允许局域网私网 IPv4 设备访问 |
| `MUSIC_MENU_LYRICS` | `1` | 设为 `0` 可禁用宿主机自动启动 macOS / Windows 原生桌面歌词 |
| `MUSIC_LAN_HOST` | — | Docker 部署时指定宿主机内网 IPv4 地址 |
| `MUSIC_HTTPS_HOST` | — | Docker 部署时指定证书匹配的内网 HTTPS 域名 |

### 数据存储与备份

| 数据类型 | 存储位置 | 说明 |
| --- | --- | --- |
| 个人歌单、收藏、队列、歌词关联、主题 | 浏览器 `localStorage` | 支持在「设置 → 数据与备份」导出/恢复 JSON（旧地址可访问 `/backup` 导出） |
| 本地导入音频、自定义上传壁纸 | 浏览器 `IndexedDB` | 播放本地歌时按需临时流式共享给演播厅听众；JSON 备份不含音频二进制 |
| 登录会话、等级经验、自定义头像 | 服务端 `.local/sessions.json` | 生产环境持久化于 `music-web_music-data` 数据卷 |
| 团队共享歌单及上传的本地音频 | 服务端 `.local/playlists/` | 单文件上限 `128 MiB`，共享区总配额 `4 GiB` |

<details>
<summary><strong>宿主机原生桌面歌词说明（macOS 菜单栏 / Windows 悬浮窗）</strong></summary>

在宿主机直接运行 `pnpm dev` 或 `pnpm start` 时，服务端会自动识别操作系统并编译、拉起原生歌词组件（编译失败或无桌面环境不影响 Web 端使用，也可通过 `MUSIC_MENU_LYRICS=0` 关闭）：

- **macOS 菜单栏歌词**（`native/MenuLyrics/`）：基于 Swift 构建，首次运行需安装 Command Line Tools（`xcode-select --install`）。固定 `320pt` 宽度实时显示当前歌词，不占 Dock 图标，随服务自动启停。
- **Windows 悬浮歌词**（`native/WindowsLyrics/`）：基于系统内置 .NET Framework 4.x / WPF 构建，无需额外安装 SDK。支持置顶透明阴影字幕与**鼠标穿透锁定**，可通过系统托盘菜单解锁拖动、隐藏或重置位置。

</details>

---

<a id="structure"></a>

## 🗂️ 项目结构

```text
local-live/
├── src/            # Vue 3 前端界面、播放器内核、端到端加密聊天与 Liquid Glass 主题
├── server/         # Hono 服务端 API、演播厅同步、媒体流代理、网页媒体提取与音源调度
├── shared/         # 前后端共享协议、等级头衔体系、音源与歌词源定义
├── vendor/         # 在线播放源与歌词解析插件快照（详见 PLAYBACK_SOURCES.md）
├── native/         # macOS Swift 菜单栏歌词 & Windows WPF 桌面悬浮歌词
├── deploy/         # 离线 Docker 镜像构建与 Lancert 自动续期编排配置
├── scripts/        # 口令初始化、Docker 离线打包、SVGA 礼物与封面生成脚本
└── tests/          # 前后端与协议回归测试套件
```

### 常用开发脚本

```sh
pnpm setup:login    # 初始化 4 位数字团队共享口令
pnpm dev            # 启动本地开发服务器
pnpm test           # 运行全量回归测试
pnpm build          # 执行 TypeScript 类型检查与前端生产构建
pnpm start          # 启动生产服务器
pnpm docker:pack    # 构建离线 Docker 部署包 deploy/music-runtime.tar.gz
```

---

<a id="faq"></a>

## ❓ 常见问题

<details>
<summary><strong>启动时报 <code>EADDRINUSE</code>（3210 端口被占用）？</strong></summary>

说明已有实例在运行。可先停止旧终端进程，或指定新端口启动：`PORT=3211 pnpm dev`（Windows PowerShell：`$env:PORT="3211"; pnpm dev`）。注意浏览器 `localStorage` 按「协议 + 域名 + 端口」隔离，固定端口可避免本地歌单分散。
</details>

<details>
<summary><strong>更换浏览器或新设备登录后，如何找回原来的等级和头像？</strong></summary>

登录时输入**相同昵称 + 团队口令 + 你设置的 4 位个人 PIN**（历史老账号默认 PIN 为 `9527`，可在设置中修改），服务端校验通过后即可接续原有身份、等级与已分享歌单。
</details>

<details>
<summary><strong>切换内网域名或端口后，原来的个人歌单怎么迁移？</strong></summary>

打开原地址（或访问 `http://<旧地址>:3210/backup`）导出歌单备份 JSON，再登录新地址进入「设置 → 数据与备份 → 恢复备份」导入即可（本地音频文件需重新拖入导入）。
</details>

<details>
<summary><strong>macOS 菜单栏或 Windows 桌面没有出现原生歌词？</strong></summary>

- **macOS**：运行 `xcrun --find swiftc` 确认已安装 Xcode Command Line Tools，并确保菜单栏未被刘海/图标挤满隐藏。
- **Windows**：在任务栏右下角系统托盘找到歌词图标，确认已勾选「显示歌词」或点击「重置位置」。
- **Docker 部署**：容器内默认关闭宿主机原生歌词，Web 端可使用播放器内置的**桌面画中画歌词**。
</details>

---

## 📄 延伸文档

- **[PLAYBACK_SOURCES.md](PLAYBACK_SOURCES.md)**：11 个在线音源、9 个推荐歌单目录与 8 个歌词源的接入架构、降档策略与匹配细节
- **[DESIGN.md](DESIGN.md)**：视觉系统与交互设计规范
- **[THIRD_PARTY.md](THIRD_PARTY.md)**：第三方插件快照、SVGA 礼物素材与开源许可声明
