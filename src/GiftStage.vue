<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { SkipForward } from "lucide-vue-next";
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
  } else schedule(comboWindow + 150);
});
onMounted(async () => {
  if (reduce.matches) return schedule(comboWindow + 150);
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
    const duration = 1000 * video.frames / video.fps;
    // start() clears the canvas. onProcess runs after a complete frame is drawn.
    player.onProcess = () => {
      if (finished) return;
      phase.value = "playing";
      player!.onProcess = undefined;
    };
    const start = () => {
      if (finished) return;
      // Only a watchdog. The player advances the queue on the actual last frame.
      schedule(duration + 1400);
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
      <button type="button" aria-label="跳过当前礼物" @click="next">
        <SkipForward :size="15" />{{ waiting ? '排队 ' + waiting : '跳过' }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.gift-stage {
  position: fixed;
  --room-width: calc(100vw - var(--inspector));
  --stage-width: min(1060px, 118dvh, var(--room-width) + 120px);
  top: calc((100dvh - 88px) / 2);
  left: calc(var(--room-width) / 2);
  transform: translate(-50%, -50%);
  width: var(--stage-width);
  z-index: 12;
  pointer-events: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
}
.scene { --stage-width: min(1392px, 130dvh, var(--room-width) + 44px); }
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
  position: relative; max-width: min(94%, 100vw - 24px);
  display: flex; align-items: center; gap: 20px; margin-top: -65px;
  padding: 9px 10px 8px 18px; border-radius: 10px; color: white;
  background: linear-gradient(110deg, color-mix(in srgb, var(--gift-color) 18%, #101018), #13141b 82%);
  border: 1px solid color-mix(in srgb, var(--gift-color) 52%, #333);
  box-shadow: 0 8px 28px #08071866;
}
.caption div { min-width: 0; }
p { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
p span { color: #c6c6cd; margin: 0 3px; }
strong { font-size: 17px; color: var(--gift-color); }
b { font: italic 700 27px "Barlow Condensed", sans-serif; display: inline-block; margin-left: 10px; }
button { pointer-events: auto; flex: none; font-size: 12px; padding: 9px; gap: 4px; background: #ffffff0a; }
@media (min-width: 761px) and (max-width: 1100px) {
  .with-panel .gift-stage { --room-width: calc(100vw - 360px); width: max(var(--stage-width), min(58dvh, 77vw)); }
}
@media (max-width: 760px) {
  .gift-stage { left: 50%; top: 40dvh; width: min(138vw, 106dvh); }
  .scene { width: min(118vw, 112dvh); }
  .caption { margin-top: -36px; }
  .app-shell:has(.gift-tray) .gift-stage {
    top: max(4px, env(safe-area-inset-top));
    transform: translateX(-50%);
  }
  .app-shell:has(.gift-tray) .caption { position: absolute; top: 4px; margin: 0; }
  /* Leave space for the compact tray, composer, player, tabs and top caption. */
  .app-shell:has(.gift-tray) .scene {
    width: min(118vw, max(96vw, (100dvh - 412px) * 1.6));
  }
  .app-shell:has(.gift-tray) .scene .effect { margin-top: 38px; }
}
@media (max-width: 760px) and (max-height: 620px) {
  .app-shell:has(.gift-tray) .gift-stage { top: 0; width: min(122vw, 100dvh); }
  .app-shell:has(.gift-tray) .caption { gap: 10px; padding: 3px 6px 3px 10px; }
  .app-shell:has(.gift-tray) .scene .effect { margin-top: 12px; }
  .app-shell:has(.gift-tray) .gift-stage.scene { width: min(100vw, 95dvh); }
}
@media (prefers-reduced-motion: reduce) {
  .gift-stage { width: min(350px, 96vw); top: 8dvh; transform: translateX(-50%); transition: opacity 180ms ease; }
  .effect { display: none; }
  .caption { margin: 0; }
  @starting-style { .gift-stage { opacity: 0; } }
}
</style>
