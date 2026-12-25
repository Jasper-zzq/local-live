<script setup lang="ts">
import { computed } from "vue";
import {
  backdropToCustomConfig,
  customTheme,
  customWallpaperUrl,
  followedBackdrop,
  hexToRgb,
} from "./custom-theme";
import { currentTheme, normalizeTheme } from "./theme";

const stageConfig = computed(() => {
  const followed = followedBackdrop.value?.backdrop;
  if (followed) {
    if (normalizeTheme(followed.theme) !== "custom") return null;
    return {
      cfg: backdropToCustomConfig(followed),
      imageUrl: followed.wallpaperUrl || "",
    };
  }
  if (currentTheme.value !== "custom") return null;
  return {
    cfg: customTheme,
    imageUrl: customWallpaperUrl.value,
  };
});

const stageStyle = computed(() => {
  const state = stageConfig.value;
  if (!state) return {};
  const { cfg } = state;
  const [ar, ag, ab] = hexToRgb(cfg.accent);
  const [cr, cg, cb] = hexToRgb(cfg.canvasColor);
  const isLight = cfg.mode === "light";
  const dim = cfg.dimAmount / 100;

  const orbA = `rgba(${ar}, ${ag}, ${ab}, ${isLight ? 0.26 : 0.34})`;
  const orbB = `rgba(${cr}, ${cg}, ${cb}, ${isLight ? 0.55 : 0.68})`;
  const veilCenter = isLight
    ? `rgba(246, 248, 253, ${cfg.wallpaperMode === "blur" ? 0.34 : (dim * 0.62).toFixed(3)})`
    : `rgba(10, 12, 18, ${cfg.wallpaperMode === "blur" ? 0.3 : (dim * 0.58).toFixed(3)})`;
  const veilEdge = isLight
    ? `rgba(232, 238, 248, ${cfg.wallpaperMode === "blur" ? 0.56 : Math.min(0.85, dim * 0.96).toFixed(3)})`
    : `rgba(7, 9, 14, ${cfg.wallpaperMode === "blur" ? 0.56 : Math.min(0.88, dim * 0.98).toFixed(3)})`;

  return {
    "--wp-blur": `${cfg.blurAmount}px`,
    "--wp-orb-a": orbA,
    "--wp-orb-b": orbB,
    "--wp-veil-center": veilCenter,
    "--wp-veil-edge": veilEdge,
  };
});
</script>

<template>
  <div
    v-if="stageConfig"
    class="custom-wallpaper-stage"
    :class="[
      `is-${stageConfig.cfg.wallpaperMode}`,
      `is-${stageConfig.cfg.mode}`,
      { 'has-image': Boolean(stageConfig.imageUrl) },
    ]"
    :style="stageStyle"
    aria-hidden="true"
  >
    <div class="custom-wallpaper-stage__aurora"></div>
    <img
      v-if="stageConfig.imageUrl"
      :key="stageConfig.imageUrl"
      :src="stageConfig.imageUrl"
      alt=""
      class="custom-wallpaper-stage__img"
      decoding="async"
    />
    <div class="custom-wallpaper-stage__bloom"></div>
    <div class="custom-wallpaper-stage__veil"></div>
  </div>
</template>

<style scoped>
.custom-wallpaper-stage {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  background: var(--bg-canvas);
  contain: strict;
}

/* Base mesh gradient aurora (visible standalone when no wallpaper is uploaded, and underneath images) */
.custom-wallpaper-stage__aurora {
  position: absolute;
  inset: -12%;
  background:
    radial-gradient(circle at 18% 20%, var(--wp-orb-a) 0%, transparent 54%),
    radial-gradient(circle at 84% 78%, var(--wp-orb-a) 0%, transparent 58%),
    radial-gradient(circle at 52% 48%, var(--wp-orb-b) 0%, transparent 72%);
  filter: blur(28px);
}

.custom-wallpaper-stage__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  transform: scale(1.001);
  filter: none;
  will-change: transform, filter;
  transition:
    filter 420ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 460ms cubic-bezier(0.22, 1, 0.36, 1);
}

/* Apple Music / visionOS Atmospheric Gaussian Blur + Saturated Color Bloom */
.custom-wallpaper-stage.is-blur .custom-wallpaper-stage__img {
  transform: scale(1.18);
  filter: blur(var(--wp-blur, 56px)) saturate(185%) contrast(106%);
}

/* Chromatic gradient fusion layer active in blur mode so any photo turns into a silky aurora */
.custom-wallpaper-stage__bloom {
  position: absolute;
  inset: 0;
  opacity: 0;
  background:
    radial-gradient(circle at 16% 18%, var(--wp-orb-a) 0%, transparent 56%),
    radial-gradient(circle at 86% 82%, var(--wp-orb-b) 0%, transparent 62%);
  transition: opacity 360ms ease;
}

.custom-wallpaper-stage.is-blur .custom-wallpaper-stage__bloom {
  opacity: 0.78;
}

/* Adaptive vignette / protective scrim ensuring foreground glass panels and lyrics stay crisp */
.custom-wallpaper-stage__veil {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at 50% 38%,
    var(--wp-veil-center) 0%,
    var(--wp-veil-edge) 100%
  );
}
</style>
