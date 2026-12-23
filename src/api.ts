import { anySignal, timeoutSignal } from "./abort";

export async function api<T = any>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal
      ? anySignal([signal, timeoutSignal(30000)])
      : timeoutSignal(30000),
  });
  if (response.status === 401 && path !== "session" && typeof window !== "undefined")
    window.location.reload();
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}
export async function call(source: string, method: string, args: any[] = [], signal?: AbortSignal) {
  if (source === "lrclib") {
    return (await api("lyrics/lrclib", {
      method, input: method === "search" ? args[0] : args[0].id,
    }, signal)).data;
  }
  return (await api("call", { source, method, args }, signal)).data;
}
