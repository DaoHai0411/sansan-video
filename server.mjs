// Máy chủ web chat tạo video: http://127.0.0.1:5200 (chỉ máy này vào được).
// Tin nhắn → (Claude CLI viết prompt) → hàng đợi một lượt → CLI muse (cli/muse.mjs) → video hiện trong chat.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const GOC = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(GOC, "data");
const TEP_CHAT = path.join(DATA, "chat.json");
const THU_MUC_VIDEO = path.join(DATA, "video");
const THU_MUC_ANH = path.join(DATA, "tai-len");
const CLI = path.join(GOC, "cli", "muse.mjs");
const CONG = Number(process.env.PORT) || 5200;
const CLAUDE = process.env.MUSE_CLAUDE_BIN
  || path.join(os.homedir(), "AppData", "Roaming", "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe");

for (const d of [DATA, THU_MUC_VIDEO, THU_MUC_ANH]) fs.mkdirSync(d, { recursive: true });

const gioVN = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
const maMoi = () => crypto.randomBytes(6).toString("hex");

// ─── Lịch sử chat ─────────────────────────────────────────────────────────
let chat = [];
try { chat = JSON.parse(fs.readFileSync(TEP_CHAT, "utf8")); } catch { chat = []; }
// Lượt đang chạy khi máy chủ tắt giữa chừng: không biết đã gửi Muse chưa → đánh dấu lỗi, không tự chạy lại.
for (const m of chat) if (m.trangThai === "dang-tao" || m.trangThai === "cho") {
  m.trangThai = "loi"; m.loi = { detail: "Máy chủ tắt khi đang tạo — có thể đã gửi Muse, vào muse.ai kiểm trước khi tạo lại" };
}
let ghiHen = null;
function luu() {
  clearTimeout(ghiHen);
  ghiHen = setTimeout(() => {
    fs.writeFileSync(TEP_CHAT + ".tmp", JSON.stringify(chat, null, 1));
    fs.renameSync(TEP_CHAT + ".tmp", TEP_CHAT);
  }, 200);
}
luu();

// ─── SSE ──────────────────────────────────────────────────────────────────
const khach = new Set();
function phat(loai, du) {
  const s = `event: ${loai}\ndata: ${JSON.stringify(du)}\n\n`;
  for (const r of khach) r.write(s);
}
function capNhat(m) { luu(); phat("tin", m); }

// ─── Gọi CLI muse ─────────────────────────────────────────────────────────
function chayMuse(doiSo, { hetGioMs = 0 } = {}) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...doiSo, "--json"], { cwd: GOC, windowsHide: true });
    let ra = "", loi = "";
    p.stdout.on("data", (d) => { ra += d; });
    p.stderr.on("data", (d) => { loi += d; });
    const hen = hetGioMs ? setTimeout(() => p.kill(), hetGioMs) : null;
    p.on("close", (ma) => {
      clearTimeout(hen);
      const dong = ra.trim().split("\n").pop() || "";
      let kq;
      try { kq = JSON.parse(dong); } catch { kq = { status: "fail", error: { detail: (loi || ra || "CLI muse không trả kết quả").slice(0, 500) } }; }
      kq.exit_code = ma;
      ok(kq);
    });
  });
}

// ─── Claude viết prompt ───────────────────────────────────────────────────
const LOI_DAN_CLAUDE = `Bạn viết prompt cho Muse Video (AI tạo clip ~10 giây). Người dùng mô tả bằng tiếng Việt video họ muốn.
Viết lại thành MỘT prompt tiếng Anh, 40–90 từ, tả một cảnh liền mạch: chủ thể, hành động, bối cảnh, ánh sáng, chuyển động máy quay, phong cách.
Nếu người dùng muốn nhân vật nói tiếng Việt, giữ nguyên câu thoại tiếng Việt trong ngoặc kép, dạng: Dialogue (Vietnamese): "...".
Nếu có ảnh đính kèm, nhắc "the person/product in the reference image" thay vì tả lại ngoại hình.
Không dùng markdown, không giải thích, không ghi tỉ lệ khung hay thời lượng. Chỉ in ra prompt.`;

function vietPrompt(noiDung, soAnh) {
  return new Promise((ok, loi) => {
    if (!fs.existsSync(CLAUDE)) return loi(new Error("Không thấy Claude CLI trên máy"));
    const p = spawn(CLAUDE, ["-p", "--output-format", "text", "--model", process.env.MUSE_CLAUDE_MODEL || "sonnet"],
      { cwd: os.tmpdir(), windowsHide: true });
    let ra = "", e = "";
    p.stdout.on("data", (d) => { ra += d; });
    p.stderr.on("data", (d) => { e += d; });
    const hen = setTimeout(() => p.kill(), 120_000);
    p.on("error", loi);
    p.on("close", (ma) => {
      clearTimeout(hen);
      const t = ra.trim();
      if (ma === 0 && t) ok(t);
      else loi(new Error((e || ra || `Claude CLI thoát mã ${ma}`).trim().slice(0, 300)));
    });
    p.stdin.end(`${LOI_DAN_CLAUDE}\n\nSố ảnh đính kèm: ${soAnh}\nMô tả của người dùng:\n${noiDung}`);
  });
}

