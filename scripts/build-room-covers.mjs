// Render square covers from the original scene timelines, without loading SVGA on listeners.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";
import protobuf from "protobufjs";

const schema = readFileSync(new URL("./svga.proto", import.meta.url), "utf8");
const Movie = protobuf.parse(schema).root.lookupType("Movie");
const shots = [
  // Scene, frame, left edge of the square in the 1280 × 800 scene.
  ["whale", 78, 194],
  ["phoenix", 82, 240],
  ["racer", 88, 245],
  ["express", 92, 146],
  ["castle", 122, 240],
];
mkdirSync("public/covers", { recursive: true });
for (const [scene, frame, left] of shots) {
  const { images, sprites } = Movie.decode(inflateSync(readFileSync("public/gifts/" + scene + ".svga")));
  const layers = sprites.map(({ imageKey, frames }) => {
    const { alpha, transform, layout } = frames[frame];
    if (!alpha) return "";
    const { a, b, c, d, tx, ty } = transform;
    const src = Buffer.from(images[imageKey]).toString("base64");
    return `<image width="${layout.width}" height="${layout.height}" opacity="${alpha}"
      transform="matrix(${a} ${b} ${c} ${d} ${tx} ${ty})" href="data:image/png;base64,${src}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${left} 0 800 800">
    <rect width="1280" height="800" fill="#121323"/>${layers.join("")}</svg>`;
  writeFileSync("public/covers/" + scene + ".png", new Resvg(svg).render().asPng());
}
