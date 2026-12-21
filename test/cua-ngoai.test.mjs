// Bật cả máy chủ thật với dữ liệu giả ở cổng riêng, thử từ "ngoài": chưa đăng nhập, dò mật khẩu, đường cấm, xem việc người khác.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const GOC = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), D = fs.mkdtempSync(path.join(os.tmpdir(), "sansan-thu-")), TRONG = "http://127.0.0.1:5290", NGOAI = "http://127.0.0.1:5291", O = "https://videoai.giauco.vn";
const viec = (id, chuViec) => ({ id, ten: `Việc ${id}`, chuViec, nguoi: "Tóc đen dài", luc: "2026-12-21 10:00:00", trangThai: "cho-duyet", loi: ["a", "b", "c"], canh: ["1", "2", "3"], anhNguoi: "x.jpg", anhSp: [], khung: "9:16", mien: "nam", giong: "nu" });
fs.writeFileSync(path.join(D, "review.json"), JSON.stringify([viec("aaa1", "hoa"), viec("bbb2", "lan"), viec("ccc3")]));
fs.writeFileSync(path.join(D, "chat.json"), JSON.stringify([{ id: "t1", vai: "may", trangThai: "cho-duyet", prompt: "x" }]));
const p = spawn(process.execPath, ["server.mjs"], { cwd: GOC, windowsHide: true, stdio: "ignore", env: { ...process.env, MUSE_DATA_DIR: D, MUSE_CHAT_PORT: "5290", PORT: "5290", MUSE_CONG_NGOAI: "5291", MUSE_CHROME_CHANNEL: "khong-co", QUAN_LY_CHROME: D } });
after(() => { p.kill(); setTimeout(() => fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }), 300); });
for (let i = 0; i < 60; i++) { if (await fetch(`${NGOAI}/dang-nhap`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 200)); }
const goi = (u, { cookie, du, origin = O, goc = NGOAI, ip = "1.1.1.1" } = {}) => fetch(goc + u, { redirect: "manual", method: du ? "POST" : "GET", headers: { ...(cookie ? { cookie } : {}), ...(du ? { "content-type": "application/json", ...(origin ? { origin } : {}) } : {}), "x-real-ip": ip }, body: du ? JSON.stringify(du) : undefined });
const vao = async (ten, mk, ip) => { const r = await goi("/api/dang-nhap", { du: { ten, mk }, ip }); return { ma: r.status, cookie: r.headers.get("set-cookie")?.split(";")[0], day: r.headers.get("set-cookie") }; };
const taoNd = (ten, mk) => goi("/api/nguoi-dung", { goc: TRONG, origin: "", du: { ten, mk } });

