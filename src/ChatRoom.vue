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
  X,
} from "lucide-vue-next";
import { current, following, formatTime, playing, wholeDuration, wholeSecond } from "./player";
import { displayTitle } from "./presentation";
import {
  applyMention,
  filterMentionCandidates,
  findActiveMention,
  insertQuickMention,
  parseMentionSegments,
} from "../shared/mentions";
import {
  listeningChapter,
  listeningHonorRibbon,
  listeningLevel,
  listeningTierTint,
} from "../shared/listening";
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
const unattended = computed(() => props.room.others.find((user) => user.id === host.value?.id)?.unattended);
const playingTitle = computed(() => {
  if (following.value) return current.value ? displayTitle(current.value.title) : "等待房主播放";
  const raw = props.room.others.find((u) => u.id === host.value?.id)?.title;
  return raw ? displayTitle(raw) : raw;
});
const followTimeLabel = computed(() =>
  following.value ? ` · ${formatTime(wholeSecond.value)} / ${formatTime(wholeDuration.value)}` : "",
);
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
const mentionNamesKey = computed(
  () => `${myNames.value.join("\0")}\n${knownRoomNames.value.join("\0")}`,
);
const joinableHostIds = computed(() => {
  if (following.value) return new Set<string>();
  const myId = props.room.me?.id;
  const set = new Set<string>();
  for (const user of props.room.others) {
    if (user.id !== myId && user.title !== null) set.add(user.id);
  }
  return set;
});
let cachedMentionKey = "";
let segmentCache = new Map<string, ReturnType<typeof parseMentionSegments>>();
function messageSegments(text: string) {
  const key = mentionNamesKey.value;
  if (key !== cachedMentionKey) {
    cachedMentionKey = key;
    segmentCache = new Map();
  }
  let parsed = segmentCache.get(text);
  if (!parsed) {
    parsed = parseMentionSegments(text, knownRoomNames.value, myNames.value);
    if (segmentCache.size >= 300) segmentCache.clear();
    segmentCache.set(text, parsed);
  }
  return parsed;
}
function isMentioningMe(message: ChatMessage) {
  if (message.author.id === props.room.me?.id || message.song || message.gift) return false;
  if (message.mentionedMe) return true;
  return messageSegments(message.text).some((seg) => seg.isMe);
}
function messageAuthorLevel(message: ChatMessage): number {
  if (message.author.id === props.room.me?.id && props.room.listenedMs > 0) {
    return listeningLevel(props.room.listenedMs);
  }
  const online = props.room.users.find((u) => u.id === message.author.id);
  const raw = online?.level ?? message.author.level ?? 1;
  return Math.max(1, Math.floor(raw || 1));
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
  return joinableHostIds.value.has(id);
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
const canSend = computed(() => props.room.chatReady && Boolean(props.room.draft.trim()));
</script>

<template>
  <section class="chat-room">
    <header class="chat-heading">
      <div class="chat-heading__title">
        <h2>公共聊天室</h2>
        <span
          v-if="room.chatReady"
          class="encrypted-pill"
          title="聊天正文端到端加密，仅发送时在线的成员可读"
          aria-label="聊天正文已加密"
        >
          <LockKeyhole :size="11" />
          <span>加密</span>
        </span>
      </div>
      <div class="chat-heading__actions">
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
          <BellRing v-if="room.desktop" :size="16" class="enabled-bell" /><Bell v-else :size="16" />
        </UiButton>
        <button
          type="button"
          class="roster-pill"
          aria-label="在线用户与演播厅"
          @click="$emit('roster')"
        >
          <span class="online-dot" :class="{ 'is-live': Boolean(room.me) }" aria-hidden="true"></span>
          <span>{{ room.me ? `${room.users.length} 人在线` : room.status }}</span>
        </button>
      </div>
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
        <input
          v-model.number="room.soundVolume"
          aria-label="提示音音量"
          type="range"
          min="1"
          max="100"
          :style="{ '--progress': room.soundVolume + '%' }"
        />
        <span>{{ room.soundVolume }}%</span>
        <UiButton variant="ghost" size="xs" @click="room.previewSound()">试听</UiButton>
      </div>
      <p v-if="room.busy" role="status">正在更新通知设置…</p>
    </section>

    <div v-if="host" class="listen" :class="{ 'is-following': Boolean(following) }">
      <TrackCover
        v-if="following && current?.source === 'room'"
        :track="current"
        class="listen-cover"
      />
      <RoomAvatar v-else :avatar="host.avatar" :src="host.avatarUrl" :user="host" />
      <div class="listen__info">
        <div class="listen__head">
          <strong class="truncate">{{ host.name }}</strong>
          <span class="listen__tag" :class="{ 'is-active': Boolean(following) }">
            <AudioLines :size="11" />
            {{ unattended ? "无人值守" : following ? "跟听中" : "演播中" }}
          </span>
        </div>
        <small class="truncate">{{ playingTitle }}{{ followTimeLabel }}</small>
      </div>
      <div class="listen__actions">
        <UiButton v-if="following && !unattended" variant="primary" size="xs" @click="$emit('pick')">
          <Music2 :size="13" />点歌
        </UiButton>
        <UiButton v-if="following" variant="subtle" size="xs" @click="room.leave()">退出</UiButton>
        <UiButton v-else variant="subtle" size="xs" @click="room.join(host.id)">加入跟听</UiButton>
      </div>
    </div>
    <div v-else-if="room.me" class="listen is-self">
      <RoomAvatar :avatar="room.me.avatar" :src="room.me.avatarUrl" :user="room.me" />
      <div class="listen__info">
        <div class="listen__head">
          <strong class="truncate">{{ room.me.name }}</strong>
          <span class="listen__tag" :class="{ 'is-active': Boolean(playing || room.self?.playing) }">
            <AudioLines v-if="playing || room.self?.playing" :size="11" />
            {{ playing || room.self?.playing ? "共享中" : "我的演播厅" }}
          </span>
        </div>
        <small class="truncate">
          {{
            room.self?.title
              ? displayTitle(room.self.title)
              : current?.title
                ? displayTitle(current.title)
                : "播放歌曲后自动共享，邀请朋友同步收听"
          }}
        </small>
      </div>
      <div class="listen__actions">
        <UiButton variant="subtle" size="xs" @click="$emit('studio')">演播厅</UiButton>
      </div>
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
          <span class="empty-chat__icon" aria-hidden="true">
            <MessagesSquare :size="26" :stroke-width="1.5" />
          </span>
          <strong>{{ room.me ? "还没有消息" : room.status }}</strong>
          <p v-if="room.me">发条消息、送份小礼物，或加入演播厅向房主点歌</p>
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
          v-memo="[
            message,
            message.text,
            message.song?.votes,
            message.id === newest,
            message.author.id === room.me?.id,
            messageAuthorLevel(message),
            canJoin(message.author.id),
            message.song ? canJoin(message.song.hostId) : false,
            message.song ? room.hiddenHosts.has(message.song.hostId) : false,
            room.chatReady,
            mentionNamesKey,
          ]"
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
            title="点击切换到该成员的演播厅"
            @click="selectedId = message.author.id"
          >
            <RoomAvatar
              :avatar="message.author.avatar"
              :src="message.author.avatarUrl"
              :user="message.author"
              :show-eq="false"
              size="chat"
            />
            <span class="avatar-join__badge" aria-hidden="true"><Headphones :size="11" /></span>
          </button>
          <RoomAvatar
            v-else
            :avatar="message.author.avatar"
            :src="message.author.avatarUrl"
            :user="message.author"
            size="chat"
            class="msg-avatar"
          />

          <div
            class="msg-col"
            :class="{ request: message.song, gift: message.gift }"
            :style="{ '--p-tint': listeningTierTint(messageAuthorLevel(message)) }"
          >
            <header class="msg-head">
              <template v-if="message.author.id === room.me?.id">
                <time>{{ clock.format(message.at) }}</time>
                <ListeningLevel :level="messageAuthorLevel(message)" :show-title="false" />
                <strong class="mine truncate">{{ message.author.name }}</strong>
              </template>
              <template v-else>
                <button
                  type="button"
                  class="author-mention-btn truncate"
                  :class="{ 'is-privileged': messageAuthorLevel(message) >= 31 }"
                  :title="'点击 @' + (room.others.find((u) => u.id === message.author.id)?.name || message.author.name)"
                  @click="quickMentionAuthor(message.author.id, message.author.name)"
                >
                  {{ message.author.name }}
                </button>
                <ListeningLevel :level="messageAuthorLevel(message)" />
                <span v-if="isMentioningMe(message)" class="mention-me-badge">@你</span>
                <time>{{ clock.format(message.at) }}</time>
              </template>
            </header>

            <SongRequestCard
              v-if="message.song"
              :id="message.id"
              :song="message.song"
              :recipient="message.song.hostId === room.me?.id"
              :connected="room.chatReady"
              :concealed="room.hiddenHosts.has(message.song.hostId) || !message.song.title"
              :joinable="canJoin(message.song.hostId)"
              @join="room.join(message.song.hostId)"
              @vote="room.vote(message.id, $event)"
              @play="room.playSong(message)"
            />
            <div v-else-if="message.gift" class="gift-card">
              <span class="gift-card__icon" aria-hidden="true">
                <img :src="'/gifts/' + message.gift.kind + '.png'" alt="" width="34" height="34" />
              </span>
              <span class="gift-card__text">{{ message.text }}</span>
            </div>
            <div
              v-else
              class="msg-bubble"
              :class="[
                `msg-bubble--ch-${listeningChapter(messageAuthorLevel(message))}`,
                { 'msg-bubble--crowned': Boolean(listeningHonorRibbon(messageAuthorLevel(message))) },
              ]"
            >
              <div
                v-if="listeningHonorRibbon(messageAuthorLevel(message))"
                class="msg-bubble__ribbon"
                aria-hidden="true"
              >
                <span class="msg-bubble__honor">{{ listeningHonorRibbon(messageAuthorLevel(message)) }}</span>
                <span class="msg-bubble__eq"><i></i><i></i><i></i></span>
              </div>
              <p class="msg-bubble__body"><template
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
            <RoomAvatar :avatar="user.avatar" :src="user.avatarUrl" :user="user" size="md" />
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
      <textarea
        ref="composerInput"
        v-model="room.draft"
        maxlength="500"
        rows="1"
        autocomplete="off"
        aria-label="聊天消息"
        :placeholder="room.chatReady ? '聊点音乐… 输入 @ 可提及成员' : room.status"
        :disabled="!room.chatReady"
        @focus="
          gifting = false;
          syncCaret();
        "
        @input="syncCaret"
        @click="syncCaret"
        @keyup="syncCaret"
        @select="syncCaret"
        @keydown="onKey"
      />
      <div class="composer__toolbar">
        <div class="composer__tools">
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-active': showMentionPicker }"
            aria-label="提及在线成员"
            title="@ 在线成员"
            :aria-expanded="showMentionPicker"
            :disabled="!room.chatReady"
            @pointerdown.prevent
            @click="toggleMentionButton"
          >
            <AtSign :size="15" />
          </button>
          <button
            type="button"
            class="tool-btn tool-btn--gift"
            :class="{ 'is-active': gifting }"
            aria-label="送礼物"
            title="赠送互动礼物"
            :aria-expanded="gifting"
            @click="
              gifting = !gifting;
              settings = false;
            "
          >
            <Gift :size="15" />
            <span>礼物</span>
          </button>
          <button
            v-if="host && !following"
            type="button"
            class="tool-btn"
            aria-label="我的演播厅"
            title="打开我的演播厅"
            @click="$emit('studio')"
          >
            <Radio :size="15" />
            <span>演播厅</span>
          </button>
          <button
            v-else-if="following && !unattended"
            type="button"
            class="tool-btn"
            aria-label="搜索歌曲点歌"
            title="给当前房主点歌"
            @click="$emit('pick')"
          >
            <Music2 :size="15" />
            <span>点歌</span>
          </button>
        </div>

        <div class="composer__submit">
          <small v-if="room.draft.length >= 420" class="char-counter">
            {{ room.draft.length }}/500
          </small>
          <!-- Keep the composer in place while the mobile keyboard is open. -->
          <button
            type="submit"
            class="send-pill"
            :class="{ 'is-ready': canSend }"
            :disabled="!canSend"
            aria-label="发送消息"
            @pointerdown.prevent
          >
            <Send :size="14" />
            <span>发送</span>
          </button>
        </div>
      </div>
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

