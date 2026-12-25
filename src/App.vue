<script setup lang="ts">
import { newId } from "./id";
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import {
  Search,
  Heart,
  ListMusic,
  Disc3,
  Radio,
  Settings,
  Plus,
  Play,
  X,
  Upload,
  Download,
  FolderPlus,
  LibraryBig,
  Share2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  AlertCircle,
  ArrowDownToLine,
  Trash2,
  Pencil,
  Headphones,
  RefreshCw,
  Check,
  ExternalLink,
  Server,
  MessagesSquare,
  PanelRightOpen,
  PanelRightClose,
  SlidersHorizontal,
  House,
  UserRound,
  History,
  Music2,
  Maximize2,
  Minimize2,
  ThumbsUp,
  Trophy,
  Camera,
  KeyRound,
  Zap,
  Sparkles,
  Flame,
  Globe,
} from "lucide-vue-next";
import NowPlaying from "./NowPlaying.vue";
import PureStage from "./PureStage.vue";
import PlayQueue from "./PlayQueue.vue";
import PlayerBar from "./PlayerBar.vue";
import LyricsView from "./LyricsView.vue";
import LyricResults from "./LyricResults.vue";
import TrackList from "./TrackList.vue";
import TrackCover from "./TrackCover.vue";
import LevelLeaderboard from "./LevelLeaderboard.vue";
import SiteSongLeaderboard from "./SiteSongLeaderboard.vue";
import { artwork, coverFailed, modes, modeLabels, modeIcons, displayTitle } from "./presentation";
import { encodeAvatarFile, encodePlaylistCoverFile } from "./avatar-upload";
import {
  UiButton,
  UiTabs,
  UiSelect,
  UiSwitch,
  UiCheckbox,
  UiChip,
  UiModal,
  type TabItem,
  type SelectOption,
} from "./ui";
import { selectedLyricSources, setLyricSources } from "./lyric-preferences";
import { lyricSources } from "../shared/lyric-sources";
import type { Provider, Track } from "./types";
import { sourceIds, sourceDefinitions, sheetSources, needsMatch } from "../shared/sources";
import { matchedStream } from "./stream-quality";
import ChatRoom from "./ChatRoom.vue";
import RoomAvatar from "./RoomAvatar.vue";
import AvatarInspector from "./AvatarInspector.vue";
import { openAvatarLightbox } from "./avatar-inspector";
import { giftAnimationEnabled } from "./exp-float";
import { THEME_OPTIONS, currentTheme, pureMode, setTheme } from "./theme";
import { customTheme, customWallpaperUrl, followedBackdrop } from "./custom-theme";
import CustomThemeStudio from "./CustomThemeStudio.vue";
import ListeningLevel from "./ListeningLevel.vue";
import StudioEntryRibbon from "./StudioEntryRibbon.vue";
import ListeningStats from "./ListeningStats.vue";
import LocalPlaylists from "./LocalPlaylists.vue";
import SharePlaylist from "./SharePlaylist.vue";
import WebMediaExtractor from "./WebMediaExtractor.vue";
import {
  LOCAL_FILE_ACCEPT,
  LOCAL_FORMATS_SUMMARY,
  isSupportedLocalFile,
} from "../shared/media-formats";
import { inspectImportedMediaBlob } from "./local-metadata";
import { sanitizeLocalPlaylistCover, sharedFileSource } from "../shared/playlists";
import {
  calcExpMultiplier,
  levelCurrentExp,
  levelExpInterval,
  levelInterval,
  levelRemainingExp,
  listeningExp,
  listeningLevel,
  listeningTime,
  nextListeningTitle,
} from "../shared/listening";
import RoomMembers from "./RoomMembers.vue";
import GiftStage from "./GiftStage.vue";
import { useRoom } from "./room";
import { verifyRanking } from "./playable-ranking";
import { api, call } from "./api";
import { loadRecommendedPage, loadRecommendationTags, recommendationSources, type RecommendationTag } from "./recommendations";
import { searchBatch, type SearchTask } from "./parallel-search";
import { library, notify, notification, applyImportedLibrary, addTracks } from "./store";
import { trackKey, uniqueTracks } from "./library";
import {
  parsePlaylistBundle,
  parseLibraryBackup,
  serializeLibraryBackup,
  serializePlaylists,
  mergePlaylists,
} from "./playlist-json";
import { lyricBindings } from "./lyric-preferences";
import { deleteAudio, storeAudio } from "./local-audio";
import {
  audioCacheEnabled,
  audioCacheLimitMb,
  audioCacheStats,
  clearAudioCache,
  formatCacheBytes,
  refreshAudioCacheStats,
  type CacheLimitMb,
} from "./audio-cache";
import {
  current,
  following,
  roomTrack,
  queueHidden,
  lyric,
  playing,
  preloadNext,
  playbackError,
  playTrack,
  togglePlay,
  stop,
  fetchLyric,
} from "./player";

const providers = shallowRef<Provider[]>([]);
const shareDialog = ref<InstanceType<typeof SharePlaylist>>();
// LRCLIB is a search option, separate from the server's plugin registry.
const lrclib = { id: "lrclib", name: "LRCLIB", searchTypes: ["lyric"], kind: "lyrics",
  pluginName: "LRCLIB", configured: true, loadError: undefined };
const searchProviders = computed(() => [...providers.value, lrclib]);
const searchSourceIds = [...sourceIds, lrclib.id];
const activeProviders = (items: Provider[]) => items.filter((p) => sourceIds.includes(p.id));
const source = ref("bilibili");
const provider = computed(() => searchProviders.value.find((p) => p.id === source.value));
const page = ref("search");
const room = useRoom(() => { exitPureMode(); openPanel("chat"); }, {
  save: () => ({
    view: snapshot(), input: keyword.value, panel: detailPanel.value, open: panelOpen.value,
    studio: studio.value, immersive: immersive.value,
  }),
  restore(saved: {
    view: ReturnType<typeof snapshot>;
    input: string;
    panel: string;
    open: boolean;
    roster?: boolean;
    studio: boolean;
    immersive: boolean;
  }) {
    for (const state of saved.view.states) state.loading = false;
    restore(saved.view);
    keyword.value = saved.input;
    panelOpen.value = saved.open;
    detailPanel.value = saved.roster ? "online" : saved.panel;
    studio.value = saved.studio;
    immersive.value = saved.immersive;
  },
});
async function logout() {
  try {
    const result = await fetch("/api/session", { method: "DELETE" });
    if (!result.ok) throw new Error();
    location.reload();
  } catch {
    notify("退出登录失败，请检查网络后重试");
  }
}
const activePlaylistId = ref("favorites");
const activePlaylist = computed(() => library.playlists.find((p) => p.id === activePlaylistId.value));
const keyword = ref("");
const searchType = ref("music");
const parallelSearch = ref(false);
const selectedSources = ref([...searchSourceIds]);
try {
  const preference = JSON.parse(localStorage.getItem("music-web:search-preferences") || "null");
  if (preference) {
    parallelSearch.value = preference.parallel === true;
    if (Array.isArray(preference.sources)) {
      const ids = [
        ...new Set(
          preference.sources.filter((id: unknown) => typeof id === "string" && searchSourceIds.includes(id)),
        ),
      ] as string[];
      const known = Array.isArray(preference.knownSources)
        ? preference.knownSources
        : ["tx", "wy", "kw", "kg", "mg"];
      selectedSources.value = [...new Set([...ids, ...searchSourceIds.filter((id) => !known.includes(id))])];
    }
  }
} catch {
  /* Invalid preferences use defaults. */
}
function selectSearchSources(mode: "all" | "clear" | "ready") {
  selectedSources.value =
    mode === "clear"
      ? []
      : searchProviders.value
          .filter(
            (p) =>
              !p.loadError &&
              (mode !== "ready" || (p.configured && p.searchTypes.includes(searchType.value))),
          )
          .map((p) => p.id);
  saveSearchPreferences();
  if (!selectedSources.value.length) {
    if (page.value === "search") {
      navigate("search", undefined, true);
      sourcePicker.value = true;
    }
    return;
  }
  if (!availableSearchTypes.value.includes(searchType.value))
    searchType.value = availableSearchTypes.value[0] || "music";
  if (page.value === "search" && keyword.value.trim()) search();
}
const eventsConnected = ref(false);
const providerConfigId = ref("");
const providerConfigValues = ref<Record<string, string>>({});
const savedSecrets = ref<string[]>([]);
const configSaving = ref(false);
const configError = ref("");
const checkingSources = ref<string[]>([]);
const operationNames: Record<string, string> = {
  search: "搜索",
  play: "播放",
  lyric: "歌词",
  check: "检测",
  browse: "浏览",
};
const currentProvider = computed(() => providers.value.find((p) => p.id === current.value?.source));
function latestActivity(p: Provider) {
  return Object.values(p.activities || {}).sort((a, b) => b!.updatedAt - a!.updatedAt)[0];
}
function sourceStateText(p: Provider) {
  if (p.loadError) return "加载失败";
  if (!p.configured) return "待配置";
  const activity = latestActivity(p);
  if (activity?.message.includes("尚未检测")) return "未检测";
  return activity
    ? activity.state === "loading"
      ? "请求中"
      : activity.state === "error"
        ? "请求失败"
        : "已响应"
    : "未检测";
}
async function checkProvider(p: Provider) {
  if (checkingSources.value.includes(p.id)) return;
  checkingSources.value.push(p.id);
  try {
    await api(`providers/${p.id}/check`, {
      query: keyword.value.trim() || "music",
    });
  } catch (error) {
    notify((error as Error).message);
  } finally {
    checkingSources.value = checkingSources.value.filter((id) => id !== p.id);
    if (!eventsConnected.value) providers.value = activeProviders(await api("providers"));
  }
}
async function checkAllProviders() {
  await Promise.allSettled(providers.value.map((p) => checkProvider(p)));
}
async function openProviderConfig(p: Provider) {
  if (providerConfigId.value === p.id) {
    providerConfigId.value = "";
    return;
  }
  providerConfigId.value = p.id;
  configError.value = "";
  providerConfigValues.value = {};
  savedSecrets.value = [];
  try {
    const data = await api(`providers/${p.id}/config`);
    providerConfigValues.value = data.values;
    savedSecrets.value = data.savedSecrets;
  } catch (error) {
    configError.value = (error as Error).message;
  }
}
async function saveSourceConfig() {
  configSaving.value = true;
  configError.value = "";
  try {
    await api(`providers/${providerConfigId.value}/config`, providerConfigValues.value);
    providers.value = activeProviders(await api("providers"));
    notify("音源配置已保存");
    providerConfigId.value = "";
  } catch (error) {
    configError.value = (error as Error).message;
  } finally {
    configSaving.value = false;
  }
}
const lyricPreview = ref<Track | null>(null);
const playableProviderIds = computed(
  () => new Set(providers.value.filter((p) => p.playable).map((p) => p.id)),
);
const playable = (track: Track) =>
  track.source === "local" ||
  track.source === sharedFileSource ||
  needsMatch(track.source) ||
  playableProviderIds.value.has(track.source);
const playableVisibleTracks = computed(() => visibleTracks.value.filter(playable));
async function activateTrack(track: Track, queue?: Track[]) {
  if (playable(track)) {
    await playTrack(track, queue?.filter(playable));
    return;
  }
  if (!lyricSources.some((entry) => entry.id === track.source)) return notify("该音源已移除，请重新搜索");
  navigate("lyric-preview");
  lyricPreview.value = track;
}
const parallelActive = ref(false);
const searchRun = ref({ query: "", type: "music" });
const searchStates = ref<
  {
    source: string;
    page: number;
    count: number;
    isEnd: boolean;
    loading: boolean;
    error: string;
  }[]
>([]);
const parallelErrors = computed(() =>
  searchStates.value.filter(
    (state) => state.error && (!resultSourceFilter.value || state.source === resultSourceFilter.value),
  ),
);
const availableSearchTypes = computed(() =>
  parallelSearch.value
    ? Object.keys(searchNames).filter((type) =>
        searchProviders.value.some(
          (p) => selectedSources.value.includes(p.id) && p.searchTypes.includes(type),
        ),
      )
    : provider.value?.searchTypes || [],
);
function saveSearchPreferences() {
  try {
    localStorage.setItem(
      "music-web:search-preferences",
      JSON.stringify({
        parallel: parallelSearch.value,
        sources: selectedSources.value,
        knownSources: searchSourceIds,
      }),
    );
  } catch {
    notify("搜索偏好未能保存");
  }
}
function changeSearchMode() {
  parallelSearch.value = !parallelSearch.value;
  saveSearchPreferences();
  if (!availableSearchTypes.value.includes(searchType.value))
    searchType.value = availableSearchTypes.value[0] || "music";
  if (keyword.value.trim()) search();
  else resultType.value = searchType.value;
}
let sourceSelectionTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSourceSearch() {
  clearTimeout(sourceSelectionTimer);
  if (page.value === "search" && keyword.value.trim()) sourceSelectionTimer = setTimeout(search, 350);
}
function changeSearchSource(id: string) {
  if (selectedSources.value.includes(id)) {
    selectedSources.value = selectedSources.value.filter((source) => source !== id);
  } else selectedSources.value.push(id);
  saveSearchPreferences();
  if (!availableSearchTypes.value.includes(searchType.value))
    searchType.value = availableSearchTypes.value[0] || "music";
  scheduleSourceSearch();
}
async function parallelBatch(tasks: SearchTask[], ticket: number) {
  busy.value = true;
  for (const task of tasks) {
    const state = searchStates.value.find((s) => s.source === task.source)!;
    state.loading = true;
    state.error = "";
  }
  await searchBatch(tasks, searchRun.value.query, searchRun.value.type, call, (outcome) => {
    if (ticket !== browseGeneration) return;
    const state = searchStates.value.find((s) => s.source === outcome.source)!;
    state.loading = false;
    state.error = outcome.error;
    if (!outcome.error) {
      state.page = outcome.page;
      state.count += outcome.items.length;
      state.isEnd = outcome.isEnd;
      results.value = uniqueTracks([...results.value, ...normalize(outcome.items, outcome.source)]);
    }
    isEnd.value = searchStates.value.every((s) => s.isEnd || Boolean(s.error));
  });
  if (ticket === browseGeneration) busy.value = searchStates.value.some((s) => s.loading);
}
function parallelStart() {
  clearRankChecks();
  const ticket = ++browseGeneration;
  resultSourceFilter.value = null;
  const sources = searchProviders.value.filter(
    (p) => selectedSources.value.includes(p.id) && p.searchTypes.includes(searchType.value),
  );
  parallelActive.value = true;
  request.value = null;
  error.value = "";
  results.value = [];
  resultTitle.value = `“${keyword.value.trim()}”`;
  resultType.value = searchType.value;
  searchRun.value = { query: keyword.value.trim(), type: searchType.value };
  searchStates.value = sources.map((p) => ({
    source: p.id,
    page: 0,
    count: 0,
    isEnd: false,
    loading: true,
    error: "",
  }));
  if (!sources.length) {
    busy.value = false;
    error.value = selectedSources.value.length ? "所选音源不支持此搜索类型" : "请勾选至少一个音源";
    return;
  }
  void parallelBatch(
    sources.map((p) => ({ source: p.id, page: 1 })),
    ticket,
  );
}
function retrySource(id: string) {
  const state = searchStates.value.find((s) => s.source === id);
  if (state && !state.loading)
    void parallelBatch([{ source: id, page: state.page + 1 }], browseGeneration);
}

