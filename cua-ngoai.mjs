// Cửa ngoài: videoai.giauco.vn → VPS (Traefik + nginx nhỏ) → đường ssh ngược → cổng 5201 trên máy này. Khác cổng 5200 (chỉ mở trên máy, không cần đăng nhập):
// cổng này BẮT đăng nhập và chỉ cho đi qua đúng danh sách đường dẫn bên dưới. Trang Quản lý Muse, mail, link hộp thư OTP không bao giờ ra ngoài.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";

export const CONG_NGOAI = Number(process.env.MUSE_CONG_NGOAI || 5201);
const TEN_MIEN = process.env.MUSE_TEN_MIEN || "https://videoai.giauco.vn", HAN_PHIEN = 30 * 86400_000;
const DUONG_XEM = [/^\/$/, /^\/index\.html$/, /^\/(video|anh|bia)\/[\w.-]+$/, /^\/api\/(lich-su|su-kien|review|toi)$/];
const DUONG_LAM = [/^\/api\/review$/, /^\/api\/review\/[a-f0-9]+\/(chay|xoa|lam-lai|sua-loi|chon|viet-lai|dung|tai-lai|tao-lai)$/, /^\/api\/tin$/, /^\/api\/tin\/\w+\/(tao|huy)$/, /^\/api\/dang-xuat$/];
const bamPhien = (x) => crypto.createHash("sha256").update(x).digest("hex");
const bamMk = (mk, muoi) => new Promise((ok, loi) => crypto.scrypt(mk.normalize("NFC"), muoi, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? loi(e) : ok(k))));