.chat-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--line);
  flex: none;
}

.chat-heading__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

h2 {
  font-size: 14.5px;
  font-weight: 640;
  letter-spacing: -0.015em;
  color: var(--fg);
  white-space: nowrap;
}

.encrypted-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 550;
  color: var(--muted);
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
  white-space: nowrap;
}

.chat-heading__actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.alert-options[aria-expanded="true"],
.enabled-bell {
  color: var(--accent);
}

.roster-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 560;
  font-variant-numeric: tabular-nums;
  color: var(--fg);
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
}

.roster-pill:hover {
  background: var(--glass-control-hover);
  border-color: var(--glass-border-strong);
}

.online-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #64748b;
  flex-shrink: 0;
}

.online-dot.is-live {
  background: #34d399;
}

.alerts-panel {
  margin: 8px 12px 4px;
  padding: 12px 13px;
  background: var(--glass-floating, rgba(28, 30, 37, 0.74));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.16));
  border-radius: 14px;
  font-size: 12.5px;
  max-height: 45%;
  overflow-y: auto;
  flex: none;
  box-shadow:
    var(--glass-shadow-sm),
    var(--glass-specular);
}

.alerts-panel p {
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.6;
  margin-top: 5px;
}

.alert-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.push-line {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.sound-line {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 6px;
  color: var(--metal);
}

.sound-line input {
  flex: 1;
  min-width: 45px;
}

.sound-line span {
  font-size: 12px;
  text-align: right;
  width: 36px;
  font-variant-numeric: tabular-nums;
}

.tests {
  margin-top: 6px;
  flex-wrap: wrap;
}

/* Broadcast / Listen Together Strip */
.listen {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 9px 12px 4px;
  padding: 9px 11px;
  border-radius: 13px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  flex: none;
}

.listen.is-following {
  background: var(--glass-active);
  border-color: var(--accent-border);
  box-shadow: var(--glass-active-shadow);
}

.listen .listen-cover {
  width: 38px;
  height: 38px;
  border-radius: 9px;
}

.listen__info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.listen__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.listen__head strong {
  font-size: 13px;
  font-weight: 620;
  color: var(--fg);
}

.listen__tag {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
  background: var(--glass-control);
}

.listen__tag.is-active {
  color: var(--accent-fg);
  background: var(--accent);
}

.listen__info small {
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.listen__actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

/* Message Stream */
.chat-log {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 12px 18px;
}

.empty-chat {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0 18px;
  color: var(--muted);
  text-align: center;
  font-size: 12.5px;
  gap: 8px;
}

.empty-chat__icon {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  color: var(--metal);
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  margin-bottom: 4px;
}

.empty-chat strong {
  font-size: 15px;
  font-weight: 620;
  color: var(--fg);
}

.enable-system {
  margin-top: 6px;
  gap: 6px;
}

article {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding-top: 15px;
}

article.is-mine {
  flex-direction: row-reverse;
}

.msg-avatar,
.avatar-join {
  margin-top: 1px;
}

.avatar-join {
  position: relative;
  border-radius: 50%;
  background: transparent;
  padding: 0;
  border: 0;
  flex-shrink: 0;
}

.avatar-join:hover:not(:disabled) {
  background: transparent;
  transform: scale(1.05);
}

.avatar-join__badge {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--accent-fg);
  background: var(--accent);
  border: 1.5px solid var(--bg);
}

.msg-col {
  --p-tint: #93c5fd;
  --p-ink: color-mix(in srgb, var(--p-tint) 76%, #ffffff);
  --p-ribbon-base: rgba(255, 255, 255, 0.06);
  min-width: 0;
  max-width: calc(100% - 54px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

:global(html[data-theme="frost"]) .msg-col,
:global(html[data-theme="sky"]) .msg-col {
  --p-ink: color-mix(in srgb, var(--p-tint) 42%, #0f172a);
  --p-ribbon-base: rgba(255, 255, 255, 0.88);
}

article.is-mine .msg-col {
  align-items: flex-end;
}

.msg-col.request {
  width: min(100%, 306px);
  max-width: calc(100% - 54px);
  align-items: stretch;
}

article.is-mine .msg-col.request .msg-head {
  justify-content: flex-end;
}

.msg-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  max-width: 100%;
  font-size: 11px;
  color: var(--muted);
  padding: 0 2px;
}

article.is-mine .msg-head {
  justify-content: flex-end;
}

.mine {
  max-width: 120px;
  font-weight: 600;
  color: var(--highlight);
}

.author-mention-btn {
  max-width: 132px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--metal);
  font-size: 11.5px;
  font-weight: 610;
  line-height: 1.3;
}

.author-mention-btn.is-privileged {
  color: var(--p-ink);
  font-weight: 700;
}

.author-mention-btn:hover {
  background: transparent;
  color: var(--accent);
}

time {
  color: var(--muted);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.msg-bubble {
  margin-top: 5px;
  border-radius: 6px 16px 16px 16px;
  background: var(--peer-bubble-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  color: var(--fg);
  overflow: hidden;
  max-width: 100%;
}

.msg-bubble__body {
  margin: 0;
  padding: 9px 13px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 13.5px;
  line-height: 1.56;
}

/* 方案 2C：双层冠冕铭牌气泡（Lv.16+ 解锁一体化超薄磨砂荣誉顶栏） */
.msg-bubble--crowned {
  border-color: color-mix(in srgb, var(--p-tint) 52%, var(--glass-border-strong));
}

.msg-bubble--crowned.msg-bubble--ch-4,
.msg-bubble--crowned.msg-bubble--ch-5 {
  border-color: color-mix(in srgb, var(--p-tint) 56%, #f59e0b);
}

.msg-bubble__ribbon {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 11px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.25;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--p-tint) 26%, var(--p-ribbon-base)) 0%,
    color-mix(in srgb, var(--p-tint) 8%, transparent) 100%
  );
  border-bottom: 1px solid color-mix(in srgb, var(--p-tint) 30%, transparent);
  color: var(--p-ink);
  user-select: none;
}

.msg-bubble__honor {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.msg-bubble__eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 1.5px;
  height: 9px;
  flex-shrink: 0;
}

.msg-bubble__eq i {
  display: block;
  width: 2px;
  border-radius: 1px;
  background: currentColor;
  opacity: 0.82;
}

.msg-bubble__eq i:nth-child(1) {
  height: 5px;
}

.msg-bubble__eq i:nth-child(2) {
  height: 9px;
}

.msg-bubble__eq i:nth-child(3) {
  height: 6px;
}

.msg-bubble--crowned .msg-bubble__body {
  padding: 8px 13px 9px;
}

article.is-mine .msg-bubble {
  border-radius: 16px 6px 16px 16px;
  background: var(--accent);
  border-color: rgba(255, 255, 255, 0.22);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.26),
    0 4px 12px rgba(0, 0, 0, 0.12);
  color: var(--accent-fg);
}

article.is-mine .msg-bubble--crowned {
  border-color: rgba(254, 240, 138, 0.48);
}

article.is-mine .msg-bubble__ribbon {
  background: rgba(0, 0, 0, 0.18);
  border-bottom-color: rgba(255, 255, 255, 0.18);
  color: #fef3c7;
}

article.mentions-me .msg-bubble {
  background: var(--accent-soft);
  border-color: var(--accent-border);
}

article.newest .msg-bubble,
article.newest .gift-card {
  animation: incoming-bubble 1.2s var(--ease-out);
}

@keyframes incoming-bubble {
  0% {
    box-shadow: 0 0 0 2px var(--accent-border);
  }
  100% {
    box-shadow: none;
  }
}

/* Celebratory Gift Card */
.gift-card {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-top: 5px;
  padding: 7px 12px 7px 8px;
  border-radius: 14px;
  background: var(--status-warn-bg);
  border: 1px solid var(--status-warn-border);
  box-shadow: var(--glass-specular);
  color: var(--status-warn-fg);
}

.gift-card__icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
}

.gift-card__icon img {
  display: block;
  object-fit: contain;
}

.gift-card__text {
  font-size: 12.5px;
  font-weight: 580;
  line-height: 1.4;
}

.mention-me-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 650;
  color: var(--accent-fg);
  background: var(--accent);
}

