<script setup lang="ts">
import { computed } from "vue";
import {
  backdropToCustomConfig,
  customTheme,
  customWallpaperUrl,
  followedBackdrop,
  hexToRgb,
} from "./custom-theme";
import { currentTheme, getThemeOption, pureMode } from "./theme";

const stageConfig = computed(() => {
  const followed = followedBackdrop.value?.backdrop;
  // When following a host, ONLY sync the host's uploaded background image (never override the listener's UI theme).
  if (followed?.wallpaperUrl) {
    const hostCfg = backdropToCustomConfig(followed);
    const localOpt = getThemeOption(currentTheme.value);
    const localAccent =
      currentTheme.value === "custom" ? customTheme.accent : localOpt.swatches[2];
    const localCanvas =
      currentTheme.value === "custom" ? customTheme.canvasColor : localOpt.swatches[0];
    return {
      cfg: {
        ...hostCfg,
        mode: localOpt.mode,
        accent: localAccent,
        canvasColor: localCanvas,
      },
      imageUrl: followed.wallpaperUrl,
      imageOnly: true,
    };
  }
  if (currentTheme.value !== "custom") return null;
  return {
    cfg: customTheme,
    imageUrl: customWallpaperUrl.value,
    imageOnly: false,
  };
});

const stageStyle = computed(() => {
  const state = stageConfig.value;
  if (!state) return {};
  const { cfg, imageOnly, imageUrl } = state;
  const [ar, ag, ab] = hexToRgb(cfg.accent);
  const [cr, cg, cb] = hexToRgb(cfg.canvasColor);
  const isLight = cfg.mode === "light";
  const hasImg = Boolean(imageUrl);
  const dim = (pureMode.value ? cfg.dimAmount * 0.55 : cfg.dimAmount) / 100;

  const orbA = imageOnly
    ? "transparent"
    : `rgba(${ar}, ${ag}, ${ab}, ${isLight ? 0.24 : 0.3})`;
  const orbB = imageOnly
    ? "transparent"
    : `rgba(${cr}, ${cg}, ${cb}, ${isLight ? 0.48 : 0.6})`;
  const blurCenterAlpha = hasImg ? (pureMode.value ? 0.1 : isLight ? 0.18 : 0.16) : isLight ? 0.34 : 0.3;
  const blurEdgeAlpha = hasImg ? (pureMode.value ? 0.24 : isLight ? 0.34 : 0.36) : isLight ? 0.56 : 0.56;
  const veilCenter = isLight
    ? `rgba(246, 248, 253, ${cfg.wallpaperMode === "blur" ? blurCenterAlpha : (dim * 0.42).toFixed(3)})`
    : `rgba(10, 12, 18, ${cfg.wallpaperMode === "blur" ? blurCenterAlpha : (dim * 0.4).toFixed(3)})`;
  const veilEdge = isLight
    ? `rgba(232, 238, 248, ${cfg.wallpaperMode === "blur" ? blurEdgeAlpha : Math.min(0.76, dim * 0.82).toFixed(3)})`
    : `rgba(7, 9, 14, ${cfg.wallpaperMode === "blur" ? blurEdgeAlpha : Math.min(0.8, dim * 0.85).toFixed(3)})`;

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
      { 'has-image': Boolean(stageConfig.imageUrl), 'is-pure': pureMode },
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
  opacity: 0.72;
}

.custom-wallpaper-stage.is-blur.has-image .custom-wallpaper-stage__bloom {
  opacity: 0.32;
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
