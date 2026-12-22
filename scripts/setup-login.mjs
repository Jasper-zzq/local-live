import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const directory = new URL("../.local/", import.meta.url);
const file = new URL("login.json", directory);
if (existsSync(file)) {
  console.log("音乐室已设置口令，保留原配置。");
  process.exit(0);
}
const terminal = createInterface({
  input: process.stdin,
  output: new Writable({ write(_data, _encoding, next) { next(); } }),
  terminal: Boolean(process.stdin.isTTY),
});
let passcode;
try {
  process.stdout.write("请设置四位数字口令（输入时不显示） ");
  passcode = await terminal.question("");
} finally {
  terminal.close();
  process.stdout.write("\n");
}
if (!/^\d{4}$/.test(passcode)) {
  console.error("需要四位数字，未保存。");
  process.exit(1);
}
const salt = randomBytes(16);
const verifier = scryptSync(passcode, salt, 32);
mkdirSync(directory, { recursive: true, mode: 0o700 });
writeFileSync(file, JSON.stringify({ salt: salt.toString("hex"), verifier: verifier.toString("hex") }),
  { flag: "wx", mode: 0o600 });
console.log("口令已保存。请启动音乐室。");
