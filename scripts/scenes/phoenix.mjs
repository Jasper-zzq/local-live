import { sin, cos, PI, tau, repeat, random, cap, smooth, out, step, grad, glow, star, child } from "./stage.mjs";

export const seconds = 5.8;
export function draw({ art, layer, light, poster }) {
  const rand = random(450);
  const gold = grad("gold", ["#fffbd6", "#ffdb4d", "#f76307", "#ff3031", "#940727"]);
  const plume =
    gold +
    grad("core", ["#720527", "#f9270a", "#ffb31e", "#fffabc"], true) +
    `<path d="M9 54C92 32 153 11 274 43Q373 57 460 5C397 110 255 118 124 85Q58 73 10 78Z" fill="url(#core)" stroke="#ffd144" stroke-width="3"/>
      <path d="M25 59C136 1 248 105 426 36Q324 98 181 66Q68 45 25 59" fill="#fff5a6"/>
      <path d="M141 73Q257 129 377 75Q294 143 141 73" fill="#ff3b1c"/>
      <path d="M272 70Q335 70 378 51Q330 100 272 70" fill="#ef5100"/><path d="M301 72L347 65L315 79Z" fill="#ffe65b"/>`;
  art("feather", 470, 120, plume);
  art(
    "night",
    1280,
    800,
    grad("sky", ["#100720", "#4a0624", "#b7170d", "#380514"]) +
      glow("sun", "#fe4c04", "#fff9a0") +
      `<rect width="1280" height="800" fill="url(#sky)"/><ellipse cx="640" cy="435" rx="614" ry="477" fill="url(#sun)"/>
    ${repeat(32, (i) => `<path d="M640 414L${i * 60 - 300} 800L${i * 67 - 295} 800Z" fill="#ff9739" opacity=".08"/>`)}`,
    0.65,
  );
  layer("night", (t) => [640, 400, 1.04, 0, 0.84]);
  light("fire", "#ff6906", "#fffd7f");
  art(
    "sun",
    640,
    640,
    `<g fill="none" stroke="#ffe88b">
    <circle cx="320" cy="320" r="238" stroke-width="2"/><circle cx="320" cy="320" r="225" stroke-width="5" stroke-dasharray="82 9 4 7"/>
    <circle cx="320" cy="320" r="199" stroke-width="1.5"/>
    ${repeat(48, (i) => `<g transform="rotate(${i * 7.5},320,320)"><path d="M310 95L320 ${i % 4 ? 51 : 9}L330 95" stroke-width="2.5"/><path d="M318 77L320 48L322 77Z" fill="#fff6cb"/></g>`)}
    </g>`,
  );
  layer("sun", (t) => [
    640,
    385,
    0.28 + 0.91 * out(t, 0.66, 2.55) + 0.07 * sin(t * 3),
    t * 0.41,
    0.68 * out(t, 0.74, 2.15),
  ]);
  layer("fire", (t) => [640, 422, 1 + 5 * out(t, 0.12, 1.9), 0, 0.88]);
  art(
    "flame",
    120,
    416,
    grad("fl", ["#f41108:0", "#fc310c", "#ff8812", "#fffa71"]) +
      '<path d="M46 415C-56 238 76 227 16 64Q113 175 60 236Q111 177 95 61C150 223 50 282 90 409Z" fill="url(#fl)"/><path d="M36 413Q28 385 64 300Q54 344 72 407Z" fill="#ffffbe"/>',
  );
  for (let i = 0; i < 33; i++) {
    const h = 0.3 + rand() * 0.9,
      x = i * 43 - 42;
    layer(
      "flame",
      (t) => [
        x + 21 * cos(t * 4 + i),
        842,
        0.65 + 0.66 * h,
        0.21 * sin(3 * t + i),
        0.72,
        h * (0.63 + 0.14 * sin(t * 8 + i) + 0.36 * smooth(t, 4.35, 5.4)),
      ],
      60,
      400,
    );
  }
  const bird = (t) => {
    const arrive = out(t, 0.55, 2.24),
      rise = smooth(t, 4.7, 5.73);
    return [
      640,
      931 - 570 * arrive + 29 * sin(4 * t) - 657 * rise,
      0.38 + 0.63 * arrive + 0.11 * sin(2 * t) + 0.45 * rise,
      0,
      arrive,
    ];
  };
  // Each long tail feather has its own root rotation and tip sway.
  for (let i = -4; i <= 4; i++)
    layer(
      "feather",
      (t) =>
        child(
          bird(t),
          0,
          39,
          1.11 - 0.082 * Math.abs(i),
          PI * 0.5 + i * 0.157 + 0.13 * sin(3.4 * t + i * 0.61),
          0.95,
          0.74,
        ),
      14,
      68,
    );
  for (const side of [-1, 1]) {
    // Fan the primaries first, followed by a shorter row of coverts.
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 10; i++) {
        layer(
          "feather",
          (t) => {
            const a = out(t, 0.69 + 0.034 * i, 2.1 + 0.034 * i);
            const beat = sin((t - 1.26) * 4.2 - i * 0.095 - row * 0.25) * 0.24;
            const angle = (-1.34 + a * (0.61 + i * 0.124) + beat - 0.36 * smooth(t, 4.35, 5.26)) * side;
            const span = (1.16 - 0.021 * i - 0.39 * row + 0.065 * cos(i * 0.94)) * (0.4 + 0.6 * a);
            return child(
              bird(t),
              side * (30 + 28 * a),
              -15 + row * 12,
              span * side,
              angle,
              0.99,
              0.92 - 0.22 * row,
            );
          },
          12,
          66,
        );
      }
  }
  const body =
    gold +
    grad("chest", ["#fffbd6", "#ffd837", "#ff6214", "#b6001d"]) +
    `<path d="M117 67Q183 98 187 183Q189 245 122 332Q31 246 57 160Q92 113 79 79Z" fill="url(#chest)" stroke="#fff49b" stroke-width="4"/>
    <path d="M113 97Q51 111 48 167Q23 230 7 231Q47 244 76 199Q32 264 37 269Q91 244 111 205L133 168Z" fill="url(#gold)" stroke="#ffe082" stroke-width="4"/>
    <path d="M133 96Q234 153 218 219Q201 188 169 181L213 260L160 218L151 263Q166 165 90 142Z" fill="url(#gold)" stroke="#ffeda0" stroke-width="4"/>
    <path d="M98 141Q152 200 117 281Q67 222 98 141" fill="#fff5ae"/><path d="M115 165Q137 216 114 243Q94 198 115 165" fill="#fff"/>
    <path d="M52 71Q51 45 117 48Q178 32 198 6Q194 43 141 61L231 43Q204 92 143 84L206 117Q168 133 131 118L155 155Q82 137 68 95L44 92Z" fill="url(#gold)" stroke="#ffef94" stroke-width="4"/>
    <path d="M72 72Q18 59 12 110Q38 90 73 100L86 92Z" fill="#ffcd40" stroke="#fffbbc" stroke-width="4"/>
    <path d="M64 63Q80 69 105 55Q83 85 64 63Z" fill="#48031e"/><circle cx="82" cy="67" r="3.5" fill="white"/>`;
  art("body", 240, 340, body, 1.3);
  layer("body", bird, 118, 166);
  layer("star", (t) => child(bird(t), -2, 34, 0.63 + 0.4 * cos(t * 5), t * 1.6));
  for (let i = 0; i < 46; i++) {
    const x = rand() * 1310,
      s = 0.2 + rand() * 0.6,
      u = rand(),
      speed = 0.21 + rand() * 0.3;
    layer(i % 5 ? "spark" : "star", (t) => {
      const p = (u + speed * t) % 1;
      return [
        x + 90 * sin(t * 1.9 + i) + 83 * p,
        839 - p * 900,
        0.58 * s,
        0.76 * sin(t * 2.6 + i),
        0.84 * sin(p * PI),
        s * 1.36,
      ];
    });
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24;
    layer("fire", (t) => {
      const u = step(t, 1.1, 2.42);
      return [640 + cos(a) * 504 * u, 384 + sin(a) * 341 * u, 0.95, a, sin(u * PI), 0.11];
    });
  }
  layer("fire", (t) => [
    640,
    335,
    6.5,
    0,
    0.76 * (Math.exp(-((t - 1.43) ** 2) * 28) + Math.exp(-((t - 5.1) ** 2) * 20)),
    6.3,
  ]);
  poster(
    `<g transform="translate(100,85) scale(.19)">${[-1, 1].map((s) => repeat(6, (i) => `<g transform="scale(${s} 1) rotate(${i * 14 - 46}) translate(0 -66)">${plume}</g>`)).join("")}</g><g transform="translate(58 44) scale(.35)">${body}</g>`,
  );
}