const searchNames: Record<string, string> = {
  music: "歌曲",
  album: "专辑",
  sheet: "歌单",
  artist: "歌手",
  lyric: "歌词",
};
const modeOptions: SelectOption[] = modes.map((m) => ({
  value: m,
  label: modeLabels[m],
  icon: modeIcons[m],
}));
const qualityOptions: SelectOption[] = [
  { value: "best", label: "最高可用音质" },
  { value: "128k", label: "省流量" },
];
const cacheLimitOptions: SelectOption[] = [
  { value: "200", label: "200 MB（轻量）" },
  { value: "500", label: "500 MB（推荐）" },
  { value: "1024", label: "1 GB（畅听）" },
  { value: "2048", label: "2 GB（无损发烧）" },
];
const cacheLimitSelect = computed({
  get: () => String(audioCacheLimitMb.value),
  set: (val: string) => {
    audioCacheLimitMb.value = Number(val) as CacheLimitMb;
  },
});
const cacheLimitLabel = computed(() =>
  audioCacheLimitMb.value >= 1024
    ? `${audioCacheLimitMb.value / 1024} GB`
    : `${audioCacheLimitMb.value} MB`,
);
const cacheUsagePct = computed(() => {
  const maxBytes = audioCacheLimitMb.value * 1024 * 1024;
  if (!maxBytes || !audioCacheStats.value.bytes) return 0;
  return Math.min(100, Math.max(1, Math.round((audioCacheStats.value.bytes / maxBytes) * 100)));
});
const clearingAudioCache = ref(false);
async function handleClearAudioCache() {
  if (clearingAudioCache.value || !audioCacheStats.value.count) return;
  clearingAudioCache.value = true;
  try {
    await clearAudioCache();
    notify("已清空在线歌曲本地缓存");
  } catch {
    notify("清理缓存失败，请稍后重试");
  } finally {
    clearingAudioCache.value = false;
  }
}
const artistTabItems: TabItem[] = [
  { value: "music", label: "热门歌曲" },
  { value: "album", label: "歌手专辑" },
];
const searchTabItems = computed<TabItem[]>(() =>
  availableSearchTypes.value.map((type) => ({
    value: type,
    label: searchNames[type],
  })),
);
const discoverTabItems = computed<TabItem[]>(() => [
  { value: "rank", label: "排行榜" },
  { value: "recommend", label: "推荐歌单", disabled: !canRecommend.value },
]);
const rankBoardTab = ref<"music" | "levels">("music");
const rankBoardTabItems: TabItem[] = [
  { value: "music", label: "本站播放榜", icon: Flame },
  { value: "levels", label: "等级排行榜", icon: Trophy },
];
function onRankBoardTabChange(tab: string) {
  rankBoardTab.value = tab === "levels" ? "levels" : "music";
}
function openLevelLeaderboard() {
  rankBoardTab.value = "levels";
  navigate("rank");
}
const panelTabItems = computed<TabItem[]>(() => [
  { value: "chat", label: "聊天室", badge: room.unread || undefined },
  { value: "online", label: room.me ? `在线 · ${room.users.length}` : "在线" },
  ...(!queueHidden.value ? [{ value: "queue", label: "队列" }] : []),
  { value: "lyrics", label: "歌词" },
  ...(currentProvider.value?.capabilities.includes("getMusicComments")
    ? [{ value: "comments", label: "评论" }]
    : []),
]);
const searchProviderOptions = computed<SelectOption[]>(() =>
  searchProviders.value.map((p) => ({
    value: p.id,
    label: p.name,
    disabled: Boolean(p.loadError),
  })),
);
const recommendProviderOptions = computed<SelectOption[]>(() =>
  recommendProviders.value.map((p) => ({ value: p.id, label: p.name })),
);
const recommendTagOptions = computed<SelectOption[]>(() => [
  {
    value: "",
    label:
      recommendId.value === "bili-list"
        ? "华语音乐"
        : recommendId.value === "kugou"
          ? "飙升"
          : "全部歌单",
  },
  ...tags.value.map((tag) => ({
    value: String(tag.id),
    label: String(tag.title ?? tag.id ?? ""),
  })),
]);
const importProviderOptions = computed<SelectOption[]>(() =>
  importProviders.value.map((p) => ({ value: p.id, label: p.name })),
);
const playlistTargetOptions = computed<SelectOption[]>(() =>
  library.playlists.map((list) => ({
    value: list.id,
    label: list.name,
    description: `${list.tracks.length} 首歌曲`,
  })),
);
function onSearchTabChange(type: string) {
  searchType.value = type;
  if (keyword.value.trim()) search();
  else resultType.value = type;
}
function onPanelTabChange(tab: string) {
  if (tab === "chat") room.showMessages();
  else if (tab === "online") openMembers(false);
  else openPanel(tab);
}
const results = ref<any[]>([]);
const resultSourceFilter = ref<string | null>(null);
const displayedResults = computed(() =>
  parallelActive.value && resultSourceFilter.value
    ? results.value.filter((item) => item.source === resultSourceFilter.value)
    : results.value,
);
const sourceResultCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const item of results.value) counts[item.source] = (counts[item.source] || 0) + 1;
  return counts;
});
const displayedResultsLoading = computed(() =>
  parallelActive.value && resultSourceFilter.value
    ? Boolean(searchStates.value.find((state) => state.source === resultSourceFilter.value)?.loading)
    : busy.value || rankChecking.value,
);
const hasMoreResults = computed(() => {
  if (parallelActive.value && resultSourceFilter.value) {
    const state = searchStates.value.find((item) => item.source === resultSourceFilter.value);
    return Boolean(state && !state.isEnd && !state.error);
  }
  return !isEnd.value && !rankPending.value.length && !rankChecking.value;
});
const resultType = ref("music");
const resultTitle = ref("搜索音乐");
const busy = ref(false);
const error = ref("");
const pageNo = ref(1);
const isEnd = ref(true);
const request = ref<{
  source: string;
  method: string;
  args: any[];
  type: string;
  title: string;
} | null>(null);
let browseGeneration = 0;
const tags = ref<RecommendationTag[]>([]);
const selectedTag = ref("");
const artist = ref<any>(null);
const artistType = ref("music");
const mobileNav = ref(false);

