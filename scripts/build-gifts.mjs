// pnpm exec tsx scripts/build-gifts.mjs
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { saveMovie } from "./svga.mjs";
import { Resvg } from "@resvg/resvg-js";
import { gifts } from "../shared/gifts.ts";
import { badge, svg } from "./gift-art.mjs";

const params = { viewBoxWidth: 960, viewBoxHeight: 640, fps: 30, frames: 90 };
const tau = Math.PI * 2, { cos, sin } = Math;
const clamp = t => Math.min(1, Math.max(0, t));
const ease = t => 1 - (1 - clamp(t)) ** 4;
const quantize = n => Math.round(n * 10000) / 10000;
const png = (xml, width) => new Resvg(xml, { fitTo: { mode: "width", value: width } }).render().asPng();
mkdirSync("public/gifts", { recursive: true });

for (const [index, gift] of gifts.entries()) {
  if (gift.scene) continue;
  const { id, color } = gift;
  // Licensed WebP sequences have a separate optional import step. Normal builds
  // leave these five pre-generated gifts in place.
  const framesDir = gift.noto && process.env.NOTO_FRAMES && process.env.NOTO_FRAMES + "/" + gift.noto;
  if (gift.noto && !framesDir) continue;
  if (!gift.noto && process.env.NOTO_FRAMES) continue;
  const file = "public/gifts/" + id;
  const images = {}, sprites = [], sizes = {};
  function image(key, body, size = 128) {
    images[key] = png(svg(color, body), size);
    sizes[key] = size;
  }
  // Every layer has an independent time function. All coordinates are relative to stage centre.
  function layer(key, motion) {
    const frames = [], width = sizes[key];
    for (let i = 0; i < params.frames; i++) {
      const t = i / params.fps;
      const [x, y, w, angle = 0, opacity = 1, h = w] = motion(t);
      const alpha = quantize(clamp(opacity) * clamp(10*t) * clamp((2.96-t)*4));
      const a = quantize(w / width * cos(angle)), b = quantize(w / width * sin(angle));
      const c = quantize(-h / width * sin(angle)), d = quantize(h / width * cos(angle));
      const tx = 480 + x - (a + c) * width / 2, ty = 314 + y - (b + d) * width / 2;
      frames.push({ alpha, layout: { x: 0, y: 0, width, height: width },
        transform: { a,b,c,d,tx: quantize(tx),ty: quantize(ty) } });
    }
    sprites.push({ imageKey: key, frames });
  }

  if (!framesDir) {
    images.icon = png(badge(gift), 352);
    sizes.icon = 352;
    writeFileSync(file + ".png", png(badge(gift), 112));
  } else {
    writeFileSync(file + ".png", readFileSync(framesDir + "/poster.png"));
  }
  image("glow", '<circle cx="100" cy="100" r="99" fill="url(#light)"/>', 224);
  image("spark", `<path d="M100 0 Q107 85 200 100 Q110 112 100 200 Q88 110 0 100 Q89 86 100 0" fill="${color}"/><path d="M100 15L111 93L173 100L111 107L100 185L89 107L27 100L89 93Z" fill="white"/>`);
  image("loop", `<g fill="none" stroke="${color}"><circle cx="100" cy="100" r="96" stroke-width="1.4"/><circle cx="100" cy="100" r="91" stroke-width="2.3" stroke-dasharray="29 9 3 7"/></g>`, 504);
  image("shard", `<path d="M0 100L156 88L200 100L156 112Z" fill="${color}"/><path d="M65 100L161 95L196 100L161 105Z" fill="white"/>`);
  image("note", `<path d="M73 139V46L160 27V126M73 74L160 54" stroke="${color}" stroke-width="17" fill="none"/><g fill="white"><ellipse cx="50" cy="151" rx="32" ry="25"/><ellipse cx="137" cy="136" rx="32" ry="25"/></g>`);
  const beat = t => Math.max(0,cos(t*tau*1.65)) ** 5;
  layer("glow", t => [0,0,780+90*beat(t),0,.76,630]);
  const rings = ["headset","star","rocket","crown","heart"].includes(id) ? 1 : 3;
  for(let j=0;j<rings;j++) layer("loop", t=>{
    const r = (t+j*.59)%1.77/1.77;
    return [0,0,252+390*ease(r),t*(j%2?-.65:.52),sin(Math.PI*r)*.84, (index%3===1?1:.56+j*.15)*(250+345*ease(r))];
  });
  if (id==="heart") {
    for (let i=0;i<10;i++) layer("icon", t=>{
      const r = (t*.59+.23*i)%1;
      return [(i%2?1:-1)*(160+95*r+38*sin(5*r+i)),210-460*r,28+(i%5)*10,.36*sin(i+7*r),sin(r*Math.PI)];
    });
  }
  if (id==="headset") {
    image("bar", `<rect x="30" width="140" height="200" rx="22" fill="url(#paint)"/>`,64);
    for(let i=0;i<28;i++) layer("bar",t=>{
      const peak = Math.pow(sin(5*t+i*.4),2);
      return [(i-13.5)*26,0,22,0,.8,22+peak*(85+130*beat(t+i*.04))];
    });
  }
  if (id==="gem") {
    image("facet", `<path d="M100 8L180 54V146L100 192L20 146V54Z" fill="none" stroke="#99fffc" stroke-width="1.6"/>`,448);
    for(let i=0;i<2;i++) layer("facet",t=>[0,0,445+i*48,(i?1:-1)*t*.7,.58]);
  }
  // Meteor showers, stage spotlights, lightning forks and orbital satellites.
  if (id==="bolt") {
    image("fork", `<path d="M3 112L62 65L58 111L136 68L129 102L196 87L114 120L116 90L33 137L45 96Z" fill="#fffddc" stroke="${color}" stroke-width="3"/>`, 320);
    for (let i=0;i<6;i++) layer("fork", t=>{
      const a = i*tau/6+.28*sin(7*t+i);
      return [cos(a)*233,sin(a)*184,300,a,.2+.8*beat(t+i*.12)];
    });
  }
  if (id==="crown" || id==="disco" || id==="guitar") {
    image("beam", `<linearGradient id="ray"><stop stop-color="white"/><stop offset=".32" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient><path d="M0 100L200 58V142Z" fill="url(#ray)"/>`, 300);
    const beams=id==="crown"?13:9;
    for (let i=0;i<beams;i++) layer("beam",t=>{
      const a = id==="crown" ? (i-6)*.28+.08*sin(t*4) : i*tau/beams+t*.7;
      const length = 288+148*Math.abs(sin(a));
      return [sin(a)*length*.5,-cos(a)*length*.5,length,a-Math.PI/2,.54,id==="crown"?137:242];
    });
  }
  if (id==="star" || id==="rocket") for(let i=0;i<9;i++) layer("shard", t=>{
    const p=(t*.9+i*.33)%1;
    return [420-(i%3)*260-p*355,-410+p*800,245,2.05,sin(Math.PI*p),85];
  });
  for (let i=0;i<20;i++) {
    const a=tau*(i/20+index*.042);
    layer("shard",t=>{
      const s=clamp((t-.13-(i%4)*.045)%1.4);
      const r=80+ease(s)*(220+(i%5)*36);
      return [cos(a)*r,sin(a)*r*.73,50+sin(s*Math.PI)*140,a,1-s,65];
    });
  }
  function pose(t) {
    const rise = 1-ease(t/.66), exit = clamp((t-2.44)/.56)**2;
    const scale = 294-158*rise+37*sin(Math.PI*clamp(t/.63))-76*exit;
    const y = 246*rise-18*sin(t*4)-exit*144;
    const k = sin(t*5);
    switch (id) {
      case "rocket": return [-270*rise+exit*320+15*k,y-240*exit,scale*1.1,.53+.09*k];
      case "star": return [300*rise,-400*rise+y,scale,-rise*3+.17*k];
      case "vinyl": return [-400*rise,y,scale,t*3.6];
      case "gem": return [0,y,scale*(.88+.14*cos(6*t)),.08*k,1,scale];
      case "heart": return [0,y,scale*(1+.17*beat(t)),-.08*k];
      case "crown": return [0,y-440*rise,scale,-.12*k];
      case "disco": return [0,y-520*rise,scale,.38*k];
      case "headset": return [0,y+13*beat(t),scale,.25*k];
      case "planet": return [0,y,scale*1.18,-.22*k];
      case "bolt": return [0,y-620*rise,scale+45*beat(t),.12*k];
      default: return [0,y,scale,id==="guitar"?.12*k:0];
    }
  }
  if(id==="rocket") for(let j=0;j<5;j++) layer("glow",t=>{
    const [x,y,w,a]=pose(t);
    return [x-sin(a)*(w*.35+j*24),y+cos(a)*(w*.35+j*24),102-j*14+14*sin(19*t),a,1-j*.18,140];
  });
  if (framesDir) {
    const files = readdirSync(framesDir).filter(name => /^\d+\.png$/.test(name)).sort();
    files.forEach((name, i) => {
      const key = "anim" + i;
      images[key] = readFileSync(framesDir + "/" + name);
      sizes[key] = images[key].readUInt32BE(16);
      layer(key,t=>{
        const position = Math.floor(t / 3 * files.length * (id==="fire" ? 3 : 1)) % files.length;
        const [x,y,w,a] = pose(t);
        return [x,y,w * (id==="fireworks" ? 1.7 : 1.12),a,position===i ? 1 : 0];
      });
    });
  } else layer("icon",pose);
  for (let i=0;i<14;i++) {
    const musical=["headset","vinyl","disco","guitar"].includes(id) && i%3===0;
    const satellite=id==="planet" && i%4===0;
    layer(musical?"note":satellite?"icon":"spark",t=>{
      const p=(t*.68+i*.38)%1, a=i*2.4+t*(satellite?2.5:.36);
      const r=satellite?300:155+(i%5)*56;
      return [cos(a)*r,sin(a)*r*.62+(musical?93-190*p:0),satellite?52:(32+(i%4)*21)*(.5+.5*sin(p*Math.PI)),.4*sin(t*6+i),satellite?1:sin(p*Math.PI)];
    });
  }
  for(let i=0;i<3;i++) layer("spark",t=>{
    const [x,y,w]=pose(t);
    const a=-2.29+i*2.22;
    return [x+cos(a)*w*.36,y+sin(a)*w*.34,30+90*beat(t+i*.21),t*2,.7+beat(t+i*.21)];
  });
  saveMovie(id,params,images,sprites);
}
