import type { Parser } from "svga";

type Images = Awaited<ReturnType<Parser["load"]>>["images"];

// The worker returns decoded ImageBitmaps when supported, otherwise base64 PNGs.
// Resolve the fallback as a batch before the player starts its clock.
export async function decodeGiftImages(images: Images, makeImage = () => new Image()) {
  await Promise.all(Object.entries(images).map(async ([key, source]) => {
    if (typeof source !== "string") return;
    const image = makeImage();
    image.src = "data:image/png;base64," + source;
    await image.decode();
    images[key] = image;
  }));
}

export function releaseGiftImages(images: Images) {
  for (const image of Object.values(images)) {
    if (typeof image !== "string" && "close" in image) image.close();
  }
}
