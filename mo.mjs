// Bấm lối tắt ngoài màn hình: SanSan chưa chạy thì bật (chạy ẩn, tách riêng), rồi mở cửa sổ. node mo.mjs [quan-ly|an]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const GOC = path.dirname(fileURLToPath(import.meta.url)), URL0 = "http://127.0.0.1:5200";
const song = () => fetch(`${URL0}/api/ho-so`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
if (!await song()) {
  spawn(process.execPath, ["server.mjs"], { cwd: GOC, detached: true, stdio: "ignore", windowsHide: true }).unref();
  for (let i = 0; i < 40 && !await song(); i++) await new Promise((r) => setTimeout(r, 250));
}
if (process.argv[2] === "an") process.exit(0);      // tự bật cùng Windows: chỉ chạy ngầm, không mở cửa sổ
const chrome = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].map((d) => path.join(d || "", "Google/Chrome/Application/chrome.exe")).find((p) => fs.existsSync(p));
const trang = process.argv[2] === "quan-ly" ? ["/quan-ly", "1500,920"] : ["/", "1440,920"];
if (chrome) spawn(chrome, [`--app=${URL0}${trang[0]}`, `--window-size=${trang[1]}`], { detached: true, stdio: "ignore" }).unref();
else spawn("cmd", ["/c", "start", "", `${URL0}${trang[0]}`], { detached: true, stdio: "ignore" }).unref();
