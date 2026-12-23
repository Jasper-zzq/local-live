// 工位暴走：暴怒打工人在工位上砸键盘、捶桌子，最后一拳把桌面砸裂、显示器砸飞。原创插画与动画。
import { sin, cos, PI, tau, repeat, random, smooth, out, step, cap, glow, child } from "./stage.mjs";

const { exp, atan2, hypot, max } = Math;
const easeIn = (t, a, b) => step(t, a, b) ** 3;
const bump = (t, t0, k = 12) => (t >= t0 ? exp(-(t - t0) * k) : 0);
const hop = (t, t0, d = 0.2) => (t >= t0 && t <= t0 + d ? sin(PI * step(t, t0, t0 + d)) : 0);
const windowed = (t, a, b, e = 0.04) => smooth(t, a, a + e) * (1 - smooth(t, b - e, b));
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];

export const seconds = 5.4;
export function draw({ art, layer, poster }) {
  // ───────────── timeline ─────────────
  const impacts = [
    { t: 1.24, amp: 16, x: 640, y: 540, kind: "peng" },
    { t: 1.70, amp: 8, x: 460, y: 548, kind: "dong", side: -1 },
    { t: 1.96, amp: 8, x: 820, y: 548, kind: "dong", side: 1 },
    { t: 2.22, amp: 10, x: 460, y: 548, kind: "dong", side: -1 },
    { t: 2.48, amp: 10, x: 820, y: 548, kind: "dong", side: 1 },
    { t: 3.10, amp: 30, x: 640, y: 548, kind: "hong" },
  ];
  const MEGA = 3.10;
  function shake(t) {
    let dx = 0, dy = 0;
    for (const im of impacts) {
      const u = t - im.t;
      if (u < 0 || u > 0.7) continue;
      const e = exp(-u * 8) * im.amp;
      dx += e * sin(u * 78);
      dy += e * cos(u * 63) * 0.8;
    }
    return [dx, dy];
  }
  const L = (key, pose, px, py, k = 1) =>
    layer(key, (t) => { const p = pose(t); const [dx, dy] = shake(t); return [p[0] + dx * k, p[1] + dy * k, ...p.slice(2)]; }, px, py);

  function body(t) {
    const lift = smooth(t, 0.78, 1.05) * (1 - step(t, 1.13, 1.24));
    const mega = out(t, 2.56, 2.92) * (1 - step(t, 3.0, MEGA));
    let dip = 0;
    for (const im of impacts) dip += im.amp * 0.9 * bump(t, im.t, 10);
    const tremble = 3 * (1 - smooth(t, 0.5, 0.62)) + 2.5 * smooth(t, 3.4, 3.8);
    const heave = smooth(t, 3.25, 3.55) * sin(t * 8.5);
    return [640 + tremble * sin(t * 61), 470 - 16 * lift - 24 * mega + dip + 5 * heave, 1, 0.015 * sin(t * 3), 1, 1 + 0.02 * heave];
  }
  function head(t) {
    const simmer = 1 - smooth(t, 0.55, 0.7);
    const lift = smooth(t, 0.8, 1.05) * (1 - step(t, 1.13, 1.22));
    const megaUp = smooth(t, 2.6, 2.9) * (1 - step(t, 3.0, MEGA));
    let jerk = 0;
    for (const im of impacts) jerk += 0.012 * im.amp * bump(t, im.t, 14) * sin((t - im.t) * 40);
    const rot = 0.07 * sin(t * 42) * simmer - 0.09 * lift - 0.12 * megaUp + jerk + 0.05 * sin(t * 37) * smooth(t, 3.3, 3.6);
    let pop = 0;
    for (const im of impacts) pop += 0.004 * im.amp * bump(t, im.t, 12);
    return child(body(t), 0, -128, 1 + pop, rot);
  }
  const restL = [392, 552], restR = [888, 552];
  const gripL = [530, 548], gripR = [750, 548];
  const upL = [552, 122], upR = [728, 122];
  const poundL = [460, 552], poundR = [820, 552];
  const raiseL = [372, 292], raiseR = [908, 292];
  const megaUpL = [470, 104], megaUpR = [810, 104];
  const megaL = [586, 552], megaR = [694, 552];
  function pound(t, base, raise, events) {
    let p = base;
    for (const ti of events) {
      if (t >= ti - 0.28 && t < ti - 0.08) p = mix(base, raise, out(t, ti - 0.28, ti - 0.08));
      else if (t >= ti - 0.08 && t < ti) p = mix(raise, base, easeIn(t, ti - 0.08, ti));
    }
    return p;
  }
  function fistsRaw(t) {
    if (t < 0.6) return [restL, restR];
    if (t < 0.78) { const u = smooth(t, 0.6, 0.78); return [mix(restL, gripL, u), mix(restR, gripR, u)]; }
    if (t < 1.05) { const u = out(t, 0.78, 1.05); return [mix(gripL, upL, u), mix(gripR, upR, u)]; }
    if (t < 1.13) { const w = [0, -16 * smooth(t, 1.05, 1.13)]; return [add(upL, w), add(upR, w)]; }
    if (t < 1.24) { const u = easeIn(t, 1.13, 1.24); return [mix(add(upL, [0, -16]), gripL, u), mix(add(upR, [0, -16]), gripR, u)]; }
    if (t < 1.42) { const u = smooth(t, 1.28, 1.42); return [mix(gripL, poundL, u), mix(gripR, poundR, u)]; }
    if (t < 2.56) return [pound(t, poundL, raiseL, [1.70, 2.22]), pound(t, poundR, raiseR, [1.96, 2.48])];
    if (t < 2.92) { const u = out(t, 2.56, 2.92); return [mix(poundL, megaUpL, u), mix(poundR, megaUpR, u)]; }
    if (t < 3.0) return [megaUpL, megaUpR];
    if (t < MEGA) { const u = easeIn(t, 3.0, MEGA); return [mix(megaUpL, megaL, u), mix(megaUpR, megaR, u)]; }
    return [megaL, megaR];
  }
  function fists(t) {
    const [l, r] = fistsRaw(t);
    const tr = 2.5 * (1 - smooth(t, 0.5, 0.62)) + (t > 2.86 && t < 3.0 ? 6 : 0) + 2 * smooth(t, 3.4, 3.8);
    const press = t > MEGA ? 4 * smooth(t, 3.3, 3.6) * sin(t * 8.5) : 0;
    return [
      [l[0] + tr * sin(t * 57), l[1] + tr * cos(t * 49) + press],
      [r[0] + tr * sin(t * 53 + 1), r[1] + tr * cos(t * 61 + 2) + press],
    ];
  }
  const overhead = (t) => (t >= 0.9 && t < 1.19) || (t >= 2.7 && t < 3.06);
  function fistSquash(t, side) {
    let b = 0;
    for (const im of impacts) if (!im.side || im.side === side) b += bump(t, im.t, 18);
    return b;
  }

  // ───────────── art ─────────────
  const INK = "#2a1620";
  const hair = `<path d="M38 116 Q24 52 74 40 L80 6 L104 32 L120 0 L138 30 L160 4 L170 36 L200 16 L196 50 Q238 66 224 118 Q206 78 166 80 Q132 62 98 80 Q60 78 38 116Z" fill="#3b2416" stroke="${INK}" stroke-width="6"/><path d="M84 44 L92 22 M150 38 L160 18" stroke="#6b4a33" stroke-width="5" fill="none"/>`;
  const headArt = `<defs><radialGradient id="skin" cx=".45" cy=".42" r=".65"><stop stop-color="#ffe0bb"/><stop offset=".7" stop-color="#ffc28e"/><stop offset="1" stop-color="#f3a06e"/></radialGradient></defs>
  <g stroke="${INK}" stroke-width="6"><circle cx="32" cy="146" r="23" fill="#ffbf8a"/><circle cx="228" cy="146" r="23" fill="#ffbf8a"/>
  <ellipse cx="130" cy="140" rx="98" ry="102" fill="url(#skin)"/></g>
  <path d="M26 140 Q32 132 40 144 M234 140 Q228 132 220 144" fill="none" stroke="${INK}" stroke-width="4"/>${hair}`;
  const flushArt = `<defs><linearGradient id="fl" x2="0" y2="1"><stop stop-color="#ff1e10" stop-opacity=".88"/><stop offset=".55" stop-color="#ff3a22" stop-opacity=".62"/><stop offset="1" stop-color="#ff5a3a" stop-opacity=".42"/></linearGradient>
  <radialGradient id="ck"><stop stop-color="#ff1a3c" stop-opacity=".75"/><stop offset="1" stop-color="#ff1a3c" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="130" cy="140" rx="95" ry="99" fill="url(#fl)"/>
  <circle cx="32" cy="146" r="20" fill="#ff2a1a" opacity=".75"/><circle cx="228" cy="146" r="20" fill="#ff2a1a" opacity=".75"/>
  <ellipse cx="70" cy="184" rx="26" ry="16" fill="url(#ck)"/><ellipse cx="190" cy="184" rx="26" ry="16" fill="url(#ck)"/>${hair}`;
  const faceArt = `<path d="M44 92 L120 114 L116 133 L40 110Z M216 92 L140 114 L144 133 L220 110Z" fill="${INK}"/>
  <path d="M122 100 L127 122 M138 100 L133 122" stroke="${INK}" stroke-width="4" fill="none"/>
  <g stroke="${INK}" stroke-width="5" fill="#fff"><path d="M56 120 L116 136 Q114 162 88 164 Q60 162 56 120Z"/><path d="M204 120 L144 136 Q146 162 172 164 Q200 162 204 120Z"/></g>
  <path d="M64 134 L76 141 M70 155 L80 149 M196 134 L184 141 M190 155 L180 149" stroke="#ff4a55" stroke-width="2.4" fill="none"/>
  <circle cx="94" cy="148" r="9" fill="${INK}"/><circle cx="166" cy="148" r="9" fill="${INK}"/>
  <circle cx="91" cy="145" r="2.6" fill="#fff"/><circle cx="163" cy="145" r="2.6" fill="#fff"/>
  <ellipse cx="130" cy="172" rx="15" ry="11" fill="#f2985f" stroke="${INK}" stroke-width="5"/>
  <path d="M110 168 Q103 178 112 183 M150 168 Q157 178 148 183" stroke="${INK}" stroke-width="3.5" fill="none"/>`;
  const gritArt = `<defs><clipPath id="gm"><path d="M80 190 Q130 178 180 190 L175 220 Q130 230 85 220Z"/></clipPath></defs>
  <path d="M80 190 Q130 178 180 190 L175 220 Q130 230 85 220Z" fill="#fff"/>
  <g clip-path="url(#gm)" stroke="${INK}" stroke-width="3.5"><path d="M98 180V232 M114 180V232 M130 180V232 M146 180V232 M162 180V232"/><path d="M78 206 Q130 199 182 206" fill="none"/></g>
  <path d="M80 190 Q130 178 180 190 L175 220 Q130 230 85 220Z" fill="none" stroke="${INK}" stroke-width="6"/>`;
  const yellArt = `<path d="M72 178 Q130 160 188 178 Q194 232 130 240 Q66 232 72 178Z" fill="#7a0f1e" stroke="${INK}" stroke-width="6"/>
  <path d="M78 180 Q130 166 182 180 L180 194 Q130 184 80 194Z" fill="#fff"/>
  <path d="M94 226 Q130 202 166 226 Q130 240 94 226Z" fill="#ff6b7d"/>
  <path d="M126 192 Q130 206 134 192" fill="#ff8a96"/>
  <path d="M72 178 Q130 160 188 178 Q194 232 130 240 Q66 232 72 178Z" fill="none" stroke="${INK}" stroke-width="6"/>`;
  const veinArt = `<g fill="none" stroke-linecap="round"><g stroke="#7a0010" stroke-width="15"><path d="M28 10 Q30 26 12 28"/><path d="M42 10 Q40 26 58 28"/><path d="M12 42 Q30 44 28 60"/><path d="M58 42 Q40 44 42 60"/></g>
  <g stroke="#ff2b3d" stroke-width="9"><path d="M28 10 Q30 26 12 28"/><path d="M42 10 Q40 26 58 28"/><path d="M12 42 Q30 44 28 60"/><path d="M58 42 Q40 44 42 60"/></g></g>`;
  const puffArt = `<g fill="#f4f6fb" stroke="#c9d1e3" stroke-width="3"><circle cx="40" cy="60" r="27"/><circle cx="70" cy="44" r="31"/><circle cx="90" cy="66" r="23"/></g><circle cx="62" cy="36" r="9" fill="#fff"/>`;
  const torsoArt = `<defs><linearGradient id="sh" x2="0" y2="1"><stop stop-color="#f6f9ff"/><stop offset="1" stop-color="#c7d4ea"/></linearGradient></defs>
  <path d="M136 4 L184 4 L188 40 Q160 54 132 40Z" fill="#f3b07c" stroke="${INK}" stroke-width="6"/>
  <path d="M70 52 Q160 18 250 52 Q308 70 312 132 L312 290 L8 290 L8 132 Q12 70 70 52Z" fill="url(#sh)" stroke="${INK}" stroke-width="6"/>
  <path d="M62 96 Q70 150 66 200 M258 96 Q250 150 254 200" stroke="#a9b8d3" stroke-width="4" fill="none"/>
  <path d="M124 34 L160 62 L136 92Z M196 34 L160 62 L184 92Z" fill="#fff" stroke="${INK}" stroke-width="5"/>
  <path d="M150 60 L170 60 L166 78 L154 78Z" fill="#e0313a" stroke="${INK}" stroke-width="5"/>
  <path d="M154 78 L166 78 L182 196 L160 222 L138 196Z" fill="#e0313a" stroke="${INK}" stroke-width="5"/>
  <path d="M148 112 L172 100 M144 146 L178 130 M142 180 L180 162" stroke="#a51d29" stroke-width="5"/>
  <path d="M122 46 L104 166 M136 60 L114 166" stroke="#3b6fe0" stroke-width="6" fill="none"/>
  <rect x="84" y="160" width="50" height="62" rx="6" fill="#fff" stroke="${INK}" stroke-width="4"/>
  <rect x="92" y="170" width="16" height="18" rx="2" fill="#9fb3d9"/>
  <path d="M113 174 H126 M113 183 H124 M92 200 H126 M92 209 H118" stroke="#7a86a3" stroke-width="3"/>
  <path d="M218 148V122" stroke="#2f62e0" stroke-width="8"/><path d="M236 148V116" stroke="#e0313a" stroke-width="8"/>
  <rect x="204" y="140" width="52" height="48" rx="4" fill="#e9eff9" stroke="#a9b8d3" stroke-width="4"/>`;
  const armArt = `<path d="M8 14 Q37 -4 66 14 L60 122 L14 122Z" fill="#eef3fb" stroke="${INK}" stroke-width="5"/>
  <path d="M24 30 Q30 80 24 116" stroke="#b9c7df" stroke-width="4" fill="none"/>
  <path d="M18 130 L56 130 L50 212 L24 212Z" fill="#f6b47f" stroke="${INK}" stroke-width="5"/>
  <rect x="9" y="112" width="56" height="22" rx="7" fill="#d6e0f0" stroke="${INK}" stroke-width="5"/>`;
  const fistArt = `<g stroke="${INK}" stroke-width="5.5" fill="#f9bd88"><circle cx="34" cy="92" r="13"/><circle cx="53" cy="98" r="13"/><circle cx="72" cy="98" r="13"/><circle cx="90" cy="90" r="12"/>
  <rect x="20" y="18" width="80" height="78" rx="28"/><path d="M16 42 Q6 72 34 74 Q62 76 66 58 Q50 54 36 58 Q30 46 16 42Z"/></g>
  <path d="M44 80 L44 94 M62 82 L62 98 M80 80 L80 94" stroke="${INK}" stroke-width="3.5"/><path d="M38 30 Q60 24 84 30" stroke="#ffdcb8" stroke-width="5" fill="none"/>`;
  const kbKeys = repeat(3, (r) => repeat(13, (c) => `<rect x="${14 + c * 19.5}" y="${16 + r * 13}" width="16" height="10" rx="2.5" fill="${(r * 13 + c) % 11 === 3 ? "#ff8a5c" : "#cfd6e6"}"/>`)) +
    `<rect x="70" y="56" width="140" height="9" rx="3" fill="#cfd6e6"/>`;
  const kbBody = `<rect x="4" y="8" width="272" height="64" rx="10" fill="#2d3346" stroke="${INK}" stroke-width="5"/>${kbKeys}`;
  const jag = "L134 20 L152 38 L136 56 L148 80";
  const kbLeft = `<defs><clipPath id="kl"><path d="M0 0 H150 ${jag} H0Z"/></clipPath></defs><g clip-path="url(#kl)">${kbBody}</g><path d="M150 4 ${jag.replace("L148 80", "L148 76")}" fill="none" stroke="${INK}" stroke-width="5"/>`;
  const kbRight = `<defs><clipPath id="kr"><path d="M150 0 ${jag} H280 V0Z"/></clipPath></defs><g clip-path="url(#kr)">${kbBody}</g><path d="M150 4 ${jag.replace("L148 80", "L148 76")}" fill="none" stroke="${INK}" stroke-width="5"/>`;
  const keycap = (ch) => `<rect x="3" y="3" width="34" height="34" rx="7" fill="#e3e8f3" stroke="${INK}" stroke-width="3"/><rect x="7" y="5" width="26" height="22" rx="5" fill="#fff"/>
  <text x="20" y="${ch.length > 1 ? 21 : 23}" font-size="${ch.length > 1 ? 11 : 16}" font-weight="bold" text-anchor="middle" fill="${INK}" font-family="Helvetica">${ch}</text>`;
  const screenContent = `<rect x="20" y="20" width="280" height="172" rx="6" fill="#0e1830"/><rect x="20" y="20" width="280" height="22" fill="#1f6f43"/>
  ${repeat(6, (i) => `<path d="M20 ${62 + i * 22}H300" stroke="#22314f" stroke-width="2"/>`)}${repeat(6, (i) => `<path d="M${62 + i * 40} 42V192" stroke="#22314f" stroke-width="2"/>`)}
  <polyline points="34,74 80,96 120,84 160,128 206,116 250,160 280,172" fill="none" stroke="#ff3b3b" stroke-width="7"/><path d="M266 160 L292 182 L260 188Z" fill="#ff3b3b"/>
  <g transform="translate(150 50)"><rect width="134" height="66" rx="6" fill="#f3f5fb" stroke="#d22" stroke-width="3"/><rect width="134" height="16" rx="5" fill="#e23535"/>
  <path d="M12 56 L28 28 L44 56Z" fill="#ffcf2e" stroke="${INK}" stroke-width="3"/><text x="28" y="53" font-size="17" font-weight="bold" text-anchor="middle" fill="${INK}" font-family="Helvetica">!</text>
  <text x="90" y="50" font-size="21" font-weight="bold" text-anchor="middle" fill="#d22" font-family="Helvetica">ERROR</text></g>
  <text x="28" y="36" font-size="13" fill="#d8ffe8" font-family="Helvetica" font-weight="bold">KPI_Q4_final_v9.xlsx</text>`;
  const monitorArt = `<rect x="140" y="200" width="40" height="64" fill="#3a4056" stroke="${INK}" stroke-width="5"/>
  <ellipse cx="160" cy="272" rx="98" ry="14" fill="#3a4056" stroke="${INK}" stroke-width="5"/>
  <rect x="6" y="6" width="308" height="200" rx="14" fill="#1d2130" stroke="${INK}" stroke-width="6"/>${screenContent}<circle cx="160" cy="199" r="3" fill="#6ee7a8"/>`;
  const crackLines = "M120 110 L60 40 M120 110 L26 128 M120 110 L84 196 M120 110 L176 26 M120 110 L232 92 M120 110 L304 150 M120 110 L196 196";
  const monitorCrackArt = `<defs><clipPath id="scr"><rect x="20" y="20" width="280" height="172" rx="6"/></clipPath></defs><g clip-path="url(#scr)">
  <rect x="20" y="20" width="280" height="172" fill="#05070d" opacity=".35"/>
  <rect x="20" y="96" width="280" height="10" fill="#ff2bd6" opacity=".6"/><rect x="20" y="142" width="280" height="6" fill="#2bf3ff" opacity=".6"/><rect x="20" y="60" width="280" height="4" fill="#fff" opacity=".5"/>
  <path d="${crackLines}" stroke="${INK}" stroke-width="7" fill="none"/><path d="${crackLines}" stroke="#e8f2ff" stroke-width="3" fill="none"/>
  <path d="M92 78 L150 72 L172 122 L132 152 L82 136Z M70 60 L190 52 L214 140 L120 178 L52 150Z" fill="none" stroke="#e8f2ff" stroke-width="2.5"/>
  <path d="M120 110 L102 90 L134 94Z M120 110 L146 118 L128 134Z M120 110 L98 124 L106 104Z" fill="#05070d"/></g>`;
  const mugArt = `<path d="M72 38 Q100 40 96 64 Q92 86 68 84" fill="none" stroke="${INK}" stroke-width="12"/><path d="M72 38 Q100 40 96 64 Q92 86 68 84" fill="none" stroke="#fff" stroke-width="5"/>
  <path d="M12 20 L78 20 L72 104 Q45 112 18 104Z" fill="#fff" stroke="${INK}" stroke-width="5"/><ellipse cx="45" cy="22" rx="32" ry="8" fill="#6b3a1e" stroke="${INK}" stroke-width="4"/>
  <text x="45" y="76" font-size="28" font-weight="bold" text-anchor="middle" fill="#e0313a" font-family="Helvetica">996</text>`;
  const dropArt = `<path d="M12 2 Q22 14 18 19 Q12 25 6 19 Q2 14 12 2Z" fill="#7a4220" stroke="#3a1a0a" stroke-width="2"/>`;
  const sweatArt = `<path d="M15 2 Q28 22 26 28 Q22 38 15 38 Q8 38 4 28 Q2 22 15 2Z" fill="#8fd3ff" stroke="#2a5a9a" stroke-width="3"/><path d="M10 26 Q10 32 15 33" stroke="#fff" stroke-width="3" fill="none"/>`;
  const sheetBody = `<rect x="4" y="4" width="82" height="112" rx="4" fill="#fbfcff" stroke="${INK}" stroke-width="4"/>${repeat(7, (i) => `<path d="M14 ${22 + i * 12} H${i % 3 === 2 ? 52 : 76}" stroke="#9aa4bb" stroke-width="3"/>`)}`;
  const sheetArt = `${sheetBody}<g transform="translate(58 88) rotate(-18)"><circle r="22" fill="none" stroke="#e02a2a" stroke-width="4"/><text y="7" font-size="17" font-weight="bold" text-anchor="middle" fill="#e02a2a" font-family="Hiragino Sans GB">驳回</text></g>`;
  const stackArt = `${repeat(5, (i) => `<rect x="${14 + (i % 2) * 6}" y="${54 - i * 9}" width="150" height="30" rx="3" fill="${i % 2 ? "#eef1f8" : "#fbfcff"}" stroke="${INK}" stroke-width="4" transform="rotate(${(i % 3) - 1} 90 60)"/>`)}
  <rect x="66" y="6" width="36" height="16" rx="3" fill="#2d3346" stroke="${INK}" stroke-width="3"/>`;
  const deskArt = `<defs><linearGradient id="wt" x2="0" y2="1"><stop stop-color="#e2a46a"/><stop offset="1" stop-color="#c4844c"/></linearGradient><linearGradient id="wf" x2="0" y2="1"><stop stop-color="#a86a3a"/><stop offset="1" stop-color="#6e4223"/></linearGradient></defs>
  <rect x="4" y="54" width="1012" height="246" fill="url(#wf)" stroke="${INK}" stroke-width="6"/>
  <path d="M30 14 L990 14 L1016 56 L4 56Z" fill="url(#wt)" stroke="${INK}" stroke-width="6"/>
  <path d="M60 30 H420 M520 40 H900 M200 46 H360" stroke="#b97a44" stroke-width="3" opacity=".6"/><path d="M10 62 H1010" stroke="#d69a62" stroke-width="5"/>
  <g stroke="${INK}" stroke-width="5" fill="#93592f"><rect x="740" y="84" width="248" height="92" rx="8"/><rect x="740" y="190" width="248" height="96" rx="8"/></g>
  <rect x="830" y="122" width="70" height="14" rx="7" fill="#e3c08f" stroke="${INK}" stroke-width="4"/><rect x="830" y="230" width="70" height="14" rx="7" fill="#e3c08f" stroke="${INK}" stroke-width="4"/>
  <g transform="translate(96 96) rotate(-6)"><rect width="96" height="90" fill="#ffe66b" stroke="${INK}" stroke-width="4"/><text x="48" y="56" font-size="32" font-weight="bold" text-anchor="middle" fill="#d22" font-family="Helvetica">DDL</text><path d="M18 70 H78" stroke="#d22" stroke-width="4"/></g>`;
  const deskCrackPath = "M520 16 L498 40 L530 58 L490 96 L540 140 L500 190 L534 238 L508 300";
  const deskCrackArt = `<path d="${deskCrackPath}" fill="none" stroke="${INK}" stroke-width="10"/><path d="${deskCrackPath}" fill="none" stroke="#f6c891" stroke-width="2.5" transform="translate(5 0)"/>
  <path d="M530 58 L600 70 L644 54 M490 96 L420 112 L378 100 M540 140 L622 160 M500 190 L428 214 M498 40 L440 28" fill="none" stroke="${INK}" stroke-width="5.5"/>
  <path d="M478 14 L520 16 L498 40Z M530 58 L562 16 L590 14Z" fill="#3a2214"/>`;
  const chairArt = `<rect x="30" y="16" width="300" height="320" rx="70" fill="#262c3e" stroke="${INK}" stroke-width="6"/><rect x="62" y="44" width="236" height="250" rx="54" fill="#323a52"/><path d="M100 70 Q180 50 260 70" stroke="#47506d" stroke-width="8" fill="none"/>`;
  function bgArt() {
    const rand = random(2024);
    const buildings = repeat(8, (i) => {
      const h = 90 + rand() * 150, x = i * 36 - 6;
      return `<rect x="${x}" y="${300 - h}" width="34" height="${h}" fill="#141c3a"/>${repeat(Math.floor(h / 18), (j) => (rand() < 0.5 ? "" : `<rect x="${x + 6 + (j % 2) * 12}" y="${306 - h + j * 18}" width="7" height="6" fill="#ffd27a" opacity=".8"/>`))}`;
    });
    const fabric = repeat(260, () => `<circle cx="${160 + rand() * 960}" cy="${330 + rand() * 220}" r="${0.8 + rand() * 1.4}" fill="#7a84a3" opacity=".35"/>`);
    const note = (x, y, rot, color, inner) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect width="74" height="70" fill="${color}" stroke="#1c2134" stroke-width="3"/><circle cx="37" cy="6" r="5" fill="#e23535"/>${inner}</g>`;
    const scribble = `<path d="M12 28 Q24 20 36 30 T60 28 M12 44 H54 M12 56 H42" stroke="#555" stroke-width="3" fill="none"/>`;
    return `<defs><linearGradient id="wall" x2="0" y2="1"><stop stop-color="#3b4462"/><stop offset="1" stop-color="#232942"/></linearGradient>
  <linearGradient id="night" x2="0" y2="1"><stop stop-color="#0a1230"/><stop offset="1" stop-color="#2a3f74"/></linearGradient>
  <radialGradient id="lamp" cx=".5" cy="0" r=".9"><stop stop-color="#fff6d8" stop-opacity=".32"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient>
  <clipPath id="win"><rect width="280" height="300" rx="8"/></clipPath></defs>
  <rect width="1280" height="800" fill="url(#wall)"/><ellipse cx="640" cy="0" rx="640" ry="380" fill="url(#lamp)"/>
  <g transform="translate(946 64)"><rect width="280" height="300" rx="8" fill="url(#night)"/><g clip-path="url(#win)">${buildings}
  ${repeat(13, (i) => `<rect x="0" y="${8 + i * 23}" width="280" height="${i % 4 === 3 ? 3 : 11}" fill="#c9cfdc" opacity="${i % 4 === 3 ? 0.3 : 0.78}"/>`)}</g>
  <rect width="280" height="300" rx="8" fill="none" stroke="#151a2c" stroke-width="12"/><path d="M140 0V300" stroke="#151a2c" stroke-width="6"/></g>
  <g transform="translate(190 150)"><circle r="58" fill="#f4f1e8" stroke="#151a2c" stroke-width="8"/>${repeat(12, (i) => `<path d="M0 -47V-38" stroke="#151a2c" stroke-width="4" transform="rotate(${i * 30})"/>`)}
  <path d="M0 6V-28" stroke="#151a2c" stroke-width="7" transform="rotate(359)"/><path d="M0 8V-42" stroke="#151a2c" stroke-width="5" transform="rotate(348)"/><path d="M0 10V-46" stroke="#e23535" stroke-width="2.5" transform="rotate(200)"/><circle r="5" fill="#151a2c"/></g>
  <g transform="translate(320 84) rotate(-6)"><rect width="170" height="140" fill="#f7f3ea" stroke="#151a2c" stroke-width="5"/><text x="85" y="36" font-size="28" font-weight="bold" text-anchor="middle" fill="#151a2c" font-family="Helvetica">KPI</text>
  <polyline points="20,62 60,74 90,68 120,106 148,122" fill="none" stroke="#e23535" stroke-width="7"/><path d="M136 110 L158 132 L130 134Z" fill="#e23535"/></g>
  <rect y="742" width="1280" height="58" fill="#181b2a"/>
  <g><path d="M86 610 Q40 520 70 470 Q96 540 100 600Z M104 600 Q96 500 140 450 Q150 530 118 604Z M96 606 Q60 560 30 560 Q50 600 92 618Z M112 606 Q150 560 176 566 Q156 606 116 618Z" fill="#3fa36b" stroke="#16331f" stroke-width="4"/>
  <path d="M60 610 H150 L138 740 H72Z" fill="#c76a3c" stroke="#16331f" stroke-width="5"/></g>
  <rect x="150" y="318" width="980" height="244" rx="10" fill="#566079" stroke="#1c2134" stroke-width="8"/>${fabric}<rect x="150" y="318" width="980" height="18" rx="6" fill="#8b93ad" stroke="#1c2134" stroke-width="4"/>
  ${note(206, 366, -8, "#ffe66b", scribble)}${note(300, 396, 6, "#ff9ec4", `<text x="37" y="48" font-size="26" font-weight="bold" text-anchor="middle" fill="#c2185b" font-family="Hiragino Sans GB">加油</text>`)}
  ${note(918, 372, 7, "#9ef2b8", scribble)}${note(1012, 404, -5, "#ffe66b", `<text x="37" y="47" font-size="24" font-weight="bold" text-anchor="middle" fill="#d22" font-family="Helvetica">!!!</text>`)}`;
  }
  function starPoly(cx, cy, n, r1, r2, rot = 0) {
    let d = "";
    for (let i = 0; i < 2 * n; i++) { const r = i % 2 ? r2 : r1, a = rot + (i * PI) / n; d += (i ? "L" : "M") + (cx + r * cos(a)).toFixed(1) + " " + (cy + r * sin(a)).toFixed(1); }
    return d + "Z";
  }
  const burstArt = `<path d="${starPoly(160, 160, 14, 154, 92)}" fill="#ffe14a" stroke="#e8471f" stroke-width="9"/><path d="${starPoly(160, 160, 14, 104, 62, 0.2)}" fill="#ff9a2e"/><circle cx="160" cy="160" r="44" fill="#fff6c4"/>`;
  const comic = (w, h, size, text, fill = "#fff23a") =>
    `<text x="${w / 2 + 7}" y="${h * 0.76 + 7}" font-size="${size}" font-weight="bold" text-anchor="middle" font-family="Hiragino Sans GB" fill="#e2261b" stroke="${INK}" stroke-width="${size * 0.17}" paint-order="stroke">${text}</text>` +
    `<text x="${w / 2}" y="${h * 0.76}" font-size="${size}" font-weight="bold" text-anchor="middle" font-family="Hiragino Sans GB" fill="${fill}" stroke="${INK}" stroke-width="${size * 0.12}" paint-order="stroke">${text}</text>`;
  const linesArt = repeat(44, (i) => {
    const a = (i * tau) / 44 + (i % 3) * 0.02, r1 = 120 + (i % 4) * 16, r2 = 200, w = 0.03 + (i % 2) * 0.015;
    return `<path d="M${200 + r1 * cos(a)} ${200 + r1 * sin(a)} L${200 + r2 * cos(a - w)} ${200 + r2 * sin(a - w)} L${200 + r2 * cos(a + w)} ${200 + r2 * sin(a + w)}Z" fill="#fff" opacity="${i % 2 ? 0.85 : 0.45}"/>`;
  });
  const zapArt = `<path d="M34 2 L12 34 H28 L22 58 L48 22 H32Z" fill="#ffe94a" stroke="#ff8a1f" stroke-width="3"/>`;

  art("bg", 1280, 800, bgArt(), 0.62);
  art("rage", 160, 160, glow("halo", "#ff2a14", "#ffb38a") + '<circle cx="80" cy="80" r="80" fill="url(#halo)"/>');
  art("lines", 400, 400, linesArt, 0.7);
  art("chair", 360, 340, chairArt, 0.8);
  art("torso", 320, 290, torsoArt);
  art("arm", 74, 216, armArt, 1.2);
  art("head", 260, 250, headArt);
  art("flush", 260, 250, flushArt);
  art("face", 260, 250, faceArt);
  art("grit", 260, 250, gritArt);
  art("yell", 260, 250, yellArt);
  art("vein", 70, 70, veinArt, 1.2);
  art("puff", 120, 100, puffArt, 0.8);
  art("desk", 1020, 304, deskArt, 0.8);
  art("deskCrack", 1020, 304, deskCrackArt, 0.8);
  art("stack", 180, 90, stackArt);
  art("mug", 100, 112, mugArt);
  art("monitor", 320, 292, monitorArt);
  art("monitorCrack", 320, 292, monitorCrackArt);
  art("keyboard", 280, 80, kbBody);
  art("kbL", 280, 80, kbLeft);
  art("kbR", 280, 80, kbRight);
  art("fist", 120, 120, fistArt, 1.1);
  const capKeys = ["Q", "W", "E", "Esc"].map((ch, i) => { art("cap" + i, 40, 40, keycap(ch), 1.4); return "cap" + i; });
  art("sheet", 90, 120, sheetArt);
  art("drop", 24, 24, dropArt, 1.4);
  art("sweat", 30, 40, sweatArt, 1.3);
  art("zap", 60, 60, zapArt);
  art("burst", 320, 320, burstArt, 0.8);
  art("peng", 300, 170, comic(300, 170, 130, "砰!"));
  art("dong", 220, 140, comic(220, 140, 100, "咚!"));
  art("hong", 380, 200, comic(380, 200, 160, "轰!!", "#ffffff"));
  art("ah", 640, 170, comic(640, 170, 116, "啊啊啊!!!"));
  art("flash", 32, 20, '<rect width="32" height="20" fill="#fff1e0"/>');

  // ───────────── layers (back → front) ─────────────
  L("bg", () => [640, 400], undefined, undefined, 0.35);
  L("rage", (t) => {
    const p = 0.5 + 0.5 * sin(t * 9);
    return child(body(t), 0, -120, 5.4 + 0.8 * p + 2.6 * bump(t, MEGA, 3) + 1.2 * bump(t, 1.24, 5), 0, 0.32 + 0.38 * smooth(t, 0.3, 3) + 0.3 * bump(t, MEGA, 2.5));
  });
  L("lines", (t) => [640, 300, 3.7, t * 0.9, (0.45 + 0.25 * sin(t * 40)) * windowed(t, 2.6, 3.5, 0.08) + 0.5 * windowed(t, 1.13, 1.42, 0.03)]);
  L("chair", (t) => { const b = body(t); return [640 + (b[0] - 640) * 0.4, 430 + (b[1] - 470) * 0.35]; });
  const shoulders = (t) => [child(body(t), -96, -52), child(body(t), 96, -52)];
  function armPose(t, side, back) {
    const [sL, sR] = shoulders(t), [fL, fR] = fists(t);
    const s = side < 0 ? sL : sR, f = side < 0 ? fL : fR;
    const vx = f[0] - s[0], vy = f[1] - s[1];
    const r = atan2(-vx, vy), len = hypot(vx, vy);
    const visible = overhead(t) === back ? 1 : 0;
    return [s[0], s[1], 1, r, visible, max(0.25, (len - 40) / 198)];
  }
  L("torso", body);
  for (const side of [-1, 1]) L("arm", (t) => armPose(t, side, true), 37, 12);
  const yellAmt = (t) => Math.min(1, windowed(t, 0.86, 1.52) + windowed(t, 2.56, 3.8) + impacts.slice(1, 5).reduce((s, im) => s + windowed(t, im.t - 0.1, im.t + 0.14, 0.03), 0));
  L("head", head, 130, 210);
  L("flush", (t) => [...head(t).slice(0, 4), 0.3 + 0.55 * smooth(t, 0.2, 3.0) + 0.15 * sin(t * 11) ** 2], 130, 210);
  L("face", head, 130, 210);
  L("grit", (t) => [...head(t).slice(0, 4), 1 - yellAmt(t)], 130, 210);
  L("yell", (t) => [...head(t).slice(0, 4), yellAmt(t)], 130, 210);
  L("vein", (t) => child(head(t), 72, -150, 1 + 0.28 * max(0, sin(t * 13)) ** 2 + 0.4 * bump(t, MEGA, 6), 0.1, smooth(t, 0.25, 0.45)));
  L("vein", (t) => child(head(t), -78, -118, 0.7 + 0.25 * max(0, sin(t * 13 + 1.7)) ** 2, -0.3, smooth(t, 2.1, 2.3)));
  // ear steam (stronger after the final smash) and a crown eruption
  for (const side of [-1, 1]) for (let k = 0; k < 7; k++) {
    L("puff", (t) => {
      const P = 0.9, start = 0.35 + (k * P) / 7 + (side > 0 ? P / 14 : 0);
      if (t < start) return [0, 0, 0, 0, 0];
      const u = ((t - start) % P) / P, strong = 1 + 0.9 * smooth(t, 3.1, 3.35);
      const ear = child(head(t), side * 100, -64);
      return [ear[0] + side * (16 + 105 * u) * strong, ear[1] - (18 + 150 * u) * strong, (0.32 + 0.85 * u) * (0.75 + 0.35 * (strong - 1)), side * u * 0.6, sin(PI * u) * 0.88];
    });
  }
  for (let k = 0; k < 6; k++) {
    L("puff", (t) => {
      const P = 0.7, start = MEGA + 0.02 + (k * P) / 6;
      if (t < start) return [0, 0, 0, 0, 0];
      const u = ((t - start) % P) / P, top = child(head(t), (k % 3 - 1) * 40, -205);
      return [top[0] + (k % 3 - 1) * 60 * u, top[1] - 200 * u, 0.5 + 1.1 * u, (k - 2.5) * 0.2 * u, sin(PI * u) * 0.92];
    });
  }
  L("desk", () => [640, 662]);
  L("deskCrack", (t) => [640, 662, 1 + 0.02 * bump(t, MEGA, 10), 0, step(t, MEGA - 0.001, MEGA + 0.02)]);
  L("stack", (t) => [1030, 520 - 10 * hop(t, 1.96, 0.16) - 10 * hop(t, 2.48, 0.16), 1, 0.02 * hop(t, 1.24)]);
  // mug: hops, then gets launched on the final smash
  L("mug", (t) => {
    if (t >= MEGA) { const u = t - MEGA; return [905 + 820 * u, 506 - 760 * u + 950 * u * u, 1, 9 * u]; }
    let y = 0, r = 0;
    for (const im of impacts.slice(0, 5)) { const a = im.side === 1 ? 32 : im.side === -1 ? 8 : 22; y -= a * hop(t, im.t, 0.22); r += 0.12 * (im.side || 1) * hop(t, im.t, 0.22); }
    return [905, 506 + y, 1, r];
  });
  function monitorPose(t) {
    let y = 0, r = 0;
    for (const im of impacts.slice(0, 5)) { const a = im.side === -1 ? 24 : im.side === 1 ? 10 : 26; y -= a * hop(t, im.t, 0.2); r -= 0.05 * hop(t, im.t, 0.2); }
    y -= 44 * hop(t, MEGA, 0.22);
    r -= 1.75 * easeIn(t, MEGA + 0.04, MEGA + 0.5);
    const fall = easeIn(t, MEGA + 0.28, MEGA + 0.85);
    return [234 - 150 * fall, 556 + y + 560 * fall, 1, r];
  }
  L("monitor", monitorPose, 64, 282);
  L("monitorCrack", (t) => [...monitorPose(t), step(t, 2.219, 2.24)], 64, 282);
  // keyboard → snapped halves
  L("keyboard", (t) => {
    if (t >= 1.24) return [0, 0, 0, 0, 0];
    if (t < 0.78) return [640, 545];
    const [l, r] = fistsRaw(t), m = mix(l, r, 0.5);
    const tilt = -0.16 * smooth(t, 1.0, 1.13) + 0.16 * easeIn(t, 1.13, 1.24) + 0.04 * sin(t * 30);
    return [m[0], m[1] - 2, 1, tilt];
  }, 140, 40);
  for (const side of [-1, 1]) {
    L(side < 0 ? "kbL" : "kbR", (t) => {
      if (t < 1.24) return [0, 0, 0, 0, 0];
      const start = [640 + side * 75, 545], rest = side < 0 ? [452, 549] : [812, 550], restRot = side < 0 ? -0.22 : 0.28;
      if (t >= MEGA) { const u = t - MEGA; return [rest[0] + side * 700 * u, rest[1] - 680 * u + 900 * u * u, 1, restRot + side * 8 * u]; }
      const u = out(t, 1.24, 1.66);
      let y = -110 * hop(t, 1.24, 0.42);
      for (const im of impacts.slice(1, 5)) if (im.side === side) y -= 34 * hop(t, im.t, 0.2);
      const p = mix(start, rest, u);
      return [p[0], p[1] + y, 1, restRot * u + side * 2.2 * hop(t, 1.24, 0.42)];
    }, side < 0 ? 75 : 215, 40);
  }
  for (const side of [-1, 1]) L("arm", (t) => armPose(t, side, false), 37, 12);
  for (const side of [-1, 1]) L("fist", (t) => {
    const f = fists(t)[side < 0 ? 0 : 1], r = armPose(t, side, false)[3], b = fistSquash(t, side);
    return [f[0], f[1], 1 + 0.14 * b, r, 1, 1 - 0.22 * b];
  });
  // flying debris
  const rand = random(1337);
  function spawn(n, t0, origin, vx, vy, g, life) {
    return Array.from({ length: n }, () => ({
      t0, x0: origin[0] + (rand() - 0.5) * origin[2], y0: origin[1],
      vx: vx[0] + rand() * (vx[1] - vx[0]), vy: vy[0] + rand() * (vy[1] - vy[0]), g, life,
      spin: (rand() - 0.5) * 22, r0: rand() * tau, k: rand(),
    }));
  }
  const flying = (p, t, extra = () => ({})) => {
    const u = t - p.t0;
    if (u < 0 || u > p.life) return [0, 0, 0, 0, 0];
    const e = extra(u);
    return [p.x0 + p.vx * u + (e.dx || 0), p.y0 + p.vy * u + 0.5 * p.g * u * u, e.k ?? 1, p.r0 + p.spin * u, 1 - step(u, p.life - 0.25, p.life), e.ky ?? e.k ?? 1];
  };
  const caps = [...spawn(16, 1.24, [640, 540, 160], [-560, 560], [-820, -420], 1750, 1.4), ...spawn(10, MEGA, [640, 545, 300], [-700, 700], [-900, -450], 1750, 1.4)];
  caps.forEach((p, i) => L(capKeys[i % 4], (t) => flying(p, t, () => ({ k: 0.85 + 0.4 * p.k }))));
  const sheets = [
    ...spawn(2, 1.24, [1030, 505, 60], [-280, 120], [-620, -420], 560, 2.4),
    ...spawn(1, 1.96, [1030, 505, 40], [-200, 180], [-560, -400], 560, 2.0),
    ...spawn(1, 2.48, [1030, 505, 40], [-260, 160], [-560, -420], 560, 2.0),
    ...spawn(9, MEGA, [1000, 500, 160], [-520, 360], [-860, -420], 560, 1.6),
  ];
  sheets.forEach((p) => L("sheet", (t) => flying(p, t, (u) => ({ dx: 34 * sin(5 * u + p.r0), k: 0.75 + 0.3 * p.k, ky: (0.75 + 0.3 * p.k) * cos(4.2 * u + p.r0) }))));
  const coffee = [...spawn(4, 1.24, [905, 478, 30], [-120, 160], [-420, -260], 1500, 0.8), ...spawn(12, MEGA, [915, 470, 40], [300, 1000], [-760, -300], 1500, 1.2)];
  coffee.forEach((p) => L("drop", (t) => flying(p, t, (u) => ({ k: 0.8 + 0.6 * p.k }))));
  const sweat = impacts.flatMap((im) => [-1, 1].map((s) => ({ s, ...spawn(1, im.t, [0, 0, 0], [200, 380], [-420, -250], 1400, 0.7)[0] })));
  sweat.forEach((p) => L("sweat", (t) => {
    const u = t - p.t0;
    if (u < 0 || u > p.life) return [0, 0, 0, 0, 0];
    const o = child(head(p.t0), p.s * 92, -96);
    return [o[0] + p.s * p.vx * u, o[1] + p.vy * u + 0.5 * p.g * u * u, 0.9, p.s * (0.4 + 2 * u), 1 - step(u, 0.5, 0.7)];
  }));
  for (let i = 0; i < 7; i++) {
    const a = (i * tau) / 7 + 0.3, t0 = i % 2 ? MEGA + 0.02 : 2.22;
    L("zap", (t) => {
      const u = t - t0;
      if (u < 0 || u > 0.55) return [0, 0, 0, 0, 0];
      const c = child(monitorPose(t), 96, -176);
      return [c[0] + cos(a) * (120 + 50 * u), c[1] + sin(a) * (80 + 40 * u), 0.8 + 0.5 * sin(u * 30) ** 2, a, sin(u * 45) > -0.3 ? 1 - step(u, 0.35, 0.55) : 0];
    });
  }
  // impact bursts, comic SFX, white flash
  for (const im of impacts) {
    const size = im.kind === "hong" ? 1.55 : im.kind === "peng" ? 1.05 : 0.55;
    L("burst", (t) => {
      if (t < im.t) return [0, 0, 0, 0, 0];
      return [im.x, im.y - 18, (0.25 + 0.85 * out(t, im.t, im.t + 0.09)) * size, im.t * 7 + (t - im.t) * 1.5, 1 - step(t, im.t + 0.12, im.t + 0.42)];
    });
  }
  const sfx = (key, t0, x, y, base, rot, hold = 0.62) => L(key, (t) => {
    if (t < t0) return [0, 0, 0, 0, 0];
    const g = out(t, t0, t0 + 0.1), wobble = 1 + 0.14 * sin(PI * step(t, t0 + 0.1, t0 + 0.32));
    return [x, y - 30 * step(t, t0, t0 + hold), (0.3 + 0.9 * g) * wobble * base, rot + 0.04 * sin((t - t0) * 30), 1 - step(t, t0 + hold, t0 + hold + 0.22)];
  });
  sfx("peng", 1.24, 450, 380, 1, -0.16);
  impacts.filter((im) => im.kind === "dong").forEach((im) => sfx("dong", im.t, im.x + im.side * 70, 410, 0.85, im.side * 0.18, 0.4));
  sfx("ah", 2.62, 640, 92, 0.9, -0.04, 0.9);
  sfx("hong", MEGA, 640, 660, 1.3, 0.06, 1.0);
  L("flash", (t) => [640, 400, 42, 0, 0.32 * windowed(t, 1.24, 1.36, 0.01) + 0.8 * (t >= MEGA ? 1 - step(t, MEGA + 0.02, MEGA + 0.3) : 0), 42]);

  const posterBody = `<defs><radialGradient id="pbg" cx=".5" cy=".42" r=".6"><stop stop-color="#ff7a4a"/><stop offset=".6" stop-color="#e2261b"/><stop offset="1" stop-color="#6a0d14"/></radialGradient></defs>
  <circle cx="100" cy="100" r="97" fill="url(#pbg)"/>
  <g transform="translate(100 104) scale(.5) translate(-160 -160)" opacity=".9">${burstArt}</g>
  <g transform="translate(-14 4) scale(.6)"><g transform="translate(40 60)">${puffArt}</g><g transform="translate(260 60) scale(-1 1) translate(-120 0)">${puffArt}</g></g>
  <g transform="translate(26 30) scale(.56)">${headArt}<g opacity=".78">${flushArt}</g>${faceArt}${yellArt}</g>
  <g transform="translate(124 18) scale(.62)">${veinArt}</g>
  <g transform="translate(128 112) rotate(-28) scale(.56)">${fistArt}</g>
  <g transform="translate(20 132) rotate(-20) scale(.75)">${keycap("Q")}</g><g transform="translate(46 160) rotate(18) scale(.62)">${keycap("Esc")}</g>`;
  poster(posterBody);
}
