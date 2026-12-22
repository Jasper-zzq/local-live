import { sin, cos, PI, tau, repeat, random, smooth, out, step, grad, glow, skyStars, child } from "./stage.mjs";

export const seconds = 5.5;
export function draw({ art, layer, light, poster }) {
  const rand = random(807);
  light("pink", "#ff137b", "#fff");
  light("blue", "#19eaff", "#fff");
  art(
    "sky",
    1280,
    800,
    grad("sky", ["#110535", "#4f149b", "#ff2788", "#491f76", "#0f0327"]) +
      glow("h", "#ff5183", "#f98334") +
      `<rect width="1280" height="800" fill="url(#sky)"/><ellipse cx="710" cy="340" rx="570" ry="460" fill="url(#h)"/>${skyStars(1280, 350, 200)}`,
    0.7,
  );
  layer("sky", () => [640, 400]);
  art(
    "sun",
    424,
    424,
    grad("sun", ["#fff4a4", "#ff924b", "#ff235b"]) +
      `<clipPath id="s"><circle cx="212" cy="212" r="211"/></clipPath>
      <g clip-path="url(#s)"><rect width="424" height="424" fill="url(#sun)"/>
      ${repeat(12, (i) => `<rect width="424" y="${162 + i * 22}" height="${3 + 1.2 * i}" fill="#d7237a"/>`)}</g>`,
  );
  layer("sun", (t) => [850 - t * 51, 293, 1 + 0.06 * t]);
  function city(key, near) {
    const tile = near ? 86 : 58;
    art(
      key,
      tile * 18,
      432,
      repeat(18, (i) => {
        const h = near ? 85 + rand() * 261 : 100 + rand() * 286;
        const shade = near ? "#0a0931" : "#461071",
          neon = i % 3 ? "#fa47fa" : "#50deff";
        return `<g transform="translate(${tile * i} ${431 - h})"><path fill="${shade}" stroke="${neon}" d="M1 414V12H9V1H${tile - 9}V10H${tile + 1}V414"/>
      <path stroke="${neon}" stroke-width="3" d="M6 27V${h - 3}M21 13H${tile - 8}"/>
      ${repeat(Math.floor(h / 14), (j) => repeat(4, (k) => (rand() < 0.43 ? "" : `<rect x="${15 + (k * (tile - 17)) / 4}" y="${21 + j * 14}" width="${tile / 8}" height="4" fill="${rand() > 0.5 ? neon : "#ffcc95"}" opacity="${0.25 + rand() * 0.65}"/>`)))}
      ${i % 4 ? "" : `<path stroke="#f693ff" d="M22 0v-44M27 0v-21"/><circle cx="22" cy="-44" r="3" fill="white"/>`}</g>`;
      }),
      0.85,
    );
    for (let i = 0; i < 2; i++)
      layer(key, (t) => [
        tile * 18 * (i + 0.5) - ((t * (near ? 464 : 159)) % (tile * 18)),
        near ? 258 : 221,
        1,
        0,
        near ? 0.96 : 0.68,
      ]);
  }
  city("hills", false);
  city("towers", true);
  art(
    "asphalt",
    1280,
    410,
    grad("rd", ["#ed52ff", "#302572", "#060728", "#33155b", "#070b27"]) +
      `<rect width="1280" height="410" fill="url(#rd)"/>
    ${repeat(18, (i) => `<path d="M0 ${88 + i ** 2}H1280" stroke="${i % 3 ? "#f052fe" : "#5689fc"}" stroke-width="1.8" opacity=".44"/>`)}`,
    0.72,
  );
  layer("asphalt", () => [640, 611]);
  art(
    "rail",
    1512,
    80,
    `<rect width="1512" height="64" y="7" fill="#1b1241"/>
    ${repeat(12, (i) => `<path d="M${i * 126} 63l29 -48h89l-28 48Z" fill="#45347b"/>`)}
    <path d="M0 5H1512M0 68H1512" stroke="#fb45f6" stroke-width="8"/>
    <path d="M0 1H1512M0 63H1512" stroke="#ffdae3" stroke-width="3"/>`,
  );
  for (let i = 0; i < 2; i++) layer("rail", (t) => [756 + i * 1512 - ((t * 1250) % 1512), 433]);
  art(
    "lamp",
    260,
    470,
    `<path d="M134 469V94l72 -37h42" fill="none" stroke="#0b164e" stroke-width="15"/><path d="M133 469V94l72 -37h42" fill="none" stroke="#93fbff" stroke-width="3"/>
    ${glow("fl", "#52eeff", "#fff")}<ellipse cx="213" cy="61" rx="47" ry="46" fill="url(#fl)"/><path d="M206 60h39" stroke="white" stroke-width="8"/>`,
  );
  for (let i = 0; i < 2; i++) layer("lamp", (t) => [1570 - ((t * 965 + 990 * i) % 1980), 211]);
  art(
    "line",
    420,
    10,
    grad("st", ["#00d9ff:0", "#00d9ff", "#fff"], true) + '<rect width="420" height="10" rx="4" fill="url(#st)"/>',
  );
  for (let i = 0; i < 24; i++) {
    const x = rand() * 2100,
      y = 478 + rand() * 325;
    layer("line", (t) => [1750 - ((t * (1730 + y) + x) % 2200), y, randScale(i), 0, 0.36, 0.12 + (i % 6) * 0.11]);
  }
  function randScale(i) {
    return 0.41 + (i % 7) * 0.14;
  }
  const alloy = grad("body", ["#f9bbff", "#fc45c5", "#b01398", "#4820a4", "#1c1251", "#ed2190"]);
  const car =
    alloy +
    grad("glass", ["#001436", "#201853", "#6928aa"]) +
    grad("panel", ["#440a64", "#e33ad3", "#9afaff"], true) +
    `<path d="M110 95L66 38H20L2 16L159 25L183 38L103 42L141 84Z" fill="#17122d" stroke="#ff70da" stroke-width="4"/>
    <path d="M40 102L176 76L342 17Q397 -1 495 19L633 89L792 112Q850 130 877 165L891 218L866 235H51L9 196L20 119Z" fill="url(#body)" stroke="#f688ff" stroke-width="4"/>
    <path d="M245 80L346 29Q407 8 492 28L590 86L512 95Z" fill="url(#glass)" stroke="#592693" stroke-width="5"/>
    <path d="M283 74L365 32L429 27L385 45L346 78ZM452 28L477 33L549 83L466 80L410 64Z" fill="#527cff" opacity=".55"/>
    <path d="M480 25L543 94L573 89L497 26M372 20L326 85L297 83L353 26Z" fill="#0a1337"/>
    <path d="M74 101L315 85L581 110L474 183L271 205L298 117Z" fill="url(#panel)"/>
    <path d="M318 104L270 185L356 133L572 112L405 139Z" fill="#2a115a"/>
    <path d="M286 195L545 128L640 113L607 183L519 213Z" fill="#210e55"/>
    <path d="M302 202L604 139L564 184L494 203Z" fill="#692be9"/>
    <path d="M50 218H634L683 198L839 217L897 225L862 242H76Z" fill="#06091a"/>
    <path d="M257 224L591 219L642 193M570 93L792 114L846 139M68 89L187 74" stroke="#9dfaff" stroke-width="5" fill="none"/>
    <path d="M560 94L537 67L502 68L514 85L552 88Z" fill="#ad189c" stroke="#fddfff" stroke-width="3"/>
    <path d="M26 129L129 119L102 144H22L14 184L80 189L59 218L6 204Z" fill="#270b3f"/>
    <path d="M28 125H108L87 139H21" fill="#ff174f" stroke="#ffd6ff" stroke-width="3"/>
    <path d="M801 139L865 153L875 174L844 168Z" fill="#bfffff" stroke="white" stroke-width="4"/>
    <path d="M823 183L884 189L857 211H819Z" fill="#111736"/>
    ${[182, 723].map((x) => `<path fill="#090820" stroke="#692cbe" stroke-width="4" d="M${x - 101} 228Q${x - 97} 104 ${x} 104Q${x + 103} 104 ${x + 101} 228"/>`).join("")}`;
  const wheel = `<circle cx="106" cy="106" r="97" fill="#060719" stroke="#383359" stroke-width="6"/>
    <circle cx="106" cy="106" r="76" fill="#27194c" stroke="#ff65fa" stroke-width="5"/>
    <circle cx="106" cy="106" r="70" fill="none" stroke="#65ffff" stroke-width="5"/>
    ${repeat(10, (i) => `<path d="M97 105L82 45L108 39L114 104Z" fill="#7393da" transform="rotate(${i * 36} 106 106)"/>`)}
    <circle cx="106" cy="106" r="24" fill="#49ebff" stroke="#663fd1" stroke-width="8"/><circle cx="106" cy="106" r="14" fill="#fff"/>`;
  art("car", 900, 266, car, 1.16);
  art("wheel", 212, 212, wheel, 1.18);
  const drive = (t) => {
    const p = out(t, 0.25, 2.1),
      boost = smooth(t, 4.11, 5.37);
    return [
      -322 + 923 * p + 63 * sin(t * 2.62) + 1450 * boost,
      436 + 38 * p + 4 * sin(t * 17),
      0.52 + p * 0.42 + 0.11 * sin(2.7 * t - 1),
      0.009 * sin(t * 14),
    ];
  };
  layer("car", (t) => child(drive(t), 0, 305, 1, 0, 0.16, -0.9));
  layer("pink", (t) => child(drive(t), 0, 153, 7, 0, 0.87, 1.4));
  layer("blue", (t) => child(drive(t), 63, 148, 5.1, 0, 0.97, 0.43));
  art(
    "jet",
    480,
    95,
    grad("f", ["#f580ff:0", "#e338f6", "#04d6ff", "#ffffff"], true) +
      '<path d="M0 57L192 47L58 9L469 31V68L43 93L206 62Z" fill="url(#f)"/>',
  );
  layer(
    "jet",
    (t) => child(drive(t), -390, 54, 1.02 + 0.22 * sin(37 * t) + smooth(t, 3.82, 4.85), 0, 1, 0.88),
    469,
    47,
  );
  layer("car", drive, 450, 155);
  for (const x of [-268, 273]) layer("wheel", (t) => child(drive(t), x, 53, 0.94, 8 * t + 9 * t * t));
  layer("pink", (t) => child(drive(t), -410, -23, 2.21, 0, 0.93, 0.37));
  layer("blue", (t) => child(drive(t), 404, 0, 2.82, 0, 0.96, 0.58));
  layer("star", (t) => child(drive(t), 404, 0, 0.67 + 0.28 * sin(7 * t), t * 1.8));
  layer("star", (t) =>
    child(drive(t), -260 + 550 * step(t, 1.84, 3.62), -78, 0.81, t * 3, sin(PI * step(t, 1.84, 3.62))),
  );
  for (let i = 0; i < 25; i++) {
    const speed = rand() * 2470 + 1770,
      y = rand() * 800,
      skew = rand() * 1700;
    layer(i % 2 ? "blue" : "pink", (t) => [
      1800 - ((skew + t * speed) % 2300),
      y,
      6.4,
      0,
      0.15 + 0.66 * (1 - smooth(t, 0.5, 1.85) + smooth(t, 3.9, 4.67)),
      0.025 + (i % 4) * 0.028,
    ]);
  }
  poster(
    `<g transform="translate(2 96) rotate(-12 100 34) scale(.218)">${car}<g transform="translate(76 102)">${wheel}</g><g transform="translate(617 102)">${wheel}</g></g><path d="M12 85H91M8 71H64M56 52H106" stroke="#e673ff" stroke-width="6"/>`,
  );
}
