import { sin, cos, PI, repeat, random, step, smooth, out, grad, glow, child, star } from "./stage.mjs";

export const seconds = 6.1;
export function draw({ art, layer, light, poster }) {
  const rand = random(7731);
  light("light", "#ff9e38", "#fffbd6");
  const sunset =
    grad("sky", ["#262352", "#a96392", "#ffa660", "#ffdda3", "#5c4869"]) + glow("sun", "#fff6a6", "#ffffec");
  art(
    "dawn",
    1280,
    800,
    sunset +
      `<rect width="1280" height="800" fill="url(#sky)"/><circle cx="406" cy="314" r="343" fill="url(#sun)"/><circle cx="406" cy="314" r="134" fill="#fff8cc"/>`,
    0.75,
  );
  layer("dawn", (t) => [591 + 17 * t, 400, 1.12]);
  art(
    "alps",
    1728,
    500,
    repeat(13, (i) => {
      const h = 191 + rand() * 254;
      return `<g transform="translate(${144 * i} 497)"><path d="M-205 0L-69 -${h * 0.65}L0 -${h}L111 -${h * 0.44}L238 0" fill="#88658b"/>
    <path d="M0 -${h}L-9 -${h * 0.57}L32 -${h * 0.41}L-12 -${h * 0.32}L78 0H238Z" fill="#59416e"/>
    <path d="M0 -${h}L-76 -${h * 0.61}L-39 -${h * 0.73}L-27 -${h * 0.61}L-2 -${h * 0.75}L40 -${h * 0.66}L65 -${h * 0.68}Z" fill="#ffd8b2"/></g>`;
    }),
    0.75,
  );
  layer("alps", (t) => [456 + 54 * t, 547, 1, 0, 0.81]);
  const cloud =
    grad("cloud", ["#fff4d5", "#ffe6ba", "#f8ae87", "#bd7491"]) +
    repeat(
      15,
      (i) =>
        `<ellipse cx="${55 + i * 31}" cy="${113 + 21 * cos(i * 1.15)}" rx="54" ry="${37 + rand() * 20}" fill="url(#cloud)"/>`,
    );
  art("cloud", 545, 200, cloud, 0.75);
  for (let i = 0; i < 11; i++) {
    const y = 80 + rand() * 376;
    layer("cloud", (t) => [i * 177 - 406 + 72 * t, y, 1.26, 0, 0.61, 0.13 + (i % 3) * 0.14]);
  }
  art(
    "balloon",
    150,
    208,
    grad("b", ["#fd8272", "#a43b61"]) +
      `<path d="M66 164V193H89V163M44 133L70 190M114 133L86 187" fill="#582547" stroke="#46183a" stroke-width="3"/>
    <path d="M64 160C-32 59 8 7 75 7C153 7 169 82 90 160Z" fill="url(#b)"/>
    <path d="M72 160C20 75 38 24 68 8Q47 60 76 160M83 160C135 75 120 24 83 8Q105 60 78 160" fill="#ffdf8b"/>
    <path d="M20 99Q66 130 133 99L124 118Q82 143 31 119Z" fill="#ffe4a9"/>`,
  );
  layer("balloon", (t) => [802 + t * 41, 151 + 27 * sin(t), 0.73, 0.1 * cos(t * 2)]);
  layer("balloon", (t) => [135 + t * 30, 228 - 8 * t, 0.39, 0.14 * sin(t)]);
  art(
    "bridge",
    1200,
    480,
    grad("wall", ["#7a3d49", "#271833", "#140d26"]) +
      `<path d="M0 445V24H1200V445H1174V290Q1174 81 1000 81Q826 81 826 290V445H774V290Q774 81 600 81Q426 81 426 290V445H374V290Q374 81 200 81Q26 81 26 290V445Z" fill="url(#wall)" stroke="#ea9565" stroke-width="4"/>
    <rect y="4" width="1200" height="28" fill="#2a172d"/>
    <path d="M0 7H1200M0 49H1200" stroke="#ffbf73" stroke-width="6"/>
    ${repeat(24, (i) => `<rect x="${50 * i}" y="14" width="32" height="10" fill="#fc9068"/>`)}`,
  );
  const slope = -0.11;
  const bridge = (t) => [640, 534 + 36 * smooth(t, 0, 3.7), 0.76 + 0.34 * smooth(t, 0.5, 4), slope];
  for (let i = -1; i < 2; i++) layer("bridge", (t) => child(bridge(t), 1200 * i + ((t * 265) % 1200), 0), 600, 0);
  for (let i = 0; i < 8; i++)
    layer("cloud", (t) => [((i * 273 + 165 * t) % 2160) - 416, 752 + 54 * cos(i + t), 1.55, 0, 0.81, 0.92]);
  const metal =
    grad("brass", ["#ffeb8b", "#ffb444", "#993814", "#fac057"]) +
    grad("steel", ["#053136", "#34858a", "#10434c", "#011224", "#07293b"]) +
    grad("fire", ["#fffbe4", "#ffcf61", "#fa6326"]);
  const engine =
    metal +
    `<path d="M36 236L81 167H543L578 214H86L77 266H5Z" fill="#391a32" stroke="#e48542" stroke-width="5"/>
    <path d="M116 125H65L46 44H128Z" fill="url(#steel)" stroke="#eeb85a" stroke-width="5"/>
    <path d="M40 25H135L130 55H44Z" fill="url(#brass)"/>
    <rect x="171" y="49" width="76" height="69" rx="29" fill="url(#brass)"/>
    <rect x="280" y="42" width="62" height="85" rx="28" fill="url(#steel)" stroke="#ffdf8a" stroke-width="4"/>
    <rect x="63" y="88" width="421" height="114" rx="37" fill="url(#steel)" stroke="#ffc270" stroke-width="5"/>
    ${repeat(5, (i) => `<rect x="${105 + i * 67}" y="88" width="12" height="109" rx="4" fill="url(#brass)"/>`)}
    <path d="M55 148H494M46 194H581" fill="none" stroke="#ffcd73" stroke-width="8"/>
    <path d="M406 202V25H585V211Z" fill="#0b3944" stroke="#fcad49" stroke-width="6"/>
    <path d="M382 34L405 5H583L610 35Z" fill="#771c38" stroke="#ffc379" stroke-width="5"/>
    ${repeat(
      2,
      (
        i,
      ) => `<rect x="${425 + 74 * i}" y="53" width="64" height="77" rx="15" fill="url(#fire)" stroke="#de8124" stroke-width="5"/>
    <path d="M${456 + 74 * i} 52V128M${425 + 74 * i} 83h64" stroke="#7e341e" stroke-width="5"/>`,
    )}
    <rect x="28" y="98" width="43" height="78" rx="20" fill="url(#fire)" stroke="#ec983e" stroke-width="8"/>
    <path d="M19 215H593" stroke="#ae2337" stroke-width="18"/>
    <path d="M423 160H564M437 174H552" stroke="#efab59" stroke-width="4"/>
    ${star(495, 164, 22, "#ffdd77")}${repeat(19, (i) => `<circle cx="${38 + i * 29}" cy="215" r="3" fill="#ffdc7f"/>`)}`;
  const wheel = `<circle cx="58" cy="58" r="54" fill="#26132b" stroke="#ffab58" stroke-width="6"/>
    ${repeat(10, (i) => `<path d="M58 10V58" stroke="#a94039" stroke-width="9" transform="rotate(${36 * i} 58 58)"/>`)}
    <circle cx="58" cy="58" r="17" fill="#ffd781"/><circle cx="58" cy="58" r="9" fill="#360f26"/>`;
  art("engine", 620, 280, engine, 1.35);
  art("wheel", 116, 116, wheel, 1.4);
  art(
    "carriage",
    462,
    231,
    metal +
      `<rect x="4" y="8" width="455" height="216" rx="14" fill="url(#steel)" stroke="#ffbd52" stroke-width="5"/>
    <rect width="462" height="30" rx="9" fill="url(#brass)"/>
    <path d="M0 161H462M0 181H462" stroke="#f59e47" stroke-width="7"/>
    ${repeat(7, (i) => `<rect x="${17 + 63 * i}" y="54" width="48" height="75" rx="15" fill="url(#fire)"/>`)}`,
  );
  const train = (t) => {
    const scale = 0.68 + 0.38 * out(t, 0.3, 2.97);
    return child(
      bridge(t),
      1140 - 1372 * out(t, 0.16, 2.78) - 2210 * smooth(t, 3.71, 6.2),
      7 - 284 * scale,
      scale,
    );
  };
  const spin = (t) => -6 * t - 5 * sin(t * 0.95) - Math.max(0, t - 3.78) ** 2 * 6;
  for (let i = 0; i < 3; i++) {
    const x = 618 + i * 481;
    layer("carriage", (t) => child(train(t), x, 7), 0, 0);
    for (const axle of [83, 378]) layer("wheel", (t) => child(train(t), x + axle, 240, 0.72, spin(t)));
  }
  // Puffs detach from the funnel, expand and drift downwind.
  for (let i = 0; i < 31; i++) {
    const birth = 0.11 + i * 0.166;
    layer("cloud", (t) => {
      const p = step(t, birth, birth + 2.28),
        u = smooth(p, 0.69, 1);
      return child(
        train(birth),
        89 + 864 * p,
        -8 - 175 * Math.sqrt(p) - 32 * sin(p * 4),
        0.13 + 0.67 * p,
        0.15 * sin(p * 5),
        smooth(t, birth, birth + 0.14) * (1 - u) * 0.93,
        0.23 + 0.54 * p,
      );
    });
  }
  layer("engine", train, 0, 0);
  for (const x of [156, 290, 423, 538]) layer("wheel", (t) => child(train(t), x, 228, 0.99, spin(t)));
  art(
    "rod",
    299,
    23,
    '<rect x="2" y="2" width="295" height="19" rx="9" fill="#ffe797" stroke="#bb6c38" stroke-width="4"/><path d="M18 10H284" stroke="#743432" stroke-width="5"/>',
  );
  layer("rod", (t) => child(train(t), 290 + 26 * cos(spin(t)), 228 + 26 * sin(spin(t))));
  layer("light", (t) => child(train(t), 36, 139, 1.75, 0, 0.84, 1.5));
  layer("star", (t) => child(train(t), 43, 131, 1 + 0.22 * sin(t * 5), t * 0.25));
  art(
    "beam",
    476,
    196,
    grad("beam", ["#ffe27b:0", "#ffbc46:.22", "#fff6ae:.95"], true) +
      '<path d="M0 1L473 68V124L0 195Z" fill="url(#beam)"/>',
  );
  layer("beam", (t) => child(train(t), 47, 138, 1.05), 474, 98);
  for (let i = 0; i < 7; i++) {
    const y = 806 + cos(i * 5) * 84;
    layer("cloud", (t) => [((t * 406 + i * 341) % 2387) - 585, y + 60 * sin(t + i), 1.6, 0.09, 0.95, 1.26]);
  }
  poster(
    `<g transform="translate(2 72) scale(.325)">${engine}${[156, 290, 423, 538].map((x) => `<g transform="translate(${x - 58},170)">${wheel}</g>`).join("")}</g><g transform="translate(8 21) scale(.29)">${cloud}</g>`,
  );
}
