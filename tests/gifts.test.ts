import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import protobuf from "protobufjs";
import { gifts } from "../shared/gifts";
import { decodeGiftImages, releaseGiftImages } from "../src/gift-images";

test("混合图层必须等最后一张 PNG 解码完毕，跳过或播完后释放位图", async () => {
  let closed = 0;
  const bitmap = { close() { closed++; } } as ImageBitmap;
  const images = { sky: bitmap, waves: "AQ==", whale: "Ag==" };
  const pending: Array<() => void> = [];
  const makeImage = () => ({
    decode: () => new Promise<void>(resolve => pending.push(resolve)),
  }) as HTMLImageElement;
  let ready = false;
  const loading = decodeGiftImages(images, makeImage).then(() => { ready = true; });
  assert.equal(pending.length, 2);
  pending[1]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ready, false);
  pending[0]();
  await loading;
  assert.equal(ready, true);
  assert.equal(typeof images.whale, "object");
  releaseGiftImages(images);
  assert.equal(closed, 1);
});

test("图层解码失败时拒绝播放残缺画面", async () => {
  const makeImage = () => ({
    decode: async () => { throw new Error("decode failed"); },
  }) as unknown as HTMLImageElement;
  await assert.rejects(decodeGiftImages({ tower: "AQ==" }, makeImage), /decode failed/);
});

const schema = readFileSync(new URL("../scripts/svga.proto", import.meta.url), "utf8");
const Movie = protobuf.parse(schema).root.lookupType("Movie");

test("每个礼物都有独立的缩略图、完整的 SVGA 时间轴和对应的图层素材", () => {
  assert.equal(new Set(gifts.map(g => g.id)).size, gifts.length);
  assert.equal(gifts.filter(g => "scene" in g).length, 5);
  for (const gift of gifts) {
    const file = "public/gifts/" + gift.id;
    assert.equal(readFileSync(file + ".png").readUInt32BE(0), 0x89504e47, gift.id);
    const movie = Movie.decode(inflateSync(readFileSync(file + ".svga"))).toJSON();
    const { viewBoxWidth, viewBoxHeight, fps, frames } = movie.params;
    assert.equal(movie.version, "2.0", gift.id);
    assert.equal(fps, 30, gift.id);
    if ("scene" in gift) {
      assert.deepEqual([viewBoxWidth, viewBoxHeight], [1280, 800], gift.id);
      assert.ok(frames / fps > 5 && frames / fps < 7, gift.id);
    } else {
      assert.deepEqual([viewBoxWidth, viewBoxHeight], [960, 640], gift.id);
      assert.equal(frames / fps, 3, gift.id);
    }
    assert.ok(movie.sprites.length > 0, gift.id);
    for (const layer of movie.sprites) {
      assert.ok(movie.images[layer.imageKey]?.length, gift.id + " " + layer.imageKey);
      assert.equal(layer.frames.length, frames, gift.id + " " + layer.imageKey);
    }
  }
});