// ─── Hàng đợi: một video một lúc ──────────────────────────────────────────
const hang = [];
let dangChay = false;
async function chayHang() {
  if (dangChay) return;
  dangChay = true;
  while (hang.length) {
    const m = hang.shift();
    m.trangThai = "dang-tao"; m.batDau = Date.now(); capNhat(m);
    const doiSo = ["video", m.prompt, "--khung", m.khung, "--ra", THU_MUC_VIDEO];
    if (m.giay) doiSo.push("--giay", String(m.giay));
    for (const a of m.anh || []) doiSo.push("--anh", path.join(THU_MUC_ANH, a));
    const kq = await chayMuse(doiSo, { hetGioMs: 15 * 60_000 });
    if (kq.status === "ok") {
      m.trangThai = "xong";
      m.video = path.basename(kq.path);
      m.thongTin = { giay: kq.duration_seconds, rong: kq.width, cao: kq.height, mat: kq.elapsed_seconds };
    } else {
      m.trangThai = "loi";
      m.loi = kq.error || { detail: "Lỗi không rõ" };
      if (kq.exit_code === 3) {
        m.loi.remediation = "Bấm Đăng nhập Muse ở góc trên rồi tạo lại";
        trangThaiMuse = { dang_nhap: false, luc: Date.now() };
        phat("muse", trangThaiMuse);
      }
    }
    m.xongLuc = gioVN();
    capNhat(m);
  }
  dangChay = false;
  layTrangThai(true);
}

// ─── Trạng thái đăng nhập (đệm 2 phút; không kiểm khi đang tạo vì CLI có khoá) ──
let trangThaiMuse = null, dangKiem = null, dangDangNhap = false;
async function layTrangThai(ep = false) {
  if (dangChay || dangDangNhap) return trangThaiMuse;
  if (!ep && trangThaiMuse && Date.now() - trangThaiMuse.luc < 120_000) return trangThaiMuse;
  dangKiem ||= chayMuse(["trang-thai"], { hetGioMs: 90_000 }).then((kq) => {
    trangThaiMuse = { dang_nhap: !!kq.dang_nhap, luc: Date.now(), loi: kq.status === "fail" ? kq.error?.detail : undefined };
    phat("muse", trangThaiMuse);
    return trangThaiMuse;
  }).finally(() => { dangKiem = null; });
  return dangKiem;
}

