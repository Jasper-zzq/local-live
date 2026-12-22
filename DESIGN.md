---
name: Music Web
description: 沉浸流光暗色音乐界面（Apple Music / Roon 曜石悬浮岛设计系统）
colors:
  primary: "#f25749"
  primary-hover: "#ff6c5e"
  primary-ink: "#fff9f8"
  obsidian: "#0a0b0e"
  island: "#12141a"
  surface-1: "#161921"
  surface-2: "rgba(255, 255, 255, 0.06)"
  surface-hover: "rgba(255, 255, 255, 0.105)"
  divider: "rgba(255, 255, 255, 0.075)"
  muted: "#9499a6"
  steel: "#cfd1d8"
  text: "#f3f2ee"
  highlight: "#ff8b7d"
  notice: "rgba(242, 87, 73, 0.1)"
  notice-text: "#ffc2b6"
  success: "#24322a"
  success-text: "#afdbbe"
  playback-bg: "#0c0e14"
  lyric-text: "rgba(242, 241, 238, 0.72)"
  lyric-current: "#ffffff"
typography:
  brand:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif'
    fontSize: "16px"
    fontWeight: 680
    letterSpacing: "-0.02em"
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: "30px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  section:
    fontSize: "17px"
    fontWeight: 600
  button:
    fontSize: "13px"
    fontWeight: 500
  song:
    fontSize: "14px"
    fontWeight: 500
  secondary:
    fontSize: "12px"
    lineHeight: 1.8
  metadata:
    fontSize: "10.5px"
  lyric:
    fontSize: "clamp(20px, 1.85vw, 29px)"
    fontWeight: 600
    lineHeight: 1.5
  lyric-current:
    fontSize: "clamp(21px, 1.95vw, 30px)"
    fontWeight: 700
    lineHeight: 1.5
rounded:
  sm: "7px"
  md: "9px"
  lg: "13px"
  xl: "18px"
  pill: "999px"
spacing:
  island-gap: "10px"
  compact: "4px"
  inline: "8px"
  control: "10px"
  group: "14px"
  mobile-gutter: "16px"
  section: "24px"
  desktop-gutter: "clamp(20px, 2.5vw, 42px)"
---

# Design System: Music Web

## Overview

**Creative North Star: "沉浸流光暗色音乐室（Obsidian Islands & Living Artwork Glow）"**

全站采用 Apple Music / Roon 式的深曜石悬浮岛式空间架构：以 `#0a0b0e` 深邃黑底承载带间距的圆角悬浮面板（左导航、中央工作台、右侧社交/队列面板、底部毛玻璃播放舱），彻底摒弃生硬的通顶十字分割线。界面色彩由音乐封面驱动——当前歌曲或歌单封面化为克制的环境光晕（Ambient Glow）晕染工作区顶部、底部播放舱与全屏舞台，让工具感退居幕后，专辑艺术与歌词成为主角。

## Spatial Architecture & Elevation

- **悬浮岛式网格（Floating Islands）**：桌面端外留 `10px` 边距与面板间距，各面板使用 `18px` 圆角、`1px solid rgba(255, 255, 255, 0.068)` 细微边缘与 `inset 0 1px 0 rgba(255, 255, 255, 0.045)` 顶部镜面高光，不使用生硬的灰线切割视口。移动端（`≤760px`）自动收拢外边距以释放全部屏宽。
- **毛玻璃层（Translucent Frosted Surfaces）**：顶部搜索栏、底部播放舱、下拉菜单（`UiSelect`）、模态框（`UiModal`）与平板抽屉采用 `backdrop-filter: blur(20px~28px) saturate(150%)` 半透明材质。
- **封面环境光（Ambient Artwork Glow）**：
  - 主工作区顶部根据当前歌单/专辑/播放曲目封面投射 `blur(80px)` 低透明度（`0.2`）向下渐隐柔光；无封面时回退为柔和珊瑚-靛蓝微光。
  - 底部播放舱左侧携带当前封面的局部柔光映射。
  - 全屏播放页采用双层慢速反向漂移的封面流光舞台（26s / 32s GPU 变换）叠加径向暗角遮罩，确保高可读性。

## Colors

