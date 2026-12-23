<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import {
  ArrowDown,
  AudioLines,
  Bell,
  BellRing,
  Gift,
  Music2,
  Headphones,
  LockKeyhole,
  MessagesSquare,
  Radio,
  Send,
  Volume2,
  Users,
} from "lucide-vue-next";
import { current, duration, following, formatTime, time } from "./player";
import { displayTitle } from "./presentation";
import ListeningLevel from "./ListeningLevel.vue";
import type { Room } from "./room";
import RoomAvatar from "./RoomAvatar.vue";
import TrackCover from "./TrackCover.vue";
import SongRequestCard from "./SongRequestCard.vue";
import GiftTray from "./GiftTray.vue";
import { UiButton, UiSwitch } from "./ui";

const props = defineProps<{ room: Room }>();
defineEmits<{ roster: []; studio: []; pick: [] }>();
const settings = ref(false);
const gifting = ref(false);
const isMac = /Macintosh/.test(navigator.userAgent) && !navigator.maxTouchPoints;
const log = ref<HTMLElement>();
const missed = ref(0);
const newest = ref("");
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
const selectedId = ref("");
const host = computed(
  () =>
    following.value ||
    props.room.others.find((user) => user.id === selectedId.value && user.title !== null) ||
    props.room.others.find((user) => user.playing) ||
    props.room.others.find((user) => user.title !== null),
);
const unattended = computed(() => props.room.others.find(user => user.id === host.value?.id)?.unattended);
const playingTitle = computed(() => {
  if (following.value) return current.value ? displayTitle(current.value.title) : "等待房主播放";
  const raw = props.room.others.find((u) => u.id === host.value?.id)?.title;
  return raw ? displayTitle(raw) : raw;
});
function atEnd() {
  const el = log.value;
  return !el || el.scrollHeight - el.clientHeight - el.scrollTop < 40;
}
function scrollDown() {
  if (log.value) log.value.scrollTop = log.value.scrollHeight;
  missed.value = 0;
  props.room.atBottom = true;
}
function updatePosition() {
  props.room.atBottom = atEnd();
  if (props.room.atBottom) missed.value = 0;
}
watch(() => props.room.jump, scrollDown);
onMounted(scrollDown);
watch(
  () => props.room.messages,
  async (messages) => {
    const message = messages.at(-1);
    if (message && message.author.id !== props.room.me?.id) newest.value = message.id;
    if (!atEnd() && message?.author.id !== props.room.me?.id) {
      missed.value++;
      return;
    }
    await nextTick();
    scrollDown();
  },
);
function canJoin(id: string) {
  return (
    !following.value &&
    id !== props.room.me?.id &&
    props.room.others.some((user) => user.id === id && user.title !== null)
  );
}
function onKey(event: KeyboardEvent) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  props.room.chat();
}
</script>

