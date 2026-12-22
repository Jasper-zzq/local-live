import { sin, cos, PI, repeat, random, skyStars, smooth, out, step, grad, glow, star, child } from "./stage.mjs";

export const seconds = 5.9;
export function draw({ art, layer, light, poster }) {
  const rand = random(913);
  light("foam", "#26e8ff", "#ffffff");
  art(
    "night",
    1280,
    800,
    grad("night", ["#040b2b", "#222273", "#05b2ce", "#164983", "#010d28"]) +
      glow("h", "#23bdee", "#c9fbff") +
      `<rect width="1280" height="800" fill="url(#night)"/>
      <ellipse cx="702" cy="522" rx="646" ry="334" fill="url(#h)"/>${skyStars(1280, 518, 420)}`,
    0.8,
  );
  layer("night", (t) => [640, 400, 1.03 + 0.02 * sin(t)]);
  art(
    "veil",
    1650,
    480,
    grad("veil", ["#01e7fb:0", "#53fef2:.12", "#46ffce:.7", "#63f6ff:0"]) +
      repeat(
        165,
        (i) =>
          `<rect x="${10 * i}" y="${52 + 86 * sin(i * 0.057) + 22 * sin(i * 0.13)}" width="11" height="${266 + rand() * 58}" opacity="${0.3 + rand() * 0.7}" fill="url(#veil)"/>`,
      ),
    0.58,
  );
  layer("veil", (t) => [670 - 57 * t, 105 + sin(1.7 * t) * 40, 1, -0.15, 0.8]);
  layer("veil", (t) => [440 + 74 * t, 77 + cos(t) * 20, 1, 0.12, 0.53]);
  art(
    "moon",
    270,
    270,
    glow("m", "#82e4ff") +
      grad("rock", ["#ffffff", "#92f6ff"]) +
      `<circle cx="135" cy="135" r="135" fill="url(#m)"/><circle cx="135" cy="135" r="71" fill="url(#rock)"/>
    <circle cx="135" cy="135" r="79" stroke="#c5ffff" fill="none" opacity=".42"/>
    ${repeat(12, (i) => `<circle cx="${135 + 45 * cos(i * 3.6)}" cy="${135 + 48 * sin(i * 3.6)}" r="${4 + rand() * 10}" fill="#ffffff" opacity=".25"/>`)}`,
  );
  layer("moon", (t) => [945 - 30 * t, 210 - 28 * smooth(t, 0, 3), 1]);
  art(
    "ice",
    1600,
    240,
    repeat(22, (i) => {
      const h = 186 - rand() * 105;
      return `<g transform="translate(${73 * i} 223)"><path d="M-80 0L0 -${h}L111 0" fill="#305790"/><path d="M-80 0L0 -${h}L-9 -${h * 0.37}L-38 -50Z" fill="#93ccea"/><path d="M0 -${h}l43 ${h * 0.4} -32 -17 -10 25 -15 -20 -20 29Z" fill="#c3ecfc"/></g>`;
    }),
    0.7,
  );
  layer("ice", (t) => [900 - 32 * t, 482, 1, 0, 0.62]);
  const sea =
    grad("surf", ["#42edff", "#1367a2", "#031845", "#040e21"]) +
    `<rect width="1520" height="360" fill="url(#surf)"/>${repeat(230, (i) => {
      const x = rand() * 1520,
        y = rand() * 330;
      return `<path d="M${x} ${y}h${24 + rand() * 100}" stroke="${i % 3 ? "#8aefff" : "#074471"}" stroke-width="${rand() * 4}" opacity="${0.08 + rand() * 0.45}"/>`;
    })}`;
  art("sea", 1520, 360, sea, 0.75);
  layer("sea", (t) => [766 - 24 * t, 676 + 4 * sin(t * 2)]);
  art(
    "reflection",
    250,
    205,
    repeat(
      50,
      (i) =>
        `<ellipse cx="${110 + sin(i * 7) * 27}" cy="${4 * i}" rx="${16 + rand() * 70}" ry="${rand() * 2}" fill="#caffff" opacity="${1 - i / 50}"/>`,
    ),
  );
  layer("reflection", (t) => [932 - 28 * t, 600, 1 + 0.13 * sin(4 * t)]);
  const whale =
    grad("skin", ["#38e9ff", "#0e6ace", "#0a2669", "#26328b", "#6e58cf"]) +
    grad("belly", ["#faffff", "#80dfff", "#b4a7fb"]) +
    `<path d="M21 174Q70 139 132 89L139 54Q159 45 188 64C302 4 490 -3 576 85C627 147 512 223 361 211Q152 175 23 204Z" fill="url(#skin)" stroke="#9fffff" stroke-width="4"/>
    <path d="M18 195Q145 145 311 171Q519 199 588 107Q600 157 513 189Q419 229 286 200Q138 174 22 204Z" fill="url(#belly)"/>
    ${repeat(6, (i) => `<path d="M${380 - 14 * i} ${183 + 4 * i}Q${511 - 9 * i} ${187 + 5 * i} 580 ${120 + i * 4}" fill="none" stroke="#336eb2" opacity=".75" stroke-width="2"/>`)}
    <path d="M155 92Q318 -6 504 55Q339 23 155 92" fill="#69fbff" opacity=".65"/>
    <path d="M473 142Q558 136 586 109" fill="none" stroke="#061f57" stroke-width="5"/>
    <circle cx="446" cy="141" r="10" fill="#080f31" stroke="#68ecff" stroke-width="2"/><circle cx="449" cy="138" r="3" fill="#fff"/>
    ${repeat(67, (i) => `<circle cx="${139 + rand() * 389}" cy="${81 + rand() * 45}" fill="#c2f9ff" opacity="${0.22 + 0.65 * rand()}" r="${0.6 + rand() * 2.3}"/>`)}
    <path d="M180 122L237 75 299 105 361 61 432 83" stroke="#93deff" stroke-width="1.4" fill="none"/>
    ${[
      [180, 122],
      [237, 75],
      [299, 105],
      [361, 61],
      [432, 83],
    ]
      .map(([x, y]) => star(x, y, 11))
      .join("")}`;
  art("whale", 610, 230, whale, 1.3);
  const tail =
    grad("fin", ["#5afcff", "#1a68d7", "#0e207a"]) +
    '<path d="M218 115C183 78 168 11 20 15Q97 43 121 114Q38 116 10 220Q106 179 144 181Q192 168 218 142Z" fill="url(#fin)" stroke="#8bf5ff" stroke-width="4"/><path d="M196 130Q131 124 51 187Q125 105 196 130" fill="#6ae8ff"/>';
  art("tail", 225, 230, tail, 1.2);
  art(
    "flipper",
    226,
    131,
    grad("f", ["#2a97eb", "#042a7c", "#766bea"]) +
      '<path d="M208 11Q179 0 129 44C66 103 46 105 7 121Q114 138 192 76Q223 51 218 34" fill="url(#f)" stroke="#91e7fe" stroke-width="3"/><path d="M172 43Q103 97 73 103Q100 105 172 43" fill="#9beffd"/>',
  );
  const leap = (t) => {
    const p = step(t, 0.4, 5.35),
      arc = 4 * p * (1 - p);
    return [247 + 786 * p, 859 - 552 * arc, 0.67 + 0.48 * arc, (p - 0.5) * 1.97 - 0.045, 1];
  };
  function spray(x, start, amount) {
    layer("foam", (t) => [x, 578, 4, 0, Math.max(0, sin(step(t, start, start + 1.65) * Math.PI)) * 0.86, 2]);
    for (let i = 0; i < amount; i++) {
      const vx = (rand() - 0.5) * 598,
        vy = 260 + rand() * 460,
        size = 0.25 + rand() * 0.6,
        delay = start + rand() * 0.45;
      layer("spark", (t) => {
        const p = t - delay;
        return [
          x + p * vx,
          615 - p * vy + 388 * p * p,
          size * 0.55,
          Math.atan2(vy - 776 * p, vx),
          smooth(p, 0, 0.14) * smooth(p, 1.65, 0.9),
          size * (0.8 + Math.abs(vy - 776 * p) / 185),
        ];
      });
    }
  }
  spray(334, 0.4, 38);
  layer("tail", (t) => child(leap(t), -260, 73, 1, 0.36 * sin(t * 4.4)), 202, 134);
  layer("flipper", (t) => child(leap(t), 75, 5, -0.88, 0.3 * cos(3 * t), 0.85, 0.75), 210, 20);
  layer("whale", leap, 300, 116);
  layer("flipper", (t) => child(leap(t), 73, 45, 1, 0.58 * cos(2.45 * t) - 0.1), 209, 21);
  for (let i = 0; i < 22; i++) {
    const birth = 1.1 + rand() * 2.6,
      dx = rand() * 448 - 169;
    layer("star", (t) => {
      const u = step(t, birth, birth + 1.1);
      return child(leap(birth), dx, 75 + 210 * u * u, 0.15 + 0.45 * sin(PI * u), u * 2, sin(PI * u));
    });
  }
  spray(974, 4.06, 53);
  art(
    "crest",
    1600,
    196,
    grad("water", ["#6ef9ff", "#1157a0", "#02123d"]) +
      `<path d="M0 34 ${repeat(16, (i) => `q45 -${35 + (i % 4) * 7} 100 0 `)}V196H0Z" fill="url(#water)" stroke="#afffff" stroke-width="6"/>${repeat(120, (i) => `<path d="M${rand() * 1600} ${rand() * 119 + 40}q32 -10 74 -2" stroke="#7aefff" opacity=".28" fill="none" stroke-width="3"/>`)}`,
    0.7,
  );
  layer("crest", (t) => [796 + 135 * sin(t * 1.27), 714 + 17 * cos(t * 3)]);
  layer("crest", (t) => [800 - 142 * sin(t * 0.9), 789 + 18 * sin(4 * t), 1.22, 0, 0.85]);
  poster(
    `<g transform="rotate(-23 100 100)"><g transform="translate(0 53) scale(.21)">${tail}</g><g transform="translate(32 61) scale(.27)">${whale}</g></g>${star(72, 40, 17, "#63ffff")}${star(151, 147, 12)}`,
  );
}
