import { writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { saveMovie } from "../svga.mjs";

export const { sin, cos, PI } = Math,
  tau = 2 * PI;
export const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
export const cap = (t) => Math.max(0, Math.min(1, t));
export const step = (t, start, end) => cap((t - start) / (end - start));
export const smooth = (t, start = 0, end = 1) => {
  const u = step(t, start, end);
  return u * u * (3 - 2 * u);
};
export const out = (t, start = 0, end = 1) => 1 - (1 - step(t, start, end)) ** 3;
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function grad(id, colors, horizontal = false) {
  return `<linearGradient id="${id}" x2="${horizontal ? 1 : 0}" y2="${horizontal ? 0 : 1}">${colors
    .map((stop, i) => {
      const [color, opacity = 1] = stop.split(":");
      return `<stop offset="${i / (colors.length - 1)}" stop-color="${color}" stop-opacity="${opacity}"/>`;
    })
    .join("")}</linearGradient>`;
}
export const glow = (id, color, core = color) =>
  `<radialGradient id="${id}"><stop stop-color="${core}"/><stop offset=".3" stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
export const star = (x, y, r, color = "#fff") =>
  `<path fill="${color}" transform="translate(${x} ${y}) scale(${r / 20})" d="M-20 0Q-2-2 0-20Q2-2 20 0Q2 2 0 20Q-2 2-20 0"/>`;
export function skyStars(width, height, n, seed = 48) {
  const rand = random(seed);
  return repeat(
    n,
    (i) =>
      `<circle cx="${rand() * width}" cy="${rand() * height}" r="${0.4 + rand() * 1.2}" opacity="${rand() * 0.75 + 0.15}" fill="${i % 4 ? "#fff" : "#ffe69c"}"/>`,
  );
}
export function child([x, y, s = 1, r = 0, a = 1], dx, dy, k = 1, angle = 0, opacity = 1, ky = k) {
  return [
    x + (dx * cos(r) - dy * sin(r)) * s,
    y + (dx * sin(r) + dy * cos(r)) * s,
    s * k,
    r + angle,
    a * opacity,
    s * ky,
  ];
}
const xml = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const raster = (svg, w) => new Resvg(svg, { fitTo: { mode: "width", value: w } }).render().asPng();
const q = (x) => Math.round(x * 10000) / 10000;

// World units match the SVGA viewport. Sprites may be downsampled without moving their pivot.
export function stage(id, seconds) {
  const params = { viewBoxWidth: 1280, viewBoxHeight: 800, frames: Math.round(seconds * 30), fps: 30 };
  const images = {},
    sprites = [],
    bounds = {};
  function art(key, w, h, body, density = 1) {
    if (images[key]) throw Error("Duplicate sprite: " + key);
    const data = raster(xml(w, h, body), Math.round(w * density));
    images[key] = data;
    bounds[key] = { w, h, width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  // Pose is [world X, world Y, scale X, angle in radians, opacity, scale Y].
  function layer(key, pose, px, py) {
    const { width, height, w, h } = bounds[key];
    const ox = ((px ?? w / 2) * width) / w,
      oy = ((py ?? h / 2) * height) / h;
    const frames = Array.from({ length: params.frames }, (_, i) => {
      const t = i / 30;
      const [x, y, k = 1, r = 0, opacity = 1, sy = k] = pose(t);
      const alpha = q(cap(opacity) * smooth(t, 0, 0.36) * smooth(t, seconds - 1 / 30, seconds - 0.55));
      if (!Number.isFinite(alpha + x + y + k + r + sy)) throw Error(key + " bad pose at " + t);
      if (alpha <= 0) return { alpha: 0 };
      const a = q((cos(r) * k * w) / width),
        b = q((sin(r) * k * w) / width);
      const c = q((-sin(r) * sy * h) / height),
        d = q((cos(r) * sy * h) / height);
      return {
        alpha,
        layout: { x: 0, y: 0, width, height },
        transform: { a, b, c, d, tx: q(x - a * ox - c * oy), ty: q(y - b * ox - d * oy) },
      };
    });
    sprites.push({ imageKey: key, frames });
  }
  function light(key, color, core) {
    art(key, 160, 160, glow("halo", color, core) + '<circle cx="80" cy="80" r="80" fill="url(#halo)"/>');
  }
  function poster(body) {
    writeFileSync("public/gifts/" + id + ".png", raster(xml(200, 200, body), 160));
  }
  function finish() {
    saveMovie(id, params, images, sprites);
  }
  art("star", 64, 64, star(32, 32, 32));
  art("spark", 18, 18, '<circle cx="9" cy="9" r="8.5" fill="white"/>');
  return { art, layer, light, poster, finish };
}