test("chưa đăng nhập thì không vào được gì", async () => {
  const r = await goi("/"); assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "/dang-nhap");
  assert.equal((await goi("/nen/1.mp4")).status, 404); for (const u of ["/nen/4.mp4", "/nen/../ho-so.json", "/nen/1.mp4/..%2f..%2fho-so.json"]) assert.equal((await goi(u)).status, 401, u);
  for (const u of ["/api/review", "/api/lich-su", "/api/su-kien", "/video/a.mp4", "/quan-ly", "/api/quan-ly", "/api/ho-so", "/data/ho-so.json"]) assert.equal((await goi(u)).status, 401, u);
  assert.equal((await goi("/api/review", { du: { ten: "x" } })).status, 401);
});
test("đăng nhập, phiên, dò mật khẩu, trang khác gọi vào", async () => {
  assert.equal((await taoNd("hoa", "ngan")).status, 400); assert.equal((await taoNd("hoa", "mat-khau-hoa")).status, 200); await taoNd("lan", "mat-khau-lan");
  assert.doesNotMatch(fs.readFileSync(path.join(D, "nguoi-dung.json"), "utf8"), /mat-khau/);
  const v = await vao("Hoa", "mat-khau-hoa"); assert.equal(v.ma, 200); assert.match(v.day, /HttpOnly; Secure; SameSite=Lax/); assert.ok(!fs.readFileSync(path.join(D, "phien.json"), "utf8").includes(v.cookie.slice(6)));
  assert.equal((await goi("/", { cookie: v.cookie })).status, 200); assert.equal((await (await goi("/api/toi", { cookie: v.cookie })).json()).ten, "hoa");
  assert.equal((await goi("/api/review/aaa1/xoa", { cookie: v.cookie, du: {}, origin: "https://trang-la.com" })).status, 403); assert.equal((await goi("/api/review/aaa1/xoa", { cookie: v.cookie, du: {}, origin: "" })).status, 403);
  assert.equal((await goi("/", { cookie: "phien=" + "a".repeat(43) })).status, 302);
  for (let i = 0; i < 5; i++) assert.equal((await vao("lan", "sai-roi-nha", "9.9.9.9")).ma, 401); assert.equal((await vao("lan", "mat-khau-lan", "9.9.9.9")).ma, 429); assert.equal((await vao("lan", "mat-khau-lan", "2.2.2.2")).ma, 200);
});
test("đã đăng nhập vẫn không tới được trang quản lý, không thấy và không đụng được việc người khác", async () => {
  const { cookie } = await vao("hoa", "mat-khau-hoa", "3.3.3.3");
  for (const u of ["/quan-ly", "/quan-ly/", "/api/quan-ly", "/api/ho-so", "/api/trang-thai", "//api/quan-ly", "/api/review/../quan-ly", "/api/review/%2e%2e/quan-ly", "/video/..%2f..%2fho-so.json", "/anh/../ho-so.json"]) assert.equal((await goi(u, { cookie })).status, 404, u);
  for (const u of ["/api/ho-so", "/api/ho-so/nhieu", "/api/ho-so/muse-2/chon", "/api/nguoi-dung", "/api/nguoi-dung/xoa", "/api/ho-so/kiem-tat-ca"]) assert.equal((await goi(u, { cookie, du: { ten: "lan" } })).status, 404, u);
  assert.deepEqual((await (await goi("/api/review", { cookie })).json()).map((x) => x.id), ["aaa1"]);
  const ls = await (await goi("/api/lich-su", { cookie })).json(); assert.deepEqual(ls, { chat: [], hoSo: { ds: [], dangDung: null } });
  for (const u of ["/api/review/bbb2/xoa", "/api/review/ccc3/lam-lai", "/api/tin/t1/tao", "/api/review/ccc3/chay"]) assert.equal((await goi(u, { cookie, du: {} })).status, 404, u);
  const l = await (await goi("/api/review/aaa1/lam-lai", { cookie, du: {} })).json(); assert.equal(l.chuViec, "hoa"); assert.equal(l.nguoi, "Tóc đen dài"); assert.equal((await (await goi("/api/review", { goc: TRONG })).json()).length, 4);
});
test("xoá người dùng hoặc đăng xuất thì văng ra ngay", async () => {
  const a = await vao("hoa", "mat-khau-hoa", "4.4.4.4"); await goi("/api/dang-xuat", { cookie: a.cookie, du: {} }); assert.equal((await goi("/", { cookie: a.cookie })).status, 302);
  const b = await vao("lan", "mat-khau-lan", "4.4.4.4"); await goi("/api/nguoi-dung/xoa", { goc: TRONG, origin: "", du: { ten: "lan" } }); assert.equal((await goi("/api/review", { cookie: b.cookie })).status, 401);
});
test("theo dõi người dùng: online, app đã dùng, khoá", async () => {
  await taoNd("minh", "mat-khau-minh"); const { cookie } = await vao("minh", "mat-khau-minh", "5.5.5.5"), xem = async () => (await (await goi("/api/quan-ly", { goc: TRONG })).json()).web.nguoi.find((x) => x.ten === "minh"), cho = () => new Promise((r) => setTimeout(r, 400));
  assert.equal((await xem()).online, false); const ac = new AbortController(), sk = await fetch(`${NGOAI}/api/su-kien`, { headers: { cookie }, signal: ac.signal }); await cho();
  let x = await xem(); assert.equal(x.online, true); assert.ok(Date.now() - x.cuoi < 5000);
  const anh = { dataUrl: "data:image/png;base64,iVBORw0KGgo=" }; for (const app of ["phong-thuy", "phong-thuy", "nau-an"]) assert.equal((await goi("/api/review", { cookie, du: { app, ten: "thử", soCanh: 1, anhNguoi: anh } })).status, 200);
  await cho(); x = await xem(); assert.deepEqual(x.app, { "phong-thuy": 2, "nau-an": 1 }); assert.equal(x.tao, 3); assert.equal(x.xong, 0);
  assert.equal((await (await goi("/api/review", { cookie })).json()).length, 3);
  ac.abort(); await cho(); assert.equal((await xem()).online, false);
  await goi("/api/nguoi-dung/khoa", { goc: TRONG, origin: "", du: { ten: "minh", khoa: true } }); assert.equal((await goi("/api/review", { cookie })).status, 401); assert.equal((await vao("minh", "mat-khau-minh", "6.6.6.6")).ma, 403);
  assert.equal((await goi("/api/nguoi-dung/khoa", { cookie: (await vao("hoa", "mat-khau-hoa", "7.7.7.7")).cookie, du: { ten: "minh", khoa: false } })).status, 404);
});