.mention-chip {
  display: inline;
  padding: 1px 5px;
  margin: 0 1px;
  border-radius: 5px;
  font-weight: 600;
  color: var(--highlight);
  background: var(--accent-soft);
}

.mention-chip.is-clickable {
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.mention-chip.is-clickable:hover {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
  color: var(--highlight);
}

article.is-mine .mention-chip {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.22);
}

article.is-mine .mention-chip.is-clickable:hover {
  background: rgba(255, 255, 255, 0.32);
  color: #ffffff;
}

.mention-chip.is-me {
  color: var(--highlight);
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  box-shadow: inset 0 0 0 1px var(--accent-border);
}

.missed {
  position: absolute;
  bottom: 10px;
  align-self: center;
  color: var(--fg);
  background: var(--glass-floating);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  box-shadow: var(--glass-shadow-sm);
}

.missed.has-mention {
  color: var(--accent-fg);
  background: var(--accent);
  border-color: rgba(255, 255, 255, 0.24);
}

.mention-picker {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 4px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  max-height: min(264px, calc(100% - 8px));
  background: var(--glass-floating, rgba(28, 30, 37, 0.76));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  border-radius: 16px;
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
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
  border-bottom: 1px solid var(--line);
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
  background: var(--glass-control);
  border-color: var(--glass-border);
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
  color: var(--fg);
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
  color: var(--status-ok-fg);
  background: var(--status-ok-bg);
  border: 1px solid var(--status-ok-border);
}

