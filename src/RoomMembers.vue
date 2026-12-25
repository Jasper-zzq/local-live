<script setup lang="ts">
import { computed } from "vue";
import { AudioLines, Pause, Play, Send, SkipBack, SkipForward } from "lucide-vue-next";
import {
  current,
  duration,
  following,
  formatTime,
  next,
  playing,
  previous,
  seek,
  wholeSecond,
  studioClock,
  studioLive,
  localHold,
  toggleStudio,
} from "./player";
import { studioQueueLimit } from "../shared/studio";
import { library } from "./store";
import { displayTitle } from "./presentation";
import type { Listener } from "../shared/room";
import type { Room } from "./room";
import RoomAvatar from "./RoomAvatar.vue";
import ListeningLevel from "./ListeningLevel.vue";
import TrackCover from "./TrackCover.vue";
import { UiButton, UiTabs, UiSwitch, type TabItem } from "./ui";
const props = defineProps<{ room: Room; studio: boolean }>();
const emit = defineEmits<{ close: []; switch: [] }>();
const memberTabs = computed<TabItem[]>(() => [
  { value: "users", label: `在线用户 · ${props.room.users.length}` },
  { value: "studio", label: "我的演播厅" },
]);
function onTabChange(nextTab: string) {
  if ((nextTab === "studio") !== props.studio) emit("switch");
}
const onAir = computed(() => studioLive.value ? studioClock.value?.playing : playing.value);
const position = computed(() =>
  studioLive.value && localHold.value ? Math.floor(studioClock.value!.position) : wholeSecond.value,
);
const members = computed(() =>
  props.studio ? props.room.others.filter((u) => u.hostId === props.room.me?.id) : props.room.others,
);
function description(user: Listener) {
  if (user.unattended) return "无人值守 · " + (user.hideTitle ? "歌名已隐藏" : displayTitle(user.title));
  if (user.hostId)
    return "跟听 " + (props.room.users.find((item) => item.id === user.hostId)?.name || "");
  if (!user.title) return "在线";
  if (user.uploading) return "正在上传音频";
  if (user.hideTitle) return user.playing ? "正在播放" : "已暂停";
  return (user.playing ? "" : "已暂停 · ") + displayTitle(user.title);
}
function select(user: Listener) {
  if (user.id === following.value?.id) props.room.leave();
  else props.room.join(user.id);
  emit("close");
}
const canInviteStudio = computed(() =>
  Boolean(
    props.room.chatReady &&
      !following.value &&
      props.room.self?.title !== null &&
      props.room.self?.title !== undefined &&
      !props.room.self?.uploading &&
      !props.room.uploadError &&
      !props.room.inviteCooling,
  ),
);
function sendStudioInvite() {
  if (props.room.inviteStudio()) emit("close");
}
</script>
<template>
  <section class="room-members" aria-label="在线用户与演播厅">
    <header :class="{ 'is-following': Boolean(following) }">
      <UiTabs
        v-if="!following"
        class="roster-tabs"
        :model-value="studio ? 'studio' : 'users'"
        :items="memberTabs"
        variant="segmented"
        size="sm"
        stretch
        aria-label="面板视图切换"
        @change="onTabChange"
      />
      <h2 v-else>在线成员 · {{ room.users.length }}</h2>
    </header>
    <div class="member-body">
      <div v-if="room.me" class="identity">
        <RoomAvatar :avatar="room.me.avatar" :src="room.me.avatarUrl" :user="room.me" size="chat" />
        <div class="identity-main">
          <strong class="identity-title">
            <span class="identity-name truncate">{{ room.me.name }} · 我</span>
            <ListeningLevel :level="room.me.level" />
            <AudioLines v-if="onAir" :size="14" class="playing-icon" />
          </strong>
          <small class="truncate">
            {{
              following
                ? `跟听 ${following.name} · ${room.me.ip}`
                : current?.title
                  ? `${onAir ? "" : "已暂停 · "}${displayTitle(current.title)} · ${room.me.ip}`
                  : room.me.ip
            }}
          </small>
        </div>
      </div>
      <p v-else class="muted">{{ room.status }}</p>
      <div v-if="following" class="session">
        跟听 {{ following.name
        }}<UiButton variant="subtle" size="xs" @click="room.leave()">退出跟听</UiButton>
      </div>
      <section v-else-if="studio" class="studio">
        <template v-if="current">
          <TrackCover class="studio-cover" :track="current" />
          <div class="session">
            <div>
              <h2 class="truncate" :title="current.title">{{ displayTitle(current.title) }}</h2>
              <small>{{ current.artist }}</small>
            </div>
            <small>{{ room.self?.listeners || 0 }} 人跟听</small>
          </div>
          <div class="progress">
            <small>{{ formatTime(position) }}</small>
            <input
              type="range"
              aria-label="演播厅播放进度"
              min="0"
              step=".1"
              :max="duration || 1"
              :value="position"
              :disabled="!duration"
              :style="{ '--progress': (position / (duration || 1)) * 100 + '%' }"
              @change="seek(Number(($event.target as HTMLInputElement).value))"
            />
            <small>{{ formatTime(duration) }}</small>
          </div>
          <div class="studio-controls">
            <UiButton variant="icon" size="md" aria-label="演播厅上一首" @click="previous">
              <SkipBack fill="currentColor" :size="19" />
            </UiButton>
            <button
              class="studio-play"
              :aria-label="onAir ? '演播厅暂停' : '演播厅播放'"
              @click="toggleStudio"
            >
              <component :is="onAir ? Pause : Play" :size="22" fill="currentColor" :class="{ 'play-nudge': !onAir }" />
            </button>
            <UiButton variant="icon" size="md" aria-label="演播厅下一首" @click="next(false)">
              <SkipForward fill="currentColor" :size="19" />
            </UiButton>
          </div>
        </template>
        <p v-if="room.uploadError" role="alert">
          {{ room.uploadError }}
          <UiButton variant="subtle" size="xs" @click="room.retryUpload()">重试</UiButton>
        </p>
        <p v-else-if="room.self?.uploading">正在上传当前音频…</p>
        <p v-else-if="room.self?.title">
          {{ room.self.playing ? "正在共享" : "已暂停" }} · {{ displayTitle(current?.title) }}
        </p>
        <p v-else>播放后自动共享，包含本地音频</p>
        <div class="studio-invite-row">
          <UiButton
            variant="primary"
            size="sm"
            class="studio-invite-btn"
            :disabled="!canInviteStudio"
            @click="sendStudioInvite"
          >
            <Send :size="14" />{{
              room.inviteCooling
                ? "已发送邀请 · 稍后可再发"
                : room.self?.uploading
                  ? "音频上传准备中…"
                  : !current
                    ? "播放音乐后可发起邀请"
                    : "发送演播厅邀请到聊天室"
            }}
          </UiButton>
        </div>
        <div class="privacy">
          <div class="privacy-row">
            <span>独立播放</span>
            <UiSwitch v-model="room.independent" aria-label="独立播放" />
          </div>
          <p>{{ room.independent ? "耳机断开只暂停本机。点击播放控件可暂停全厅。" : "本机暂停或缓冲时，听众也会暂停。" }}</p>
          <div class="privacy-row">
            <span>无人值守</span>
            <UiSwitch
              v-model="room.unattended"
              :disabled="!room.independent"
              aria-label="无人值守"
            />
          </div>
          <p>开启后会提前上传队列里的本地音频。关闭网页后继续播，连续 10 分钟无人收听自动关闭。</p>
          <p v-if="room.unattended && library.queue.length > studioQueueLimit">无人值守最多保留 {{ studioQueueLimit }} 首。</p>
          <p v-if="room.unattended && room.prepared" role="status">{{ room.prepared }}</p>
          <p v-if="room.studioError" role="alert">{{ room.studioError }}。未就绪的曲目将跳过。</p>
          <div class="privacy-row">
            <span>隐藏歌名</span>
            <UiSwitch v-model="room.hideTitle" aria-label="隐藏歌名" />
          </div>
          <div class="privacy-row">
            <span>隐藏歌词</span>
            <UiSwitch v-model="room.hideLyrics" aria-label="隐藏歌词" />
          </div>
        </div>
        <p>隐藏歌名时，听众看到的是随机封面，跟听队列和点歌卡片也不会显示曲名。</p>
        <h3>跟听成员</h3>
      </section>
      <div class="people">
        <p v-if="!members.length && room.me" class="muted">
          {{ studio ? "暂无跟听成员" : "暂时只有你在线" }}
        </p>
        <template v-for="user in members" :key="user.id">
          <button
            v-if="user.title !== null || following?.id === user.id"
            class="identity member"
            @click="select(user)"
            :aria-label="following?.id === user.id ? '退出跟听' : '加入 ' + user.name + ' 的演播厅'"
          >
            <RoomAvatar :avatar="user.avatar" :src="user.avatarUrl" :user="user" size="chat" />
            <div class="identity-main">
              <strong class="identity-title">
                <span class="identity-name truncate">{{ user.name }}</span>
                <ListeningLevel :level="user.level" />
                <AudioLines v-if="user.playing" :size="14" class="playing-icon" />
              </strong>
              <small class="truncate">{{ description(user) }}</small>
            </div>
            <span>{{ following?.id === user.id ? "退出" : "加入" }}</span>
          </button>
          <div v-else class="identity member">
            <RoomAvatar :avatar="user.avatar" :src="user.avatarUrl" :user="user" size="chat" />
            <div class="identity-main">
              <strong class="identity-title">
                <span class="identity-name truncate">{{ user.name }}</span>
                <ListeningLevel :level="user.level" />
              </strong>
              <small class="truncate">{{ description(user) }}</small>
            </div>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