<template>
  <section class="chat-room">
    <header class="chat-heading">
      <h2>公共聊天室</h2>
      <span
        v-if="room.chatReady"
        class="encrypted"
        title="聊天正文已加密，发送时在线的成员可读"
        aria-label="聊天正文已加密"
      >
        <LockKeyhole :size="13" />
      </span>
      <UiButton
        variant="icon"
        size="sm"
        class="alert-options"
        :active="settings"
        :aria-expanded="settings"
        aria-label="消息提醒设置"
        :title="room.desktop ? '系统通知已开启' : '消息提醒设置'"
        @click="
          settings = !settings;
          gifting = false;
        "
      >
        <BellRing v-if="room.desktop" :size="17" class="enabled-bell" /><Bell v-else :size="17" />
      </UiButton>
      <UiButton
        variant="ghost"
        size="sm"
        class="roster-toggle"
        aria-label="在线用户与演播厅"
        @click="$emit('roster')"
      >
        <Users :size="16" />{{ room.me ? room.users.length + " 人在线" : room.status }}
      </UiButton>
    </header>
    <section v-if="settings" class="alerts-panel">
      <div class="alert-line">
        <strong>消息提醒</strong>
        <UiButton
          v-if="room.canNotify && !room.blocked"
          variant="subtle"
          size="xs"
          :disabled="room.busy"
          @click="room.toggleDesktop()"
        >
          {{ room.desktop ? "关闭系统通知" : "开启系统通知" }}
        </UiButton>
      </div>
      <p v-if="room.blocked">通知权限已关闭。请在浏览器的网站设置中允许通知。</p>
      <p v-else-if="!room.canNotify">此浏览器暂不支持系统通知，仍有站内和标签页提醒。</p>
      <p v-else-if="!room.desktop">离开聊天室或切到后台后，系统会提醒新消息和点歌。开启后会收到测试通知。</p>
      <template v-else>
        <p>离开聊天室或切到后台后提醒。通知只显示消息类型和未读数。</p>
        <p v-if="isMac">没有弹出横幅？前往 Mac 的「系统设置 → 通知」，为浏览器或音乐室开启横幅和声音。</p>
        <div v-if="room.canPush" class="alert-line push-line">
          <span>关闭网页后也提醒</span>
          <UiSwitch
            :model-value="room.offline"
            size="sm"
            aria-label="关闭网页后也提醒"
            :disabled="room.busy"
            @change="room.togglePush()"
          />
        </div>
        <p v-if="room.canPush">通过浏览器推送服务发送。离线期间不保留消息正文。</p>
        <div class="alert-line tests">
          <UiButton variant="ghost" size="xs" :disabled="room.busy" @click="room.testNotification()">
            发送测试通知
          </UiButton>
          <UiButton
            v-if="room.offline"
            variant="ghost"
            size="xs"
            :disabled="room.busy || room.testing"
            :loading="room.testing"
            @click="room.testPush()"
          >
            {{ room.testing ? "测试中…" : "测试关页推送" }}
          </UiButton>
        </div>
      </template>
      <div class="alert-line push-line">
        <span>消息提示音 · 咕叽</span>
        <UiSwitch
          :model-value="room.soundOn"
          size="sm"
          aria-label="消息提示音"
          @change="room.toggleSound()"
        />
      </div>
      <div v-if="room.soundOn" class="sound-line">
        <Volume2 :size="15" />
        <input aria-label="提示音音量" type="range" min="1" max="100" v-model.number="room.soundVolume"
          :style="{ '--progress': room.soundVolume + '%' }" />
        <span>{{ room.soundVolume }}%</span>
        <UiButton variant="ghost" size="xs" @click="room.previewSound()">试听</UiButton>
      </div>
      <p v-if="room.busy" role="status">正在更新通知设置…</p>
    </section>
    <div v-if="host" class="listen">
      <TrackCover v-if="following && current?.source === 'room'" :track="current" class="listen-cover" />
      <RoomAvatar v-else :avatar="host.avatar" :src="host.avatarUrl" />
      <div>
        <strong>{{ following ? "正在跟听 " : "" }}{{ host.name }}{{ unattended ? " · 无人值守" : "" }} <AudioLines :size="15" /></strong>
        <small class="truncate"
          >{{ playingTitle
          }}<template v-if="following">
            · {{ formatTime(time) }} / {{ formatTime(duration) }}</template
          ></small
        >
      </div>
      <UiButton v-if="following && !unattended" variant="primary" size="xs" @click="$emit('pick')">
        <Music2 :size="14" />点歌
      </UiButton>
      <UiButton v-if="following" variant="subtle" size="xs" @click="room.leave()">退出跟听</UiButton>
      <UiButton v-else variant="subtle" size="xs" @click="room.join(host.id)">加入跟听</UiButton>
    </div>
    <div v-else-if="room.me" class="listen">
      <RoomAvatar :avatar="room.me.avatar" :src="room.me.avatarUrl" />
      <div>
        <strong>{{ room.me.name }} · 我 <ListeningLevel :level="room.me.level" /></strong
        ><small class="truncate">{{ room.self?.title ? displayTitle(room.self.title) : "播放后可邀请朋友跟听" }}</small>
      </div>
      <UiButton variant="subtle" size="xs" @click="$emit('studio')">演播厅</UiButton>
    </div>
    <div class="chat-content">
      <div
        ref="log"
        class="chat-log"
        role="log"
        aria-label="公共聊天消息"
        tabindex="0"
        @scroll.passive="updatePosition"
      >
        <div v-if="!room.messages.length" class="empty-chat">
          <MessagesSquare :size="34" :stroke-width="1.35" />
          <strong>{{ room.me ? "还没有消息" : room.status }}</strong>
          <p v-if="room.me">发条消息，和在线的朋友聊聊音乐</p>
          <UiButton
            v-if="room.canNotify && !room.desktop && !room.blocked && !settings"
            variant="subtle"
            size="sm"
            class="enable-system"
            :disabled="room.busy"
            @click="room.toggleDesktop()"
          >
            <Bell :size="15" />{{ isMac ? "开启 Mac 系统通知" : "开启系统通知" }}
          </UiButton>
        </div>
        <article
          v-for="message in room.messages"
          :key="message.id"
          :class="{
            newest: message.id === newest,
            'is-mine': message.author.id === room.me?.id,
          }"
        >
          <button
            v-if="canJoin(message.author.id)"
            class="avatar-join"
            :aria-label="'查看 ' + message.author.name + ' 的演播厅'"
            title="查看演播厅"
            @click="selectedId = message.author.id"
          >
            <RoomAvatar :avatar="message.author.avatar" :src="message.author.avatarUrl" /><Headphones :size="14" />
          </button>
          <RoomAvatar v-else :avatar="message.author.avatar" :src="message.author.avatarUrl" />
          <div class="msg-col" :class="{ request: message.song }">
            <header>
              <strong :class="{ mine: message.author.id === room.me?.id }">{{
                message.author.name
              }}</strong>
              <ListeningLevel :level="message.author.level" />
              <time>{{ clock.format(message.at) }}</time>
            </header>
            <SongRequestCard v-if="message.song" :id="message.id" :song="message.song"
              :recipient="message.song.hostId === room.me?.id" :connected="room.chatReady"
              :concealed="room.hiddenHosts.has(message.song.hostId) || !message.song.title"
              :joinable="canJoin(message.song.hostId)" @join="room.join(message.song.hostId)"
              @vote="room.vote(message.id, $event)" @play="room.playSong(message)" />
            <p v-else-if="message.gift" class="msg-bubble gift-line">
              <img :src="'/gifts/' + message.gift.kind + '.png'" alt="" width="34" height="34" />
              <span>{{ message.text }}</span>
            </p>
            <p v-else class="msg-bubble">{{ message.text }}</p>
          </div>
        </article>
      </div>
      <UiButton v-if="missed" pill size="sm" class="missed" @click="scrollDown">
        <ArrowDown :size="15" />{{ missed }} 条新消息
      </UiButton>
      <GiftTray v-if="gifting" :room="room" @close="gifting = false" />
    </div>
    <form class="composer" @submit.prevent="room.chat()">
      <UiButton
        v-if="host && !following"
        variant="icon"
        size="md"
        aria-label="我的演播厅"
        title="我的演播厅"
        @click="$emit('studio')"
      >
        <Radio :size="18" />
      </UiButton>
      <UiButton
        variant="icon"
        size="md"
        class="gift-toggle"
        aria-label="送礼物"
        title="送礼物"
        :active="gifting"
        :aria-expanded="gifting"
        @click="
          gifting = !gifting;
          settings = false;
        "
      >
        <Gift :size="18" />
      </UiButton>
      <textarea
        v-model="room.draft"
        @focus="gifting = false"
        maxlength="500"
        rows="1"
        autocomplete="off"
        aria-label="聊天消息"
        :placeholder="room.chatReady ? '说点什么…' : room.status"
        :disabled="!room.chatReady"
        @keydown="onKey"
      />
      <!-- Keep the composer in place while the mobile keyboard is open. -->
      <UiButton
        type="submit"
        variant="icon"
        size="md"
        class="send-button"
        @pointerdown.prevent
        :disabled="!room.chatReady || !room.draft.trim()"
        aria-label="发送消息"
      >
        <Send :size="18" fill="currentColor" />
      </UiButton>
    </form>
  </section>
