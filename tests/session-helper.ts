import { app } from "../server/app.js";

// Isolated test processes must never need the host's login configuration.
export const testPasscode = "1368";
process.env.MUSIC_PASSCODE = testPasscode;

export async function login(name = "测试听众") {
  const res = await app.request("http://localhost/api/session", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, passcode: testPasscode }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (res.status !== 200 || !cookie) throw new Error("测试登录失败");
  return cookie;
}

let saved: Promise<string> | undefined;
export async function authenticatedRequest(url: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set("cookie", await (saved ??= login()));
  return app.request(url, { ...options, headers });
}
