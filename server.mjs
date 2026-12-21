// Máy chủ web chat tạo video: http://127.0.0.1:5200 (chỉ máy này vào được).
// Tin nhắn → (Claude CLI viết prompt) → hàng đợi một lượt → CLI muse (cli/muse.mjs) → video hiện trong chat.
import { goi as goiMay } from "./chuyen-may.mjs";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { taoAppReview } from "./review.mjs";
import { taoCuaNgoai } from "./cua-ngoai.mjs";
import { dsAccNgoai, chromeDangChay, mocHoi, chayDoiAcc, accTuId, THU_MUC_CHROME } from "./acc-ngoai.mjs";

const GOC = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.MUSE_DATA_DIR || path.join(GOC, "data");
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
const KIN = new Set(["ho-so", "quan-ly"]);      // mail, trạng thái acc: không gửi cho người vào từ videoai.giauco.vn
function phat(loai, du) {
  const s = `event: ${loai}\ndata: ${JSON.stringify(du)}\n\n`;
  for (const r of khach) if (!r.ngoai || (!KIN.has(loai) && (!["review", "tin"].includes(loai) || du.chuViec === r.ngoai))) r.write(s);      // người vào từ ngoài chỉ nhận việc của chính mình
}
function capNhat(m) { luu(); phat("tin", m); if (m.chuViec && m.vai === "may") cuaNgoai.ghiViec(m.chuViec, { id: m.id, app: "studio", ten: chat.find((x) => x.id === m.traLoi)?.noiDung || "Video", luc: m.luc, xongLuc: m.video ? m.xongLuc || gioVN() : null, ton: 0, lam: ["cho", "dang-tao"].includes(m.trangThai) }); }

// ─── Gọi CLI muse ─────────────────────────────────────────────────────────
// Mọi lệnh CLI chạy lần lượt (CLI có khoá: gọi chồng nhau là lệnh sau bị bỏ ngang).
let chuoiCli = Promise.resolve();
function chayMuse(doiSo, tuyChon) {
  const lan = chuoiCli.then(() => chayMuseNgay(doiSo, tuyChon));
  chuoiCli = lan.catch(() => {});
  return lan;
}
function chayMuseNgay(doiSo, { hetGioMs = 0, tienDo, nhanTienTrinh } = {}) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...doiSo, "--json"], { cwd: GOC, windowsHide: true, env: { ...process.env, MUSE_NGHE_DUNG: "1" } });
    p.stdin.on("error", () => {});
    nhanTienTrinh?.(p);
    let ra = "", loi = "";
    p.stdout.on("data", (d) => { ra += d; });
    let duoi = "";
    p.stderr.on("data", (d) => {                      // dòng @@{…} là tiến độ, còn lại là lỗi
      const dong = (duoi + d).split("\n"); duoi = dong.pop();
      for (const x of dong) { if (!x.startsWith("@@")) loi += x + "\n"; else try { tienDo?.(JSON.parse(x.slice(2))); } catch { /* bỏ qua */ } }
    });
    const hen = hetGioMs ? setTimeout(() => p.kill(), hetGioMs) : null;
    p.on("close", (ma) => {
      clearTimeout(hen); loi += duoi;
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
  return hoiClaude(LOI_DAN_CLAUDE, `Số ảnh đính kèm: ${soAnh}\nMô tả của người dùng:\n${noiDung}`);
}
function hoiClaude(loiDan, noiDung) {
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
    p.stdin.end(`${loiDan}\n\n${noiDung}`);
  });
}

