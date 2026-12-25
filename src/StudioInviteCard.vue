<script setup lang="ts">
import { computed } from "vue";
import { AudioLines, Check, Headphones, LockKeyhole, Radio } from "lucide-vue-next";
import { displayTitle } from "./presentation";
import type { Listener, StudioInviteCard } from "../shared/room";
import type { Track } from "./types";
import TrackCover from "./TrackCover.vue";
import { UiButton } from "./ui";

const props = defineProps<{
  id: string;
  invite: StudioInviteCard;
  liveHost?: Listener | null;
  isMine: boolean;
  isFollowingThisHost: boolean;
  isFollowingOtherHost: boolean;
  connected: boolean;
}>();

const emit = defineEmits<{
  join: [];
}>();

const isLive = computed(() =>
  Boolean(props.liveHost && props.liveHost.title !== null && !props.liveHost.uploading),
);

const concealed = computed(() =>
  Boolean(props.liveHost ? props.liveHost.hideTitle : props.invite.hideTitle),
);

const isSameInvitedSong = computed(() => {
  if (!props.liveHost?.title || !props.invite.title) return true;
  return props.liveHost.title === props.invite.title;
});

const coverTrack = computed<Track>(() => ({
  id: props.id,
  source: "room",
  title: concealed.value ? "歌名已隐藏" : shownTitle.value,
  artist: concealed.value ? "" : shownArtist.value,
  artwork: !concealed.value && isSameInvitedSong.value ? props.invite.artwork : undefined,
}));

const shownTitle = computed(() => {
  if (concealed.value) return "神秘曲目 · 歌名已隐藏";
  const activeTitle = isLive.value ? props.liveHost?.title : undefined;
  return displayTitle(activeTitle || props.invite.title) || "演播厅音乐共享";
});

const shownArtist = computed(() => {
  if (concealed.value) return "加入演播厅即可同步收听";
  const activeArtist = isLive.value ? props.liveHost?.artist : undefined;
  const artist = (activeArtist ?? props.invite.artist ?? "").trim();
  return artist || `${props.invite.hostName} 的演播厅`;
});

const listenerCount = computed(() => props.liveHost?.listeners ?? 0);
const isPlayingNow = computed(() => Boolean(props.liveHost?.playing));
</script>

<template>
  <section
    class="invite-card"
    :class="{
      'is-live': isLive,
      'is-following': isFollowingThisHost,
      'is-ended': !isLive,
    }"
    aria-label="演播厅跟听邀请卡片"
  >
    <div class="invite-card__top">
      <span class="invite-card__role">
        <Radio :size="12" />
        <span class="truncate">{{
          isMine ? "我的演播厅邀请" : `${invite.hostName} 的演播厅`
        }}</span>
      </span>

      <span v-if="isFollowingThisHost" class="invite-card__badge is-joined">
        <Check :size="11" />跟听中
      </span>
      <span v-else-if="isLive" class="invite-card__badge is-live">
        <AudioLines v-if="isPlayingNow" :size="11" />
        {{
          listenerCount > 0
            ? `${isPlayingNow ? "直播中" : "演播厅"} · ${listenerCount}人同听`
            : isPlayingNow
              ? "正在共享"
              : "演播待命"
        }}
      </span>
      <span v-else class="invite-card__badge is-ended">已结束</span>
    </div>

    <div class="invite-card__media">
      <div class="invite-card__cover-wrap">
        <TrackCover :track="coverTrack" class="invite-card__cover" />
        <span v-if="concealed" class="invite-card__lock" aria-hidden="true">
          <LockKeyhole :size="15" />
        </span>
      </div>
      <div class="invite-card__meta">
        <strong class="invite-card__title truncate" :title="shownTitle">{{ shownTitle }}</strong>
        <small class="invite-card__sub truncate" :title="shownArtist">{{ shownArtist }}</small>
      </div>
    </div>

    <div class="invite-card__footer">
      <template v-if="isMine">
        <span class="invite-card__hint">
          {{
            isLive
              ? listenerCount > 0
                ? `当前已有 ${listenerCount} 位听众在演播厅同步收听`
                : "聊天室成员点击卡片即可直接进入你的演播厅"
              : "当前未在共享播放，播放音乐后邀请自动恢复可加入"
          }}
        </span>
      </template>
      <template v-else-if="isFollowingThisHost">
        <UiButton variant="subtle" size="sm" class="invite-card__cta" disabled>
          <AudioLines :size="14" />已在演播厅同步跟听
        </UiButton>
      </template>
      <template v-else-if="isLive">
        <UiButton
          variant="primary"
          size="sm"
          class="invite-card__cta"
          :disabled="!connected"
          @click="emit('join')"
        >
          <Headphones :size="14" />{{
            isFollowingOtherHost ? "切换进入演播厅" : "进入演播厅一起听"
          }}
        </UiButton>
      </template>
      <template v-else>
        <UiButton variant="subtle" size="sm" class="invite-card__cta" disabled>
          演播已结束
        </UiButton>
      </template>
    </div>
  </section>
</template>

<style scoped>
.invite-card {
  margin-top: 6px;
  padding: 11px 12px;
  border-radius: 15px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  color: var(--fg);
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-align: left;
  transition:
    border-color 180ms var(--ease-out),
    background-color 180ms var(--ease-out);
}

.invite-card.is-live {
  border-color: var(--glass-border-strong);
}

.invite-card.is-following {
  border-color: var(--accent-border);
  background: color-mix(in srgb, var(--accent-soft) 45%, var(--glass-card));
}

.invite-card.is-ended {
  opacity: 0.78;
}

.invite-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.invite-card__role {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--metal);
}

.invite-card.is-live .invite-card__role svg {
  color: var(--accent);
}

.invite-card__badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 3.5px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1.3;
}

.invite-card__badge.is-live {
  color: var(--status-ok-fg);
  background: var(--status-ok-bg);
  border: 1px solid var(--status-ok-border);
}

.invite-card__badge.is-joined {
  color: var(--highlight);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.invite-card__badge.is-ended {
  color: var(--muted);
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
}

.invite-card__media {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.invite-card__cover-wrap {
  position: relative;
  width: 46px;
  height: 46px;
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
}

.invite-card__cover {
  width: 100%;
  height: 100%;
  border-radius: 10px;
}

.invite-card__lock {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: var(--backdrop-scrim);
  color: #ffffff;
}

.invite-card__meta {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.invite-card__title {
  font-size: 13.5px;
  font-weight: 660;
  color: var(--fg-strong);
  line-height: 1.3;
}

.invite-card__sub {
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.3;
}

.invite-card__footer {
  display: flex;
  align-items: center;
}

.invite-card__cta {
  width: 100%;
  justify-content: center;
}

.invite-card__hint {
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.4;
}
</style>
