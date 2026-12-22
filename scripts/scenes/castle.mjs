import {
  sin,
  cos,
  PI,
  tau,
  repeat,
  random,
  cap,
  step,
  smooth,
  out,
  grad,
  glow,
  star,
  skyStars,
} from "./stage.mjs";

export const seconds = 6.4;
export function draw({ art, layer, light, poster }) {
  const rand = random(6041);
  light("gold", "#ff8e38", "#fffec0");
  art(
    "twilight",
    1280,
    800,
    grad("sky", ["#070923", "#181451", "#44248c", "#79359b", "#fe99bb", "#3c258b"]) +
      glow("shine", "#a74dfb", "#ffc5ff") +
      `<rect width="1280" height="800" fill="url(#sky)"/><ellipse cx="640" cy="444" rx="652" ry="384" fill="url(#shine)"/>${skyStars(1280, 542, 493)}`,
    0.8,
  );
  layer("twilight", (t) => [640, 400, 1.1 - 0.08 * smooth(t, 1, 5)]);
  art(
    "horizon",
    1430,
    250,
    repeat(46, (i) => {
      const h = 27 + rand() * 89;
      return `<g transform="translate(${i * 31},${134 - h})"><rect width="44" height="250" fill="#29145a"/><path d="M-3 0L14 -29L38 0" fill="#29145a"/>
      ${repeat(8, (j) => `<rect x="${6 + (j % 2) * 14}" y="${8 + Math.floor(j / 2) * 21}" width="6" height="9" fill="${j % 3 ? "#ffb3ab" : "#a046bc"}"/>`)}</g>`;
    }),
    0.8,
  );
  layer("horizon", (t) => [640, 530, 1.13 - 0.12 * step(t, 1, 6), 0, 0.7]);
  const stone =
    grad("wall", ["#8761af", "#ffe1dd", "#e4acdc", "#b16ac2", "#5f3ba1"], true) +
    grad("cap", ["#2a1d65", "#8efaff", "#8b75ff", "#5237bb", "#211044"], true) +
    grad("l", ["#fffeab", "#ffa557", "#e8466f"]);
  const arch = (
    x,
    y,
    w,
    h,
  ) => `<g transform="translate(${x} ${y})"><path d="M0 ${h}V${w * 0.68}Q1 7 ${w * 0.5} 0Q${w - 1} 7 ${w} ${w * 0.68}V${h}Z" fill="url(#l)" stroke="#743692" stroke-width="3"/>
    <path d="M${w / 2} 6V${h}M2 ${h * 0.57}H${w - 2}" stroke="#fff5bb" stroke-width="2"/></g>`;
  const tower =
    stone +
    `<path d="M89 40V5" stroke="#fddd91" stroke-width="4"/><path d="M90 4L145 18L90 29Z" fill="#ff4a92" stroke="#ffdeb8" stroke-width="2"/>
    <rect x="30" y="180" width="120" height="362" fill="url(#wall)" stroke="#5c3296" stroke-width="3"/>
    <path d="M7 200Q66 130 89 35Q118 143 172 200Z" fill="url(#cap)" stroke="#ffdc8a" stroke-width="4"/>
    <path d="M45 194Q77 120 89 35Q108 151 137 194M61 115H117M43 159H140" fill="none" stroke="#fff1af" stroke-width="2"/>
    <rect x="12" y="198" width="155" height="15" rx="5" fill="#703996" stroke="#ffea93" stroke-width="4"/>
    ${repeat(3, (i) => arch(40 + 35 * i, 231, 26, 64))}
    <path d="M19 316H160L141 334H35Z" fill="url(#cap)" stroke="#ffe9a7" stroke-width="4"/>
    ${repeat(2, (i) => arch(47 + 49 * i, 354, 34, 84))}
    <rect x="24" y="467" width="132" height="18" fill="#7748a1" stroke="#ffd482" stroke-width="4"/>
    ${star(90, 37, 16, "#fff5c0")}`;
  const hall =
    stone +
    `<rect x="14" y="78" width="450" height="193" fill="url(#wall)" stroke="#ffcfe3" stroke-width="4"/>
    <path d="M1 113L76 16H401L480 113Z" fill="url(#cap)" stroke="#ffdf93" stroke-width="4"/>
    <path d="M148 123L240 16L332 123V273H148Z" fill="url(#wall)" stroke="#fff1cf" stroke-width="4"/>
    <path d="M133 128L240 4L346 128" fill="none" stroke="#ffa849" stroke-width="12"/>
    <circle cx="240" cy="94" r="28" fill="#440e6b" stroke="#fff5a8" stroke-width="4"/>
    ${star(240, 94, 25, "#ffcf65")}
    ${[37, 89, 355, 407].map((x) => arch(x, 144, 34, 80)).join("")}
    ${arch(193, 138, 94, 134)}`;
  art("tower", 180, 540, tower, 1.24);
  art("gate", 480, 275, hall, 1.3);
  // Multiple staggered shells. A rising comet ignites separate core, ray and falling ember layers.
  const colors = ["#ef459c", "#65e9ff", "#ffc147", "#b291ff"];
  for (const [i, color] of colors.entries()) {
    light("burst" + i, color, "#fffaf1");
    art(
      "rays" + i,
      400,
      400,
      repeat(47, (j) => {
        const r = 135 + rand() * 59;
        return `<g transform="translate(200 200) rotate(${(360 * j) / 47})">
        <path d="M0 -24Q-4 -${r * 0.62} 2 -${r - 7}" stroke="${color}" stroke-width="${1 + rand() * 3}" fill="none"/>
        <path d="M0 -${r * 0.78}L2 -${r}" stroke="#fff6de" stroke-width="2"/>
        <circle cy="-${r}" cx="2" r="3.8" fill="white"/></g>`;
      }),
      1,
    );
    art(
      "dust" + i,
      440,
      440,
      repeat(74, (j) => {
        const a = j * 2.4,
          r = 111 + rand() * 99;
        return `<circle cx="${220 + cos(a) * r}" cy="${220 + sin(a) * r}" r="${2 + rand() * 3}" fill="${j % 3 ? color : "#ffffff"}"/>`;
      }),
    );
  }
  const shells = [
    [260, 224, 1.14, 2, 1],
    [942, 194, 1.62, 1, 1.11],
    [1105, 336, 2.42, 3, 0.77],
    [500, 125, 2.6, 0, 0.85],
    [161, 372, 3.12, 1, 0.86],
    [826, 138, 3.53, 2, 0.92],
    [387, 232, 4.05, 3, 1.15],
    [1010, 250, 4.61, 0, 1.42],
    [236, 198, 4.92, 2, 1.16],
    [649, 179, 5.31, 1, 1.28],
  ];
  for (const [x, y, at, id, size] of shells) {
    layer("burst" + id, (t) => {
      const u = step(t, at - 0.7, at);
      return [
        x + (640 - x) * 0.45 * (1 - u),
        627 + (y - 627) * (u * 1.65 - 0.65 * u * u),
        0.105,
        (640 - x) * -0.00093,
        sin(u * PI),
        0.7,
      ];
    });
    layer("burst" + id, (t) => [x, y, 4.1 * size, 0, Math.exp(-((t - at) ** 2) * 37) * 0.59]);
    layer("rays" + id, (t) => {
      const u = step(t, at, at + 1.1);
      return [
        x,
        y + u * u * 48,
        size * (0.03 + 0.97 * out(u)),
        0.05 * u,
        smooth(u, 0, 0.07) * smooth(u, 0.86, 0.34),
      ];
    });
    layer("dust" + id, (t) => {
      const u = step(t, at, at + 1.49);
      return [
        x,
        y + 171 * u * u,
        size * (0.33 + 0.87 * out(u)),
        0.07 * u,
        smooth(u, 0.08, 0.32) * smooth(u, 1, 0.51) * (0.87 + 0.13 * sin(40 * t)),
      ];
    });
  }
  const scale = (t) => 0.78 + 0.22 * smooth(t, 0.1, 3.1) - 0.09 * smooth(t, 3.84, 6.4);
  const turrets = [
    [0, 1.04, 0.19],
    [-184, 0.74, 0.45],
    [184, 0.74, 0.55],
    [-85, 0.83, 0.72],
    [85, 0.83, 0.82],
    [-276, 0.5, 1.02],
    [276, 0.5, 1.14],
    [-140, 0.61, 1.32],
    [140, 0.61, 1.49],
  ];
  for (const [dx, s, start] of turrets) {
    layer(
      "tower",
      (t) => [
        640 + dx * scale(t),
        620 + 470 * (1 - out(t, start, start + 1.3)),
        s * scale(t),
        0,
        smooth(t, start, start + 0.4),
      ],
      90,
      536,
    );
    layer("star", (t) => [
      640 + dx * scale(t),
      620 - 499 * s * scale(t),
      0.88 + 0.44 * sin(5 * t + dx),
      t * 1.43,
      0.84 * smooth(t, start + 1.21, start + 1.46),
    ]);
  }
  layer("gate", (t) => [640, 632 + 250 * (1 - out(t, 1.55, 2.73)), scale(t)], 240, 268);
  layer("gold", (t) => [640, 583, 2.3, 0, smooth(t, 2.42, 3) * (0.65 + 0.33 * sin(3 * t))]);
  art(
    "water",
    1280,
    185,
    grad("water", ["#502487", "#200e4e", "#110f32"]) +
      `<rect width="1280" height="185" fill="url(#water)"/>${repeat(360, (i) => `<path d="M${rand() * 1280} ${rand() * 180}h${10 + rand() * 61}" stroke="${i % 3 ? "#fab4ff" : "#85ebff"}" stroke-width="2" opacity="${0.08 + rand() * 0.32}"/>`)}`,
  );
  layer("water", (t) => [640 + 26 * sin(t * 2), 716, 1.11, 0, 0.99]);
  layer("gate", (t) => [640, 617, scale(t), 0, 0.37 * smooth(t, 2, 3), -0.58], 240, 268);
  for (const [x, y, at, id] of shells)
    layer("burst" + id, (t) => [
      x + 13 * sin(t * 5),
      689,
      1 + sin(t * 7) * 0.1,
      0,
      0.54 * sin(PI * step(t, at, at + 1.58)),
      1.2,
    ]);
  art(
    "ripple",
    430,
    166,
    repeat(
      82,
      (i) =>
        `<ellipse fill="#ffe0c4" opacity="${rand() * 0.6}" cx="${90 + rand() * 250}" cy="${rand() * 166}" rx="${17 + rand() * 62}" ry="1.6"/>`,
    ),
  );
  layer("ripple", (t) => [640, 705, 1 + 0.08 * cos(t * 3), 0, smooth(t, 1.48, 2.66)]);
  art("petal", 46, 35, '<path d="M2 27Q6 3 44 5Q36 38 2 27Z" fill="#ff9ecb" stroke="#ffe7fe" stroke-width="2"/>');
  for (let i = 0; i < 33; i++) {
    const x = rand() * 1440,
      y = rand(),
      v = 0.1 + rand() * 0.24;
    layer("petal", (t) => [
      x - 55 * t + 89 * sin(t * 2 + y * 9),
      ((y + v * t) % 1) * 980 - 108,
      0.26 + (i % 4) * 0.17,
      t * 2 + i,
      0.81,
      sin(t * 6 + i) * 0.59,
    ]);
  }
  poster(
    `<g transform="translate(0 17) scale(.32)">${[26, 355, 190].map((x, i) => `<g transform="translate(${x},${i === 2 ? 0 : 105}) scale(${i === 2 ? 1 : 0.79})">${tower}</g>`).join("")}<g transform="translate(66 267)">${hall}</g></g>${star(45, 24, 21, "#ffe875")}${star(148, 31, 17)}`,
  );
}