const comments = ref<any[]>([]);
const commentsLoading = ref(false);
const commentsError = ref("");
function commentAvatar(url?: unknown) {
  if (typeof url !== "string") return "";
  if (url.startsWith("http://")) return "https://" + url.slice(7);
  return url.startsWith("https://") ? url : "";
}
function commentInitial(name?: unknown) {
  const text = typeof name === "string" ? name.trim().replace(/^[-_]+/, "") : "";
  return (text[0] || "♪").toUpperCase();
}
function formatLikes(count?: unknown) {
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 0) return "";
  return n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万` : n.toLocaleString("zh-CN");
}
function formatCommentTime(value?: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const ms = n < 1e11 ? n * 1000 : n;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() === now.getFullYear() ? `${m}-${d}` : `${date.getFullYear()}-${m}-${d}`;
}
async function loadComments() {
  const track = current.value;
  if (!track) return;
  commentsLoading.value = true;
  commentsError.value = "";
  comments.value = [];
  try {
    const data = await call(track.source, "getMusicComments", [track]);
    if (current.value && trackKey(current.value) === trackKey(track)) comments.value = data.data || [];
  } catch (error) {
    if (current.value && trackKey(current.value) === trackKey(track))
      commentsError.value = (error as Error).message;
  } finally {
    commentsLoading.value = false;
  }
}

const localInput = ref<HTMLInputElement>();
const backupInput = ref<HTMLInputElement>();
const playlistInput = ref<HTMLInputElement>();
const avatarInput = ref<HTMLInputElement>();
const avatarSaving = ref(false);
const myLevel = computed(() => listeningLevel(room.listenedMs));
const myExp = computed(() => listeningExp(room.listenedMs));
const myLevelProgressPct = computed(() =>
  Math.min(100, Math.round(((room.listenedMs % levelInterval) / levelInterval) * 100)),
);
const studioFollowerCount = computed(() => {
  if (!room.me) return 0;
  if (following.value) {
    const hostUser = room.users.find((u) => u.id === following.value?.id);
    return Math.max(1, hostUser?.listeners || 1);
  }
  return room.self?.listeners || 0;
});
const studioPeersCount = computed(() =>
  studioFollowerCount.value > 0 ? studioFollowerCount.value + 1 : 0,
);
const currentExpMultiplier = computed(() => {
  if (!room.me) return 1;
  const localMult = calcExpMultiplier({
    listening: playing.value,
    followers: studioFollowerCount.value,
    isHost: !following.value && studioFollowerCount.value > 0,
  });
  return playing.value ? Math.max(localMult, room.expMultiplier || 1) : 1;
});
const isDoubleExp = computed(() => currentExpMultiplier.value > 1);
const isResonanceExp = computed(() => currentExpMultiplier.value >= 2.5);

async function uploadCustomAvatar(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !room.me || avatarSaving.value) return;
  avatarSaving.value = true;
  try {
    const dataUrl = await encodeAvatarFile(file);
    const res = await api<{ user: { name: string; avatar: number; avatarUrl?: string } }>("session/avatar", {
      dataUrl,
    });
    if (room.me && res.user) {
      room.me = { ...room.me, avatar: res.user.avatar, avatarUrl: res.user.avatarUrl };
    }
    notify("自定义头像已上传保存");
  } catch (err) {
    notify((err as Error).message || "头像上传失败");
  } finally {
    avatarSaving.value = false;
  }
}
const playlistImportBusy = ref(false);
const localBusy = ref(false);
const filter = ref("");
const localTracks = computed(() =>
  uniqueTracks(library.playlists.flatMap((p) => p.tracks).filter((t) => t.source === "local")),
);
const visibleTracks = computed<Track[]>(() => {
  let tracks =
    page.value === "playlist"
      ? activePlaylist.value?.tracks || []
      : page.value === "local"
        ? localTracks.value
        : resultType.value === "music" || resultType.value === "lyric"
          ? displayedResults.value
          : [];
  if (filter.value && (page.value === "playlist" || page.value === "local"))
    tracks = tracks.filter((t) =>
      `${t.title} ${t.artist}`.toLowerCase().includes(filter.value.toLowerCase()),
    );
  return tracks;
});
const isLyricSearch = computed(() => page.value === "search" && resultType.value === "lyric");
const isTrackView = computed(
  () => ["playlist", "local"].includes(page.value) || ["music", "lyric"].includes(resultType.value),
);
const heading = computed(() =>
  page.value === "playlist"
    ? activePlaylist.value?.name
    : page.value === "local"
      ? "本地音乐"
      : page.value === "settings"
        ? "设置"
        : resultTitle.value,
);
const favoritesCount = computed(
  () => library.playlists.find((p) => p.id === "favorites")?.tracks.length || 0,
);
const hubQuickTracks = computed(() => {
  const pool = library.queue.length
    ? library.queue
    : library.playlists.find((p) => p.id === "favorites")?.tracks || [];
  return pool.filter(playable).slice(0, 6);
});
const isCollectionHero = computed(
  () =>
    page.value === "playlist" ||
    page.value === "local" ||
    Boolean(artist.value) ||
    Boolean(
      request.value &&
        ["getMusicSheetInfo", "getAlbumInfo"].includes(request.value.method),
    ),
);
const heroPrimaryCover = computed(() => {
  if (page.value === "playlist" && activePlaylist.value?.cover) return activePlaylist.value.cover;
  if (artist.value && artwork(artist.value)) return artwork(artist.value);
  const arg = request.value?.args?.[0];
  if (arg && typeof arg === "object" && artwork(arg)) return artwork(arg);
  return "";
});
const heroCollageCovers = computed(() => {
  const covers: string[] = [];
  for (const track of visibleTracks.value) {
    const url = artwork(track);
    if (url && !covers.includes(url)) covers.push(url);
    if (covers.length >= 4) break;
  }
  return covers;
});
const ambientImage = computed(() => {
  if (isCollectionHero.value) {
    if (heroPrimaryCover.value) return heroPrimaryCover.value;
    if (heroCollageCovers.value[0]) return heroCollageCovers.value[0];
  }
  if (current.value && artwork(current.value)) return artwork(current.value);
  const firstResult = displayedResults.value[0];
  if (firstResult && typeof firstResult === "object" && artwork(firstResult)) {
    return artwork(firstResult);
  }
  return "";
});
const providerNameMap = computed(() => {
  const map = new Map<string, string>();
  for (const p of sourceDefinitions) map.set(p.id, p.name);
  for (const s of sheetSources) map.set(s.id, s.name);
  for (const p of searchProviders.value) map.set(p.id, p.name);
  map.set("local", "本地音频");
  map.set(sharedFileSource, "本地歌单");
  return map;
});
const sourceLabelMap = computed(() => {
  const map = new Map<string, string>();
  const comparable = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, "");
  for (const p of providers.value) {
    const name = providerNameMap.value.get(p.id) || p.name || p.id;
    const plugin = p.pluginName || "";
    map.set(p.id, comparable(plugin) !== comparable(name) && plugin ? `${name} · ${plugin}` : name);
  }
  return map;
});
const providerName = (id: string) => providerNameMap.value.get(id) || id || "未知来源";
function sourceLabel(id: string) {
  return sourceLabelMap.value.get(id) || providerName(id);
}
const rankPending = ref<Track[]>([]);
const rankChecking = ref(false);
const rankPaused = ref(false);
const rankChecked = ref(0);
const rankFailed = ref(0);
const rankNotice = ref("");
let rankAbort: AbortController | null = null;
const AUTO_SHEET_CHECK_CAP = 300;

function clearRankChecks() {
  rankAbort?.abort();
  rankAbort = null;
  rankChecking.value = false;
  rankPaused.value = false;
  rankPending.value = [];
  rankChecked.value = 0;
  rankFailed.value = 0;
  rankNotice.value = "";
}

function pauseRankChecks() {
  rankPaused.value = true;
  rankAbort?.abort();
  rankAbort = null;
  rankChecking.value = false;
  rankNotice.value = "已暂停后台可听检测，列表内歌曲可直接播放。";
}

function resumeRankChecks() {
  rankPaused.value = false;
  if (rankPending.value.length) {
    void checkNextRankBatch(true);
  } else if (!isEnd.value && request.value?.method === "getMusicSheetInfo") {
    void more();
  }
}

async function checkNextRankBatch(allowAutoPage = false) {
  if (rankChecking.value) return;
  rankPaused.value = false;
  if (!rankPending.value.length) {
    if (allowAutoPage && !isEnd.value && request.value?.method === "getMusicSheetInfo") {
      await more();
    }
    return;
  }
  const ticket = browseGeneration;
  const controller = new AbortController();
  rankAbort = controller;
  rankChecking.value = true;
  const valid = () => ticket === browseGeneration && !controller.signal.aborted;
  const autoPageLimit = allowAutoPage
    ? rankChecked.value + AUTO_SHEET_CHECK_CAP
    : Math.max(AUTO_SHEET_CHECK_CAP, rankChecked.value + rankPending.value.length);

  try {
    while (valid() && !rankPaused.value) {
      while (valid() && !rankPaused.value && rankPending.value.length) {
        const batch = rankPending.value.slice(0, 24);
        const tail = rankPending.value.slice(batch.length);
        const settled = new Set<Track>();
        const previous = [...results.value];
        const checkedBefore = rankChecked.value;
        const failedBefore = rankFailed.value;

        await verifyRanking(
          batch,
          async (track) => {
            try {
              return await api(
                "check-track",
                {
                  source: track.source,
                  item: track,
                  quality: library.quality,
                },
                controller.signal,
              );
            } finally {
              if (valid()) settled.add(track);
            }
          },
          valid,
          (passed, checked, failed) => {
            results.value = uniqueTracks([...previous, ...passed]);
            rankChecked.value = checkedBefore + checked;
            rankFailed.value = failedBefore + failed;
            rankPending.value = [...batch.filter((t) => !settled.has(t)), ...tail];
          },
          4,
        );

        if (valid()) {
          rankPending.value = [...batch.filter((t) => !settled.has(t)), ...tail];
        }
        if (valid() && !rankPaused.value && rankPending.value.length) {
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      }

      // Automatically fetch & verify subsequent pages for multi-page playlists (up to autoPageLimit).
      if (
        valid() &&
        !rankPaused.value &&
        !rankPending.value.length &&
        !isEnd.value &&
        request.value?.method === "getMusicSheetInfo" &&
        rankChecked.value < autoPageLimit
      ) {
        const r = request.value;
        const nextPage = pageNo.value + 1;
        const nextArgs = [...r.args];
        nextArgs[1] = nextPage;
        try {
          const nextRes = await call(r.source, r.method, nextArgs, controller.signal);
          if (!valid()) break;
          const items = Array.isArray(nextRes) ? nextRes : nextRes.musicList || nextRes.data || [];
          const normalized = normalize(items, r.source === "bili-list" ? "bilibili" : r.source);
          if (nextRes._trackIds) {
            r.args[0] = { ...r.args[0], _trackIds: nextRes._trackIds };
          }
          pageNo.value = nextPage;
          isEnd.value = typeof nextRes.isEnd === "boolean" ? nextRes.isEnd : !normalized.length;
          if (normalized.length) {
            rankPending.value = normalized;
            continue;
          }
        } catch {
          break;
        }
      }
      break;
    }

    if (valid()) {
      rankNotice.value = results.value.length
        ? "已自动移除不可听曲目，列表仅保留通过播放检测的歌曲。"
        : rankPending.value.length || !isEnd.value
          ? "已检测曲目暂不可播放，可继续检测后续歌曲。"
          : "当前列表未找到可播放歌曲，可切换其他歌单或榜单。";
    }
  } finally {
    if (rankAbort === controller) rankAbort = null;
    if (valid()) rankChecking.value = false;
  }
}

function onMainScroll(event: Event) {
  if (
    busy.value ||
    rankChecking.value ||
    rankPaused.value ||
    error.value ||
    request.value?.method !== "getMusicSheetInfo"
  ) {
    return;
  }
  if (!rankPending.value.length && isEnd.value) return;
  const el = event.currentTarget as HTMLElement | null;
  if (!el) return;
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 280) {
    if (rankPending.value.length) void checkNextRankBatch(true);
    else void more();
  }
}
const mainView = ref<HTMLElement>();
const searchInput = ref<HTMLInputElement>();
const immersive = ref(false);
const fullScreen = ref(false);
const pureControlsVisible = ref(false);
const pureHudHovering = ref(false);
const purePointerDown = ref(false);
let pureHideTimer: ReturnType<typeof setTimeout> | undefined;
let pureEnteredAt = 0;
let lastPureMouseX = -1;
let lastPureMouseY = -1;

function schedulePureHide(delayMs = 2200) {
  clearTimeout(pureHideTimer);
  if (!pureMode.value) return;
  pureHideTimer = setTimeout(() => {
    if (!pureHudHovering.value && !purePointerDown.value) {
      pureControlsVisible.value = false;
    }
  }, delayMs);
}

function enterPureMode() {
  pureMode.value = true;
  pureControlsVisible.value = false;
  pureHudHovering.value = false;
  purePointerDown.value = false;
  pureEnteredAt = performance.now();
  lastPureMouseX = -1;
  lastPureMouseY = -1;
  clearTimeout(pureHideTimer);
  mobileNav.value = false;
  sourcePicker.value = false;
}

function exitPureMode() {
  pureMode.value = false;
  pureControlsVisible.value = false;
  pureHudHovering.value = false;
  purePointerDown.value = false;
  clearTimeout(pureHideTimer);
}

function togglePureMode() {
  if (pureMode.value) exitPureMode();
  else enterPureMode();
}

function onPureHudHover(hovering: boolean) {
  pureHudHovering.value = hovering;
  if (hovering) {
    pureControlsVisible.value = true;
    clearTimeout(pureHideTimer);
  } else if (pureMode.value && !purePointerDown.value) {
    schedulePureHide(1800);
  }
}

function onPureStageTap() {
  if (!pureMode.value) return;
  if (pureControlsVisible.value && !pureHudHovering.value) {
    pureControlsVisible.value = false;
    clearTimeout(pureHideTimer);
  } else {
    pureControlsVisible.value = true;
    schedulePureHide(3200);
  }
}

watch(pureMode, (active, _, cleanup) => {
  if (!active) {
    clearTimeout(pureHideTimer);
    return;
  }
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    if (performance.now() - pureEnteredAt < 260) {
      lastPureMouseX = event.clientX;
      lastPureMouseY = event.clientY;
      return;
    }
    if (lastPureMouseX < 0) {
      lastPureMouseX = event.clientX;
      lastPureMouseY = event.clientY;
      return;
    }
    if (Math.hypot(event.clientX - lastPureMouseX, event.clientY - lastPureMouseY) < 3) return;
    lastPureMouseX = event.clientX;
    lastPureMouseY = event.clientY;
    pureControlsVisible.value = true;
    if (!pureHudHovering.value && !purePointerDown.value) {
      schedulePureHide(2200);
    } else {
      clearTimeout(pureHideTimer);
    }
  };
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest(".player.is-pure, .pure-top-hud")) {
      purePointerDown.value = true;
      pureControlsVisible.value = true;
      clearTimeout(pureHideTimer);
    }
  };
  const onPointerUp = () => {
    if (!purePointerDown.value) return;
    purePointerDown.value = false;
    if (!pureHudHovering.value) {
      schedulePureHide(1800);
    }
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerUp, { passive: true });
  cleanup(() => {
    clearTimeout(pureHideTimer);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
  });
});
let previousPanel = false;
function onFullScreen() {
  if (fullScreen.value && !document.fullscreenElement) panelOpen.value = previousPanel && wide.value;
  fullScreen.value = !!document.fullscreenElement;
}
async function toggleFullScreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    previousPanel = panelOpen.value;
    await document.documentElement.requestFullscreen();
    panelOpen.value = false;
  } catch {
    notify("浏览器未能切换全屏");
  }
}
const canFullScreen = document.fullscreenEnabled;
watch([immersive, pureMode], ([imm, pure]) => {
  if (!imm && !pure && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
});
const sourcePicker = ref(false);
const desktop = matchMedia("(min-width: 1101px)");
const phone = matchMedia("(max-width: 760px)");
const wide = ref(desktop.matches);
const mobile = ref(phone.matches);
const chatHeight = ref<number>();
const composerFocused = ref(false);
function syncComposerFocus() {
  if (!mobile.value) {
    if (composerFocused.value) composerFocused.value = false;
    return;
  }
  requestAnimationFrame(() => {
    composerFocused.value = Boolean(document.activeElement?.closest?.(".composer textarea"));
  });
}
function syncViewport() {
  const viewport = window.visualViewport;
  chatHeight.value =
    mobile.value && viewport && viewport.height < window.innerHeight - 80 ? viewport.height : undefined;
}
const panelOpen = ref(wide.value);
const detailPanel = ref("chat");
watch([queueHidden, detailPanel], ([hidden, panel]) => {
  if (hidden && panel === "queue") detailPanel.value = "chat";
});
const compactRows = ref(false);
const studio = ref(false);
const recent = ref<string[]>([]);
const historyKey = "music-web:search-history";
const importSource = ref("");
const draggingFiles = ref(false);
const localProgress = ref("");
try {
  const stored = JSON.parse(localStorage.getItem(historyKey) || "[]");
  if (Array.isArray(stored)) recent.value = stored.filter((v) => typeof v === "string").slice(0, 8);
  compactRows.value = localStorage.getItem("music-web:compact") === "1";
  preloadNext.value = localStorage.getItem("music-web:preload-next") !== "0";
} catch {
  /* Preferences are optional. */
}
function remember(query?: string) {
  recent.value = query ? [query, ...recent.value.filter((q) => q !== query)].slice(0, 8) : [];
  try {
    localStorage.setItem(historyKey, JSON.stringify(recent.value));
  } catch {
    /* Session only. */
  }
}
watch(compactRows, (value) => {
  try {
    localStorage.setItem("music-web:compact", value ? "1" : "0");
  } catch {
    /* Session only. */
  }
});
watch(preloadNext, (value) => {
  try {
    localStorage.setItem("music-web:preload-next", value ? "1" : "0");
  } catch { /* Session only. */ }
});
watch(
  page,
  (nextPage) => {
    if (nextPage === "settings") void refreshAudioCacheStats();
  },
  { immediate: true },
);
watch(
  [detailPanel, panelOpen],
  () => {
    room.open = panelOpen.value && detailPanel.value === "chat";
  },
  { immediate: true },
);
watch(() => following.value?.id, (host) => {
  if (host) {
    studio.value = false;
  }
  if (!host && !current.value) immersive.value = false;
});
function mediaChanged() {
  wide.value = desktop.matches;
  mobile.value = phone.matches;
  syncViewport();
  panelOpen.value = wide.value;
  mobileNav.value = false;
}
function closeLayers() {
  exitPureMode();
  mobileNav.value = false;
  immersive.value = false;
  sourcePicker.value = false;
  if (!wide.value) panelOpen.value = false;
}
function openPanel(tab: string) {
  mobileNav.value = false;
  panelOpen.value = true;
  showPanel(tab);
}
function pickSong() {
  closeLayers();
  navigate("search");
  if (searchType.value !== "music") {
    source.value = "bilibili";
    if (parallelSearch.value && !availableSearchTypes.value.includes("music")) parallelSearch.value = false;
    searchType.value = "music";
    if (resultType.value !== "music") clearSearch();
  }
  void nextTick(() => {
    searchInput.value?.focus();
    searchInput.value?.select();
  });
}
function openMembers(showStudio = false) {
  studio.value = showStudio && !following.value;
  openPanel("online");
}
function togglePlayer() {
  if (!immersive.value && !current.value) return;
  immersive.value = !immersive.value;
  mobileNav.value = false;
  if (!wide.value) panelOpen.value = false;
  else if (
    immersive.value &&
    panelOpen.value &&
    detailPanel.value !== "online" &&
    detailPanel.value !== "comments"
  )
    openPanel("queue");
}
let gesture: { x: number; y: number } | null = null;
function touchStart(event: TouchEvent) {
  const touch = event.touches[0];
  gesture = mobile.value && immersive.value ? { x: touch.clientX, y: touch.clientY } : null;
}
function touchEnd(event: TouchEvent) {
  if (!gesture) return;
  const touch = event.changedTouches[0];
  if (touch.clientY - gesture.y > 60 && Math.abs(touch.clientX - gesture.x) < 50)
    immersive.value = false;
  gesture = null;
}
const isSearch = computed(
  () =>
    page.value === "search" && !artist.value && (!request.value || request.value.method === "search"),
);
const recommendProviders = computed(() => recommendationSources(providers.value));
const canRecommend = computed(() => recommendProviders.value.length > 0);
const recommendedSheets = computed(() => page.value === "recommend" && resultType.value === "sheet");
const recommendId = ref("");
const recommendNotice = ref("");
let recommendAbort: AbortController | undefined;
const importProviders = computed(() =>
  providers.value.filter((p) => p.capabilities.includes("importMusicSheet")),
);
const selectedImport = computed(() => importProviders.value.find((p) => p.id === importSource.value));
function changeLyrics(id: string, event: Event) {
  const target = event.target as HTMLInputElement;
  try {
    setLyricSources(
      target.checked
        ? [...selectedLyricSources.value, id]
        : selectedLyricSources.value.filter((item) => item !== id),
    );
  } catch (error) {
    target.checked = !target.checked;
    notify((error as Error).message);
  }
}
function dropAudio(event: DragEvent) {
  draggingFiles.value = false;
  if (!localBusy.value && event.dataTransfer?.files.length)
    void importFiles([...event.dataTransfer.files]);
}

// Keep a bounded set of in-memory pages. Songs and playlists stay in the library.
function snapshot() {
  return {
    page: page.value,
    playlist: activePlaylistId.value,
    scroll: mainView.value?.scrollTop || 0,
    keyword:
      request.value?.method === "search"
        ? request.value.args[0]
        : parallelActive.value
          ? searchRun.value.query
          : keyword.value,
    filter: filter.value,
    type: resultType.value,
    title: resultTitle.value,
    results: results.value,
    request: request.value,
    artist: artist.value,
    artistType: artistType.value,
    tags: tags.value,
    selectedTag: selectedTag.value,
    recommendId: recommendId.value,
    recommendNotice: recommendNotice.value,
    searchType:
      isSearch.value && (request.value || parallelActive.value) ? resultType.value : searchType.value,
    source: request.value?.method === "search" ? request.value.source : source.value,
    pageNo: pageNo.value,
    isEnd: isEnd.value,
    error: error.value,
    parallel: parallelActive.value,
    states: searchStates.value,
    run: searchRun.value,
    sourceFilter: resultSourceFilter.value,
    rankPending: rankPending.value,
    rankPaused: rankPaused.value,
    rankChecked: rankChecked.value,
    rankFailed: rankFailed.value,
    rankNotice: rankNotice.value,
    preview: lyricPreview.value,
    pending: busy.value || (rankChecking.value && !results.value.length),
  };
}
type View = ReturnType<typeof snapshot>;
const history = ref<View[]>([]);
const future = ref<View[]>([]);
const cache = new Map<string, View>();
function viewKey(target: string, id = activePlaylistId.value) {
  return target === "playlist" ? target + ":" + id : target;
}
function cacheablePage() {
  if (page.value === "recommend") return recommendedSheets.value;
  return page.value !== "search" || isSearch.value;
}
function rememberPage() {
  const view = snapshot();
  if (!view.pending) {
    if (cacheablePage()) {
      if (cache.size >= 20 && !cache.has(viewKey(view.page))) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      cache.set(viewKey(view.page), view);
    }
    history.value.push(view);
    if (history.value.length > 20) history.value.shift();
  }
  future.value = [];
}
function scrollTo(y = 0) {
  void nextTick(() => {
    if (mainView.value) mainView.value.scrollTop = y;
  });
}
function cancelBrowse() {
  recommendAbort?.abort();
  clearRankChecks();
  clearTimeout(sourceSelectionTimer);
  browseGeneration++;
  busy.value = false;
}
function restore(view: View) {
  closeLayers();
  cancelBrowse();
  page.value = view.page;
  activePlaylistId.value = view.playlist;
  keyword.value = view.page === "search" ? view.keyword : "";
  filter.value = view.filter;
  resultType.value = view.type;
  resultTitle.value = view.title;
  results.value = view.results;
  request.value = view.request;
  artist.value = view.artist;
  artistType.value = view.artistType;
  if (view.page === "recommend") {
    tags.value = view.tags;
    selectedTag.value = view.selectedTag;
    recommendId.value = view.recommendId || view.request?.source || "";
    recommendNotice.value = view.recommendNotice || "";
  }
  pageNo.value = view.pageNo;
  isEnd.value = view.isEnd;
  error.value = view.error;
  if (view.page === "search") {
    searchType.value = view.searchType;
    if (view.request?.method === "search" || view.parallel) parallelSearch.value = view.parallel;
    source.value = view.source;
  }
  parallelActive.value = view.parallel;
  searchStates.value = view.states;
  searchRun.value = view.run;
  resultSourceFilter.value = view.sourceFilter;
  rankPending.value = view.rankPending;
  rankPaused.value = Boolean(view.rankPaused);
  rankChecked.value = view.rankChecked;
  rankFailed.value = view.rankFailed;
  rankNotice.value = view.rankNotice;
  if (view.page === "lyric-preview") lyricPreview.value = view.preview;
  scrollTo(view.scroll);
  if (
    view.request?.method === "getMusicSheetInfo" &&
    view.rankPending.length &&
    !view.rankPaused
  ) {
    void checkNextRankBatch();
  }
}
function travel(back: boolean) {
  if (immersive.value) {
    togglePlayer();
    return;
  }
  const stack = back ? history.value : future.value;
  while (stack.length) {
    const view = stack.pop()!;
    if (view.page === "playlist" && !library.playlists.some((p) => p.id === view.playlist)) continue;
    const now = snapshot();
    if (!now.pending) {
      (back ? future.value : history.value).push(now);
      const key = viewKey(now.page);
      if (cache.has(key) && cacheablePage()) cache.set(key, now);
    }
    restore(view);
    break;
  }
}
function navigate(target: string, playlistId?: string, reset = false) {
  closeLayers();
  const key = viewKey(target, playlistId);
  if (!reset && key === viewKey(page.value) && (target !== "search" || isSearch.value)) {
    if (target === "recommend" && !recommendedSheets.value) {
      const list = cache.get(key);
      if (list?.type === "sheet") return restore(list);
      reset = true;
    } else return;
  }
  rememberPage();
  const cached = cache.get(key);
  if (!reset && cached && target !== "lyric-preview") {
    restore(cached);
    return;
  }
  cancelBrowse();
  resultSourceFilter.value = null;
  parallelActive.value = false;
  error.value = "";
  filter.value = "";
  artist.value = null;
  request.value = null;
  isEnd.value = true;
  results.value = [];
  resultType.value = searchType.value;
  page.value = target;
  if (target !== "search") keyword.value = "";
  if (playlistId) activePlaylistId.value = playlistId;
  if (target === "search") resultTitle.value = "搜索音乐";
  if (target === "rank") resultTitle.value = "本站歌曲播放榜";
  if (target === "recommend") void recommendations();
  scrollTo();
}
function clearSearch() {
  navigate("search", undefined, true);
  keyword.value = "";
  searchInput.value?.focus();
}
function changeSource() {
  searchType.value = availableSearchTypes.value.includes(searchType.value)
    ? searchType.value
    : availableSearchTypes.value[0] || "music";
  if (keyword.value.trim() && !parallelSearch.value) search();
  else resultType.value = searchType.value;
}
function expandTrack(track: Track) {
  if (current.value && trackKey(current.value) === trackKey(track) && !immersive.value) togglePlayer();
}
function onKeyboard(event: KeyboardEvent) {
  if (event.isComposing || document.querySelector("dialog[open], .chat-lightbox")) return;
  if (event.key === "Escape") {
    if (pureMode.value) {
      exitPureMode();
      return;
    }
    if (document.fullscreenElement) return;
    if (sourcePicker.value) sourcePicker.value = false;
    else if (mobileNav.value) mobileNav.value = false;
    else if (panelOpen.value && !wide.value) panelOpen.value = false;
    else if (immersive.value) togglePlayer();
    else if (panelOpen.value) panelOpen.value = false;
    return;
  }
  const target = event.target as HTMLElement;
  if (
    ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "SUMMARY"].includes(target.tagName) ||
    target.isContentEditable
  )
    return;
  if (event.code === "Space") {
    event.preventDefault();
    if (!event.repeat) void togglePlay();
  }
  if (event.key === "/" || (event.key === "k" && (event.metaKey || event.ctrlKey))) {
    event.preventDefault();
    closeLayers();
    void nextTick(() => searchInput.value?.focus());
  }
}
function normalize(items: any[], src: string) {
  return items.filter(Boolean).map((item) => ({
    ...item,
    source: src,
    title: item.title || item.name || "未命名",
    artist: item.artist || "",
  }));
}
async function browse(
  method: string,
  args: any[],
  type: string,
  title: string,
  append = false,
  explicitSource = source.value,
) {
  rankAbort?.abort();
  rankChecking.value = false;
  rankPaused.value = false;
  rankPending.value = [];
  if (!append) {
    rankChecked.value = 0;
    rankFailed.value = 0;
    isEnd.value = true;
  }
  const ticket = ++browseGeneration;
  parallelActive.value = false;
  resultSourceFilter.value = null;
  busy.value = true;
  error.value = "";
  if (!append) {
    results.value = [];
    pageNo.value = 1;
  }
  resultType.value = type;
  resultTitle.value = title;
  request.value = { source: explicitSource, method, args, type, title };
  try {
    const result = await call(explicitSource, method, args);
    if (ticket !== browseGeneration) return;
    const items = Array.isArray(result) ? result : result.musicList || result.data || [];
    const normalized = normalize(items, explicitSource === "bili-list" ? "bilibili" : explicitSource);
    if (method === "getMusicSheetInfo" && result._trackIds)
      request.value.args[0] = { ...args[0], _trackIds: result._trackIds };
    if (method === "getMusicSheetInfo") {
      rankPending.value = normalized;
      if (!append) results.value = [];
      isEnd.value = typeof result.isEnd === "boolean" ? result.isEnd : true;
      busy.value = false;
      await checkNextRankBatch(!append);
      return;
    }
    results.value = append ? [...results.value, ...normalized] : normalized;
    isEnd.value =
      typeof result.isEnd === "boolean"
        ? result.isEnd
        : method === "search" || method === "getArtistWorks"
          ? items.length < 20
          : true;
  } catch (err) {
    if (ticket === browseGeneration) error.value = (err as Error).message;
  } finally {
    if (ticket === browseGeneration) busy.value = false;
  }
}
function searchFromStats(query: string) {
  keyword.value = query;
  searchType.value = "music";
  search();
}
function search() {
  clearTimeout(sourceSelectionTimer);
  if (!keyword.value.trim()) return;
  if (mobile.value) searchInput.value?.blur();
  rememberPage();
  if (!wide.value) panelOpen.value = false;
  filter.value = "";
  clearRankChecks();
  immersive.value = false;
  remember(keyword.value.trim());
  scrollTo();
  page.value = "search";
  artist.value = null;
  mobileNav.value = false;
  if (parallelSearch.value) {
    parallelStart();
    return;
  }
  void browse(
    "search",
    [keyword.value.trim(), 1, searchType.value],
    searchType.value,
    `“${keyword.value.trim()}”`,
  );
}
function retry() {
  if (recommendedSheets.value) {
    void recommendations(recommendId.value, currentTag(), results.value.length ? pageNo.value + 1 : 1);
    return;
  }
  if (request.value) {
    const r = request.value;
    const args = [...r.args];
    if (
      [
        "search",
        "getAlbumInfo",
        "getArtistWorks",
        "getMusicSheetInfo",
      ].includes(r.method)
    )
      args[1] = 1;
    void browse(r.method, args, r.type, r.title, false, r.source);
  }
}
async function more() {
  if (busy.value || rankChecking.value) return;
  if (recommendedSheets.value) {
    await recommendations(recommendId.value, currentTag(), pageNo.value + 1);
    return;
  }
  if (rankPending.value.length) {
    await checkNextRankBatch();
    return;
  }
  if (parallelActive.value) {
    const tasks = searchStates.value
      .filter(
        (s) =>
          !s.isEnd &&
          !s.error &&
          !s.loading &&
          (!resultSourceFilter.value || s.source === resultSourceFilter.value),
      )
      .map((s) => ({ source: s.source, page: s.page + 1 }));
    if (tasks.length) await parallelBatch(tasks, browseGeneration);
    return;
  }
  if (!request.value) return;
  const r = request.value;
  const args = [...r.args];
  const nextPage = pageNo.value + 1;
  args[1] = nextPage;
  const pending = browse(r.method, args, r.type, r.title, true, r.source);
  const ticket = browseGeneration;
  await pending;
  if (!error.value && ticket === browseGeneration) pageNo.value = nextPage;
}
function currentTag() {
  return tags.value.find(t => String(t.id) === selectedTag.value) || {};
}
// A refresh can interrupt the first request before there is a list to restore.
watch([recommendedSheets, canRecommend], ([visible, ready]) => {
  if (visible && ready && !busy.value && !request.value && !error.value)
    void recommendations(recommendId.value || undefined, currentTag());
});
async function recommendations(
  id = recommendId.value || recommendProviders.value[0]?.id || "",
  tag: RecommendationTag = {},
  number = 1,
) {
  recommendAbort?.abort();
  const controller = new AbortController();
  recommendAbort = controller;
  const ticket = ++browseGeneration;
  const active = () => ticket === browseGeneration && !controller.signal.aborted;
  busy.value = true;
  error.value = "";
  recommendNotice.value = "";
  if (id !== recommendId.value) tags.value = [];
  recommendId.value = id;
  if (number === 1) {
    request.value = null;
    results.value = [];
    pageNo.value = 1;
    isEnd.value = true;
    resultTitle.value = "推荐歌单";
    resultType.value = "sheet";
    selectedTag.value = String(tag.id ?? "");
  }
  try {
    const feed = await loadRecommendedPage(recommendProviders.value,
      { source: id, tag, page: number }, controller.signal);
    if (!active()) return;
    const actual = feed.source.id;
    if (actual !== id) {
      tags.value = [];
      selectedTag.value = "";
      recommendId.value = actual;
      recommendNotice.value = `${providerName(id)} 暂不可用，已切换到 ${feed.source.name}`;
      scrollTo();
    }
    const previous = feed.page > 1 ? results.value : [];
    const seen = new Set(previous.map(s => String(s.id)));
    const items = normalize(feed.items, actual).filter(s => !seen.has(String(s.id)));
    results.value = [...previous, ...items];
    pageNo.value = feed.page;
    isEnd.value = feed.isEnd || !items.length;
    request.value = { source: actual, method: "getRecommendSheetsByTag", args: [feed.tag, feed.page],
      type: "sheet", title: "推荐歌单" };
    busy.value = false;
    if (!tags.value.length && feed.page === 1) {
      const options = await loadRecommendationTags(feed.source, controller.signal);
      if (active()) tags.value = options;
    }
  } catch (err) {
    if (!active()) return;
    error.value = (err as Error).message;
    busy.value = false;
  }
}
function openResult(item: any) {
  rememberPage();
  scrollTo();
  const type = resultType.value;
  if (type === "artist") {
    artist.value = item;
    artistType.value = "music";
    void artistWorks("music");
    return;
  }
  artist.value = null;
  if (type === "album")
    void browse("getAlbumInfo", [item, 1], "music", item.title, false, item.source);
  else if (type === "sheet") {
    if (recommendProviders.value.some(p => p.id === item.source && p.capabilities.includes("getMusicSheetInfo")) ||
        providers.value.find((p) => p.id === item.source)?.capabilities.includes("getMusicSheetInfo"))
      void browse("getMusicSheetInfo", [item, 1], "music", item.title, false, item.source);
    else notify("该插件只支持搜索此类歌单；请使用「导入在线歌单」和平台分享码导入");
  }
}
function artistWorks(type: string) {
  artistType.value = type;
  void browse(
    "getArtistWorks",
    [artist.value, 1, type],
    type,
    artist.value.title,
    false,
    artist.value.source,
  );
}
const dialog = ref<InstanceType<typeof UiModal>>();
const dialogType = ref("");
const dialogTitle = ref("");
const formName = ref("");
const sessionHasPin = ref(true);
const formCurrentPin = ref("");
const formNewPin = ref("");
const formCover = ref("");
const playlistCoverInput = ref<HTMLInputElement>();
const playlistCoverBusy = ref(false);
const importValue = ref("");
const formTarget = ref("favorites");
const dialogBusy = ref(false);
const favoriteBatchController = ref<AbortController | null>(null);
const favoriteBatchProgress = ref("");
const playlistCoverCandidates = computed(() => {
  if (dialogType.value !== "rename" || !activePlaylist.value) return [];
  const covers: string[] = [];
  for (const track of activePlaylist.value.tracks) {
    const url = artwork(track);
    if (url && !covers.includes(url)) covers.push(url);
    if (covers.length >= 6) break;
  }
  return covers;
});
const formCoverIsDataUrl = computed(() => formCover.value.startsWith("data:image/"));
async function pickPlaylistCoverFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || playlistCoverBusy.value) return;
  playlistCoverBusy.value = true;
  dialogError.value = "";
  try {
    formCover.value = await encodePlaylistCoverFile(file);
  } catch (err) {
    dialogError.value = (err as Error).message || "封面图片处理失败";
  } finally {
    playlistCoverBusy.value = false;
  }
}
function closeDialog() {
  if (dialogBusy.value && !favoriteBatchController.value) return;
  if (favoriteBatchController.value) {
    favoriteBatchController.value.abort();
    favoriteBatchController.value = null;
    dialogBusy.value = false;
    notify(dialogType.value === "import" ? "歌单导入检测已取消" : "收藏检查已取消，已加入的歌曲保留");
  }
  dialog.value?.close();
}
const dialogError = ref("");
const pendingTracks = ref<Track[]>([]);
function openDialog(type: string, tracks: Track[] = []) {
  dialogType.value = type;
  importSource.value = importProviders.value.some((p) => p.id === source.value)
    ? source.value
    : importProviders.value[0]?.id || "";
  dialogError.value = "";
  dialogBusy.value = false;
  dialogTitle.value =
    (
      {
        create: "新建歌单",
        rename: "编辑歌单",
        nickname: "修改昵称",
        pin: sessionHasPin.value ? "修改个人 PIN" : "设置个人 PIN",
        add: "加入歌单",
        import: "导入在线歌单",
        delete: "删除歌单",
        restore: "恢复备份",
      } as Record<string, string>
    )[type] || "";
  formName.value = type === "nickname" ? room.nickname || room.me?.name || ""
    : type === "rename" ? activePlaylist.value?.name || "" : "";
  formCurrentPin.value = "";
  formNewPin.value = "";
  formCover.value = type === "rename" ? activePlaylist.value?.cover || "" : "";
  importValue.value = "";
  formTarget.value = "favorites";
  pendingTracks.value = tracks;
  void nextTick(() => dialog.value?.showModal());
}
async function submitDialog() {
  if (dialogBusy.value) return;
  dialogError.value = "";
  const name = formName.value.trim();
  if (["create", "rename", "import"].includes(dialogType.value) && !name) {
    dialogError.value = "请输入歌单名称";
    return;
  }
  if (dialogType.value === "nickname") {
    if (!name) {
      dialogError.value = "请输入昵称";
      return;
    }
    dialogBusy.value = true;
    try {
      await api("session/nickname", { name });
      notify("昵称已更新");
    } catch (error) {
      dialogError.value = (error as Error).message;
      return;
    } finally {
      dialogBusy.value = false;
    }
  } else if (dialogType.value === "pin") {
    const currentPin = formCurrentPin.value.trim();
    const newPin = formNewPin.value.trim();
    if (sessionHasPin.value && !/^\d{4}$/.test(currentPin)) {
      dialogError.value = "请输入当前 4 位数字个人 PIN";
      return;
    }
    if (!/^\d{4}$/.test(newPin)) {
      dialogError.value = "请输入新的 4 位数字个人 PIN";
      return;
    }
    dialogBusy.value = true;
    try {
      const res = await api<{ ok: boolean; hasPin: boolean; merged?: boolean }>("session/pin", {
        ...(sessionHasPin.value ? { currentPin } : {}),
        newPin,
      });
      sessionHasPin.value = Boolean(res.hasPin);
      notify(res.merged ? "已合并至同名账号，等级与经验已同步" : "个人 PIN 已保存");
    } catch (error) {
      dialogError.value = (error as Error).message;
      return;
    } finally {
      dialogBusy.value = false;
    }
  } else if (dialogType.value === "create") {
    const rawCover = formCover.value.trim();
    const cleanCover = rawCover ? sanitizeLocalPlaylistCover(rawCover) : undefined;
    if (rawCover && !cleanCover) {
      dialogError.value = "请上传本地封面图片，或填写有效的 http/https 图片链接";
      return;
    }
    const id = newId();
    library.playlists.push({ id, name, ...(cleanCover ? { cover: cleanCover } : {}), tracks: [] });
    navigate("playlist", id);
  } else if (dialogType.value === "rename" && activePlaylist.value) {
    const rawCover = formCover.value.trim();
    const cleanCover = rawCover ? sanitizeLocalPlaylistCover(rawCover) : undefined;
    if (rawCover && !cleanCover) {
      dialogError.value = "请上传本地封面图片，或填写有效的 http/https 图片链接";
      return;
    }
    activePlaylist.value.name = name;
    if (cleanCover) activePlaylist.value.cover = cleanCover;
    else delete activePlaylist.value.cover;
    notify("歌单信息已保存");
  } else if (dialogType.value === "add") {
    const controller = new AbortController();
    favoriteBatchController.value = controller;
    dialogBusy.value = true;
    try {
      await addTracks(formTarget.value, [...pendingTracks.value], {
        signal: controller.signal,
        progress: (done, total) => {
          favoriteBatchProgress.value = `检查收藏 ${done} / ${total}`;
        },
      });
    } finally {
      if (favoriteBatchController.value === controller) {
        dialogBusy.value = false;
        favoriteBatchController.value = null;
      }
    }
    if (controller.signal.aborted) return;
  } else if (dialogType.value === "delete" && activePlaylist.value?.id !== "favorites") {
    library.playlists = library.playlists.filter((p) => p.id !== activePlaylistId.value);
    navigate("playlist", "favorites");
  } else if (dialogType.value === "import") {
    if (!importValue.value.trim()) {
      dialogError.value = "请输入歌单链接或分享码";
      return;
    }
    const controller = new AbortController();
    favoriteBatchController.value = controller;
    dialogBusy.value = true;
    favoriteBatchProgress.value = "正在读取歌单…";
    try {
      const data = await call(importSource.value, "importMusicSheet", [importValue.value.trim()], controller.signal);
      const candidates = uniqueTracks(normalize(Array.isArray(data) ? data : data.musicList || [], importSource.value));
      if (!candidates.length) throw new Error("未获取到歌曲，请确认链接与当前音源匹配");
      let playableTracks: Track[] = [];
      await verifyRanking(
        candidates,
        (track) =>
          api(
            "check-track",
            { source: track.source, item: track, quality: library.quality },
            controller.signal,
          ),
        () => !controller.signal.aborted,
        (passed, checked) => {
          playableTracks = passed;
          favoriteBatchProgress.value = `检测可听歌曲 ${checked} / ${candidates.length}`;
        },
      );
      if (controller.signal.aborted) return;
      if (!playableTracks.length) throw new Error("该歌单内没有通过可听检测的歌曲");
      const removed = candidates.length - playableTracks.length;
      const id = newId();
      library.playlists.push({ id, name, tracks: playableTracks });
      navigate("playlist", id);
      if (removed > 0) notify(`已导入 ${playableTracks.length} 首可听歌曲，自动移除 ${removed} 首不可听曲目`);
    } catch (err) {
      if (!controller.signal.aborted) dialogError.value = (err as Error).message;
      return;
    } finally {
      if (favoriteBatchController.value === controller) {
        dialogBusy.value = false;
        favoriteBatchController.value = null;
        favoriteBatchProgress.value = "";
      }
    }
  } else if (dialogType.value === "restore" && backup.value) {
    try {
      applyImportedLibrary(backup.value.library, backup.value.lyricBindings);
    } catch (err) {
      dialogError.value = (err as Error).message;
      return;
    }
    stop();
    cache.clear();
    history.value = future.value = [];
    backup.value = null;
    navigate("playlist", "favorites");
    notify("备份已恢复");
  }
  dialog.value?.close();
}
function removeTrack(track: Track) {
  const key = trackKey(track);
  if (page.value === "local" && track.source === "local") {
    for (const list of library.playlists) {
      list.tracks = list.tracks.filter((t) => trackKey(t) !== key);
    }
    library.queue = library.queue.filter((t) => trackKey(t) !== key);
    if (current.value && trackKey(current.value) === key) {
      stop();
      current.value = null;
    }
    if (!track.streamUrl) {
      void deleteAudio(String(track.id));
    }
    notify(`已从本地音乐删除「${displayTitle(track.title)}」`);
    return;
  }
  if (activePlaylist.value)
    activePlaylist.value.tracks = activePlaylist.value.tracks.filter(
      (t) => trackKey(t) !== key,
    );
}
function exportBackup() {
  try {
    downloadJson(serializeLibraryBackup(library, lyricBindings.value), "music-web-backup");
  } catch (err) {
    notify((err as Error).message);
  }
}
function exportPlaylist() {
  if (!activePlaylist.value) return;
  try {
    downloadJson(
      serializePlaylists([activePlaylist.value], lyricBindings.value),
      activePlaylist.value.name,
    );
  } catch (err) {
    notify((err as Error).message);
  }
}
function downloadJson(json: string, name: string) {
  const blob = new Blob([json], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function importPlaylistJson(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || playlistImportBusy.value) return;
  playlistImportBusy.value = true;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("歌单文件不能超过 10 MB");
    const incoming = parsePlaylistBundle(await file.text());
    const playlists = incoming.playlists;
    applyImportedLibrary(
      { ...library, playlists: mergePlaylists(library.playlists, playlists) },
      incoming.lyricBindings === undefined
        ? undefined
        : { ...lyricBindings.value, ...incoming.lyricBindings },
    );
    navigate("playlist", playlists[0].id);
    const hasLocal = playlists.some((list) => list.tracks.some((track) => track.source === "local"));
    notify(
      `已导入 ${playlists.length} 个歌单及 ${Object.keys(incoming.lyricBindings || {}).length} 首歌词关联，保留已有歌曲${hasLocal ? "；JSON 不含本地音频文件" : ""}`,
    );
  } catch (err) {
    notify((err as Error).message);
  } finally {
    playlistImportBusy.value = false;
    input.value = "";
  }
}
const backup = ref<ReturnType<typeof parseLibraryBackup> | null>(null);
async function readBackup(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  try {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) throw new Error("备份文件不能超过 10 MB");
    backup.value = parseLibraryBackup(await file.text());
    openDialog("restore");
  } catch (err) {
    notify((err as Error).message);
  } finally {
    input.value = "";
  }
}
const webExtractorDialog = ref<InstanceType<typeof WebMediaExtractor>>();

function appendLocalTracks(tracks: Track[], playFirst = false) {
  if (!tracks.length) return;
  let p = library.playlists.find((item) => item.id === "local-files");
  if (!p) {
    p = { id: "local-files", name: "本地导入", tracks: [] };
    library.playlists.push(p);
  }
  p.tracks = uniqueTracks([...tracks, ...p.tracks]);
  navigate("local", undefined, true);
  if (playFirst) {
    void activateTrack(tracks[0], p.tracks);
  }
}

async function importLocal(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files || [])];
  input.value = "";
  await importFiles(files);
}
async function importFiles(files: File[]) {
  if (!files.length || localBusy.value) return;
  localBusy.value = true;
  const tracks: Track[] = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!isSupportedLocalFile(file)) continue;
      const id = `${file.name}:${file.size}:${file.lastModified}`;
      localProgress.value = `正在解析 ${i + 1} / ${files.length}`;
      const inspected = await inspectImportedMediaBlob(file, file.name);
      await storeAudio(id, inspected.blob);
      tracks.push({
        id,
        source: "local",
        local: true,
        title: inspected.title,
        artist: inspected.artist,
        album: inspected.album,
        ...(inspected.duration ? { duration: inspected.duration } : {}),
        ...(inspected.artwork ? { artwork: inspected.artwork } : {}),
        formatBadge: inspected.formatBadge,
      });
    }
  } catch (err) {
    notify((err as Error).message);
  } finally {
    if (tracks.length) {
      appendLocalTracks(tracks, false);
      notify(`已导入 ${tracks.length} 首本地媒体`);
    }
    if (!tracks.length && !notification.value) {
      notify(`未找到支持的音视频格式（支持 ${LOCAL_FORMATS_SUMMARY}）`);
    }
    localBusy.value = false;
    localProgress.value = "";
  }
}
async function refreshInfo() {
  if (!current.value || ["local", sharedFileSource].includes(current.value.source)) return;
  const track = current.value;
  try {
    const info = await call(track.source, "getMusicInfo", [track]);
    if (current.value && trackKey(current.value) === trackKey(track))
      current.value = { ...track, ...info };
  } catch (err) {
    notify((err as Error).message);
  }
}
watch(
  [
    () => current.value && trackKey(current.value),
    () => Boolean(following.value && (roomTrack.value?.hideLyrics || roomTrack.value?.hideTitle)),
  ],
  () => {
    if (!current.value) return;
    comments.value = [];
    commentsError.value = "";
    if (
      !currentProvider.value?.capabilities.includes("getMusicComments") &&
      detailPanel.value === "comments"
    )
      detailPanel.value = "queue";
    const roomConcealed = Boolean(
      following.value && (roomTrack.value?.hideLyrics || roomTrack.value?.hideTitle),
    );
    if (!roomConcealed && !lyric.value) reloadLyrics(true);
    if (detailPanel.value === "comments") void loadComments();
  },
  { immediate: true },
);
function reloadLyrics(defer = false) {
  void fetchLyric({
    defer,
    native: Boolean(currentProvider.value?.capabilities.includes("getLyric")),
  });
}
function showPanel(panel: string) {
  detailPanel.value = panel;
  if (panel === "comments" && current.value) void loadComments();
}
// Only views displaying live diagnostics need the room-wide provider activity feed.
watch(() => page.value === "sources" || (isSearch.value && sourcePicker.value && parallelSearch.value),
  (visible, _, cleanup) => {
    if (!visible) return;
    const events = new EventSource("/api/providers/events");
    events.addEventListener("providers", (event) => {
      try {
        providers.value = activeProviders(JSON.parse(event.data));
        eventsConnected.value = true;
      } catch {
        eventsConnected.value = false;
      }
    });
    events.onerror = () => { eventsConnected.value = false; };
    cleanup(() => {
      events.close();
      eventsConnected.value = false;
    });
  },
);
onMounted(async () => {
  document.addEventListener("fullscreenchange", onFullScreen);
  window.addEventListener("keydown", onKeyboard);
  desktop.addEventListener("change", mediaChanged);
  phone.addEventListener("change", mediaChanged);
  window.visualViewport?.addEventListener("resize", syncViewport);
  syncViewport();
  try {
    void api<{ user: unknown; hasPin?: boolean }>("session")
      .then((res) => {
        if (typeof res?.hasPin === "boolean") sessionHasPin.value = res.hasPin;
      })
      .catch(() => {});
    providers.value = activeProviders(await api("providers"));
    saveSearchPreferences();
  } catch (err) {
    error.value = `本地服务连接失败：${(err as Error).message}`;
  }
});
onUnmounted(() => {
  exitPureMode();
  recommendAbort?.abort();
  rankAbort?.abort();
  favoriteBatchController.value?.abort();
  document.removeEventListener("fullscreenchange", onFullScreen);
  window.removeEventListener("keydown", onKeyboard);
  desktop.removeEventListener("change", mediaChanged);
  phone.removeEventListener("change", mediaChanged);
  window.visualViewport?.removeEventListener("resize", syncViewport);
  clearTimeout(sourceSelectionTimer);
});
watch(playing, (value) => {
  if (value && !following.value && current.value && !["request", "local", sharedFileSource].includes(current.value.source))
    void api("playback-report", {
      source: matchedStream.value?.source ?? current.value.source,
      state: "playing",
    }).catch(() => {});
});
watch(playbackError, (value) => {
  if (
    !following.value &&
    current.value &&
    !["request", "local", sharedFileSource].includes(current.value.source) &&
    /^(音频加载失败|流媒体播放失败)/.test(value)
  )
    void api("playback-report", {
      source: matchedStream.value?.source ?? current.value.source,
      state: "error",
    }).catch(() => {});
});
</script>

<template>
  <div
    class="app-shell"
    :style="{ height: chatHeight ? chatHeight + 'px' : undefined }"
    :class="{
      immersive,
      'pure-mode': pureMode,
      'with-panel': panelOpen && !pureMode,
      'compact-rows': compactRows,
      'mobile-menu-open': mobileNav,
      'studio-open': panelOpen && detailPanel === 'online' && studio,
      'chat-following': room.open && following,
      'composer-focused': composerFocused,
    }"
    @focusin="syncComposerFocus"
    @focusout="syncComposerFocus"
  >
    <aside class="sidebar" :class="{ expanded: mobileNav }">
      <a class="brand" href="#" @click.prevent="navigate('search')">
        <span class="brand-mark"><Disc3 :size="19" /></span>
        <span>Music<span class="brand-light">Web</span></span>
      </a>
      <div v-if="room.me" class="sidebar-profile-wrap">
        <button
          type="button"
          class="profile-card"
          :class="{ active: page === 'settings' }"
          title="点击前往个人设置与头像管理"
          @click="navigate('settings')"
        >
          <RoomAvatar :avatar="room.me.avatar" :src="room.me.avatarUrl" :user="room.me" :previewable="false" size="md" />
          <span class="profile-card__body">
            <span class="profile-card__top">
              <strong class="truncate">{{ room.me.name }}</strong>
              <span
                class="profile-card__rate"
                :class="{ 'is-resonance': isResonanceExp, 'is-double': isDoubleExp && !isResonanceExp }"
              >
                {{ currentExpMultiplier }}×
              </span>
            </span>
            <ListeningLevel :level="myLevel" />
          </span>
          <ChevronRight :size="15" class="profile-card__arrow" />
          <span class="profile-card__bar" aria-hidden="true">
            <i :style="{ width: `${myLevelProgressPct}%` }"></i>
          </span>
        </button>
        <UiButton
          v-if="mobile"
          variant="ghost"
          size="xs"
          class="mobile-studio-shortcut"
          @click="openMembers(true)"
        >
          <Radio :size="13" />{{ following ? "在线用户" : "我的演播厅" }}
        </UiButton>
      </div>
      <div class="nav-body">
        <nav aria-label="音乐导航">
          <button :class="{ active: page === 'search' }" @click="navigate('search')">
            <Search />搜索音乐
          </button>
          <button :class="{ active: page === 'rank' }" @click="navigate('rank')">
            <Radio />排行榜
          </button>
          <button
            :class="{ active: page === 'recommend' }"
            :disabled="!canRecommend"
            @click="navigate('recommend')"
          >
            <Disc3 />推荐歌单
          </button>
          <button :class="{ active: page === 'shared' }" @click="navigate('shared')">
            <LibraryBig />本地歌单
          </button>
          <button :class="{ active: page === 'local' }" @click="navigate('local')">
            <Music2 />本地音乐
          </button>
        </nav>
        <div class="nav-heading">
          <span>我的歌单</span
          ><UiButton variant="icon" size="xs" aria-label="新建歌单" @click="openDialog('create')">
            <Plus :size="16" />
          </UiButton>
        </div>
        <nav class="playlists" aria-label="我的歌单">
          <button
            v-for="list in library.playlists"
            :key="list.id"
            :class="{
              active: page === 'playlist' && activePlaylistId === list.id,
            }"
            @click="navigate('playlist', list.id)"
          >
            <img
              v-if="list.cover"
              :src="list.cover"
              alt=""
              class="playlist-nav-cover"
              referrerpolicy="no-referrer"
              @error="coverFailed"
            /><Heart
              v-else-if="list.id === 'favorites'"
              :class="{
                filled: page === 'playlist' && activePlaylistId === 'favorites',
              }"
            /><ListMusic v-else /><span>{{ list.name }}</span
            ><small>{{ list.tracks.length }}</small>
          </button>
        </nav>
        <div class="sidebar-bottom">
          <button :disabled="playlistImportBusy" @click="playlistInput?.click()">
            <Upload />{{ playlistImportBusy ? "导入中…" : "导入 JSON 歌单" }}
          </button>
          <button :disabled="!importProviders.length" @click="openDialog('import')">
            <ArrowDownToLine />导入在线歌单
          </button>
          <button :class="{ active: page === 'sources' }" @click="navigate('sources')">
            <Server />音源管理
          </button>
          <button :class="{ active: page === 'settings' }" @click="navigate('settings')">
            <Settings />设置
          </button>
          <a
            class="sidebar-github-link"
            href="https://github.com/Jasper-zzq/local-live"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="在新窗口打开 GitHub 仓库"
            title="前往 GitHub 查看项目仓库"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
              />
            </svg>
            <span>GitHub</span>
            <ExternalLink class="sidebar-github-ext" :size="13" />
          </a>
        </div>
      </div>
    </aside>

    <div
      class="workspace"
      @dragover.prevent="draggingFiles = !!$event.dataTransfer?.types.includes('Files')"
      @dragleave.self="draggingFiles = false"
      @drop.prevent="dropAudio"
    >
      <div
        v-if="!immersive"
        class="ambient-glow"
        :class="{ 'ambient-default': !ambientImage }"
        :style="ambientImage ? { backgroundImage: 'url(' + JSON.stringify(ambientImage) + ')' } : undefined"
        aria-hidden="true"
      ></div>
      <div class="dropzone" v-if="draggingFiles" @dragleave="draggingFiles = false">
        <Upload />松开导入本地音视频（MP3 / MP4 / FLAC / M4A / WAV / WebM 等）
      </div>
      <header class="topbar" @touchstart.passive="touchStart" @touchend.passive="touchEnd">
        <template v-if="immersive">
          <UiButton variant="ghost" size="sm" class="collapse-player" @click="togglePlayer">
            <ChevronLeft :size="18" />返回{{ isSearch && results.length ? "搜索结果" : "列表" }}
          </UiButton>
          <span class="playing-heading">正在播放</span>
        </template>
        <template v-else>
          <div v-show="!mobile || history.length || future.length" class="history-buttons">
            <UiButton
              variant="icon"
              size="md"
              aria-label="后退"
              :disabled="!history.length"
              @click="travel(true)"
            >
              <ChevronLeft :size="20" />
            </UiButton>
            <UiButton
              variant="icon"
              size="md"
              aria-label="前进"
              :disabled="!future.length"
              @click="travel(false)"
            >
              <ChevronRight :size="20" />
            </UiButton>
          </div>
          <form class="search-box" autocomplete="off" @submit.prevent="search">
            <button type="submit" aria-label="搜索"><Search :size="18" /></button>
            <input
              ref="searchInput"
              v-model="keyword"
              type="search"
              name="music-search-keyword"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              data-1p-ignore
              data-lpignore="true"
              data-form-type="other"
              aria-label="搜索关键词"
              placeholder="搜索歌曲、专辑、歌手…"
              maxlength="200"
              enterkeyhint="search"
            />
            <button v-if="keyword" type="button" aria-label="清空搜索" @click="clearSearch">
              <X :size="17" />
            </button>
          </form>
          <UiButton
            variant="icon"
            size="md"
            class="import-shortcut"
            aria-label="导入本地音频"
            title="导入本地音频"
            @click="localInput?.click()"
          >
            <Upload :size="18" />
          </UiButton>
          <UiButton
            v-if="isSearch"
            variant="icon"
            size="md"
            class="mobile-filters"
            :active="sourcePicker"
            aria-label="音源筛选"
            @click="
              sourcePicker = !sourcePicker;
              scrollTo();
            "
          >
            <SlidersHorizontal :size="19" />
          </UiButton>
        </template>
        <UiButton
          variant="ghost"
          size="sm"
          class="chat-toggle"
          :active="room.open"
          aria-label="聊天室"
          :title="room.status"
          @click="room.showMessages()"
        >
          <Headphones :size="18" />一起听<span v-if="room.unread" class="unread">{{
            room.unread
          }}</span>
        </UiButton>
        <UiButton
          v-if="immersive"
          variant="ghost"
          size="sm"
          class="pure-topbar-btn"
          title="进入纯享模式：仅展示背景图与歌词，鼠标移动时浮现播放控件"
          @click="enterPureMode"
        >
          <Sparkles :size="16" />纯享
        </UiButton>
        <UiButton
          v-if="immersive && canFullScreen"
          variant="icon"
          size="md"
          :aria-label="fullScreen ? '退出全屏' : '全屏'"
          @click="toggleFullScreen"
        >
          <Minimize2 v-if="fullScreen" :size="18" /><Maximize2 v-else :size="18" />
        </UiButton>
        <UiButton
          variant="icon"
          size="md"
          class="panel-toggle"
          :aria-label="panelOpen ? '收起右栏' : '展开右栏'"
          @click="panelOpen = !panelOpen"
        >
          <PanelRightClose v-if="panelOpen" :size="18" /><PanelRightOpen v-else :size="18" />
        </UiButton>
      </header>
      <NowPlaying
        v-if="immersive"
        :provider="currentProvider"
        @reload="reloadLyrics"
        @refresh="refreshInfo"
        @pure="enterPureMode"
        @touchstart.passive="
          ($event.target as HTMLElement).closest('.record-info') && touchStart($event)
        "
        @touchend.passive="touchEnd"
      />
      <main
        ref="mainView"
        v-show="!immersive"
        class="browse-view"
        :class="{ 'is-search-view': isSearch }"
        @scroll.passive="onMainScroll"
      >
        <template v-if="page === 'sources'">
          <div class="page-heading">
            <div>
              <h1>音源管理</h1>
              <div class="heading-meta">
                <span>{{ providers.length }} 个插件</span
                ><span>{{ eventsConnected ? "状态实时更新" : "连接状态更新中…" }}</span>
              </div>
            </div>
            <UiButton :loading="checkingSources.length > 0" @click="checkAllProviders">
              <RefreshCw v-if="!checkingSources.length" :size="15" />全部检测
            </UiButton>
          </div>
          <div class="source-manager-toolbar">
            <span>参与并行搜索 {{ selectedSources.length }} 个</span
            ><UiButton size="xs" @click="selectSearchSources('all')">全选</UiButton
            ><UiButton size="xs" @click="selectSearchSources('clear')">全不选</UiButton
            ><UiButton size="xs" @click="selectSearchSources('ready')">选择已配置音源</UiButton>
          </div>
          <div class="setting-row">
            <UiCheckbox
              :checked="selectedSources.includes(lrclib.id)"
              @change="changeSearchSource(lrclib.id)"
            >
              LRCLIB · 独立歌词服务
            </UiCheckbox>
          </div>
          <div class="provider-list">
            <section v-for="p in providers" :key="p.id" class="provider-row">
              <div class="provider-main">
                <UiCheckbox
                  class="provider-select"
                  :checked="selectedSources.includes(p.id)"
                  :aria-label="`参与搜索 ${p.name}`"
                  @change="changeSearchSource(p.id)"
                >
                  <strong>{{ p.name }}</strong>
                </UiCheckbox
                ><span
                  class="provider-state"
                  :class="{
                    bad: p.loadError || !p.configured || latestActivity(p)?.state === 'error',
                    pending: latestActivity(p)?.state === 'loading',
                  }"
                  >{{ sourceStateText(p) }}</span
                >
                <div class="provider-actions">
                  <UiButton
                    size="xs"
                    :loading="checkingSources.includes(p.id)"
                    :disabled="Boolean(p.loadError)"
                    @click="checkProvider(p)"
                  >
                    检测</UiButton
                  ><UiButton
                    v-if="p.configFields.length"
                    size="xs"
                    :active="providerConfigId === p.id"
                    @click="openProviderConfig(p)"
                  >
                    配置</UiButton
                  ><a
                    :href="p.pluginUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    :aria-label="`${p.name} 插件源码`"
                    ><ExternalLink :size="15"
                  /></a>
                </div>
              </div>
              <div class="provider-meta">
                <span>{{ p.pluginName }} · {{ p.author }} · v{{ p.version }}</span
                ><span>{{ p.playbackService }}</span
                ><span>{{ p.searchTypes.map((t) => searchNames[t]).join(" / ") }}</span>
              </div>
              <p v-if="p.loadError" class="form-error">{{ p.loadError }}</p>
              <p v-else-if="!p.configured" class="provider-config-needed">
                待填写：{{ p.missingConfig.join("、") }}
              </p>
              <details class="provider-detail">
                <summary>请求详情</summary>
                <div class="provider-activities">
                  <div
                    v-for="op in ['search', 'play', 'lyric', 'check']"
                    :key="op"
                    :class="{
                      bad: p.activities[op as 'search']?.state === 'error',
                    }"
                  >
                    <span>{{ operationNames[op] }}</span
                    ><LoaderCircle
                      v-if="p.activities[op as 'search']?.state === 'loading'"
                      class="spin"
                      :size="12"
                    /><strong>{{
                      !p.playable && op === "play"
                        ? "仅歌词"
                        : p.activities[op as "search"]?.message || "未检测"
                    }}</strong
                    ><small v-if="p.activities[op as 'search']"
                      >{{
                        p.activities[op as "search"]?.elapsedMs != null
                          ? `${p.activities[op as "search"]?.elapsedMs} ms · `
                          : ""
                      }}{{
                        new Date(p.activities[op as "search"]!.updatedAt).toLocaleTimeString("zh-CN", {
                          hour12: false,
                        })
                      }}</small
                    >
                  </div>
                </div>
              </details>
              <form
                v-if="providerConfigId === p.id"
                class="provider-config"
                @submit.prevent="saveSourceConfig"
              >
                <label v-for="field in p.configFields" :key="field.key"
                  >{{ field.name
                  }}<input
                    v-model="providerConfigValues[field.key]"
                    :type="
                      field.type === 'password' ? 'password' : field.key === 'url' ? 'url' : 'text'
                    "
                    :required="field.required && !savedSecrets.includes(field.key)"
                    :placeholder="
                      savedSecrets.includes(field.key)
                        ? '已保存，留空保留'
                        : field.key === 'url'
                          ? 'https://你的服务器'
                          : ''
                    "
                    autocomplete="off"
                /></label>
                <p v-if="configError" class="form-error">{{ configError }}</p>
                <div class="button-row">
                  <UiButton type="submit" variant="primary" size="sm" :loading="configSaving">
                    保存配置
                  </UiButton
                  ><UiButton size="sm" @click="providerConfigId = ''">取消</UiButton>
                </div>
              </form>
            </section>
          </div>
        </template>
        <section v-else-if="page === 'lyric-preview'" class="lyric-preview-view">
          <div class="page-heading">
            <div>
              <h1 :title="lyricPreview?.title">{{ displayTitle(lyricPreview?.title) }}</h1>
              <div class="heading-meta">
                <span>{{ lyricPreview?.artist }}</span
                ><span>{{ providerName(lyricPreview?.source || "") }}</span>
              </div>
            </div>
            <UiButton @click="navigate('search')">返回搜索</UiButton>
          </div>
          <LyricResults v-if="lyricPreview" :items="[lyricPreview]" @applied="togglePlayer" />
        </section>
        <LocalPlaylists
          v-else-if="page === 'shared'"
          :revision="room.playlistRevision"
          @share="shareDialog?.open()"
          @play="playTrack($event[0], $event, { skipOnFailure: true })"
          @add="openDialog('add', $event)"
          v-slot="{ tracks }"
        >
          <TrackList
            :tracks="tracks" :requesting="room.requesting" :playable="playable"
            :source-label="sourceLabel" :provider-name="providerName" :removable="false"
            @select="activateTrack($event, tracks)" @request="room.requestSong($event)"
            @expand="expandTrack" @add="openDialog('add', [$event])"
          />
        </LocalPlaylists>
        <template v-else-if="page === 'settings'">
          <div class="page-heading">
            <h1>设置</h1>
          </div>
          <section class="settings-section">
            <h2>个人名片与等级</h2>
            <div class="settings-profile-hero">
              <button
                type="button"
                class="settings-avatar-trigger"
                :disabled="!room.me || avatarSaving"
                title="点击上传本地自定义头像"
                @click="avatarInput?.click()"
              >
                <RoomAvatar
                  :avatar="room.me?.avatar"
                  :src="room.me?.avatarUrl"
                  :user="room.me"
                  :show-eq="false"
                  :previewable="false"
                  size="xl"
                />
                <span class="settings-avatar-badge" aria-hidden="true"><Camera :size="12" /></span>
              </button>
              <div class="settings-profile-meta">
                <div class="settings-profile-name">
                  <strong class="truncate">{{ room.me?.name || room.status }}</strong>
                  <span
                    class="exp-speed-chip"
                    :class="{ resonance: isResonanceExp, double: isDoubleExp && !isResonanceExp }"
                  >
                    <Flame v-if="isResonanceExp" :size="12" fill="currentColor" />
                    <Zap v-else-if="isDoubleExp" :size="12" fill="currentColor" />
                    <Sparkles v-else :size="12" />
                    {{
                      isResonanceExp
                        ? `演播厅 ${studioPeersCount}人共鸣 +${currentExpMultiplier} EXP/秒`
                        : isDoubleExp
                          ? "听歌双倍 +2 EXP/秒"
                          : "在线挂机 +1 EXP/秒"
                    }}
                  </span>
                </div>
                <div class="settings-profile-tags">
                  <ListeningLevel :level="myLevel" size="md" />
                </div>
              </div>
              <div class="button-row account-actions">
                <UiButton size="sm" :disabled="!room.me" @click="openDialog('nickname')">
                  <Pencil :size="14" />修改昵称
                </UiButton>
                <UiButton size="sm" :disabled="!room.me" @click="openDialog('pin')">
                  <KeyRound :size="14" />{{ sessionHasPin ? "修改个人 PIN" : "设置个人 PIN" }}
                </UiButton>
                <UiButton size="sm" @click="logout">退出登录</UiButton>
              </div>
            </div>

            <div class="avatar-picker">
              <div class="avatar-picker__head">
                <span>支持上传本地图片作为头像（PNG、JPG、WebP）</span>
                <div class="avatar-picker__actions">
                  <UiButton
                    v-if="room.me?.avatarUrl"
                    size="xs"
                    variant="ghost"
                    @click="room.me && openAvatarLightbox(room.me, room.me.avatarUrl)"
                  >
                    查看大图
                  </UiButton>
                  <UiButton
                    size="xs"
                    variant="subtle"
                    :disabled="!room.me"
                    :loading="avatarSaving"
                    @click="avatarInput?.click()"
                  >
                    <Camera v-if="!avatarSaving" :size="13" />上传本地头像
                  </UiButton>
                </div>
              </div>
            </div>

            <div class="level-progress">
              <span>累计 <b>{{ myExp.toLocaleString("zh-CN") }}</b> EXP（等效 {{ listeningTime(room.listenedMs) }}）</span>
              <span class="muted">
                本级 {{ levelCurrentExp(room.listenedMs) }} / {{ levelExpInterval }} · 距「{{
                  nextListeningTitle(myLevel)
                }}」还差 {{ levelRemainingExp(room.listenedMs) }} EXP
              </span>
              <progress :max="levelInterval" :value="room.listenedMs % levelInterval" aria-label="等级经验进度" />
            </div>
            <div class="button-row" style="margin-top: 12px">
              <UiButton size="sm" variant="subtle" @click="openLevelLeaderboard">
                <Trophy :size="14" />查看全部用户等级排行榜
              </UiButton>
            </div>
            <p class="muted">保持在线自动涨经验，听歌翻倍，演播厅跟听人数越多经验倍率越高（最高 5×），点歌、获赞、送礼与分享歌单还会获得额外经验奖励。</p>
          </section>
          <ListeningStats :active="page === 'settings'" @search-song="searchFromStats" />
          <section class="settings-section">
            <h2>播放</h2>
            <div class="setting-row">
              <span>播放模式</span>
              <UiSelect v-model="library.mode" :options="modeOptions" aria-label="播放模式" />
            </div>
            <div class="setting-row">
              <span>默认音质</span>
              <UiSelect v-model="library.quality" :options="qualityOptions" aria-label="默认音质" />
            </div>
            <p class="muted">下次播放时生效。高音质无法播放时，自动尝试同一首歌的较低音质。</p>
            <div class="setting-row">
              <span>预加载下一首</span>
              <UiSwitch v-model="preloadNext" aria-label="预加载下一首" />
            </div>
            <p class="muted">播放时提前缓冲下一首，减少切歌等待；开启本地缓存后会自动持久化到本机，避免重复下载。</p>
            <div class="setting-row" style="margin-top: 14px">
              <span>自动缓存听过的歌曲</span>
              <UiSwitch v-model="audioCacheEnabled" aria-label="自动缓存听过的歌曲" />
            </div>
            <div class="setting-row">
              <span>本地缓存空间上限</span>
              <UiSelect
                v-model="cacheLimitSelect"
                :options="cacheLimitOptions"
                :disabled="!audioCacheEnabled"
                aria-label="本地缓存空间上限"
              />
            </div>
            <div class="audio-cache-card" aria-live="polite">
              <div class="audio-cache-card__head">
                <span class="audio-cache-card__stat">
                  已缓存 <b>{{ audioCacheStats.count }}</b> 首在线歌曲 ·
                  <b>{{ formatCacheBytes(audioCacheStats.bytes) }}</b> / {{ cacheLimitLabel }}
                </span>
                <UiButton
                  size="xs"
                  variant="subtle"
                  :loading="clearingAudioCache"
                  :disabled="!audioCacheStats.count || clearingAudioCache"
                  @click="handleClearAudioCache"
                >
                  清空缓存
                </UiButton>
              </div>
              <div class="audio-cache-card__bar" aria-hidden="true">
                <i :style="{ width: `${cacheUsagePct}%` }"></i>
              </div>
            </div>
            <p class="muted">听过或预加载完成的在线歌曲会自动存入浏览器本地 IndexedDB，再次播放零流量毫秒级秒开；空间满后自动按最近最少播放淘汰旧歌，清空缓存不会影响「本地音乐」中手动导入的文件。</p>
          </section>
          <section class="settings-section">
            <h2>外观与动效</h2>
            <div class="theme-picker-block" role="radiogroup" aria-label="界面主题">
              <div class="theme-picker-head">
                <strong>界面主题</strong>
                <small v-if="followedBackdrop?.backdrop.wallpaperUrl" class="following-backdrop-hint">
                  正在跟听「{{ followedBackdrop.hostName }}」· 当前仅同步房主背景图，界面主题保持你的本地设置
                </small>
                <small v-else>默认深空钛灰液态玻璃，点击即可实时切换并自动保存</small>
              </div>
              <div class="theme-picker-grid">
                <button
                  v-for="item in THEME_OPTIONS"
                  :key="item.id"
                  type="button"
                  role="radio"
                  class="theme-option-card"
                  :class="{ 'is-selected': currentTheme === item.id }"
                  :aria-checked="currentTheme === item.id"
                  @click="setTheme(item.id)"
                >
                  <span
                    class="theme-preview"
                    :class="[
                      `theme-preview--${item.id}`,
                      item.id === 'custom' ? `is-custom-${customTheme.mode}` : '',
                    ]"
                    :style="
                      item.id === 'custom'
                        ? {
                            '--preview-accent': customTheme.accent,
                            '--preview-canvas': customTheme.canvasColor,
                          }
                        : { '--preview-accent': item.swatches[2] }
                    "
                    aria-hidden="true"
                  >
                    <img
                      v-if="item.id === 'custom' && customWallpaperUrl"
                      :src="customWallpaperUrl"
                      alt=""
                      class="theme-preview__wp"
                      :class="{ 'is-blur': customTheme.wallpaperMode === 'blur' }"
                    />
                    <span class="theme-preview__rail">
                      <span class="theme-preview__pill"></span>
                      <span class="theme-preview__lines"><i></i><i></i></span>
                    </span>
                    <span class="theme-preview__stage">
                      <span class="theme-preview__lines"><i></i><i></i></span>
                      <span class="theme-preview__bar">
                        <span class="theme-preview__play"></span>
                        <span class="theme-preview__track"></span>
                      </span>
                    </span>
                  </span>
                  <span class="theme-option-meta">
                    <span class="theme-option-title">
                      <strong>{{ item.name }}</strong>
                      <span class="theme-option-check" aria-hidden="true">
                        <Check :size="11" :stroke-width="3" />
                      </span>
                    </span>
                    <small>{{ item.subtitle }}</small>
                  </span>
                </button>
              </div>
              <CustomThemeStudio v-if="currentTheme === 'custom'" />
            </div>
            <div class="setting-row">
              <span>紧凑歌曲列表</span>
              <UiSwitch v-model="compactRows" aria-label="紧凑歌曲列表" />
            </div>
            <div class="setting-row">
              <span>礼物与入场动画</span>
              <UiSwitch v-model="giftAnimationEnabled" aria-label="礼物与入场动画" />
            </div>
            <p class="muted">关闭后不再弹出礼物动画与演播厅入场丝带特效，聊天室消息记录与经验值累计不受影响。</p>
          </section>
          <section class="settings-section">
            <h2>歌词</h2>
            <div class="button-row">
              <UiCheckbox
                v-for="item in lyricSources"
                :key="item.id"
                :checked="selectedLyricSources.includes(item.id)"
                @change="changeLyrics(item.id, $event)"
              >
                {{ item.name }}
              </UiCheckbox>
            </div>
            <p class="muted">
              {{
                selectedLyricSources.length
                  ? "自动补全和手动匹配将使用选中的歌词源。"
                  : "已关闭自动补全。"
              }}
            </p>
          </section>
          <section class="settings-section">
            <h2>一起听</h2>
            <div class="button-row">
              <UiButton @click="openMembers(true)">
                <Radio :size="16" />{{ following ? "跟听成员" : "我的演播厅" }}
              </UiButton>
              <UiButton @click="room.showMessages()"><MessagesSquare :size="16" />公共聊天室</UiButton>
            </div>
            <p class="muted">播放时自动共享当前歌曲。本地音频临时上传，切歌或离线后清除。</p>
          </section>
          <section class="settings-section">
            <h2>数据与备份</h2>
            <div class="button-row">
              <UiButton @click="exportBackup"><Download :size="16" />导出全部备份（JSON）</UiButton
              ><UiButton @click="backupInput?.click()"><Upload :size="16" />恢复备份</UiButton>
            </div>
            <p class="muted">备份包含歌单、收藏、队列和关联歌词（含时间偏移），不包含本地音频文件。</p>
          </section>
          <section class="settings-section">
            <h2>音源能力</h2>
            <div class="capability-table">
              <div v-for="p in providers" :key="p.id">
                <strong>{{ p.name }}</strong
                ><span>{{ p.searchTypes.map((t) => searchNames[t]).join(" / ") }}</span
                ><small>{{ p.pluginName }} · {{ p.version }}</small>
              </div>
            </div>
          </section>
          <section class="settings-section">
            <h2>关于与开源</h2>
            <div class="button-row">
              <a
                class="settings-github-btn"
                href="https://github.com/Jasper-zzq/local-live"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
                  />
                </svg>
                <span>GitHub 开源仓库</span>
                <ExternalLink :size="14" />
              </a>
            </div>
            <p class="muted">查看项目源码、部署说明或提交问题反馈。</p>
          </section>
        </template>
        <template v-else>
          <section v-if="isCollectionHero" class="collection-hero">
            <div
              class="hero-cover"
              :class="{
                'is-artist': Boolean(artist),
                'is-favorites': page === 'playlist' && activePlaylistId === 'favorites',
                'is-local': page === 'local',
                'is-editable': page === 'playlist',
              }"
              :role="page === 'playlist' ? 'button' : undefined"
              :tabindex="page === 'playlist' ? 0 : undefined"
              :title="page === 'playlist' ? '点击修改歌单封面与名称' : undefined"
              :aria-label="page === 'playlist' ? '修改歌单封面与名称' : undefined"
              @click="page === 'playlist' && openDialog('rename')"
              @keydown.enter.prevent="page === 'playlist' && openDialog('rename')"
              @keydown.space.prevent="page === 'playlist' && openDialog('rename')"
            >
              <img
                v-if="heroPrimaryCover"
                :src="heroPrimaryCover"
                alt=""
                referrerpolicy="no-referrer"
                @error="coverFailed"
              />
              <div v-else-if="heroCollageCovers.length >= 4" class="hero-collage">
                <img
                  v-for="(src, idx) in heroCollageCovers"
                  :key="idx"
                  :src="src"
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="coverFailed"
                />
              </div>
              <img
                v-else-if="heroCollageCovers.length"
                :src="heroCollageCovers[0]"
                alt=""
                referrerpolicy="no-referrer"
                @error="coverFailed"
              />
              <div v-else class="hero-emblem">
                <Heart
                  v-if="page === 'playlist' && activePlaylistId === 'favorites'"
                  :size="46"
                  class="filled"
                />
                <Music2 v-else-if="page === 'local'" :size="46" />
                <Disc3 v-else :size="48" />
              </div>
              <span v-if="page === 'playlist'" class="hero-cover-edit" aria-hidden="true">
                <Camera :size="14" /><span>换封面</span>
              </span>
            </div>
            <div class="hero-body">
              <div class="hero-title-row">
                <div>
                  <h1>{{ heading }}</h1>
                  <div v-if="page === 'recommend' && request" class="heading-meta">
                    <span>{{ providerName(request.source) }} · {{ results.length }} 首</span>
                    <span v-if="needsMatch(request.source)">播放时自动匹配，优先原唱</span>
                    <span v-if="request.source === 'kugou' && results.length === 30"
                      >酷狗网页版可能仅展示前 30 首</span
                    >
                  </div>
                  <div v-else class="heading-meta">
                    <span>{{
                      page === "playlist" || page === "local"
                        ? `${visibleTracks.length} 首歌曲`
                        : `${providerName(request?.source || artist?.source || source)} · ${visibleTracks.length || displayedResults.length} 项`
                    }}</span>
                    <span v-if="page === 'playlist' && activePlaylistId === 'favorites'"
                      >点击爱心收藏</span
                    >
                    <span v-if="page === 'local'">支持多格式音视频与网页地址提取 · 播放时自动同步跟听</span>
                  </div>
                </div>
                <div
                  v-if="(page === 'recommend' && !recommendedSheets) || page === 'playlist' || page === 'local'"
                  class="heading-actions"
                >
                  <UiButton
                    v-if="page === 'recommend' && !recommendedSheets"
                    size="sm"
                    @click="navigate('recommend')"
                  >
                    <ChevronLeft :size="16" />返回歌单
                  </UiButton>
                  <UiButton v-if="page === 'playlist' && activePlaylist?.tracks.length" size="sm" @click="shareDialog?.open(activePlaylistId)">
                    <Share2 :size="16" />分享歌单
                  </UiButton>
                  <UiButton v-if="page === 'playlist'" size="sm" @click="exportPlaylist">
                    <Download :size="16" />导出 JSON
                  </UiButton>
                  <UiButton
                    v-if="page === 'local'"
                    size="sm"
                    variant="subtle"
                    @click="webExtractorDialog?.open()"
                  >
                    <Globe :size="15" />网页地址提取
                  </UiButton>
                  <UiButton
                    v-if="page === 'local'"
                    size="sm"
                    :loading="localBusy"
                    @click="localInput?.click()"
                  >
                    <Upload v-if="!localBusy" :size="16" />{{ localBusy ? localProgress : "导入本地文件" }}
                  </UiButton>
                  <UiButton v-if="page === 'playlist'" size="sm" @click="openDialog('rename')">
                    <Pencil :size="15" />编辑歌单
                  </UiButton>
                  <UiButton
                    v-if="page === 'playlist' && activePlaylistId !== 'favorites'"
                    variant="icon"
                    size="md"
                    aria-label="删除歌单"
                    title="删除歌单"
                    @click="openDialog('delete')"
                  >
                    <Trash2 :size="17" />
                  </UiButton>
                </div>
              </div>
              <div v-if="isTrackView && (visibleTracks.length || filter)" class="hero-toolbar">
                <UiButton
                  v-if="playableVisibleTracks.length"
                  variant="primary"
                  pill
                  @click="
                    playTrack(playableVisibleTracks[0], playableVisibleTracks, { skipOnFailure: true })
                  "
                >
                  <Play :size="15" fill="currentColor" />播放全部
                </UiButton>
                <UiButton v-if="visibleTracks.length" pill @click="openDialog('add', visibleTracks)">
                  <FolderPlus :size="16" />加入歌单
                </UiButton>
                <div v-if="playableVisibleTracks.length" class="playback-mode-control">
                  <UiSelect
                    v-model="library.mode"
                    :options="modeOptions"
                    size="sm"
                    aria-label="列表播放模式"
                  />
                </div>
                <input
                  v-if="page === 'playlist' || page === 'local'"
                  v-model="filter"
                  class="hero-filter"
                  aria-label="筛选歌单"
                  placeholder="筛选歌曲…"
                />
              </div>
            </div>
          </section>
          <div v-else class="page-heading">
            <div>
              <h1>
                {{
                  isSearch && (request || parallelActive)
                    ? parallelActive
                      ? searchRun.query
                      : request?.args[0]
                    : page === "rank"
                      ? rankBoardTab === "levels"
                        ? "等级排行榜"
                        : "本站歌曲播放榜"
                      : heading
                }}
                <small v-if="isSearch && (request || parallelActive)"
                  >搜索结果 · {{ displayedResults.length }}</small
                >
              </h1>
              <div v-if="recommendedSheets" class="heading-meta" role="status">
                {{ recommendNotice || (busy && !results.length ? "正在加载歌单…" : results.length ? `${results.length} 个精选歌单` : "可手动切换音源") }}
              </div>
              <div v-else-if="!isSearch" class="heading-meta">
                <span>{{
                  parallelActive
                    ? resultSourceFilter
                      ? `${providerName(resultSourceFilter)} · ${displayedResults.length} 个结果`
                      : `${searchStates.length} 个音源 · ${results.length} 个结果`
                    : page === "rank" && rankBoardTab === "levels"
                      ? "在线挂机涨经验 · 听歌双倍加速 · 30 阶 150 级音乐职位"
                      : page === "rank"
                        ? "按歌名维度汇总本站真实收听热度 · 单次收听满 10 秒计入"
                        : providerName(request?.source || source)
                }}</span>
              </div>
            </div>
          </div>
          <UiTabs
            v-if="mobile && ['rank', 'recommend'].includes(page)"
            class="view-tabs"
            :model-value="page"
            :items="discoverTabItems"
            variant="segmented"
            stretch
            aria-label="发现分类"
            @change="navigate($event)"
          />
          <UiTabs
            v-if="page === 'rank' && !isCollectionHero"
            class="view-tabs"
            :model-value="rankBoardTab"
            :items="rankBoardTabItems"
            variant="underline"
            aria-label="排行榜类型"
            @change="onRankBoardTabChange"
          />
          <div
            v-if="
              request?.method === 'getMusicSheetInfo' && (rankChecking || rankChecked || rankPending.length)
            "
            class="notice rank-status"
            role="status"
          >
            <LoaderCircle v-if="rankChecking" class="spin" :size="16" />
            <span>{{
              rankChecking
                ? `正在自动检测可听曲目：已测 ${rankChecked} / ${rankChecked + rankPending.length}${!isEnd ? "+" : ""} 首，已移除 ${rankFailed} 首不可听`
                : rankNotice
            }}<small v-if="!rankChecking && rankChecked">
              · 共检查 {{ rankChecked }} 首，已移除 {{ rankFailed }} 首不可听</small
            ></span>
            <UiButton
              v-if="rankChecking && (rankPending.length || !isEnd)"
              size="xs"
              variant="ghost"
              @click="pauseRankChecks"
            >
              暂停检测
            </UiButton>
            <UiButton
              v-else-if="!rankChecking && (rankPending.length || !isEnd)"
              size="xs"
              @click="resumeRankChecks"
            >
              {{
                rankPending.length
                  ? `继续全部检测（剩余 ${rankPending.length}${!isEnd ? "+" : ""} 首）`
                  : "继续加载并检测后续歌曲"
              }}
            </UiButton>
          </div>
          <UiTabs
            v-if="isSearch"
            class="view-tabs search-tabs"
            :model-value="searchType"
            :items="searchTabItems"
            variant="underline"
            aria-label="搜索分类"
            @change="onSearchTabChange"
          >
            <template #trailing>
              <UiButton
                variant="ghost"
                size="sm"
                class="source-filter"
                :active="sourcePicker"
                :aria-expanded="sourcePicker"
                @click="sourcePicker = !sourcePicker"
              >
                {{
                  parallelSearch ? "多音源 · " + selectedSources.length : provider?.name || "音源筛选"
                }}
                <SlidersHorizontal :size="15" />
              </UiButton>
            </template>
          </UiTabs>
          <div v-if="isSearch && sourcePicker" class="search-controls">
            <UiSelect
              v-if="!parallelSearch"
              v-model="source"
              :options="searchProviderOptions"
              size="sm"
              aria-label="搜索音源"
              @change="changeSource"
            />

            <UiSwitch
              :model-value="parallelSearch"
              size="sm"
              aria-label="并行搜索"
              @change="changeSearchMode"
            >
              并行搜索
            </UiSwitch>
            <div v-if="parallelSearch" class="source-selection-tools">
              <span>已选 {{ selectedSources.length }} / {{ searchProviders.length }}</span
              ><UiButton variant="ghost" size="xs" @click="selectSearchSources('all')">全选</UiButton
              ><UiButton variant="ghost" size="xs" @click="selectSearchSources('clear')">全不选</UiButton
              ><UiButton variant="ghost" size="xs" @click="navigate('sources')">音源管理</UiButton>
            </div>
            <div v-if="parallelSearch" class="source-chips" aria-label="参与搜索的音源">
              <UiChip
                v-for="p in searchProviders"
                :key="p.id"
                :active="selectedSources.includes(p.id)"
                :disabled="Boolean(p.loadError)"
                :title="
                  !('activities' in p) ? '独立歌词服务' : p.searchTypes.includes(searchType)
                    ? `${p.pluginName} · ${sourceStateText(p)}`
                    : '当前搜索类型不支持；切换类型后参与搜索'
                "
                @click="changeSearchSource(p.id)"
              >
                <Check v-if="selectedSources.includes(p.id)" :size="12" />{{ p.name
                }}<small class="chip-kind">{{
                  p.kind === "lyrics" ? "歌词" : !p.configured ? "待配置" : ""
                }}</small>
              </UiChip>
            </div>
          </div>
          <div v-if="parallelActive" class="source-progress" aria-live="polite">
            <UiChip
              :active="resultSourceFilter === null"
              @click="resultSourceFilter = null"
            >
              全部结果 · {{ results.length }} 条
            </UiChip>
            <UiChip
              v-for="state in searchStates"
              :key="state.source"
              :tone="state.error ? 'error' : 'default'"
              :active="resultSourceFilter === state.source"
              :title="`只看${providerName(state.source)}的搜索结果，再次点击恢复全部`"
              @click="resultSourceFilter = resultSourceFilter === state.source ? null : state.source"
            >
              <LoaderCircle v-if="state.loading" :size="12" class="spin" /><AlertCircle
                v-else-if="state.error"
                :size="12"
              /><Check v-else :size="12" />{{ providerName(state.source) }} ·
              {{
                state.loading
                  ? "搜索中"
                  : state.error
                    ? "失败"
                    : `${sourceResultCounts[state.source] || 0} 条`
              }}
            </UiChip>
          </div>
          <div v-if="parallelActive && parallelErrors.length" class="parallel-errors">
            <div v-for="state in parallelErrors" :key="state.source">
              <span>{{ providerName(state.source) }}：{{ state.error }}</span
              ><UiButton
                variant="subtle"
                size="xs"
                :disabled="state.loading"
                @click="retrySource(state.source)"
              >
                重试此音源
              </UiButton>
            </div>
          </div>
          <UiTabs
            v-if="artist"
            class="view-tabs"
            :model-value="artistType"
            :items="artistTabItems"
            variant="segmented"
            aria-label="歌手作品分类"
            @change="artistWorks"
          />
          <div v-if="recommendedSheets" class="tag-selector">
            <div class="tag-field">
              <span>歌单来源</span>
              <UiSelect
                :model-value="recommendId"
                :options="recommendProviderOptions"
                aria-label="推荐歌单音源"
                @change="recommendations($event)"
              />
            </div>
            <div v-if="tags.length" class="tag-field">
              <span>分类</span>
              <UiSelect
                v-model="selectedTag"
                :options="recommendTagOptions"
                aria-label="歌单分类"
                @change="recommendations(recommendId, currentTag())"
              />
            </div>
          </div>
          <section v-if="isSearch && !parallelActive && !request && recent.length" class="recent">
            <header>
              <History :size="16" />最近搜索<UiButton variant="ghost" size="xs" @click="remember()">
                清空
              </UiButton>
            </header>
            <div class="recent-chips">
              <UiChip
                v-for="query in recent"
                :key="query"
                size="md"
                @click="
                  keyword = query;
                  search();
                "
              >
                {{ query }}
              </UiChip>
            </div>
          </section>
          <p v-if="isLyricSearch && visibleTracks.length" class="muted">
            {{ following ? "跟听中，退出跟听后可关联歌词" : current ? "点击歌名预览，关联到「" + displayTitle(current.title) + "」" : "可点击歌名预览。先播放一首歌，再关联歌词。" }}
          </p>
          <div v-else-if="!isCollectionHero && isTrackView && (visibleTracks.length || filter)" class="list-toolbar">
            <UiButton
              v-if="playableVisibleTracks.length"
              variant="primary"
              pill
              @click="
                playTrack(playableVisibleTracks[0], playableVisibleTracks, { skipOnFailure: true })
              "
            >
              <Play :size="15" fill="currentColor" />播放全部</UiButton
            ><UiButton v-if="visibleTracks.length" pill @click="openDialog('add', visibleTracks)">
              <FolderPlus :size="16" />加入歌单
            </UiButton>
            <div v-if="playableVisibleTracks.length" class="playback-mode-control">
              <UiSelect
                v-model="library.mode"
                :options="modeOptions"
                size="sm"
                aria-label="列表播放模式"
              />
            </div>
          </div>
          <div v-if="error && page !== 'rank'" class="notice error" role="alert">
            <AlertCircle :size="21" />
            <div>
              {{ error
              }}<UiButton
                v-if="request || page === 'recommend'"
                variant="subtle"
                size="xs"
                class="notice-retry"
                @click="retry"
              >
                重试
              </UiButton>
            </div>
          </div>
          <SiteSongLeaderboard
            v-if="page === 'rank' && rankBoardTab === 'music' && !isCollectionHero"
            @search-song="searchFromStats"
            @add-track="openDialog('add', [$event])"
          />
          <LevelLeaderboard
            v-else-if="page === 'rank' && rankBoardTab === 'levels' && !isCollectionHero"
            :me="room.me"
            :listened-ms="room.listenedMs"
            :multiplier="currentExpMultiplier"
            :studio-peers="studioPeersCount"
            @open-settings="navigate('settings')"
          />
          <div v-else-if="displayedResultsLoading && !displayedResults.length" class="empty-state">
            <LoaderCircle class="spin" :size="32" />
            <p>正在加载</p>
          </div>
          <LyricResults v-else-if="isLyricSearch && visibleTracks.length" :items="visibleTracks" @applied="togglePlayer" />
          <TrackList
            v-else-if="isTrackView && visibleTracks.length"
            :tracks="visibleTracks"
            :requesting="room.requesting"
            @request="room.requestSong($event)"
            :playable="playable"
            :source-label="sourceLabel"
            :provider-name="providerName"
            :removable="page === 'playlist' || page === 'local'"
            :remove-label="page === 'local' ? '从本地音乐删除' : '从歌单移除'"
            @select="activateTrack($event, visibleTracks)"
            @expand="expandTrack"
            @remove="removeTrack"
            @add="openDialog('add', [$event])"
          />
          <div v-else-if="filter" class="empty-state">
            <h2>未找到匹配歌曲</h2>
            <UiButton @click="filter = ''">清除筛选</UiButton>
          </div>
          <div v-else-if="!isTrackView && displayedResults.length" class="result-grid">
            <button
              v-for="(item, index) in displayedResults"
              :key="`${item.source}:${item.id}:${index}`"
              v-memo="[item.id, item.source, item.title, item.artist, item.group, resultType]"
              class="result-card"
              @click="openResult(item)"
            >
              <div class="result-art" :class="{ 'artist-art': resultType === 'artist' }">
                <Disc3 :size="54" :stroke-width="1.3" /><img
                  v-if="artwork(item)"
                  :src="artwork(item)"
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="coverFailed"
                /><span
                  v-if="resultType !== 'artist'"
                  class="art-badge"
                  :title="`来源：${sourceLabel(item.source)}`"
                  >{{ providerName(item.source) }}</span
                ><span class="card-play"
                  ><ChevronRight v-if="resultType === 'artist'" :size="20" /><Play
                    v-else
                    :size="16"
                    fill="currentColor"
                /></span>
              </div>
              <strong>{{ item.title }}</strong
              ><span v-if="item.artist || item.group">{{ item.artist || item.group }}</span>
              <span v-else-if="resultType === 'artist'" class="artist-origin">{{
                providerName(item.source)
              }}</span>
            </button>
          </div>
          <section
            v-else-if="isSearch && !parallelActive && !request && !error"
            class="discover-hub"
            aria-label="音乐探索入口"
          >
            <button
              v-if="mobile && room.me"
              type="button"
              class="hub-profile-card"
              title="点击前往设置修改头像或昵称"
              @click="navigate('settings')"
            >
              <RoomAvatar :avatar="room.me.avatar" :src="room.me.avatarUrl" :user="room.me" :previewable="false" size="lg" />
              <span class="hub-profile-card__main">
                <span class="hub-profile-card__top">
                  <strong class="truncate">{{ room.me.name }}</strong>
                  <span
                    class="profile-card__rate"
                    :class="{ 'is-resonance': isResonanceExp, 'is-double': isDoubleExp && !isResonanceExp }"
                  >
                    {{
                      isResonanceExp
                        ? `共鸣 ${currentExpMultiplier}×`
                        : isDoubleExp
                          ? "听歌 2×"
                          : "在线 1×"
                    }}
                  </span>
                </span>
                <ListeningLevel :level="myLevel" />
              </span>
              <ChevronRight :size="16" class="profile-card__arrow" />
              <span class="profile-card__bar" aria-hidden="true">
                <i :style="{ width: `${myLevelProgressPct}%` }"></i>
              </span>
            </button>
            <div class="hub-grid">
              <button
                type="button"
                class="hub-card hub-card--coral"
                :disabled="!canRecommend"
                @click="navigate('recommend')"
              >
                <span class="hub-card__icon"><Disc3 :size="22" /></span>
                <span class="hub-card__copy">
                  <strong>推荐歌单</strong>
                  <small>多平台精选分类歌单</small>
                </span>
              </button>
              <button
                type="button"
                class="hub-card hub-card--amber"
                @click="navigate('rank')"
              >
                <span class="hub-card__icon"><Radio :size="22" /></span>
                <span class="hub-card__copy">
                  <strong>热门排行榜</strong>
                  <small>本站歌曲播放榜与等级排行</small>
                </span>
              </button>
              <button
                type="button"
                class="hub-card hub-card--rose"
                @click="navigate('playlist', 'favorites')"
              >
                <span class="hub-card__icon"><Heart :size="21" class="filled" /></span>
                <span class="hub-card__copy">
                  <strong>{{ library.playlists[0]?.name || "我爱听的" }}</strong>
                  <small>{{ favoritesCount ? `${favoritesCount} 首红心收藏` : "收藏喜爱的歌曲" }}</small>
                </span>
              </button>
              <button
                type="button"
                class="hub-card hub-card--indigo"
                @click="localTracks.length ? navigate('local') : room.showMessages()"
              >
                <span class="hub-card__icon">
                  <Music2 v-if="localTracks.length" :size="21" />
                  <Headphones v-else :size="21" />
                </span>
                <span class="hub-card__copy">
                  <strong>{{ localTracks.length ? "本地音乐" : "一起听音乐室" }}</strong>
                  <small>{{
                    localTracks.length
                      ? `${localTracks.length} 首本地音频`
                      : room.me
                        ? `${room.users.length} 人在线同步听歌`
                        : "实时群聊与演播厅跟听"
                  }}</small>
                </span>
              </button>
            </div>
            <div v-if="hubQuickTracks.length" class="hub-section">
              <header class="hub-section__head">
                <h2>继续收听</h2>
                <UiButton
                  variant="ghost"
                  size="xs"
                  @click="
                    playTrack(hubQuickTracks[0], hubQuickTracks, { skipOnFailure: true })
                  "
                >
                  <Play :size="13" fill="currentColor" />全部播放
                </UiButton>
              </header>
              <div class="quick-tracks">
                <button
                  v-for="item in hubQuickTracks"
                  :key="trackKey(item)"
                  type="button"
                  class="quick-track"
                  @click="activateTrack(item, hubQuickTracks)"
                >
                  <TrackCover :track="item" />
                  <span class="quick-track__copy">
                    <strong class="truncate" :title="item.title">{{ displayTitle(item.title) }}</strong>
                    <small class="truncate">{{ item.artist || providerName(item.source) }}</small>
                  </span>
                  <span class="quick-track__play" aria-hidden="true">
                    <Play :size="14" fill="currentColor" />
                  </span>
                </button>
              </div>
            </div>
          </section>
          <div v-else-if="!error" class="empty-state">
            <div class="empty-disc"><Disc3 :size="60" stroke-width="1" /></div>
            <h2>
              {{
                page === "playlist"
                  ? "歌单还是空的"
                  : page === "local"
                    ? "添加你的音乐"
                    : parallelActive && resultSourceFilter
                      ? "该音源暂无结果"
                      : request || parallelActive
                        ? "没有找到结果"
                        : "想听什么？"
              }}
            </h2>
            <p>
              {{
                page === "playlist"
                  ? "搜索音乐，点击爱心或加入歌单"
                  : page === "local"
                    ? LOCAL_FORMATS_SUMMARY + "，或从网页地址提取 MP4 / MP3"
                    : parallelActive && resultSourceFilter
                      ? "可切换音源或查看全部结果"
                      : request || parallelActive
                        ? "换个关键词或音源试试"
                        : "搜索歌曲、专辑或歌手"
              }}
            </p>
            <UiButton v-if="page === 'playlist'" @click="navigate('search')">
              <Search :size="16" />搜索音乐</UiButton
            ><div v-if="page === 'local'" class="button-row" style="justify-content: center">
              <UiButton variant="primary" @click="localInput?.click()">
                <Plus :size="16" />选择音视频文件
              </UiButton>
              <UiButton variant="subtle" @click="webExtractorDialog?.open()">
                <Globe :size="16" />网页地址提取
              </UiButton>
            </div>
          </div>
          <div v-if="(request || parallelActive) && hasMoreResults && !error" class="load-more">
            <UiButton :loading="busy" @click="more">
              {{ busy ? "加载中…" : "加载更多" }}
            </UiButton>
          </div>
        </template>
      </main>
    </div>

    <button
      v-if="panelOpen && !wide && !mobile"
      class="drawer-mask"
      aria-label="关闭侧栏"
      @click="panelOpen = false"
    ></button>
    <aside v-if="panelOpen" class="right-panel" aria-label="音乐与聊天面板">
      <div class="panel-tabs">
        <UiTabs
          :model-value="detailPanel"
          :items="panelTabItems"
          variant="underline"
          stretch
          flush
          aria-label="侧栏切换"
          @change="onPanelTabChange"
        >
          <template v-if="!wide" #trailing>
            <UiButton variant="icon" size="sm" aria-label="关闭播放面板" @click="panelOpen = false">
              <X :size="18" />
            </UiButton>
          </template>
        </UiTabs>
      </div>
      <ChatRoom
        v-if="detailPanel === 'chat'"
        :room="room"
        @roster="openMembers()"
        @studio="openMembers(true)"
        @pick="pickSong"
      />
      <RoomMembers
        v-else-if="detailPanel === 'online'"
        :key="String(studio)"
        :room="room"
        :studio="studio"
        @switch="studio = !studio"
        @close="openPanel('chat')"
      />
      <PlayQueue v-else-if="detailPanel === 'queue' && !queueHidden" />
      <LyricsView v-else-if="detailPanel === 'lyrics'" compact @reload="reloadLyrics" />
      <section v-else-if="detailPanel === 'comments'" class="comments-panel" aria-label="歌曲评论">
        <header class="comments-header">
          <strong>热门评论<span v-if="comments.length"> · {{ comments.length }}</span></strong>
          <UiButton
            variant="ghost"
            size="xs"
            :loading="commentsLoading"
            @click="loadComments"
          >
            <RefreshCw v-if="!commentsLoading" :size="13" />刷新
          </UiButton>
        </header>
        <div class="comments-scroll">
          <div v-if="commentsLoading && !comments.length" class="comments-empty">
            <LoaderCircle class="spin" :size="24" />
            <p>正在获取评论…</p>
          </div>
          <div v-else-if="commentsError" class="comments-empty">
            <AlertCircle :size="24" />
            <p>{{ commentsError }}</p>
            <UiButton size="xs" variant="subtle" @click="loadComments">重试</UiButton>
          </div>
          <div v-else-if="!comments.length" class="comments-empty">
            <MessagesSquare :size="28" :stroke-width="1.35" />
            <p>暂无评论</p>
          </div>
          <article
            v-for="comment in comments"
            :key="comment.id"
            v-memo="[comment]"
            class="comment-card"
          >
            <span class="comment-avatar" aria-hidden="true">
              <span>{{ commentInitial(comment.nickName) }}</span>
              <img
                v-if="commentAvatar(comment.avatar)"
                :src="commentAvatar(comment.avatar)"
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="coverFailed"
              />
            </span>
            <div class="comment-main">
              <div class="comment-head">
                <strong class="truncate">{{ comment.nickName || "匿名用户" }}</strong>
                <span v-if="formatLikes(comment.like)" class="comment-likes">
                  <ThumbsUp :size="12" />{{ formatLikes(comment.like) }}
                </span>
              </div>
              <small
                v-if="formatCommentTime(comment.createAt) || comment.location"
                class="comment-meta"
              >
                {{ formatCommentTime(comment.createAt)
                }}{{
                  formatCommentTime(comment.createAt) && comment.location ? " · " : ""
                }}{{ comment.location || "" }}
              </small>
              <p class="comment-body">{{ comment.comment }}</p>
              <div v-if="comment.replies?.length" class="comment-replies">
                <p v-for="reply in comment.replies" :key="reply.id" class="comment-reply">
                  <span class="reply-author">{{ reply.nickName }}：</span>{{ reply.comment }}
                </p>
              </div>
            </div>
          </article>
        </div>
      </section>
      <StudioEntryRibbon
        v-if="giftAnimationEnabled && room.studioEntryQueue.length"
        :key="room.studioEntryQueue[0].id"
        :entry="room.studioEntryQueue[0]"
        :my-id="room.me?.id"
        :waiting="room.studioEntryQueue.length - 1"
        :placement="detailPanel === 'chat' ? 'chat' : 'panel'"
        @done="room.studioEntryQueue.shift()"
      />
    </aside>
    <StudioEntryRibbon
      v-if="!panelOpen && giftAnimationEnabled && room.studioEntryQueue.length"
      :key="'float-' + room.studioEntryQueue[0].id"
      :entry="room.studioEntryQueue[0]"
      :my-id="room.me?.id"
      :waiting="room.studioEntryQueue.length - 1"
      placement="floating"
      @done="room.studioEntryQueue.shift()"
    />
    <GiftStage v-if="giftAnimationEnabled && room.giftQueue.length" :key="room.giftQueue[0].id"
      :message="room.giftQueue[0]" :waiting="room.giftQueue.length - 1" @done="room.giftQueue.shift()" />
    <PureStage
      v-if="pureMode"
      :controls-visible="pureControlsVisible"
      :can-full-screen="canFullScreen"
      :full-screen="fullScreen"
      @exit="exitPureMode"
      @reload="reloadLyrics"
      @toggle-full-screen="toggleFullScreen"
      @hud-hover="onPureHudHover"
      @stage-tap="onPureStageTap"
    />
    <PlayerBar
      :expanded="immersive"
      :pure="pureMode"
      :pure-visible="pureControlsVisible"
      @expand="togglePlayer"
      @pure="togglePureMode"
      @hud-hover="onPureHudHover"
      @queue="openPanel('queue')"
      @leave="room.leave()"
    />
    <nav v-if="!immersive && !pureMode" class="mobile-tabs" aria-label="底部导航">
      <button
        :class="{ active: !panelOpen && !mobileNav && ['rank', 'recommend'].includes(page) }"
        @click="navigate('rank')"
      >
        <House :size="21" />发现
      </button>
      <button
        :class="{ active: !panelOpen && !mobileNav && page === 'search' }"
        @click="navigate('search')"
      >
        <Search :size="21" />搜索
      </button>
      <button :class="{ active: panelOpen }" @click="room.showMessages()">
        <Headphones :size="21" />一起听<span v-if="room.unread" class="unread">{{ room.unread }}</span>
      </button>
      <button
        :class="{
          active:
            mobileNav || (!panelOpen && ['settings', 'sources', 'local', 'shared', 'playlist'].includes(page)),
        }"
        @click="
          panelOpen = false;
          mobileNav = !mobileNav;
        "
      >
        <UserRound :size="21" />我的
      </button>
    </nav>
    <aside
      v-if="room.banner && !room.open"
      class="message-alert"
      :class="{ 'is-mention': room.banner.mentionedMe }"
      aria-live="polite"
    >
      <button class="jump-message" @click="room.showMessages()">
        <RoomAvatar :avatar="room.banner.author.avatar" :src="room.banner.author.avatarUrl" :user="room.banner.author" />
        <span>
          <strong class="truncate">
            <span v-if="room.banner.mentionedMe" class="mention-alert-pill">@你</span>{{ room.banner.author.name }}{{ room.banner.song ? (room.banner.song.hostId === room.me?.id ? ' 向你点歌' : ' 向 ' + room.banner.song.hostName + ' 点歌') : room.banner.mentionedMe ? ' 在聊天室提到了你' : room.banner.images?.length && !room.banner.text ? ' 发来图片' : ' 发来新消息' }}
          </strong>
          <small class="truncate">{{ room.banner.song && room.hiddenHosts.has(room.banner.song.hostId) ? "点歌 · 歌名已隐藏" : room.banner.song ? "点歌 · " + displayTitle(room.banner.song.title) : room.banner.images?.length ? (room.banner.images.length > 1 ? `[图片 ×${room.banner.images.length}]` : "[图片]") + (room.banner.text ? " " + room.banner.text : "") : room.banner.text }}</small>
        </span>
        <span class="unread">{{ room.unread }}</span>
      </button>
      <UiButton variant="icon" size="xs" aria-label="关闭消息提醒" @click="room.dismiss()">
        <X :size="16" />
      </UiButton>
    </aside>
    <div v-if="notification" class="toast" role="status">
      <Check :size="17" />{{ notification
      }}<UiButton variant="icon" size="xs" aria-label="关闭通知" @click="notification = ''">
        <X :size="15" />
      </UiButton>
    </div>
    <input
      ref="localInput"
      hidden
      type="file"
      :accept="LOCAL_FILE_ACCEPT"
      multiple
      @change="importLocal"
    />
    <input ref="backupInput" hidden type="file" accept="application/json,.json" @change="readBackup" />
    <input
      ref="playlistInput"
      hidden
      type="file"
      accept="application/json,.json"
      @change="importPlaylistJson"
    />
    <input
      ref="avatarInput"
      hidden
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif,image/*"
      @change="uploadCustomAvatar"
    />
    <input
      ref="playlistCoverInput"
      hidden
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif,image/*"
      @change="pickPlaylistCoverFile"
    />
    <SharePlaylist ref="shareDialog" @published="navigate('shared', undefined, true)" />
    <WebMediaExtractor ref="webExtractorDialog" @imported="appendLocalTracks" />
    <UiModal
      ref="dialog"
      :title="dialogTitle"
      :close-disabled="dialogBusy && !favoriteBatchController"
      @close="closeDialog"
    >
      <form @submit.prevent="submitDialog">
        <template v-if="dialogType === 'nickname'">
          <label>昵称
            <input v-model="formName" maxlength="20" autocomplete="nickname" autofocus
              placeholder="输入新昵称" :disabled="dialogBusy" @focus="($event.target as HTMLInputElement).select()" />
          </label>
          <p class="muted">最多 20 个字符。聊天室、演播厅和已分享的歌单会同步改名。下次登录请用新昵称。</p>
        </template>
        <template v-if="dialogType === 'pin'">
          <input
            type="text"
            name="username"
            autocomplete="username"
            :value="room.me?.name || ''"
            tabindex="-1"
            aria-hidden="true"
            style="display: none"
            readonly
          />
          <label v-if="sessionHasPin">当前个人 PIN
            <input
              v-model="formCurrentPin"
              type="password"
              inputmode="numeric"
              pattern="\d{4}"
              maxlength="4"
              autocomplete="current-password"
              autofocus
              placeholder="输入当前 4 位 PIN"
              :disabled="dialogBusy"
            />
          </label>
          <label>{{ sessionHasPin ? "新个人 PIN" : "设置个人 PIN" }}
            <input
              v-model="formNewPin"
              type="password"
              inputmode="numeric"
              pattern="\d{4}"
              maxlength="4"
              autocomplete="new-password"
              :autofocus="!sessionHasPin"
              placeholder="设置 4 位数字专属 PIN"
              :disabled="dialogBusy"
            />
          </label>
          <p class="muted">在其他浏览器或手机输入相同的「昵称 + 房间口令 + 个人 PIN」，即可共享同一身份、等级经验与头像。</p>
        </template>
        <div v-if="['create', 'rename'].includes(dialogType)" class="playlist-cover-editor">
          <button
            type="button"
            class="playlist-cover-preview"
            :disabled="dialogBusy || playlistCoverBusy"
            title="点击上传本地歌单封面"
            @click="playlistCoverInput?.click()"
          >
            <img
              v-if="formCover"
              :src="formCover"
              alt=""
              referrerpolicy="no-referrer"
              @error="coverFailed"
            />
            <img
              v-else-if="dialogType === 'rename' && playlistCoverCandidates.length"
              :src="playlistCoverCandidates[0]"
              alt=""
              referrerpolicy="no-referrer"
              @error="coverFailed"
            />
            <span v-else class="playlist-cover-placeholder">
              <Heart v-if="dialogType === 'rename' && activePlaylistId === 'favorites'" :size="30" class="filled" />
              <Disc3 v-else :size="32" />
            </span>
            <span class="playlist-cover-badge" aria-hidden="true"><Camera :size="13" /></span>
          </button>
          <div class="playlist-cover-controls">
            <span class="field-label">歌单封面</span>
            <div class="button-row">
              <UiButton
                size="xs"
                variant="subtle"
                :loading="playlistCoverBusy"
                :disabled="dialogBusy"
                @click="playlistCoverInput?.click()"
              >
                <Camera v-if="!playlistCoverBusy" :size="13" />上传本地封面
              </UiButton>
              <UiButton
                v-if="formCover"
                size="xs"
                variant="ghost"
                :disabled="dialogBusy"
                @click="formCover = ''"
              >
                恢复默认
              </UiButton>
            </div>
            <input
              v-if="!formCoverIsDataUrl"
              v-model="formCover"
              type="url"
              maxlength="2048"
              :disabled="dialogBusy"
              placeholder="或粘贴 https:// 封面图片链接"
              aria-label="歌单封面链接"
            />
            <small v-else class="muted">已选用本地上传封面，点击「恢复默认」可清除或改填链接</small>
            <div v-if="playlistCoverCandidates.length" class="playlist-cover-thumbs" aria-label="从歌单歌曲封面选择">
              <button
                v-for="src in playlistCoverCandidates"
                :key="src"
                type="button"
                class="cover-thumb-btn"
                :class="{ selected: formCover === src }"
                title="选用此歌曲封面"
                @click="formCover = src"
              >
                <img :src="src" alt="" loading="lazy" referrerpolicy="no-referrer" @error="coverFailed" />
              </button>
            </div>
          </div>
        </div>
        <label v-if="['create', 'rename', 'import'].includes(dialogType)"
          >歌单名称<input
            v-model="formName"
            required
            maxlength="80"
            autofocus
            placeholder="输入名称"
            :disabled="dialogBusy"
        /></label>
        <template v-if="dialogType === 'import'"
          ><div class="form-field">
            <span class="field-label">音源</span>
            <UiSelect
              v-model="importSource"
              :options="importProviderOptions"
              :disabled="dialogBusy"
              aria-label="导入歌单音源"
            />
          </div>
          <label
            >歌单链接 / 分享码<input
              v-model="importValue"
              required
              maxlength="1000"
              :disabled="dialogBusy"
              placeholder="粘贴歌单链接或分享码"
          /></label>
          <p class="muted" v-for="hint in selectedImport?.hints" :key="hint">
            {{ hint }}
          </p></template
        >
        <div v-if="dialogType === 'add'" class="form-field">
          <span class="field-label">选择歌单</span>
          <UiSelect
            v-model="formTarget"
            :options="playlistTargetOptions"
            aria-label="选择目标歌单"
          />
        </div>
        <p v-if="dialogType === 'delete'">
          删除「{{ activePlaylist?.name }}」？其他歌单中的歌曲会保留。
        </p>
        <p v-if="dialogType === 'restore'">
          用备份中的
          {{ backup?.library.playlists.length }}
          个歌单替换当前数据？{{
            backup?.lyricBindings === undefined
              ? "旧备份未含歌词关联，保留当前关联。"
              : `同时替换为备份中的 ${Object.keys(backup.lyricBindings).length} 首歌词关联。`
          }}建议先导出当前备份。本地音频文件不会随备份恢复。
        </p>
        <p v-if="dialogError" class="form-error" role="alert">
          {{ dialogError }}
        </p>
        <div class="dialog-actions">
          <UiButton :disabled="dialogBusy && !favoriteBatchController" @click="closeDialog">
            取消</UiButton
          ><UiButton
            type="submit"
            :variant="dialogType === 'delete' ? 'danger' : 'primary'"
            :loading="dialogBusy"
          >
            {{
              dialogBusy
                ? favoriteBatchController
                  ? favoriteBatchProgress
                  : ["nickname", "pin"].includes(dialogType) ? "保存中…" : "导入中…"
                : dialogType === "delete"
                  ? "删除"
                  : dialogType === "restore"
                    ? "替换并恢复"
                    : ["nickname", "pin"].includes(dialogType) ? "保存" : "确定"
            }}
          </UiButton>
        </div>
      </form>
    </UiModal>
    <AvatarInspector @search-song="searchFromStats" />
  </div>
</template>
