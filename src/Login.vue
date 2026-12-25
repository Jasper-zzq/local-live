<script setup lang="ts">
import { defineAsyncComponent, nextTick, onMounted, ref } from "vue";
import { ArrowRight, Disc3, LoaderCircle } from "lucide-vue-next";
import { api } from "./api";
import CustomWallpaperStage from "./CustomWallpaperStage.vue";
import { UiButton } from "./ui";

// Loading the player also opens native lyrics and presence connections.
const Player = defineAsyncComponent(() => import("./App.vue"));
const checking = ref(true);
const signedIn = ref(false);
const submitting = ref(false);
const name = ref("");
const passcode = ref("");
const pin = ref("");
const error = ref("");
const nicknameField = ref<HTMLInputElement>();
const passcodeField = ref<HTMLInputElement>();
const pinField = ref<HTMLInputElement>();

onMounted(async () => {
  try {
    signedIn.value = Boolean((await api("session")).user);
  } catch {
    error.value = "暂时无法连接音乐服务，请稍后重试";
  } finally {
    checking.value = false;
    await nextTick();
    nicknameField.value?.focus();
  }
});

async function enter() {
  if (submitting.value) return;
  if (!name.value.trim()) {
    error.value = "请输入昵称";
    nicknameField.value?.focus();
    return;
  }
  if (!/^\d{4}$/.test(passcode.value)) {
    error.value = "请输入 4 位数字房间口令";
    passcodeField.value?.focus();
    return;
  }
  if (!/^\d{4}$/.test(pin.value)) {
    error.value = "请输入 4 位数字个人 PIN";
    pinField.value?.focus();
    return;
  }
  submitting.value = true;
  error.value = "";
  try {
    const result = await api("session", {
      name: name.value.trim(),
      passcode: passcode.value,
      pin: pin.value,
    });
    signedIn.value = Boolean(result.user);
    passcode.value = "";
    pin.value = "";
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "登录失败，请重试";
    error.value = message;
    if (message.includes("个人 PIN")) {
      pin.value = "";
      pinField.value?.focus();
    } else if (message.includes("昵称")) {
      nicknameField.value?.focus();
    } else {
      passcode.value = "";
      passcodeField.value?.focus();
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <CustomWallpaperStage />
  <Player v-if="signedIn" />
  <main v-else class="entrance">
    <div class="entrance-glow" aria-hidden="true"></div>
    <div v-if="checking" role="status" aria-label="正在检查登录状态"><LoaderCircle class="spin" /></div>
    <form v-else @submit.prevent="enter">
      <div class="wordmark">
        <span class="wordmark-badge"><Disc3 :size="20" /></span>
        <span>Music <b>Web</b></span>
      </div>
      <h1>进入音乐室</h1>
      <label>昵称
        <input
          ref="nicknameField"
          v-model="name"
          autocomplete="username"
          placeholder="你在聊天室的名字"
          maxlength="20"
          required
          :readonly="submitting"
        />
      </label>
      <label>房间口令
        <input
          ref="passcodeField"
          v-model="passcode"
          type="password"
          inputmode="numeric"
          pattern="\d{4}"
          autocomplete="current-password"
          placeholder="输入 4 位房间口令"
          required
          maxlength="4"
          :readonly="submitting"
        />
      </label>
      <label>
        <span class="field-head">
          <span>个人 PIN</span>
          <small>旧账号初始 PIN 请向管理员确认</small>
        </span>
        <input
          ref="pinField"
          v-model="pin"
          type="password"
          inputmode="numeric"
          pattern="\d{4}"
          autocomplete="off"
          placeholder="设置或输入你的 4 位专属 PIN"
          required
          maxlength="4"
          :readonly="submitting"
        />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <UiButton
        type="submit"
        variant="primary"
        size="lg"
        block
        pill
        class="login-submit"
        :loading="submitting"
      >
        {{ submitting ? "正在登录" : "进入音乐室" }}
        <ArrowRight v-if="!submitting" :size="17" />
      </UiButton>
      <p class="muted">首次使用的昵称将自动绑定此 PIN；换浏览器或手机输入相同昵称与 PIN 即可同步等级与头像。</p>
    </form>
  </main>
</template>

<style scoped>
.entrance {
  position: relative;
  z-index: 1;
  isolation: isolate;
  display: grid;
  place-items: center;
  height: 100%;
  min-height: 100%;
  overflow: auto;
  padding: 28px 24px;
  background: transparent;
}
.entrance-glow {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(ellipse 70% 50% at 22% 16%, var(--bg-orb-a), transparent 65%),
    radial-gradient(ellipse 68% 55% at 80% 84%, var(--bg-orb-b), transparent 68%);
}
.entrance form {
  width: min(100%, 400px);
  padding: 32px 28px;
  background: var(--glass-floating, rgba(31, 35, 56, 0.72));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(44px) saturate(195%));
  backdrop-filter: var(--glass-blur-heavy, blur(44px) saturate(195%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.2));
  border-radius: 22px;
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(6, 8, 18, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.28));
}
.wordmark {
  display: flex;
  align-items: center;
  gap: 11px;
  font-size: 17px;
  font-weight: 680;
  letter-spacing: -0.02em;
}
.wordmark b {
  font-weight: 450;
  color: var(--muted);
}
.wordmark-badge {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--accent-fg);
  background: var(--accent);
  border: 1px solid rgba(255, 255, 255, 0.26);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    0 4px 12px rgba(0, 0, 0, 0.16);
}
h1 {
  margin: 20px 0 16px;
  font-size: 25px;
}
label {
  display: grid;
  gap: 8px;
  margin-top: 14px;
  color: var(--metal);
  font-size: 13px;
}
.field-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.field-head small {
  font-size: 11.5px;
  color: var(--muted);
  font-weight: 400;
}
input {
  width: 100%;
  height: 44px;
  font-size: 16px;
  border-radius: 11px;
}
.login-submit {
  margin: 22px 0 12px;
  height: 46px;
}
p[role="alert"] {
  color: var(--danger-fg);
  font-size: 13px;
  margin-top: 14px;
}
@media (max-width: 480px) {
  .entrance {
    padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
  }
  .entrance form {
    padding: 24px 20px;
    border-radius: 18px;
  }
  h1 {
    margin: 16px 0 12px;
    font-size: 22px;
  }
  label {
    margin-top: 12px;
  }
  .login-submit {
    margin: 18px 0 10px;
    height: 44px;
  }
}
</style>