// ─── HTTP ─────────────────────────────────────────────────────────────────
function guiJson(res, ma, du) {
  res.writeHead(ma, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(du));
}
async function docBody(req, toiDa = 40 * 1024 * 1024) {
  const phan = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > toiDa) throw new Error("Dữ liệu quá lớn"); phan.push(c); }
  return JSON.parse(Buffer.concat(phan).toString("utf8") || "{}");
}
function luuAnh(dsAnh = []) {
  const ten = [];
  for (const a of dsAnh.slice(0, 4)) {
    const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(String(a.dataUrl || ""));
    if (!m) throw new Error("Ảnh phải là PNG/JPG/WebP");
    const t = `${Date.now()}-${maMoi()}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
    fs.writeFileSync(path.join(THU_MUC_ANH, t), Buffer.from(m[2], "base64"));
    ten.push(t);
  }
  return ten;
}
function guiTep(req, res, tep, loai) {
  if (!fs.existsSync(tep)) { res.writeHead(404); return res.end(); }
  const kt = fs.statSync(tep).size;
  const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (r) {
    const dau = r[1] ? Number(r[1]) : 0, cuoi = r[2] ? Number(r[2]) : kt - 1;
    res.writeHead(206, { "content-type": loai, "content-range": `bytes ${dau}-${cuoi}/${kt}`, "accept-ranges": "bytes", "content-length": cuoi - dau + 1 });
    return fs.createReadStream(tep, { start: dau, end: cuoi }).pipe(res);
  }
  res.writeHead(200, { "content-type": loai, "content-length": kt, "accept-ranges": "bytes" });
  fs.createReadStream(tep).pipe(res);
}
const tenAnToan = (s) => /^[\w.-]+$/.test(s) && !s.includes("..");

const may = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const p = u.pathname;
  try {
    // Chặn trang khác gọi vào (máy chủ dùng tài khoản muse.ai của anh).
    if (req.method !== "GET" && req.headers.origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(req.headers.origin))
      return guiJson(res, 403, { loi: "Không cho phép" });

    if (req.method === "GET" && (p === "/" || p === "/index.html")) return guiTep(req, res, path.join(GOC, "public", "index.html"), "text/html; charset=utf-8");
    if (req.method === "GET" && p.startsWith("/video/") && tenAnToan(p.slice(7))) return guiTep(req, res, path.join(THU_MUC_VIDEO, p.slice(7)), "video/mp4");
    if (req.method === "GET" && p.startsWith("/anh/") && tenAnToan(p.slice(5))) {
      const t = p.slice(5); return guiTep(req, res, path.join(THU_MUC_ANH, t), t.endsWith(".png") ? "image/png" : t.endsWith(".webp") ? "image/webp" : "image/jpeg");
    }
    if (req.method === "GET" && p === "/api/lich-su") return guiJson(res, 200, { chat, muse: trangThaiMuse, dangDangNhap });
    if (req.method === "GET" && p === "/api/trang-thai") return guiJson(res, 200, await layTrangThai(u.searchParams.has("moi")) || {});

    if (req.method === "GET" && p === "/api/su-kien") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(": chao\n\n");
      khach.add(res);
      const giu = setInterval(() => res.write(": ping\n\n"), 25_000);
      req.on("close", () => { clearInterval(giu); khach.delete(res); });
      return;
    }

    if (req.method === "POST" && p === "/api/dang-nhap") {
      if (dangChay) return guiJson(res, 409, { loi: "Đang tạo video, chờ xong rồi đăng nhập" });
      if (dangDangNhap) return guiJson(res, 200, { ok: true });
      dangDangNhap = true; phat("dang-nhap", { dangDangNhap });
      guiJson(res, 200, { ok: true });
      const kq = await chayMuse(["dang-nhap"], { hetGioMs: 330_000 });
      dangDangNhap = false;
      trangThaiMuse = { dang_nhap: kq.status === "ok", luc: Date.now(), loi: kq.status === "fail" ? kq.error?.detail : undefined };
      phat("dang-nhap", { dangDangNhap }); phat("muse", trangThaiMuse);
      return;
    }

    // Bước 1: anh gửi tin → lưu tin + (nếu bật) nhờ Claude viết prompt → chờ anh bấm Tạo.
    if (req.method === "POST" && p === "/api/tin") {
      const b = await docBody(req);
      const noiDung = String(b.noiDung || "").trim();
      if (!noiDung) return guiJson(res, 400, { loi: "Tin nhắn trống" });
      const khung = ["9:16", "16:9", "1:1"].includes(b.khung) ? b.khung : "9:16";
      const giay = Math.max(2, Math.min(60, Number(b.giay) || 10));
      const anh = luuAnh(b.anh);
      const nguoi = { id: maMoi(), vai: "nguoi", noiDung, anh, khung, giay, luc: gioVN() };
      chat.push(nguoi); capNhat(nguoi);
      const tra = { id: maMoi(), vai: "may", traLoi: nguoi.id, anh, khung, giay, luc: gioVN(),
        prompt: b.goThang ? noiDung : "", trangThai: b.goThang ? "cho-duyet" : "viet-prompt" };
      chat.push(tra); capNhat(tra);
      guiJson(res, 200, { ok: true, id: tra.id });
      if (!b.goThang) {
        try { tra.prompt = await vietPrompt(noiDung, anh.length); tra.trangThai = "cho-duyet"; }
        catch (e) { tra.prompt = noiDung; tra.trangThai = "cho-duyet"; tra.canhBao = `Claude không viết được prompt (${e.message}) — đang dùng nguyên câu của anh`; }
        capNhat(tra);
      }
      return;
    }

    // Bước 2: anh duyệt (có thể sửa prompt) → vào hàng đợi.
    const mTao = /^\/api\/tin\/([\w]+)\/tao$/.exec(p);
    if (req.method === "POST" && mTao) {
      const m = chat.find((x) => x.id === mTao[1] && x.vai === "may");
      if (!m) return guiJson(res, 404, { loi: "Không thấy tin" });
      if (!["cho-duyet", "loi"].includes(m.trangThai)) return guiJson(res, 409, { loi: "Tin này đang tạo hoặc đã xong" });
      const b = await docBody(req);
      if (b.prompt && String(b.prompt).trim()) m.prompt = String(b.prompt).trim();
      if (["9:16", "16:9", "1:1"].includes(b.khung)) m.khung = b.khung;
      delete m.loi; delete m.canhBao;
      m.trangThai = "cho"; capNhat(m);
      hang.push(m);
      chayHang();
      return guiJson(res, 200, { ok: true, viTri: hang.length });
    }

    const mHuy = /^\/api\/tin\/([\w]+)\/huy$/.exec(p);
    if (req.method === "POST" && mHuy) {
      const m = chat.find((x) => x.id === mHuy[1]);
      const i = hang.indexOf(m);
      if (!m || (m.trangThai !== "cho-duyet" && i < 0)) return guiJson(res, 409, { loi: "Không huỷ được tin đang tạo" });
      if (i >= 0) hang.splice(i, 1);
      m.trangThai = "huy"; capNhat(m);
      return guiJson(res, 200, { ok: true });
    }

    guiJson(res, 404, { loi: "Không có đường này" });
  } catch (e) {
    if (!res.headersSent) guiJson(res, 500, { loi: e.message });
  }
});

may.listen(CONG, "127.0.0.1", () => {
  console.log(`[${gioVN()}] Muse Chat chạy ở http://127.0.0.1:${CONG}`);
  layTrangThai(true);
});