- **曜石底色（obsidian `#0a0b0e` / island `#12141a`）**：深邃纯净的冷黑底，凸显专辑封面色彩。
- **珊瑚绯红主色（primary `#f25749` / highlight `#ff8b7d`）**：带有微妙顶部高光渐变的暖珊瑚红，仅用于主操作按钮（如「播放全部」）、选中指示条、开关激活态、红心收藏与「我发送的气泡」。
- **半透明控件层（`rgba(255, 255, 255, 0.055 ~ 0.105)`）**：与底层环境光自然融合，悬停提亮边缘与明度。
- **文字层级**：主文字 `#f3f2ee`、次级文字 `#9499a6`（对比度均满足 WCAG AA 标准）。

## Core Surfaces & Signature Experiences

### 1. 聚合发现首屏（Discover Hub）
搜索页未输入关键词时不再展示空白灰圆盘，而是呈现四张带色彩图标高光的探索入口卡（推荐歌单、热门排行榜、我爱听的、本地音乐/一起听音乐室）、最近搜索胶囊及「继续收听」快捷点播封面网格。

### 2. 歌单与专辑封面拼贴头图（Collection Hero Header）
进入歌单、本地音乐、推荐歌单详情、榜单详情或歌手页时，顶部展示 `148×148px`（移动端 `92×92px`）立体阴影封面：单封面直接展示；自建歌单满 4 首有封面歌曲时自动拼合为 **2×2 封面拼贴网格**；无封面时展示专属渐变徽标。标题、元信息、「播放全部」胶囊主按钮、播放模式与筛选框统一收束于头图区内。

### 3. 结果卡片网格（Result Cards）
方形封面圆角升至 `14px`（歌手为圆形），悬停时卡片微上浮 `2px`、封面平滑放大 `1.045` 倍并浮现右下角珊瑚红圆形播放按钮；音源标识简化为封面左上角半透明毛玻璃胶囊角标（`.art-badge`）。

### 4. 全屏唱片呼吸与景深滚动歌词（Now Playing & Progressive Depth Lyrics）
- **唱片呼吸**：全屏封面在播放态放大至 `scale(1)` 并加深立体投影，暂停态平滑收拢至 `scale(0.95)`。
- **远近景深歌词**：同步歌词按与当前句的距离分级——当前句纯白高亮放大（`scale(1.045)`）；相邻句半透明轻柔化（`blur(0.35px)`）；远端句低对比景深虚化（`blur(1.05px)`）。鼠标移入或手动滚动时所有歌词立即恢复清晰以便点击跳转。

### 5. 现代社交气泡聊天室（Listening Room Chat）
- 顶部「一起听 / 演播厅」状态区呈现为暖珊瑚渐变微光卡片。
- 消息流区分左右：他人消息居左配深色半透明圆角气泡，本人消息居右配珊瑚红渐变玻璃气泡；点歌投票卡采用立体半透明渐变卡面。

## Unified UI Component System (`src/ui/`)

全站禁止直接使用裸 `<select>`、原生 `<input type="checkbox">` 或手写不一致的 `role="switch"`，统一使用 `src/ui/` 组件库：
- **`UiButton`**：`default / primary / subtle / ghost / danger / icon` 六种变体，支持 `pill`、`loading` 与 `:active` 微缩放回弹。
- **`UiTabs`**：`underline` 与 `segmented` 两种形态，内置 `ResizeObserver` 驱动的平滑滑动指示器与键盘方向键导航。
- **`UiSelect`**：基于 Top Layer `popover="manual"` 的毛玻璃浮层下拉框，自动检测视口上下空间翻转定位。
- **`UiSwitch` / `UiCheckbox` / `UiChip` / `UiModal`**：统一的开关、复选框、胶囊筛选标签与毛玻璃模态弹窗（支持 `@starting-style` 弹入动画）。

## Motion & Accessibility

- 统一使用指数缓出曲线 `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`，常规微交互控制在 `130ms~240ms`，唱片呼吸缩放为 `420ms`。
- 严格遵循 `@media (prefers-reduced-motion: reduce)`，在减少动态效果偏好下关闭流光漂移、过渡与平滑滚动。
- 所有时间、序号与计数启用 `font-variant-numeric: tabular-nums` 等宽数字对齐，保留完整键盘焦点提示与 ARIA 状态。