.mention-option__status.is-following {
  color: var(--highlight);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.mention-picker__empty {
  padding: 14px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
}

/* Breathable 2-Row Composer Dock */
.composer {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 12px 12px;
  padding: 8px 10px 7px;
  background: var(--glass-input);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  border-radius: 15px;
  flex: none;
  transition:
    border-color 150ms var(--ease-out),
    box-shadow 150ms var(--ease-out),
    background-color 150ms var(--ease-out);
}

.composer:focus-within {
  border-color: var(--accent-border);
  background: var(--glass-input-focus);
  box-shadow:
    0 0 0 3px var(--accent-ring),
    var(--glass-specular);
}

.composer textarea,
.composer textarea:hover,
.composer textarea:focus-visible {
  width: 100%;
  background: transparent !important;
  border: 0 !important;
  border-radius: 0 !important;
  outline: none !important;
  box-shadow: none !important;
  resize: none;
  min-width: 0;
  min-height: 24px;
  max-height: 96px;
  field-sizing: content;
  padding: 2px 2px 4px;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--fg);
}

.composer__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.composer__tools {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  min-width: 28px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--glass-control);
  color: var(--metal);
  font-size: 11.5px;
  font-weight: 550;
  white-space: nowrap;
}

.tool-btn:hover:not(:disabled) {
  background: var(--glass-control-hover);
  color: var(--fg-strong);
}