// ─── Hồ sơ Muse: mỗi hồ sơ = một Chrome riêng = một tài khoản muse.ai ─────────
const TEP_HO_SO = path.join(DATA, "ho-so.json");
let hoSo;
try { hoSo = JSON.parse(fs.readFileSync(TEP_HO_SO, "utf8")); } catch { hoSo = null; }
if (!hoSo?.ds?.length) hoSo = { ds: [{ id: "mac-dinh", ten: "Muse 1" }], dangDung: "mac-dinh" };
// Acc do tool Quản lý Chrome quản lý. Hồ sơ riêng cũ của Muse Chat chỉ dùng khi tool đó chưa giao acc nào.
const tatCaHoSo = () => [...hoSo.ds, ...dsAccNgoai()];      // acc của SanSan (mỗi acc một thư mục Chrome riêng) rồi tới acc nối từ tool Quản lý Chrome
if (!tatCaHoSo().some((h) => h.id === hoSo.dangDung)) hoSo.dangDung = tatCaHoSo()[0].id;
const luuHoSo = () => fs.writeFileSync(TEP_HO_SO, JSON.stringify(hoSo, null, 1));
luuHoSo();
const thuMucHoSo = (id) => (id === "mac-dinh" ? path.join(DATA, "trinh-duyet") : path.join(DATA, "ho-so", id));
const TEP_TT = path.join(DATA, "tt-ho-so.json");       // lưu lại để tắt bật không mất trạng thái đăng nhập
let ttHoSo = {};
try { ttHoSo = JSON.parse(fs.readFileSync(TEP_TT, "utf8")) || {}; } catch {}
// Nhật ký cho tool Quản lý Muse: ai làm gì lúc nào. Giữ 300 dòng gần nhất trong bộ nhớ, ghi đủ ra data/nhat-ky.log
const TEP_NK = path.join(DATA, "nhat-ky.log"), nhatKy = [];
try { nhatKy.push(...fs.readFileSync(TEP_NK, "utf8").trim().split("\n").slice(-200).map((x) => JSON.parse(x))); } catch {}
function ghiNk(acc, chu) {
  const d = { luc: Date.now(), acc, chu: String(chu).slice(0, 400) };
  nhatKy.push(d); if (nhatKy.length > 300) nhatKy.shift();
  fs.appendFile(TEP_NK, JSON.stringify(d) + "\n", () => {});
  phatQl();
}
const dangLam = {};                // id acc → { ten, tu, canh: { số cảnh: bước }, lan: {} } của việc đang chạy
const VEEPN_ID = "majdfhpaihoncoakbjgbdhglocklcgno";
const TEN_BUOC = { "noi-vpn": "nối VPN", "dang-tao": "Muse đang tạo", "cho-tai": "tạo xong, đang tải về", xong: "đã có clip", loi: "lỗi", "cho-lai": "Muse quá tải, chờ gửi lại", "cho-luot": "chờ lượt", "gui-hut": "mạng chập chờn, gửi lại" };
const TEN_DN = { "cai-vpn": "cài VPN", "mo-muse": "mở Muse", "cho-otp": "chờ mã OTP", "sai-otp": "mã chưa đúng, chờ mã khác", kiem: "đã nhập mã, đang vào Muse" };
let henQl = null;
// Gói dữ liệu để chuyển sang máy khác: { pt, xong, loi, mb }
let dongGoi = null; const TEP_GOI = path.join(GOC, "goi", "sansan-du-lieu.goi");
function dongGoiMay(mk) {
  if (dongGoi && !dongGoi.xong && !dongGoi.loi) throw new Error("Đang đóng gói rồi");
  if (mk.length < 8) throw new Error("Mật khẩu ít nhất 8 ký tự");
  let ds = []; try { ds = JSON.parse(fs.readFileSync(path.join(DATA, "review.json"), "utf8")); } catch { /* chưa có */ }
  if (Object.keys(dangLam).length || dn || ds.some((r) => ["dang-chay", "viet-loi"].includes(r.trangThai))) throw new Error("Đang có việc chạy, chờ xong rồi đóng gói");
  dongGoi = { pt: 0, xong: false, loi: "" };
  goiMay({ DATA, ra: TEP_GOI, mk, tienDo: (x) => { const n = Math.floor(x * 100); if (n !== dongGoi.pt) { dongGoi.pt = n; phatQl(); } } })
    .then((r) => { dongGoi = { pt: 100, xong: true, loi: "", so: r.so, mb: Math.round(r.tong / 1e6) }; ghiNk("web", `Đóng gói dữ liệu: xong, ${r.so} file`); spawn("explorer.exe", [`/select,${TEP_GOI}`], { detached: true, stdio: "ignore" }).unref(); }, (e) => { dongGoi = { pt: 0, xong: false, loi: e.message }; }).finally(phatQl);
}
// Mở ngay tại máy (không đăng nhập): đếm mọi video trên máy
function demTatCa() {
  const n = gioVN().slice(0, 10), v = [...appReview.demViec(), ...chat.filter((m) => m.vai === "may").map((m) => ({ xongLuc: m.trangThai === "xong" && m.video ? m.xongLuc || m.luc || "" : null, lam: ["cho", "dang-tao"].includes(m.trangThai) }))];
  return { xongNay: v.filter((x) => x.xongLuc?.startsWith(n)).length, xong: v.filter((x) => x.xongLuc != null).length, lam: v.filter((x) => x.lam).length };
}
function phatQl() { henQl ||= setTimeout(() => { henQl = null; phat("quan-ly", goiQl()); }, 250); }
function goiQl() {
  const g = goiHoSo(), tk = appReview.thongKe();
  for (const m of chat) if (m.vai === "may" && m.trangThai === "xong" && m.video && m.hoSo) (tk[m.hoSo] ||= { so: 0, ton: null }).so++;
  return { ...g, goi: dongGoi, web: cuaNgoai.trangThai(), nhatKy: nhatKy.slice(-150), ds: g.ds.map((h) => {
    const a = accTuId(h.id), thuMuc = a ? path.join(THU_MUC_CHROME, a) : path.join(thuMucHoSo(h.id), "Default");
    return { ...h, vpnCai: fs.existsSync(path.join(thuMuc, "Extensions", VEEPN_ID)), lam: dangLam[h.id] || null, video: tk[h.id] || { so: 0, ton: null } };
  }) };
}                 // id → { dang_nhap, luc, loi }
let dn = null;                     // lượt đăng nhập bằng mail + OTP đang chạy: { id, buoc, lan, p }
let dangDangNhap = null;           // id hồ sơ đang mở cửa sổ đăng nhập
const timHoSo = (id) => tatCaHoSo().find((h) => h.id === id);
// Hạn mức tuần đọc từ Settings → Usage của muse.ai, lưu ra file để khởi động lại vẫn còn: id → { da_dung, hoi_lai, goi, luc }
const TEP_HAN_MUC = path.join(DATA, "han-muc.json");
let hanMuc = {};
try { hanMuc = JSON.parse(fs.readFileSync(TEP_HAN_MUC, "utf8")) || {}; } catch {}
function ghiHanMuc(id, hm) {
  if (!hm || !Number.isFinite(hm.da_dung)) return;
  hanMuc[id] = hm;
  fs.writeFileSync(TEP_HAN_MUC, JSON.stringify(hanMuc, null, 1));
}
// Acc hết lượt tạo video: id → mốc có lại (ms)
const TEP_HET = path.join(DATA, "het-luot.json");
let hetHan = {};
try { hetHan = JSON.parse(fs.readFileSync(TEP_HET, "utf8")) || {}; } catch {}
const luuHet = () => fs.writeFileSync(TEP_HET, JSON.stringify(hetHan, null, 1));
function goiHoSo() {
  return { ds: tatCaHoSo().map((h) => ({ ...h, tt: ttHoSo[h.id] || null, hanMuc: hanMuc[h.id] || null, hetDen: hetHan[h.id] > Date.now() ? hetHan[h.id] : null })), dangDung: hoSo.dangDung, dangDangNhap, dn: dn && { id: dn.id, buoc: dn.buoc, lan: dn.lan, tuDong: !!dn.tuDong }, choDn: hangDn };
}
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Hộp thư tạm kiểu tuan89.site: <gốc>/api/temp-mail/inbox?email=… trả { messages: [{ id, from_email, otp_code, … }] } (đo 20/12)
async function docHopThu(h) {
  const r = await fetch(`${new URL(h.hopThu).origin}/api/temp-mail/inbox?email=${encodeURIComponent(h.email)}`, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Mozilla/5.0" } });
  return ((await r.json()).messages || []).filter((m) => /^\w{4,10}$/.test(m.otp_code || "") && /meta/i.test(`${m.from_email} ${m.sender_name}`));
}
// Đăng nhập lần lượt từng acc: mỗi lúc chỉ một Chrome chạy
const hangDn = [];
let dangChayDn = false;
async function xepDn(h) {
  if (!hangDn.includes(h.id) && dn?.id !== h.id) hangDn.push(h.id);
  phatHoSo();
  if (dangChayDn) return;
  dangChayDn = true;
  try { while (hangDn.length) { const id = hangDn.shift(), x = hoSo.ds.find((y) => y.id === id); if (x?.email) await dangNhapOtp(x).catch((e) => console.error(`Đăng nhập ${x.id} lỗi: ${e.message}`)); } }
  finally { dangChayDn = false; dn = null; dangDangNhap = null; phatHoSo(); }
}
async function dangNhapOtp(h) {
  dn = { id: h.id, buoc: "mo-muse" }; dangDangNhap = h.id; phatHoSo();
  // Có link hộp thư: nhớ các thư đang có, lát nữa thư nào mới tới là mã của lượt này. 3 phút không thấy thì hiện ô cho anh tự dán.
  const thuCu = new Set(), luot = dn;
  if (h.hopThu) try { for (const m of await docHopThu(h)) thuCu.add(m.id); } catch { /* hộp thư lỗi: vẫn đăng nhập, anh tự dán mã */ }
  let dangDo = false;
  const doMa = async () => {
    if (dangDo) return;
    dangDo = true; luot.tuDong = true; phatHoSo();
    const het = Date.now() + 180_000;
    while (dn === luot && ["cho-otp", "sai-otp"].includes(luot.buoc) && Date.now() < het) {
      const m = (await docHopThu(h).catch(() => [])).find((x) => !thuCu.has(x.id));
      if (m && dn === luot && luot.p) { ghiNk(h.id, "Đăng nhập: đã lấy mã trong hộp thư"); thuCu.add(m.id); luot.p.stdin.write(`otp ${m.otp_code}\n`); luot.buoc = "kiem"; dangDo = false; phatHoSo(); return; }
      await new Promise((r) => setTimeout(r, 3000));
    }
    dangDo = false; luot.tuDong = false; if (dn === luot) phatHoSo();
  };
  const kq = await chayMuse(["dang-nhap-otp", "--ho-so", h.id, "--email", h.email], { hetGioMs: 40 * 60_000,
    tienDo: (t) => { if (t.dn && dn) { if (dn.buoc !== t.dn || dn.lan !== t.lan) ghiNk(h.id, `Đăng nhập: ${TEN_DN[t.dn] || t.dn}${t.lan > 1 ? ` (nối VPN lần ${t.lan})` : ""}`); dn.buoc = t.dn; dn.lan = t.lan; phatHoSo(); if (h.hopThu && ["cho-otp", "sai-otp"].includes(t.dn)) doMa(); } }, nhanTienTrinh: (p) => { if (dn) { dn.p = p; if (dn.huy) p.stdin.write("dung\n"); } } });
  ttHoSo[h.id] = { dang_nhap: kq.status === "ok", luc: Date.now(), loi: kq.status === "ok" || dn?.huy ? undefined : [kq.error?.detail, kq.error?.remediation].filter(Boolean).join(". ") };
  ghiHanMuc(h.id, kq.han_muc);
  ghiNk(h.id, kq.status === "ok" ? "Đăng nhập: xong" : `Đăng nhập: ${dn?.huy ? "đã huỷ" : `lỗi — ${ttHoSo[h.id].loi || "không rõ"}`}`);
  if (kq.status === "ok" && hetHan[hoSo.dangDung] > Date.now() && !(hetHan[h.id] > Date.now())) hoSo.dangDung = h.id;      // acc đang dùng đã hết lượt thì chuyển sang acc vừa thêm
  luuHoSo(); dn = null; dangDangNhap = null; phatHoSo();
}
const phatHoSo = () => { fs.writeFile(TEP_TT, JSON.stringify(ttHoSo, null, 1), () => {}); phat("ho-so", goiHoSo()); phatQl(); };
let dauNgoai = JSON.stringify(dsAccNgoai());
setInterval(() => {                 // tool Quản lý Chrome vừa thêm / bỏ / đổi tên acc
  const moi = JSON.stringify(dsAccNgoai());
  if (moi === dauNgoai) return;
  dauNgoai = moi;
  if (!timHoSo(hoSo.dangDung)) { hoSo.dangDung = tatCaHoSo()[0].id; luuHoSo(); }
  phatHoSo();
}, 2000).unref();

// Tạo video; acc hết lượt thì tự sang acc kế tiếp. choDong(true/false): đang chờ anh đóng Chrome của tool hay không.
function taoVideo(tu, doiSo, { choDong = () => {}, doiAcc = () => {}, lamLai = async (kq) => kq, tienDo, nhanTienTrinh, huy = () => false, motAcc = false, ten = "", gop = false } = {}) {      // gop: lượt này chỉ là một phần của video, việc ghi "bắt đầu / xong" do review.mjs lo khi cả video xong
  const viec = doiSo[0] === "hoi" ? `Viết kịch bản${ten ? ` ${ten}` : ""}` : `Video ${ten || "Studio"}`;
  return chayDoiAcc({
    tu, ds: motAcc ? () => tatCaHoSo().filter((h) => h.id === tu) : tatCaHoSo, hetHan: motAcc ? {} : hetHan, tt: ttHoSo,      // motAcc: chỉ tải clip về, acc hết lượt vẫn tải được
    chay: async (id) => {
      const d = dangLam[id] = { ten: viec, tu: Date.now(), canh: {}, lan: {} };
      if (!gop) ghiNk(id, `${viec}: bắt đầu`);
      const truoc = hanMuc[id]?.da_dung;
      const theo = (t) => {
        if (t.so) {
          if (d.canh[t.so] !== t.buoc || d.lan[t.so] !== t.lan) ghiNk(id, `${viec} · cảnh ${t.so}: ${TEN_BUOC[t.buoc] || t.buoc}${t.lan > 1 ? ` lần ${t.lan}` : ""}`);
          d.canh[t.so] = t.buoc; d.lan[t.so] = t.lan;
        }
        tienDo?.(t);
      };
      const goi = async (them = []) => { const k = await chayMuse([...doiSo, "--ho-so", id, ...them], { hetGioMs: (doiSo[0] === "nhieu-video" ? 65 : 15) * 60_000, tienDo: theo, nhanTienTrinh }); ghiHanMuc(id, k.han_muc); return k; };
      let kq;
      try { kq = await lamLai(await goi(), goi); } finally { delete dangLam[id]; }
      const sau = kq.han_muc?.da_dung; kq.ton = Number.isFinite(truoc) && Number.isFinite(sau) && sau >= truoc ? sau - truoc : null;      // token tuần lượt này đã dùng
      if (!gop) ghiNk(id, kq.status === "ok" ? `${viec}: xong${kq.canh?.some((c) => c.error) ? `, còn cảnh ${kq.canh.filter((c) => c.error).map((c) => c.so).join(", ")} lỗi (${kq.canh.find((c) => c.error).error.detail})` : ""}` : `${viec}: lỗi — ${[kq.error?.detail, kq.error?.remediation].filter(Boolean).join(". ") || "không rõ"}`);
      if (kq.status === "ok") { ttHoSo[id] = { dang_nhap: true, luc: Date.now() }; if (hetHan[id]) { delete hetHan[id]; luuHet(); } }
      else if (kq.exit_code === 3) ttHoSo[id] = { dang_nhap: false, luc: Date.now() };
      phatHoSo();
      return kq;
    },
    danhDauHet: (id, kq) => { hetHan[id] = mocHoi(kq.han_muc?.hoi_lai || hanMuc[id]?.hoi_lai); luuHet(); phatHoSo(); },
    danhDauTt: () => {},
    doiAcc: (id) => { ghiNk(id, "Acc trước hết lượt, chuyển sang acc này"); hoSo.dangDung = id; luuHoSo(); phatHoSo(); doiAcc(id, timHoSo(id)?.ten || id); },
    choChrome: async () => {
      const het = Date.now() + 2 * 3600_000;
      let bao = false;
      while (chromeDangChay()) {
        if (!bao) { bao = true; choDong(true); }
        if (huy() || Date.now() > het) { choDong(false); return false; }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (bao) choDong(false);
      return true;
    },
  });
}

// ─── App Review sản phẩm (review.mjs) ─────────────────────────────────────
const appReview = taoAppReview({ ghi: (acc, chu) => ghiNk(acc, chu), ghiViec: (ten, v) => cuaNgoai.ghiViec(ten, v), DATA, THU_MUC_VIDEO, THU_MUC_ANH, phat, maMoi, gioVN,
  luuAnh: (...a) => luuAnh(...a), taoVideo: (doiSo, tuyChon) => taoVideo(hoSo.dangDung, doiSo, tuyChon), accDangDung: () => hoSo.dangDung,
  chonAcc: (id) => { if (!timHoSo(id)) return false; hoSo.dangDung = id; luuHoSo(); phatHoSo(); return true; } });

// ─── Hàng đợi: một video một lúc ──────────────────────────────────────────
const hang = [];
let dangChay = null;               // tin đang tạo
async function chayHang() {
  if (dangChay) return;
  while (hang.length) {
    const m = hang.shift();
    dangChay = m;
    m.trangThai = "dang-tao"; m.batDau = Date.now(); capNhat(m);
    const hs = timHoSo(m.hoSo);
    let kq;
    if (!hs) kq = { status: "fail", error: { detail: "Acc của tin này không còn trong Muse Chat", remediation: "Bấm Tạo lại" } };
    else {
      const doiSo = ["video", m.prompt, "--khung", m.khung, "--ra", THU_MUC_VIDEO];
      if (m.giay) doiSo.push("--giay", String(m.giay));
      for (const a of m.anh || []) doiSo.push("--anh", path.join(THU_MUC_ANH, a));
      ({ kq } = await taoVideo(m.hoSo, doiSo, {
        choDong: (b) => { if (b) m.choDong = true; else { delete m.choDong; m.batDau = Date.now(); } capNhat(m); },
        doiAcc: (id) => { m.hoSo = id; m.batDau = Date.now(); capNhat(m); },
      }));
      delete m.choDong;
    }
    if (kq.status === "ok") {
      m.trangThai = "xong";
      m.video = path.basename(kq.path);
      m.thongTin = { giay: kq.duration_seconds, rong: kq.width, cao: kq.height, mat: kq.elapsed_seconds };
    } else {
      m.trangThai = "loi";
      m.loi = kq.error || { detail: "Lỗi không rõ" };
      if (kq.exit_code === 3) {
        m.loi.remediation = `Đăng nhập lại ${timHoSo(m.hoSo)?.ten || "acc"} ở tool Quản lý Chrome, hoặc chọn acc khác ở đó, rồi tạo lại`;
      }
    }
    m.xongLuc = gioVN();
    capNhat(m); phatHoSo();
  }
  dangChay = null;
}

// ─── Trạng thái đăng nhập của hồ sơ (đệm 2 phút; không kiểm khi CLI đang bận vì có khoá) ──
const dangKiem = {};
let dangKiemHet = false;
async function layTrangThai(id = hoSo.dangDung, ep = false) {
  if (dangChay || dangDangNhap || hang.length || !timHoSo(id) || (accTuId(id) && chromeDangChay())) return ttHoSo[id];
  if (!ep && ttHoSo[id] && Date.now() - ttHoSo[id].luc < 120_000) return ttHoSo[id];
  dangKiem[id] ||= chayMuse(["trang-thai", "--ho-so", id], { hetGioMs: 90_000 }).then((kq) => {
    if (kq.exit_code === 11 || kq.error?.type === "chrome-ban") return ttHoSo[id];          // CLI đang bận, giữ trạng thái cũ
    ttHoSo[id] = { dang_nhap: !!kq.dang_nhap, luc: Date.now(), loi: kq.status === "fail" ? kq.error?.detail : undefined };
    ghiHanMuc(id, kq.han_muc);
    phatHoSo();
    return ttHoSo[id];
  }).finally(() => { delete dangKiem[id]; });
  return dangKiem[id];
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
  res.writeHead(200, { "content-type": loai, "content-length": kt, "accept-ranges": "bytes", ...(/html/.test(loai) ? { "cache-control": "no-cache" } : {}) });
  fs.createReadStream(tep).pipe(res);
}
// Ảnh bìa của video cho trang Lịch sử: lấy một khung hình, làm một lần rồi giữ trong data/bia
const dangLamBia = new Map();
function lamBia(ten) {
  const ra = path.join(DATA, "bia", `${ten}.jpg`);
  if (fs.existsSync(ra)) return Promise.resolve(ra);
  if (!dangLamBia.has(ten)) dangLamBia.set(ten, new Promise((ok) => {
    fs.mkdirSync(path.dirname(ra), { recursive: true });
    const p = spawn("ffmpeg", ["-v", "error", "-y", "-ss", "0.5", "-i", path.join(THU_MUC_VIDEO, ten), "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", ra], { windowsHide: true });
    p.on("error", () => ok(ra)); p.on("close", () => ok(ra));
  }).finally(() => dangLamBia.delete(ten)));
  return dangLamBia.get(ten);
}
const tenAnToan = (s) => /^[\w.-]+$/.test(s) && !s.includes("..");

async function xuLyYeuCau(req, res) {
  const u = new URL(req.url, "http://x");
  const p = u.pathname;
  try {
    // Chặn trang khác gọi vào (máy chủ dùng tài khoản muse.ai của anh).
    if (!req.ngoai && req.method !== "GET" && req.headers.origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(req.headers.origin))
      return guiJson(res, 403, { loi: "Không cho phép" });

    if (req.method === "GET" && (p === "/" || p === "/index.html")) return guiTep(req, res, path.join(GOC, "public", "index.html"), "text/html; charset=utf-8");
    if (req.method === "GET" && /^\/bia\/the-[0-9a-f]{8}\.jpg$/.test(p)) return guiTep(req, res, path.join(DATA, "bia", p.slice(5)), "image/jpeg");
    if (req.method === "GET" && p.startsWith("/bia/") && tenAnToan(p.slice(5)) && fs.existsSync(path.join(THU_MUC_VIDEO, p.slice(5)))) return guiTep(req, res, await lamBia(p.slice(5)), "image/jpeg");
    if (req.method === "GET" && p.startsWith("/video/") && tenAnToan(p.slice(7))) return guiTep(req, res, path.join(THU_MUC_VIDEO, p.slice(7)), "video/mp4");
    if (req.method === "GET" && p.startsWith("/anh/") && tenAnToan(p.slice(5))) {
      const t = p.slice(5); return guiTep(req, res, path.join(THU_MUC_ANH, t), t.endsWith(".png") ? "image/png" : t.endsWith(".webp") ? "image/webp" : "image/jpeg");
    }
    if (req.method === "GET" && p === "/api/lich-su") return guiJson(res, 200, req.ngoai ? { chat: chat.filter((m) => m.chuViec === req.ngoai.ten), hoSo: { ds: [], dangDung: null } } : { chat, hoSo: goiHoSo() });
    if (req.method === "GET" && p === "/api/toi") return guiJson(res, 200, req.ngoai ? { ten: req.ngoai.ten, ...cuaNgoai.cuaToi(req.ngoai.ten) } : { ten: null, ...demTatCa() });
    // Người dùng web: chỉ quản lý được từ máy này, cửa ngoài không cho đường dẫn này đi qua
    if (!req.ngoai && req.method === "POST" && p === "/api/nguoi-dung") { try { await cuaNgoai.datNguoi(await docBody(req)); return guiJson(res, 200, { ok: true }); } catch (e) { return guiJson(res, 400, { loi: e.message }); } }
    if (!req.ngoai && req.method === "POST" && p === "/api/chuyen-may/goi") { dongGoiMay(String((await docBody(req)).mk || "")); phatQl(); return guiJson(res, 200, { ok: true }); }
    if (!req.ngoai && req.method === "POST" && p === "/api/chuyen-may/lay-web") { cuaNgoai.layWeb(); return guiJson(res, 200, { ok: true }); }
    if (!req.ngoai && req.method === "POST" && p === "/api/nguoi-dung/khoa") { const b = await docBody(req); cuaNgoai.khoaNguoi(String(b.ten || ""), !!b.khoa); return guiJson(res, 200, { ok: true }); }
    if (!req.ngoai && req.method === "POST" && p === "/api/nguoi-dung/xoa") { cuaNgoai.xoaNguoi(String((await docBody(req)).ten || "")); return guiJson(res, 200, { ok: true }); }
    if (req.method === "GET" && p === "/api/trang-thai") { await layTrangThai(hoSo.dangDung, u.searchParams.has("moi")); return guiJson(res, 200, goiHoSo()); }

    if (req.method === "GET" && p === "/quan-ly") return guiTep(req, res, path.join(GOC, "public", "quan-ly.html"), "text/html; charset=utf-8");
    if (req.method === "GET" && p === "/api/quan-ly") return guiJson(res, 200, goiQl());
    if (req.method === "POST" && p === "/api/ho-so/kiem-tat-ca") {      // mở từng acc của SanSan xem còn đăng nhập không + đọc token
      if (dangKiemHet) return guiJson(res, 409, { loi: "Đang kiểm tra rồi" });
      dangKiemHet = true; guiJson(res, 200, { ok: true });
      try {
        for (const h of hoSo.ds.slice()) {
          const cu = ttHoSo[h.id]?.luc;
          await layTrangThai(h.id, true);
          const t = ttHoSo[h.id];
          ghiNk(h.id, !t || t.luc === cu ? "Kiểm tra: bỏ qua vì tool đang bận" : t.dang_nhap ? `Kiểm tra: đã đăng nhập${hanMuc[h.id] ? `, token đã dùng ${hanMuc[h.id].da_dung}%` : ""}` : `Kiểm tra: chưa đăng nhập${t.loi ? ` — ${t.loi}` : ""}`);
        }
      } finally { dangKiemHet = false; phatQl(); }
      return;
    }
    if (req.method === "GET" && p === "/api/su-kien") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(": chao\n\n");
      res.ngoai = req.ngoai?.ten || null; khach.add(res); if (res.ngoai) cuaNgoai.vuaThay(res.ngoai, true);
      const giu = setInterval(() => res.write(": ping\n\n"), 25_000);
      req.on("close", () => { clearInterval(giu); khach.delete(res); if (res.ngoai) cuaNgoai.vuaThay(res.ngoai, true); });
      return;
    }

    if (req.method === "GET" && p === "/api/ho-so") return guiJson(res, 200, goiHoSo());

    // Hồ sơ Muse: thêm / chọn / đổi tên / xoá / đăng nhập
    if (req.method === "POST" && p === "/api/ho-so") {
      const b = await docBody(req), email = String(b.email || "").trim().toLowerCase();
      if (email && !MAIL.test(email)) return guiJson(res, 400, { loi: "Mail chưa đúng" });
      if (email && hoSo.ds.some((h) => h.email === email)) return guiJson(res, 409, { loi: "Mail này đã có trong danh sách" });
      let n = hoSo.ds.length + 1;
      while (hoSo.ds.some((h) => h.id === `muse-${n}`)) n++;
      const h = { id: `muse-${n}`, ten: String(b.ten || "").trim().slice(0, 40) || `Muse ${n}`, ...(email ? { email } : {}) };
      hoSo.ds.push(h); luuHoSo(); phatHoSo();
      guiJson(res, 200, { ok: true, hoSo: h });
      if (email) xepDn(h);
      return;
    }
    // Dán cả danh sách: mỗi dòng "mail" hoặc "mail|link hộp thư". Acc đã đăng nhập thì chỉ ghi thêm link hộp thư, không đăng nhập lại.
    if (req.method === "POST" && p === "/api/ho-so/nhieu") {
      const dong = String((await docBody(req)).ds || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 100);
      const kq = { them: 0, coSan: 0, sai: [] }, xep = [];
      for (const d of dong) {
        const [mail, link = ""] = d.split("|").map((x) => x.trim()), email = mail.toLowerCase();
        let hop = "";
        try { if (link) { const u = new URL(link); if (u.protocol !== "https:") throw 0; hop = u.href; } } catch { kq.sai.push(d.slice(0, 60)); continue; }
        if (!MAIL.test(email)) { kq.sai.push(d.slice(0, 60)); continue; }
        let h = hoSo.ds.find((x) => x.email === email);
        if (h) { kq.coSan++; if (hop) h.hopThu = hop; if (ttHoSo[h.id]?.dang_nhap) continue; }
        else {
          let n = hoSo.ds.length + 1;
          while (hoSo.ds.some((x) => x.id === `muse-${n}`)) n++;
          h = { id: `muse-${n}`, ten: `Muse ${n}`, email, ...(hop ? { hopThu: hop } : {}) };
          hoSo.ds.push(h); kq.them++;
        }
        xep.push(h);
      }
      luuHoSo();
      guiJson(res, 200, kq);
      for (const h of xep) xepDn(h);
      return;
    }
    const mHs = /^\/api\/ho-so\/([a-z0-9-]+)\/(chon|doi-ten|xoa|dang-nhap|mo|han-muc|dang-nhap-otp|otp|huy)$/.exec(p);
    if (req.method === "POST" && mHs) {
      const [, id, viec] = mHs;
      const h = timHoSo(id);
      if (!h) return guiJson(res, 404, { loi: "Không có hồ sơ này" });
      if (viec === "han-muc") {           // bấm làm mới % hạn mức
        if (dangChay || dangDangNhap) return guiJson(res, 409, { loi: "Đang bận, đọc hạn mức sau khi xong" });
        if (accTuId(id) && chromeDangChay()) return guiJson(res, 409, { loi: "Đóng Chrome của tool Quản lý Chrome rồi đọc lại" });
        await layTrangThai(id, true);
        return guiJson(res, 200, goiHoSo());
      }
      if (viec === "chon") {
        hoSo.dangDung = id; luuHoSo(); phatHoSo();
        guiJson(res, 200, { ok: true });
        if (!ttHoSo[id]) layTrangThai(id, true);
        return;
      }
      if (h.ngoai) return guiJson(res, 409, { loi: "Acc này quản lý ở tool Quản lý Chrome" });
      if (viec === "otp") {
        const ma = String((await docBody(req)).ma || "").replace(/\s+/g, "");
        if (!/^\w{4,10}$/.test(ma)) return guiJson(res, 400, { loi: "Mã chưa đúng dạng" });
        if (dn?.id !== id || !dn.p || !["cho-otp", "sai-otp"].includes(dn.buoc)) return guiJson(res, 409, { loi: "Acc này đang không chờ mã" });
        dn.p.stdin.write(`otp ${ma}\n`); dn.buoc = "kiem"; phatHoSo();
        return guiJson(res, 200, { ok: true });
      }
      if (viec === "huy") { const i = hangDn.indexOf(id); if (i >= 0) hangDn.splice(i, 1); if (dn?.id === id) { dn.huy = true; dn.p?.stdin.write("dung\n"); } phatHoSo(); return guiJson(res, 200, { ok: true }); }
      if (viec === "dang-nhap-otp") {
        const email = String((await docBody(req)).email || h.email || "").trim().toLowerCase();
        if (!MAIL.test(email)) return guiJson(res, 400, { loi: "Nhập mail của acc này" });
        h.email = email; luuHoSo();
        guiJson(res, 200, { ok: true });
        xepDn(h); return;
      }
      if (viec === "doi-ten") {
        const b = await docBody(req);
        const ten = String(b.ten || "").trim().slice(0, 40);
        if (!ten) return guiJson(res, 400, { loi: "Tên trống" });
        h.ten = ten; luuHoSo(); phatHoSo();
        return guiJson(res, 200, { ok: true });
      }
      if (viec === "xoa") {
        if (hoSo.ds.length < 2) return guiJson(res, 409, { loi: "Phải giữ ít nhất một hồ sơ" });
        if (dangChay?.hoSo === id || hang.some((m) => m.hoSo === id) || dangDangNhap === id)
          return guiJson(res, 409, { loi: "Hồ sơ đang được dùng, chờ xong rồi xoá" });
        try { fs.rmSync(thuMucHoSo(id), { recursive: true, force: true }); }
        catch (e) { return guiJson(res, 409, { loi: `Không xoá được (${e.code}) — đóng cửa sổ Chrome của hồ sơ này rồi thử lại` }); }
        hoSo.ds = hoSo.ds.filter((x) => x.id !== id);
        if (hoSo.dangDung === id) hoSo.dangDung = hoSo.ds[0].id;
        delete ttHoSo[id]; delete hanMuc[id]; delete hetHan[id]; luuHet(); fs.writeFileSync(TEP_HAN_MUC, JSON.stringify(hanMuc, null, 1)); luuHoSo(); phatHoSo();
        return guiJson(res, 200, { ok: true });
      }
      // dang-nhap / mo (mở Chrome của hồ sơ để cài VPN…)
      if (dangChay) return guiJson(res, 409, { loi: "Đang tạo video, chờ xong rồi đăng nhập" });
      if (dangDangNhap) return guiJson(res, 409, { loi: "Đang mở cửa sổ đăng nhập của hồ sơ khác" });
      dangDangNhap = id; phatHoSo();
      guiJson(res, 200, { ok: true });
      const kq = await chayMuse([viec, "--ho-so", id], { hetGioMs: viec === "mo" ? 1_260_000 : 330_000 });
      dangDangNhap = null;
      ttHoSo[id] = { dang_nhap: kq.status === "ok", luc: Date.now(), loi: kq.status === "fail" ? kq.error?.detail : undefined };
      phatHoSo();
      return;
    }

    // Bước 1: anh gửi tin → lưu tin + (nếu bật) nhờ Claude viết prompt → chờ anh bấm Tạo.
    if (req.method === "POST" && p === "/api/tin") {
      const b = await docBody(req);
      const noiDung = String(b.noiDung || "").trim();
      if (!noiDung) return guiJson(res, 400, { loi: "Tin nhắn trống" });
      const khung = ["9:16", "16:9", "1:1"].includes(b.khung) ? b.khung : "9:16";
      const giay = Math.max(2, Math.min(60, Number(b.giay) || 10));
      const anh = luuAnh(b.anh), cua = req.ngoai ? { chuViec: req.ngoai.ten } : {}, goThang = b.goThang || !!req.ngoai;      // người ngoài gõ thì không đưa vào Claude trên máy này
      const nguoi = { id: maMoi(), vai: "nguoi", noiDung, anh, khung, giay, luc: gioVN(), ...cua };
      chat.push(nguoi); capNhat(nguoi);
      const tra = { id: maMoi(), vai: "may", traLoi: nguoi.id, anh, khung, giay, luc: gioVN(), ...cua,
        prompt: goThang ? noiDung : "", trangThai: goThang ? "cho-duyet" : "viet-prompt" };
      chat.push(tra); capNhat(tra);
      guiJson(res, 200, { ok: true, id: tra.id });
      if (!goThang) {
        try { tra.prompt = await vietPrompt(noiDung, anh.length); tra.trangThai = "cho-duyet"; }
        catch (e) { tra.prompt = noiDung; tra.trangThai = "cho-duyet"; tra.canhBao = `Claude không viết được prompt (${e.message}) — đang dùng nguyên câu của anh`; }
        capNhat(tra);
      }
      return;
    }

    // Bước 2: anh duyệt (có thể sửa prompt) → vào hàng đợi.
    const mTao = /^\/api\/tin\/([\w]+)\/tao$/.exec(p);
    if (req.method === "POST" && mTao) {
      const m = chat.find((x) => x.id === mTao[1] && x.vai === "may" && (!req.ngoai || x.chuViec === req.ngoai.ten));
      if (!m) return guiJson(res, 404, { loi: "Không thấy tin" });
      if (!["cho-duyet", "loi"].includes(m.trangThai)) return guiJson(res, 409, { loi: "Tin này đang tạo hoặc đã xong" });
      const b = await docBody(req);
      if (b.prompt && String(b.prompt).trim()) m.prompt = String(b.prompt).trim();
      if (["9:16", "16:9", "1:1"].includes(b.khung)) m.khung = b.khung;
      delete m.loi; delete m.canhBao;
      m.hoSo = hoSo.dangDung;
      m.trangThai = "cho"; capNhat(m);
      hang.push(m);
      chayHang();
      return guiJson(res, 200, { ok: true, viTri: hang.length });
    }

    const mHuy = /^\/api\/tin\/([\w]+)\/huy$/.exec(p);
    if (req.method === "POST" && mHuy) {
      const m = chat.find((x) => x.id === mHuy[1] && (!req.ngoai || x.chuViec === req.ngoai.ten));
      const i = hang.indexOf(m);
      if (!m || (m.trangThai !== "cho-duyet" && i < 0)) return guiJson(res, 409, { loi: "Không huỷ được tin đang tạo" });
      if (i >= 0) hang.splice(i, 1);
      m.trangThai = "huy"; capNhat(m);
      return guiJson(res, 200, { ok: true });
    }

    if (p.startsWith("/api/review") && await appReview(req, res, p, { guiJson, docBody })) return;

    guiJson(res, 404, { loi: "Không có đường này" });
  } catch (e) {
    if (!res.headersSent) guiJson(res, 500, { loi: e.message });
  }
}
const may = http.createServer(xuLyYeuCau);
const cuaNgoai = taoCuaNgoai({ DATA, GOC, xuLy: xuLyYeuCau, guiTep, guiJson, docBody, ghi: (chu) => ghiNk("web", chu), doiTrangThai: () => phatQl(), dangOnline: () => new Set([...khach].map((r) => r.ngoai).filter(Boolean)), dongKhach: (ten) => { for (const r of khach) if (r.ngoai === ten) r.end(); } });

may.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Cổng ${CONG} đang bận: Muse Chat đã chạy ở cửa sổ khác. Tắt cửa sổ đó (Ctrl + C) rồi chạy lại.`);
  else console.error(e);
  process.exit(1);
});
may.listen(CONG, "127.0.0.1", () => {
  console.log(`[${gioVN()}] Muse Chat chạy ở http://127.0.0.1:${CONG}`);
  layTrangThai(hoSo.dangDung, true);
});