</template>

<style scoped>
.chat-room,
.chat-content {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  position: relative;
}
.chat-heading,
.listen,
.composer,
article,
article header {
  display: flex;
  align-items: center;
}
.chat-heading {
  padding: 8px 18px;
  gap: 7px;
  flex-wrap: wrap;
}
h2 {
  font-size: 16px;
}
.encrypted {
  color: #afdbbe;
  display: flex;
}
.alert-options { margin-left: auto; }
.alert-options[aria-expanded="true"] { color: var(--highlight); }
.alerts-panel {
  margin: 0 14px 12px;
  padding: 12px 14px;
  background: #23252a;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  font-size: 13px;
  max-height: 45%;
  overflow-y: auto;
  flex: none;
}
.alerts-panel p { font-size: 12px; color: #c6c6c5; line-height: 1.6; margin-top: 5px; }
.enabled-bell { color: var(--highlight); }
.alert-line { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.push-line { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); }
.sound-line { display: flex; align-items: center; gap: 9px; margin-top: 6px; color: #d4cfcb; }
.sound-line input { flex: 1; min-width: 45px; }
.sound-line span { font-size: 12px; text-align: right; width: 36px; font-variant-numeric: tabular-nums; }
.tests { margin-top: 6px; flex-wrap: wrap; }
.roster-toggle {
  min-height: 40px;
}
.listen {
  gap: 10px;
  margin: 2px 14px 12px;
  padding: 11px 13px;
  border-radius: 14px;
  background: linear-gradient(135deg, rgba(242, 87, 73, 0.12) 0%, rgba(255, 255, 255, 0.035) 100%);
  border: 1px solid rgba(242, 87, 73, 0.22);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.listen > div {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 4px;
}
.listen strong {
  overflow-wrap: anywhere;
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: 13px;
}
.listen strong svg,
.mine,
.send-button {
  color: var(--highlight);
}
.listen small {
  color: var(--muted);
  font-size: 12px;
}
.chat-log {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 14px 18px;
}
.empty-chat {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--muted);
  text-align: center;
  font-size: 13px;
  gap: 9px;
}
.enable-system { margin-top: 6px; gap: 6px; border-color: #75463d; color: var(--highlight); background: #352822; }
.empty-chat strong {
  font-size: 16px;
  color: var(--metal);
  margin-top: 5px;
}
article {
  gap: 10px;
  align-items: flex-start;
  padding-top: 16px;
}
article.is-mine {
  flex-direction: row-reverse;
}
article.newest .msg-bubble {
  animation: incoming-bubble 1.4s var(--ease-out);
}
@keyframes incoming-bubble {
  0% {
    box-shadow: 0 0 0 2px rgba(242, 87, 73, 0.45);
  }
  100% {
    box-shadow: none;
  }
}
.msg-col {
  min-width: 0;
  max-width: 82%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
article.is-mine .msg-col {
  align-items: flex-end;
}
.msg-col.request {
  flex: 1;
  max-width: 88%;
  align-items: stretch;
}
article header {
  overflow-wrap: anywhere;
  gap: 7px;
  font-size: 11.5px;
  color: var(--muted);
  padding: 0 4px;
}
article.is-mine header {
  flex-direction: row-reverse;
}
.msg-bubble {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 13.5px;
  line-height: 1.58;
  margin-top: 5px;
  padding: 9px 13px;
  border-radius: 4px 15px 15px 15px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.075);
  color: #f1f0ec;
}
article.is-mine .msg-bubble {
  border-radius: 15px 4px 15px 15px;
  background: linear-gradient(135deg, rgba(242, 87, 73, 0.28) 0%, rgba(242, 87, 73, 0.16) 100%);
  border-color: rgba(242, 87, 73, 0.34);
  color: #fff9f8;
}
time,
small {
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.avatar-join {
  position: relative;
  border-radius: 50%;
  background: none;
  padding: 0;
  border: 0;
}
.avatar-join > svg {
  position: absolute;
  bottom: -2px;
  right: -3px;
  color: #ff9585;
  background: var(--bg);
}
.missed {
  position: absolute;
  bottom: 10px;
  align-self: center;
  color: var(--highlight);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
}
.composer {
  margin: 10px 14px 14px;
  padding: 3px 5px;
  background: rgba(255, 255, 255, 0.048);
  border: 1px solid rgba(255, 255, 255, 0.095);
  border-radius: 14px;
  transition:
    border-color 150ms var(--ease-out),
    box-shadow 150ms var(--ease-out),
    background-color 150ms var(--ease-out);
}
.composer:focus-within {
  border-color: rgba(242, 87, 73, 0.65);
  background: rgba(255, 255, 255, 0.075);
  box-shadow: 0 0 0 3px rgba(242, 87, 73, 0.15);
}
.composer textarea {
  flex: 1;
  background: none;
  border: 0;
  outline: none;
  box-shadow: none !important;
  resize: none;
  min-width: 0;
  min-height: 40px;
  max-height: 100px;
  field-sizing: content;
  padding: 9px 8px;
  line-height: 22px;
}
.gift-line { display: flex; gap: 7px; align-items: center; color: #ffe2ad; }
.listen .listen-cover { width: 36px; }
.gift-toggle { color: var(--highlight); }
@media (max-width: 760px) {
  .composer {
    margin-bottom: 10px;
  }
  .composer textarea {
    font-size: 16px;
  }
  .listen { gap: 8px; margin-inline: 12px; padding: 10px 11px; }
  .listen button {
    min-height: 40px;
  }
}
</style>
