import { ref, watch } from "vue";

export const giftAnimationEnabled = ref(true);

const giftAnimStorageKey = "music-web:gift-animation";

try {
  if (typeof localStorage !== "undefined") {
    giftAnimationEnabled.value = localStorage.getItem(giftAnimStorageKey) !== "0";
  }
} catch {
  /* Storage unavailable. */
}

watch(giftAnimationEnabled, (enabled) => {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(giftAnimStorageKey, enabled ? "1" : "0");
    }
  } catch {
    /* Session only. */
  }
});
