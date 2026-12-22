import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { clearReload, readReload, saveReload } from "../src/reload.js";
import { reloadGrace } from "../shared/room.js";

test("刷新快照加密、限时，过大的搜索页不影响恢复聊天与播放", () => {
  const id = randomUUID();
  const key = randomBytes(32).toString("base64");
  const state = { draft: "这段文字不能以明文留在存储中", personal: { position: 31 } };
  let raw = "";
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: () => raw, setItem: (_: string, value: string) => raw = value, removeItem: () => raw = "",
  } });
  try {
    const view = { keyword: "搜索词", results: ["a".repeat(150000)] };
    assert.equal(saveReload(id, key, state, view), true);
    assert.ok(!raw.includes(state.draft) && !raw.includes(view.keyword) && !raw.includes(key));
    const snapshot = readReload()!;
    assert.equal(snapshot.id, id);
    assert.deepEqual(snapshot.open(key), { ...state, view });
    assert.equal(snapshot.open(randomBytes(32).toString("base64")), undefined);
    clearReload();
    assert.equal(readReload(), undefined);
    assert.equal(saveReload(id, key, state, "x".repeat(2_000_100)), true);
    assert.deepEqual(readReload()?.open(key), state);
    const entry = JSON.parse(raw);
    raw = JSON.stringify({ ...entry, at: Date.now() - reloadGrace - 1 });
    assert.equal(readReload(), undefined);
    assert.equal(raw, "");
  } finally { Reflect.deleteProperty(globalThis, "sessionStorage"); }
});
