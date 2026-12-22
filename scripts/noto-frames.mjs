// Optional asset preparation. Inputs are the original animated WebPs listed in THIRD_PARTY.md.
// Run with tsx, a local Playwright installation and Chrome. No browser dependencies in the app.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gifts } from "../shared/gifts.ts";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const dir = process.env.NOTO_FRAMES;
if (!dir) throw Error("Set NOTO_FRAMES to a directory containing <codepoint>.webp");
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage();
  await page.goto(new URL("../index.html",import.meta.url).href);
  for (const gift of gifts) {
    if (!gift.noto) continue;
    const output = join(dir,gift.noto);
    mkdirSync(output, { recursive: true });
    const data = readFileSync(output + ".webp").toString("base64");
    const frames = await page.evaluate(async bytes=>{
      const decoder = new ImageDecoder({ type:"image/webp", data:Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)) });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack.frameCount;
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=240;
      const ctx=canvas.getContext("2d");
      ctx.imageSmoothingQuality="high";
      const frames={};
      for(let i=0; i<count;i+=2){
        const {image}=await decoder.decode({frameIndex:i});
        ctx.clearRect(0,0,240,240);
        ctx.drawImage(image,0,0,240,240);
        image.close();
        frames[String(i).padStart(3,"0")+".png"]=canvas.toDataURL().split(",")[1];
      }
      decoder.close();
      return frames;
    },data);
    for (const [name, raw] of Object.entries(frames)) writeFileSync(join(output,name),Buffer.from(raw,"base64"));
    const keys=Object.keys(frames);
    // Fireworks is still a single point at the usual preview time.
    const poster = gift.id === "fireworks" ? 0.65 : 0.34;
    writeFileSync(join(output,"poster.png"), Buffer.from(frames[keys[Math.floor(keys.length * poster)]],"base64"));
    console.log(gift.id,keys.length);
  }
} finally { await browser.close(); }
