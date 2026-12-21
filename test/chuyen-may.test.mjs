import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import { goi, nhap, lietKe } from "../chuyen-may.mjs";
const T = fs.mkdtempSync(path.join(os.tmpdir(), "chuyen-")), A = path.join(T, "a"), B = path.join(T, "b"), G = path.join(T, "g.goi"), MK = "mật khẩu dài";
const viet = (n, r) => { const p = path.join(A, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, r); };
test.after(() => fs.rmSync(T, { recursive: true, force: true }));
test("gói rồi mở ra: đủ file, y hệt từng byte, bỏ hồ sơ Chrome", async () => {
  viet("ho-so.json", JSON.stringify({ ds: [{ id: "mac-dinh" }, { id: "muse-2" }] })); viet("video/Phở bò – tên dài.mp4", crypto.randomBytes(3_500_000)); viet("review/x/rong.txt", ""); viet("review/ho-so/a.jpg", "a");
  viet("trinh-duyet/Cookies", "bi mat"); viet("ho-so/muse-2/Cookies", "bi mat"); viet("may.json", "{}"); viet("tt-ho-so.json", "{}");
  const g = await goi({ DATA: A, ra: G, mk: MK }); assert.equal(g.so, 4); assert.ok(!fs.readFileSync(G).includes("mac-dinh"));
  const r = await nhap({ tep: G, mk: MK, DATA: B }); assert.equal(r.so, 4); assert.equal(r.cu, null);
  for (const n of lietKe(A)) assert.ok(fs.readFileSync(path.join(A, n)).equals(fs.readFileSync(path.join(B, n))), n);
  assert.deepEqual(lietKe(A), lietKe(B)); for (const n of ["trinh-duyet", "ho-so", "may.json"]) assert.ok(!fs.existsSync(path.join(B, n)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(B, "tt-ho-so.json"))) ["muse-2"].dang_nhap, false);
});
test("máy đã có dữ liệu thì cất sang bên, không mất", async () => { fs.writeFileSync(path.join(B, "rieng.txt"), "giu"); const r = await nhap({ tep: G, mk: MK, DATA: B.replaceAll("\\", "/") }); assert.equal(fs.readFileSync(path.join(r.cu, "rieng.txt"), "utf8"), "giu"); });
test("sai mật khẩu, file hỏng, file cụt: báo lỗi và không đụng dữ liệu đang có", async () => {
  const truoc = lietKe(B); await assert.rejects(nhap({ tep: G, mk: "sai mat khau", DATA: B }), /Sai mật khẩu/);
  const b = fs.readFileSync(G), h = path.join(T, "h.goi"); for (const vt of [2_000_000, b.length - 30, b.length - 3]) { const x = Buffer.from(b); x[vt] ^= 1; fs.writeFileSync(h, x); await assert.rejects(nhap({ tep: h, mk: MK, DATA: B })); }
  fs.writeFileSync(h, b.subarray(0, 1_500_000)); await assert.rejects(nhap({ tep: h, mk: MK, DATA: B })); assert.deepEqual(lietKe(B), truoc); assert.ok(!fs.existsSync(`${B}.dang-nhap`));
  await assert.rejects(goi({ DATA: A, ra: G, mk: "ngan" }), /8 ký tự/);
});