export function taoCuaNgoai({ DATA, GOC, xuLy, guiTep, guiJson, docBody, dongKhach = () => {}, ghi = () => {}, doiTrangThai = () => {} }) {
  const TEP_ND = path.join(DATA, "nguoi-dung.json"), TEP_PHIEN = path.join(DATA, "phien.json"), TEP_CH = path.join(DATA, "cua-ngoai.json"), TEP_PID = path.join(DATA, "cua-ngoai.pid");
  const doc = (t, md) => { try { return JSON.parse(fs.readFileSync(t, "utf8")); } catch { return md; } };
  const luu = (t, d) => { fs.writeFileSync(`${t}.tmp`, JSON.stringify(d, null, 1)); fs.renameSync(`${t}.tmp`, t); };
  let nd = doc(TEP_ND, []), phien = doc(TEP_PHIEN, {});
  const sai = new Map();              // chống dò mật khẩu: "ip|tên" và "ip" → các mốc gõ sai trong 15 phút
  const demSai = (k) => { const v = (sai.get(k) || []).filter((t) => Date.now() - t < 900_000); if (v.length) sai.set(k, v); else sai.delete(k); return v.length; };
  setInterval(() => { for (const k of sai.keys()) demSai(k); }, 300_000).unref();
  const ip = (req) => String(req.headers["x-real-ip"] || "?").slice(0, 60);
  function aiDay(req) {
    const m = /(?:^|;\s*)phien=([\w-]{40,60})(?:;|$)/.exec(req.headers.cookie || ""); if (!m) return null;
    const k = bamPhien(m[1]), p = phien[k]; if (!p) return null;
    if (p.han < Date.now() || !nd.some((x) => x.ten === p.ten)) { delete phien[k]; luu(TEP_PHIEN, phien); return null; }
    return { ten: p.ten, khoa: k };
  }
  const xoaPhien = (ten) => { for (const k in phien) if (phien[k].ten === ten) delete phien[k]; luu(TEP_PHIEN, phien); dongKhach(ten); };

  const may = http.createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname, xem = req.method === "GET" || req.method === "HEAD";
    res.setHeader("x-frame-options", "DENY"); res.setHeader("x-content-type-options", "nosniff"); res.setHeader("referrer-policy", "same-origin"); res.setHeader("x-robots-tag", "noindex, nofollow");
    try {
      if (!xem && (req.method !== "POST" || req.headers.origin !== TEN_MIEN)) return guiJson(res, 403, { loi: "Không cho phép" });
      // 3 video nền của trang đăng nhập (data/nen/1..3): ai mở trang cũng xem được, nên chỉ để ở đó những clip cho phép công khai
      const nen = xem && /^\/nen\/([1-3]\.(mp4|jpg))$/.exec(p);
      if (nen) { res.setHeader("cache-control", "public, max-age=86400"); return guiTep(req, res, path.join(DATA, "nen", nen[1]), nen[2] === "mp4" ? "video/mp4" : "image/jpeg"); }
      const ai = aiDay(req);
      if (xem && p === "/dang-nhap") { if (ai) { res.writeHead(302, { location: "/" }); return res.end(); } res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(fs.readFileSync(path.join(GOC, "public", "dang-nhap.html"))); }
      if (!xem && p === "/api/dang-nhap") {
        const b = await docBody(req, 4096), ten = String(b.ten || "").trim().toLowerCase().slice(0, 40), mk = String(b.mk || "").slice(0, 200), k1 = `${ip(req)}|${ten}`, k2 = ip(req);
        if (demSai(k1) >= 5 || demSai(k2) >= 20 || demSai(`|${ten}`) >= 30) return guiJson(res, 429, { loi: "Sai nhiều lần quá, chờ 15 phút rồi thử lại" });
        const x = nd.find((y) => y.ten === ten), tinh = await bamMk(mk, x?.muoi || "khong-co-nguoi-nay");
        if (!x || !crypto.timingSafeEqual(tinh, Buffer.from(x.bam, "hex"))) { for (const k of [k1, k2, `|${ten}`]) sai.set(k, [...(sai.get(k) || []), Date.now()]); return guiJson(res, 401, { loi: "Tên hoặc mật khẩu chưa đúng" }); }
        sai.delete(k1); const ma = crypto.randomBytes(32).toString("base64url");
        for (const k in phien) if (phien[k].han < Date.now()) delete phien[k];
        phien[bamPhien(ma)] = { ten, han: Date.now() + HAN_PHIEN }; luu(TEP_PHIEN, phien); x.vaoLuc = Date.now(); luu(TEP_ND, nd); doiTrangThai();
        res.setHeader("set-cookie", `phien=${ma}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${HAN_PHIEN / 1000}`);
        return guiJson(res, 200, { ok: true });
      }
      if (!ai) { if (xem && p === "/") { res.writeHead(302, { location: "/dang-nhap", "cache-control": "no-store" }); return res.end(); } return guiJson(res, 401, { loi: "Đăng nhập lại" }); }
      if (!(xem ? DUONG_XEM : DUONG_LAM).some((x) => x.test(p))) return guiJson(res, 404, { loi: "Không có trang này" });
      if (p === "/api/dang-xuat") { delete phien[ai.khoa]; luu(TEP_PHIEN, phien); res.setHeader("set-cookie", "phien=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"); return guiJson(res, 200, { ok: true }); }
      req.ngoai = { ten: ai.ten };
      return await xuLy(req, res);
    } catch (e) { console.error("Cửa ngoài:", e.message); if (!res.headersSent) guiJson(res, 500, { loi: "Lỗi máy chủ" }); else res.end(); }
  });

  // Đường nối tới VPS: ssh ngược bằng khoá riêng chỉ được mở đúng một cổng nội bộ. Đứt thì tự nối lại.
  const tt = { bat: false, noi: false, tu: null, loi: "" }; let p = null, dung = false;
  const datTt = (d) => { const cu = JSON.stringify(tt); Object.assign(tt, d); if (JSON.stringify(tt) !== cu) doiTrangThai(); };
  function donCu() { try { const pid = Number(fs.readFileSync(TEP_PID, "utf8")); if (pid && /ssh\.exe/i.test(execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true }))) process.kill(pid); } catch { /* không có */ } }
  async function noi() {
    const c = doc(TEP_CH, null); if (!c?.bat) return; tt.bat = true; donCu();
    const chung = ["-i", c.khoa, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=2", "-o", "ExitOnForwardFailure=yes"], dich = `${c.nguoi}@${c.may}`;
    const chay = (doiSo) => new Promise((ok) => { let e = ""; p = spawn("ssh", [...chung, ...doiSo], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] }); if (p.pid) fs.writeFileSync(TEP_PID, String(p.pid)); p.stderr.on("data", (d) => { e = (e + d).slice(-500); }); p.on("error", (x) => ok(x.message)); p.on("close", () => ok(e.trim())); });
    for (let cho = 3; !dung;) {
      await chay([dich]);                                              // lệnh cố định trên VPS: cắt đường nối cũ còn treo của chính khoá này
      const luc = Date.now(), hen = setTimeout(() => { datTt({ noi: true, tu: Date.now(), loi: "" }); ghi("Web videoai.giauco.vn: đã nối"); }, 5000);
      const loi = await chay(["-N", "-R", `${c.nghe}:127.0.0.1:${CONG_NGOAI}`, dich]); clearTimeout(hen);
      if (tt.noi) ghi("Web videoai.giauco.vn: đứt đường nối, đang nối lại");
      datTt({ noi: false, loi: loi.split("\n").at(-1).slice(0, 160) }); cho = Date.now() - luc > 60_000 ? 3 : Math.min(60, cho * 2);
      await new Promise((r) => setTimeout(r, cho * 1000));
    }
  }
  process.on("exit", () => { dung = true; try { p?.kill(); } catch { /* đã tắt */ } });
  may.on("error", (e) => console.error("Cửa ngoài:", e.message));
  may.listen(CONG_NGOAI, "127.0.0.1", () => { noi(); });

  return {
    may, trangThai: () => ({ ...tt, nguoi: nd.map((x) => ({ ten: x.ten, luc: x.luc, vaoLuc: x.vaoLuc || null })) }),
    // Chỉ gọi từ trang Quản lý trên máy này
    async datNguoi(b) {
      const ten = String(b.ten || "").trim().toLowerCase(), mk = String(b.mk || "");
      if (!/^[a-z0-9][a-z0-9._-]{1,29}$/.test(ten)) throw new Error("Tên đăng nhập 2–30 ký tự, chỉ gồm chữ không dấu, số, dấu chấm, gạch");
      if (mk.length < 8) throw new Error("Mật khẩu ít nhất 8 ký tự");
      const muoi = crypto.randomBytes(16).toString("hex"), bam = (await bamMk(mk, muoi)).toString("hex"), x = nd.find((y) => y.ten === ten);
      if (x) { Object.assign(x, { muoi, bam }); xoaPhien(ten); } else nd.push({ ten, muoi, bam, luc: Date.now() });
      luu(TEP_ND, nd); doiTrangThai();
    },
    xoaNguoi(ten) { nd = nd.filter((x) => x.ten !== ten); luu(TEP_ND, nd); xoaPhien(ten); doiTrangThai(); },
  };
}
