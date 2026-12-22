// pnpm exec tsx scripts/build-scenes.mjs [whale phoenix racer express castle]
import { mkdirSync } from "node:fs";
import { gifts } from "../shared/gifts.ts";
import { stage } from "./scenes/stage.mjs";
mkdirSync("public/gifts", { recursive: true });
for (const gift of gifts) {
  if (!gift.scene || (process.argv[2] && !process.argv.slice(2).includes(gift.id))) continue;
  const { draw, seconds } = await import("./scenes/" + gift.id + ".mjs");
  const scene = stage(gift.id, seconds);
  draw(scene);
  scene.finish();
}
