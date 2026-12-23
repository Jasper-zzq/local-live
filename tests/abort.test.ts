import test from "node:test";
import assert from "node:assert/strict";
import { anySignal, combineSignals, timeoutSignal } from "../src/abort.js";
import { api } from "../src/api.js";

test("旧浏览器安装超时兼容函数后，预加载和上传可以正常设置超时", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, "timeout")!;
  Object.defineProperty(AbortSignal, "timeout", { ...descriptor, value: timeoutSignal });
  try {
    const signal = AbortSignal.timeout(1);
    assert.equal(signal.aborted, false);
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(signal.aborted, true);
  } finally {
    Object.defineProperty(AbortSignal, "timeout", descriptor);
  }
});

test("缺少 AbortSignal.any 的手机浏览器仍能正常组合取消信号并发起播放请求", async () => {
  const originalAny = AbortSignal.any;
  const originalFetch = globalThis.fetch;
  let capturedSignal: AbortSignal | null | undefined;
  Object.defineProperty(AbortSignal, "any", { configurable: true, writable: true, value: undefined });
  globalThis.fetch = async (_input, init) => {
    capturedSignal = init?.signal;
    return Response.json({ url: "/api/media/mobile-ok", format: "audio" });
  };
  try {
    const controller = new AbortController();
    const res = await api("play-url", { source: "bilibili", item: { id: "1" }, quality: "best" }, controller.signal);
    assert.equal(res.url, "/api/media/mobile-ok");
    assert.equal(capturedSignal?.aborted, false);
    controller.abort("switched-song");
    assert.equal(capturedSignal?.aborted, true);
    assert.equal(capturedSignal?.reason, "switched-song");

    const preAborted = new AbortController();
    preAborted.abort("already-stopped");
    const combined = anySignal([preAborted.signal, timeoutSignal(5000)]);
    assert.equal(combined.aborted, true);
    assert.equal(combined.reason, "already-stopped");
  } finally {
    Object.defineProperty(AbortSignal, "any", { configurable: true, writable: true, value: originalAny });
    globalThis.fetch = originalFetch;
  }
});

test("combineSignals 在首个信号取消后清理其余监听器", () => {
  const a = new AbortController();
  const b = new AbortController();
  const combined = combineSignals([a.signal, b.signal]);
  assert.equal(combined.aborted, false);
  a.abort("first");
  assert.equal(combined.aborted, true);
  assert.equal(combined.reason, "first");
  b.abort("second");
  assert.equal(combined.reason, "first");
});
