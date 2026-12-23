<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import {
  ArrowDown,
  AtSign,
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
  X,
} from "lucide-vue-next";
import { current, duration, following, formatTime, time } from "./player";
import { displayTitle } from "./presentation";
import {
  applyMention,
  filterMentionCandidates,
  findActiveMention,
  hasMentionForMe,
  insertQuickMention,
  parseMentionSegments,
} from "../shared/mentions";
import type { ChatMessage, Listener } from "../shared/room";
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
const composerInput = ref<HTMLTextAreaElement>();
const mentionListRef = ref<HTMLElement>();
const caretPos = ref(0);
const mentionIndex = ref(0);
const dismissedMentionStart = ref(-1);
const missed = ref(0);
const missedMentions = ref(0);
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
  missedMentions.value = 0;
  props.room.atBottom = true;
}
function updatePosition() {
  props.room.atBottom = atEnd();
  if (props.room.atBottom) {
    missed.value = 0;
    missedMentions.value = 0;
  }
}
const myNames = computed(() => [props.room.me?.name || "", props.room.nickname].filter(Boolean));
const knownRoomNames = computed(() => {
  const set = new Set<string>(myNames.value);
  for (const u of props.room.users) if (u.name) set.add(u.name);
  for (const m of props.room.messages) {
    if (m.author.name) set.add(m.author.name);
    if (m.gift?.recipient?.name) set.add(m.gift.recipient.name);
  }
  return [...set];
});
function messageSegments(text: string) {
  return parseMentionSegments(text, knownRoomNames.value, myNames.value);
}
function isMentioningMe(message: ChatMessage) {
  if (message.author.id === props.room.me?.id || message.song || message.gift) return false;
  return Boolean(message.mentionedMe) || hasMentionForMe(message.text, knownRoomNames.value, myNames.value);
}
const mentionableUsers = computed(() =>
  [...props.room.others.filter((user) => Boolean(user.publicKey))].sort(
    (a, b) =>
      Number(b.id === following.value?.id) - Number(a.id === following.value?.id) ||
      Number(b.playing) - Number(a.playing),
  ),
);
const activeMention = computed(() => findActiveMention(props.room.draft, caretPos.value));
const mentionCandidates = computed(() =>
  activeMention.value ? filterMentionCandidates(mentionableUsers.value, activeMention.value.query) : [],
);
const showMentionPicker = computed(() => {
  const active = activeMention.value;
  if (!props.room.chatReady || !active || gifting.value) return false;
  if (active.start === dismissedMentionStart.value) return false;
  if (mentionCandidates.value.length > 0) return true;
  return !/\s/.test(active.query) && active.query.length <= 16;
});
function syncCaret() {
  caretPos.value = composerInput.value?.selectionStart ?? props.room.draft.length;
}
function closeMentionPicker() {
  if (activeMention.value) dismissedMentionStart.value = activeMention.value.start;
}
function scrollActiveMention() {
  void nextTick(() => {
    const el = mentionListRef.value?.querySelector<HTMLElement>(`[data-mention-idx="${mentionIndex.value}"]`);
    el?.scrollIntoView({ block: "nearest" });
  });
}
watch(
  () => props.room.draft,
  (next) => {
    if (!next) {
      caretPos.value = 0;
      dismissedMentionStart.value = -1;
      mentionIndex.value = 0;
    }
  },
);
watch(activeMention, (next, prev) => {
  if (!next) {
    dismissedMentionStart.value = -1;
    mentionIndex.value = 0;
    return;
  }
  if (next.start !== dismissedMentionStart.value && dismissedMentionStart.value !== -1) {
    dismissedMentionStart.value = -1;
  }
  if (next.query !== prev?.query || next.start !== prev?.start) {
    mentionIndex.value = 0;
  }
});
watch(mentionCandidates, (list) => {
  if (mentionIndex.value >= list.length) mentionIndex.value = 0;
});
async function chooseMention(user: Listener) {
  const active = activeMention.value;
  if (!active) return;
  const { text, caret } = applyMention(props.room.draft, active.start, active.end, user.name);
  dismissedMentionStart.value = active.start;
  props.room.draft = text;
  caretPos.value = caret;
  await nextTick();
  const el = composerInput.value;
  if (el) {
    el.focus();
    el.setSelectionRange(caret, caret);
  }
}
async function toggleMentionButton() {
  if (!props.room.chatReady) return;
  gifting.value = false;
  settings.value = false;
  if (showMentionPicker.value) {
    closeMentionPicker();
    return;
  }
  const el = composerInput.value;
  const pos = el?.selectionStart ?? props.room.draft.length;
  const existing = findActiveMention(props.room.draft, pos);
  if (existing && !/\s/.test(existing.query)) {
    dismissedMentionStart.value = -1;
    caretPos.value = pos;
    await nextTick();
    el?.focus();
    return;
  }
  const before = props.room.draft.slice(0, pos);
  const after = props.room.draft.slice(pos);
  const pad = pos > 0 && /[A-Za-z0-9_]/.test(before[pos - 1]) ? " " : "";
  if (props.room.draft.length + pad.length + 1 > 500) return;
  const nextCaret = before.length + pad.length + 1;
  dismissedMentionStart.value = -1;
  props.room.draft = `${before}${pad}@${after}`;
  caretPos.value = nextCaret;
  await nextTick();
  if (el) {
    el.focus();
    el.setSelectionRange(nextCaret, nextCaret);
  }
}
async function quickMentionByName(targetName: string) {
  if (!props.room.chatReady || !targetName) return;
  const el = composerInput.value;
  const pos = el?.selectionStart ?? props.room.draft.length;
  const { text, caret } = insertQuickMention(props.room.draft, pos, targetName);
  props.room.draft = text;
  caretPos.value = caret;
  const afterActive = findActiveMention(text, caret);
  if (afterActive) dismissedMentionStart.value = afterActive.start;
  gifting.value = false;
  await nextTick();
  if (el) {
    el.focus();
    el.setSelectionRange(caret, caret);
  }
}
function quickMentionAuthor(authorId: string, fallbackName: string) {
  if (authorId === props.room.me?.id) return;
  const live = props.room.others.find((u) => u.id === authorId);
  void quickMentionByName(live?.name || fallbackName);
}
watch(() => props.room.jump, scrollDown);
onMounted(scrollDown);
watch(
  () => props.room.messages,
  async (messages) => {
    const message = messages.at(-1);
    if (message && message.author.id !== props.room.me?.id) newest.value = message.id;
    if (!atEnd() && message && message.author.id !== props.room.me?.id) {
      missed.value++;
      if (isMentioningMe(message)) missedMentions.value++;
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
  if (event.isComposing || event.keyCode === 229) return;
  if (showMentionPicker.value) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMentionPicker();
      return;
    }
    const list = mentionCandidates.value;
    if (list.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        mentionIndex.value = (mentionIndex.value + 1) % list.length;
        scrollActiveMention();
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        mentionIndex.value = (mentionIndex.value - 1 + list.length) % list.length;
        scrollActiveMention();
        return;
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        event.preventDefault();
        void chooseMention(list[mentionIndex.value] ?? list[0]);
        return;
      }
    }
  }
  if (event.key !== "Enter" || event.shiftKey) return;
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
            'mentions-me': isMentioningMe(message),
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
              <strong v-if="message.author.id === room.me?.id" class="mine">{{
                message.author.name
              }}</strong>
              <button
                v-else
                type="button"
                class="author-mention-btn"
                :title="'点击 @' + (room.others.find((u) => u.id === message.author.id)?.name || message.author.name)"
                @click="quickMentionAuthor(message.author.id, message.author.name)"
              >
                {{ message.author.name }}
              </button>
              <ListeningLevel :level="message.author.level" />
              <span v-if="isMentioningMe(message)" class="mention-me-badge">@你</span>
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
            <p v-else class="msg-bubble"><template
              v-for="(seg, sIdx) in messageSegments(message.text)"
              :key="sIdx"
            ><span
              v-if="seg.mention"
              class="mention-chip"
              :class="{ 'is-me': seg.isMe, 'is-clickable': !seg.isMe && room.chatReady }"
              :title="!seg.isMe && room.chatReady ? '点击 @' + seg.mention : undefined"
              @click="!seg.isMe && seg.mention ? quickMentionByName(seg.mention) : undefined"
            >{{ seg.text }}</span><template v-else>{{ seg.text }}</template></template></p>
          </div>
        </article>
      </div>
      <UiButton
        v-if="missed"
        pill
        size="sm"
        class="missed"
        :class="{ 'has-mention': missedMentions > 0 }"
        @click="scrollDown"
      >
        <ArrowDown :size="15" />{{
          missedMentions > 0 ? `有人 @ 你 · ${missed} 条新消息` : `${missed} 条新消息`
        }}
      </UiButton>
      <section
        v-if="showMentionPicker"
        class="mention-picker"
        role="listbox"
        aria-label="选择要提及的在线用户"
      >
        <header class="mention-picker__head">
          <span>提及在线成员 · {{ mentionableUsers.length }}</span>
          <small class="mention-picker__hint">↑↓ 选择 · Enter 确认</small>
          <UiButton
            variant="icon"
            size="xs"
            aria-label="关闭提及列表"
            @pointerdown.prevent
            @click="closeMentionPicker"
          >
            <X :size="14" />
          </UiButton>
        </header>
        <div v-if="mentionCandidates.length" ref="mentionListRef" class="mention-picker__list">
          <button
            v-for="(user, idx) in mentionCandidates"
            :key="user.id"
            type="button"
            role="option"
            class="mention-option"
            :class="{ 'is-active': idx === mentionIndex }"
            :aria-selected="idx === mentionIndex"
            :data-mention-idx="idx"
            @pointerdown.prevent
            @mouseenter="mentionIndex = idx"
            @click="chooseMention(user)"
          >
            <RoomAvatar :avatar="user.avatar" :src="user.avatarUrl" size="sm" />
            <span class="mention-option__main">
              <strong class="truncate">{{ user.name }}</strong>
              <ListeningLevel :level="user.level" />
            </span>
            <span v-if="user.id === following?.id" class="mention-option__status is-following">
              跟听中
            </span>
            <span v-else-if="user.playing" class="mention-option__status is-playing">
              <AudioLines :size="12" />听歌中
            </span>
          </button>
        </div>
        <p v-else class="mention-picker__empty">
          {{ mentionableUsers.length ? `未找到匹配「@${activeMention?.query}」的在线成员` : "暂无其他在线成员" }}
        </p>
      </section>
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
      <UiButton
        variant="icon"
        size="md"
        class="mention-toggle"
        aria-label="提及在线成员"
        title="@ 在线成员"
        :active="showMentionPicker"
        :aria-expanded="showMentionPicker"
        :disabled="!room.chatReady"
        @pointerdown.prevent
        @click="toggleMentionButton"
      >
        <AtSign :size="17" />
      </UiButton>
      <textarea
        ref="composerInput"
        v-model="room.draft"
        @focus="
          gifting = false;
          syncCaret();
        "
        @input="syncCaret"
        @click="syncCaret"
        @keyup="syncCaret"
        @select="syncCaret"
        maxlength="500"
        rows="1"
        autocomplete="off"
        aria-label="聊天消息"
        :placeholder="room.chatReady ? '说点什么… 输入 @ 提及成员' : room.status"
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
article.mentions-me .msg-bubble {
  background: linear-gradient(135deg, rgba(242, 87, 73, 0.15) 0%, rgba(245, 158, 11, 0.08) 100%);
  border-color: rgba(251, 146, 60, 0.44);
  box-shadow: 0 4px 16px rgba(242, 87, 73, 0.12);
}
.author-mention-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: #d6d9e0;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
}
.author-mention-btn:hover {
  background: transparent;
  color: var(--highlight);
}
.mention-me-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  color: #fff5e6;
  background: linear-gradient(135deg, #f25749 0%, #f59e0b 100%);
}
.mention-chip {
  display: inline;
  padding: 1px 5px;
  margin: 0 1px;
  border-radius: 5px;
  font-weight: 600;
  color: #ffa292;
  background: rgba(242, 87, 73, 0.16);
}
.mention-chip.is-clickable {
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}
.mention-chip.is-clickable:hover {
  background: rgba(242, 87, 73, 0.26);
  color: #ffc5ba;
}
article.is-mine .mention-chip {
  color: #ffe8c7;
  background: rgba(255, 255, 255, 0.15);
}
article.is-mine .mention-chip.is-clickable:hover {
  background: rgba(255, 255, 255, 0.24);
  color: #fff;
}
.mention-chip.is-me {
  color: #fff3de;
  background: linear-gradient(135deg, rgba(242, 87, 73, 0.42), rgba(245, 158, 11, 0.34));
  box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.38);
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
  background: transparent;
  padding: 0;
  border: 0;
}
.avatar-join:hover:not(:disabled) {
  background: transparent;
  transform: scale(1.05);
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
.missed.has-mention {
  color: #fff7ed;
  background: linear-gradient(135deg, #f25749 0%, #ea580c 100%);
  border-color: rgba(253, 186, 116, 0.45);
}
.mention-picker {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 2px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  max-height: min(256px, calc(100% - 8px));
  background: rgba(20, 23, 31, 0.96);
  backdrop-filter: blur(24px) saturate(155%);
  border: 1px solid rgba(255, 255, 255, 0.115);
  border-radius: 14px;
  box-shadow:
    0 16px 42px rgba(0, 0, 0, 0.58),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  overflow: hidden;
  animation: mention-pop 150ms var(--ease-out);
}
@keyframes mention-pop {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
}
.mention-picker__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px 7px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.065);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--metal);
}
.mention-picker__head > span {
  margin-right: auto;
}
.mention-picker__hint {
  font-size: 10.5px;
  font-weight: 450;
  color: var(--muted);
}
.mention-picker__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.mention-option {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 9px;
  width: 100%;
  padding: 7px 9px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  min-width: 0;
  transition:
    background-color 120ms var(--ease-out),
    border-color 120ms var(--ease-out);
}
.mention-option:hover,
.mention-option.is-active {
  background: rgba(242, 87, 73, 0.14);
  border-color: rgba(242, 87, 73, 0.3);
}
.mention-option__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}
.mention-option__main strong {
  font-size: 13px;
  font-weight: 580;
  color: #f4f3ef;
}
.mention-option__status {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 580;
}
.mention-option__status.is-playing {
  color: #a7f3d0;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(52, 211, 153, 0.25);
}
.mention-option__status.is-following {
  color: #ffd5c8;
  background: rgba(242, 87, 73, 0.18);
  border: 1px solid rgba(242, 87, 73, 0.32);
}
.mention-picker__empty {
  padding: 14px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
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
.composer textarea,
.composer textarea:hover,
.composer textarea:focus-visible {
  flex: 1;
  background: transparent !important;
  border: 0 !important;
  border-radius: 0 !important;
  outline: none !important;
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
.mention-toggle { color: #d6dae2; }
@media (max-width: 760px) {
  .mention-picker__hint {
    display: none;
  }
  .mention-picker {
    max-height: min(196px, calc(100% - 6px));
  }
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
