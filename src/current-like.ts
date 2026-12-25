import { computed, reactive } from "vue";
import { maxAudioBytes } from "../shared/room";
import { compactSongTitle } from "../shared/title";
import { newId } from "./id";
import { trackKey, uniqueTracks } from "./library";
import { storeAudio } from "./local-audio";
import { inspectImportedMediaBlob } from "./local-metadata";
import { current, duration, following, roomTrack } from "./player";
import { checkingLike, library, liked, notify, toggleLike } from "./store";
import type { Track } from "./types";

type FavoriteTarget =
  | { kind: "direct"; track: Track }
  | {
      kind: "stream";
      streamKey: string;
      url: string;
      title: string;
      artist: string;
      artwork?: string;
      existing: Track | null;
    };

const savedStreamTracks = reactive(new Map<string, Track>());
const savingStreams = reactive(new Set<string>());

function normalizeMatchText(value?: string): string {
  return (compactSongTitle(value || "") || value || "").trim().toLowerCase();
}

function findExistingFavoriteByTitle(title: string, artist: string): Track | null {
  const normTitle = normalizeMatchText(title);
  if (!normTitle) return null;
  const normArtist = (artist || "").trim().toLowerCase();
  const favs = library.playlists[0]?.tracks ?? [];
  for (const item of favs) {
    if (normalizeMatchText(item.title) !== normTitle) continue;
    const itemArtist = (item.artist || "").trim().toLowerCase();
    if (!normArtist || !itemArtist || itemArtist === normArtist) {
      return item;
    }
  }
  return null;
}

const activeTarget = computed<FavoriteTarget | null>(() => {
  if (following.value) {
    const rt = roomTrack.value;
    if (!rt || rt.hideTitle || !rt.title || rt.title === "歌名已隐藏" || !rt.url) {
      return null;
    }
    if (rt.track) {
      return {
        kind: "direct",
        track: { ...(rt.track as Track) },
      };
    }
    if (!rt.hls) {
      const remembered = savedStreamTracks.get(rt.id) ?? null;
      const existing =
        remembered && liked(remembered)
          ? remembered
          : findExistingFavoriteByTitle(rt.title, rt.artist);
      return {
        kind: "stream",
        streamKey: `room:${rt.id}`,
        url: rt.url,
        title: rt.title,
        artist: rt.artist,
        artwork: rt.artwork,
        existing,
      };
    }
    return null;
  }

  const cur = current.value;
  if (!cur) return null;
  if (cur.source === "request") {
    if (!cur.title || cur.title === "歌名已隐藏" || cur.requestHls || !cur.requestUrl) {
      return null;
    }
    const streamKey = `req:${cur.id}`;
    const remembered = savedStreamTracks.get(streamKey) ?? null;
    const existing =
      remembered && liked(remembered)
        ? remembered
        : findExistingFavoriteByTitle(cur.title, cur.artist || "");
    return {
      kind: "stream",
      streamKey,
      url: cur.requestUrl,
      title: cur.title,
      artist: cur.artist || "",
      artwork: cur.artwork,
      existing,
    };
  }

  return { kind: "direct", track: cur };
});

export const canLikeCurrent = computed(() => Boolean(activeTarget.value));

export const isCurrentLiked = computed(() => {
  const target = activeTarget.value;
  if (!target) return false;
  if (target.kind === "direct") return liked(target.track);
  return Boolean(target.existing && liked(target.existing));
});

export const isCurrentCheckingLike = computed(() => {
  const target = activeTarget.value;
  if (!target) return false;
  if (target.kind === "direct") return checkingLike(target.track);
  return savingStreams.has(target.streamKey);
});

export async function toggleCurrentLike(): Promise<void> {
  const target = activeTarget.value;
  if (!target) return;

  if (target.kind === "direct") {
    await toggleLike(target.track);
    return;
  }

  if (savingStreams.has(target.streamKey)) return;

  if (target.existing && liked(target.existing)) {
    const removeKey = trackKey(target.existing);
    library.playlists[0].tracks = library.playlists[0].tracks.filter(
      (item) => trackKey(item) !== removeKey,
    );
    notify(`已从「${library.playlists[0].name}」移除：${target.title}`);
    return;
  }

  savingStreams.add(target.streamKey);
  notify(`正在保存「${target.title}」到「${library.playlists[0].name}」…`);
  try {
    const response = await fetch(target.url);
    if (!response.ok) throw new Error("演播厅音频流读取失败");
    const rawBlob = await response.blob();
    if (!rawBlob.size) throw new Error("音频内容为空");
    if (rawBlob.size > maxAudioBytes) throw new Error("音频超过 128 MB，无法保存");

    const inspected = await inspectImportedMediaBlob(rawBlob, target.title, {
      title: target.title,
      artist:
        target.artist ||
        (following.value?.name ? `${following.value.name} 分享` : ""),
      artwork: target.artwork,
      duration: Math.round(duration.value) || undefined,
    });

    const localId = `roomlike:${newId()}`;
    await storeAudio(localId, inspected.blob);

    const savedTrack: Track = {
      id: localId,
      source: "local",
      local: true,
      title: inspected.title || target.title,
      artist: inspected.artist || target.artist,
      ...(inspected.album ? { album: inspected.album } : {}),
      ...(inspected.duration ? { duration: inspected.duration } : {}),
      ...(inspected.artwork || target.artwork
        ? { artwork: inspected.artwork || target.artwork }
        : {}),
      formatBadge: inspected.formatBadge,
    };

    let localSheet = library.playlists.find((item) => item.id === "local-files");
    if (!localSheet) {
      localSheet = { id: "local-files", name: "本地导入", tracks: [] };
      library.playlists.push(localSheet);
    }
    localSheet.tracks = uniqueTracks([savedTrack, ...localSheet.tracks]);

    if (!liked(savedTrack)) {
      library.playlists[0].tracks.push(savedTrack);
    }
    savedStreamTracks.set(
      target.streamKey.startsWith("room:")
        ? target.streamKey.slice(5)
        : target.streamKey,
      savedTrack,
    );
    notify(`已加入「${library.playlists[0].name}」：${savedTrack.title}`);
  } catch (error) {
    notify(
      `未收藏「${target.title}」：${
        error instanceof Error ? error.message : "保存失败"
      }`,
    );
  } finally {
    savingStreams.delete(target.streamKey);
  }
}