.tool-btn.is-active {
  color: var(--highlight);
  background: var(--accent-soft);
  border-color: var(--accent-border);
}

.tool-btn--gift svg {
  color: var(--gold);
}

.composer__submit {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.char-counter {
  font-size: 10.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.send-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 29px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--glass-border);
  background: var(--glass-control);
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

.send-pill.is-ready {
  background: var(--accent);
  border-color: rgba(255, 255, 255, 0.24);
  color: var(--accent-fg);
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.16),
    inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.send-pill.is-ready:hover:not(:disabled) {
  background: var(--accent-hover);
}

.send-pill:active:not(:disabled) {
  transform: scale(0.96);
}

@media (max-width: 760px) {
  .mention-picker__hint {
    display: none;
  }
  .mention-picker {
    max-height: min(196px, calc(100% - 6px));
  }
  .composer {
    margin: 6px 10px 10px;
    padding: 8px 10px;
  }
  .composer textarea {
    font-size: 16px;
  }
  .tool-btn {
    height: 32px;
    min-width: 32px;
  }
  .send-pill {
    height: 32px;
    padding: 0 14px;
  }
  .listen {
    gap: 8px;
    margin-inline: 10px;
    padding: 9px 10px;
  }
  .msg-col.request {
    width: min(100%, 312px);
  }
}
</style>