<style scoped>
.room-members {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.member-body {
  overflow-y: auto;
  min-height: 0;
  padding: 0 18px;
}
header,
.session,
.identity,
.privacy-row,
.progress,
.studio-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  padding: 10px 14px 6px;
}
header.is-following {
  padding: 9px 14px;
  border-bottom: 1px solid var(--line);
}
header.is-following h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 620;
}
.roster-tabs {
  flex: 1;
}
.session > button,
.session > .ui-btn,
.session > small,
.member > span:last-child {
  margin-left: auto;
  flex: none;
}
.identity {
  font-size: 13px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}
.identity-main,
.session > div {
  flex: 1;
  display: grid;
  min-width: 0;
  gap: 5px;
}
.identity-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  line-height: 1.25;
}
.identity-name {
  min-width: 0;
}
.playing-icon {
  flex-shrink: 0;
  display: block;
  color: var(--highlight);
}
small,
.studio p {
  font-size: 12px;
  color: var(--muted);
}
.member {
  width: 100%;
  background: none;
  border: 0;
  justify-content: start;
  text-align: left;
}
.member > span:last-child,
header .text-button {
  color: var(--highlight);
}
button.member {
  width: calc(100% + 16px);
  margin-inline: -8px;
  padding-inline: 8px;
  border-radius: var(--radius-md);
}
button.member:hover {
  background: var(--glass-control);
}
.member > span:last-child {
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--highlight);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  box-shadow: var(--glass-specular);
}
.session,
.progress {
  margin: 12px 0;
}
.progress input {
  flex: 1;
}
.studio-controls {
  justify-content: center;
  gap: 22px;
  margin-block: 12px;
}
.studio-invite-row {
  margin: 12px 0 4px;
}
.studio-invite-btn {
  width: 100%;
  justify-content: center;
}
.studio-play {
  width: 46px;
  height: 46px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.26);
  border-radius: 50%;
  background: var(--accent);
  color: var(--accent-fg);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 5px 14px rgba(0, 0, 0, 0.2);
}
.studio-play .play-nudge {
  transform: translateX(1px);
}
.studio-play:hover {
  background: var(--accent-hover);
  transform: scale(1.05);
}
.studio-play:active {
  transform: scale(0.94);
}
.studio .studio-cover {
  width: 100%;
  aspect-ratio: 2/1;
  border-radius: var(--radius-lg);
  margin-top: 12px;
}
.studio p {
  line-height: 1.6;
  overflow-wrap: anywhere;
  margin: 10px 0;
}
.privacy-row {
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
  height: 48px;
  font-size: 13.5px;
}
.people {
  padding-bottom: 18px;
}
</style>
