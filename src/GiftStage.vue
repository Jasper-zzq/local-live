<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { GiftMessage } from "../shared/room";
import { findGift, comboWindow } from "../shared/gifts";
import { decodeGiftImages, releaseGiftImages } from "./gift-images";

const props = defineProps<{ message: GiftMessage; waiting: number }>();
const emit = defineEmits<{ done: [] }>();
const item = computed(() => findGift(props.message.gift.kind)!);
const scene = computed(() => "scene" in item.value);
const canvas = ref<HTMLCanvasElement>();
const count = ref<HTMLElement>();
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const phase = ref<"loading" | "playing" | "fallback">("loading");
let parser: import("svga").Parser | undefined;
let player: import("svga").Player | undefined;
let release: (() => void) | undefined;
let animationFrame = 0;
let timer = 0, lastHit = performance.now();
let finished = false;

function schedule(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(next, ms);
}
function next() {
  if (finished) return;
  finished = true;
  emit("done");
}
watch(() => props.message.gift.count, () => {
  lastHit = performance.now();
  if (!reduce.matches) {
    count.value?.animate?.([{ transform: "scale(1.28) rotate(-6deg)" }, { transform: "none" }],
      { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }
});
onMounted(async () => {
  // A stalled download must not block the rest of the room indefinitely.
  schedule(12000);
  try {
    // The SVGA decoder and individual files load only when a gift reaches the front.
    const { Parser, Player } = await import("svga");
    if (finished) return;
    parser = new Parser();
    const video = await parser.load(new URL("/gifts/" + item.value.id + ".svga", location.href).href);
    parser.destroy();
    parser = undefined;
    if (finished) return releaseGiftImages(video.images);
    release = () => releaseGiftImages(video.images);
    await decodeGiftImages(video.images);
    if (finished || !canvas.value) return;
    player = new Player({ container: canvas.value, loop: 1 });
    await player.mount(video);
    if (finished) return;
    clearTimeout(timer);
    // start() clears the canvas. onProcess runs after a complete frame is drawn.
    player.onProcess = () => {
      if (finished) return;
      phase.value = "playing";
      player!.onProcess = undefined;
    };
    const start = () => {
      if (finished) return;
      player!.start();
    };
    player.onEnd = () => {
      if (!props.waiting && performance.now() - lastHit < comboWindow) animationFrame = requestAnimationFrame(start);
      else next();
    };
    animationFrame = requestAnimationFrame(start);
  } catch {
    if (finished) return;
    // Keep the badge and sender visible, and never block the rest of the queue.
    phase.value = "fallback";
    schedule(comboWindow + 150);
  }
});
onUnmounted(() => {
  finished = true;
  clearTimeout(timer);
  cancelAnimationFrame(animationFrame);
  player?.destroy();
  parser?.destroy();
  release?.();
});
</script>

<template>
  <aside class="gift-stage" :class="{ scene }" :style="{ '--gift-color': item.color }" aria-label="礼物动画">
    <div class="effect" :class="{ pending: phase === 'loading' }" aria-hidden="true">
      <canvas ref="canvas" v-show="phase === 'playing'" />
      <img v-if="phase === 'fallback'" :src="'/gifts/' + item.id + '.png'" alt="" />
    </div>
    <div class="caption">
      <div>
        <p>{{ message.author.name }} <span>送给</span> {{ message.gift.recipient?.name || '全场' }}</p>
        <strong>{{ item.name }}</strong>
        <b ref="count">×{{ message.gift.count }}</b>
      </div>
      <small v-if="waiting">排队 {{ waiting }} 组</small>
    </div>
  </aside>
</template>

<style scoped>
.gift-stage {
  position: fixed;
  /* Center the actual movie in the viewport, independent of panels and caption. */
  top: 50vh;
  top: 50dvh;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(100vw, 138vh);
  width: min(100vw, 138dvh);
  z-index: 12;
  pointer-events: none;
  user-select: none;
}
.scene {
  width: min(100vw, 147.2vh);
  width: min(100vw, 147.2dvh);
}
.pending { visibility: hidden; }
.effect { position: relative; width: 100%; aspect-ratio: 3/2; display: grid; place-items: center;
  background: radial-gradient(ellipse closest-side, #0a0b19d9, #0c0d1b80 60%, transparent); }
.scene .effect {
  aspect-ratio: 8/5;
  background: none;
  mask-image: linear-gradient(to right, transparent, black 7% 93%, transparent),
              linear-gradient(to bottom, transparent, black 7% 87%, transparent);
  mask-composite: intersect;
}
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
img { width: 27%; }
.caption {
  position: absolute; bottom: 0; left: 50%; transform: translateX(-50%);
  width: max-content; max-width: calc(100vw - 24px);
  display: flex; align-items: center; gap: 16px; text-align: center;
  padding: 9px 20px 8px; border-radius: 999px; color: #f5f5f7;
  background: var(--glass-floating, rgba(28, 30, 37, 0.76));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
}
.caption div { min-width: 0; }
p { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
p span { color: #c6c6cd; margin: 0 3px; }
strong { font-size: 17px; color: #ffffff; }
b { font: italic 700 27px "Barlow Condensed", sans-serif; display: inline-block; margin-left: 10px; }
small { flex: none; color: #dedee6; }
@media (orientation: portrait) and (min-height: 520px) {
  .caption { top: 100%; bottom: auto; }
}
@media (max-height: 480px) {
  .caption { padding: 5px 12px; }
  .caption div { display: flex; gap: 6px; align-items: center; }
  strong, b { white-space: nowrap; font-size: 16px; margin: 0; }
}
</style>
