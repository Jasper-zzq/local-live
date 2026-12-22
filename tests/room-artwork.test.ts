import assert from "node:assert/strict";
import test from "node:test";
import { studioArtwork } from "../shared/room-artwork";

test("演播厅只共享受支持的封面地址，兼容旧音源 URL 和图片尺寸占位符", () => {
  assert.equal(studioArtwork({ artwork: "//i0.hdslb.com/cover.jpg" }), "https://i0.hdslb.com/cover.jpg");
  assert.equal(studioArtwork({ coverImg: "http://imgessl.kugou.com/{size}/cover.jpg" }),
    "https://imgessl.kugou.com/400/cover.jpg");
  for (const artwork of ["", "blob:test", "file:///song.jpg", "https://10.0.0.1/test",
    "https://hdslb.com.example.org/image", "https://example.com@i0.hdslb.com/image",
    "https://i0.hdslb.com:8443/", "https://i0.hdslb.com/" + "a".repeat(2048)]) {
    assert.equal(studioArtwork({ artwork }), undefined);
  }
});
