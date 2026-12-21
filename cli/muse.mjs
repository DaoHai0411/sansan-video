#!/usr/bin/env node
// CLI "muse": điều khiển muse.ai (trợ lý dạng chat) bằng Chrome của máy qua playwright-core.
//
//   muse dang-nhap                         mở Chrome thấy được, anh tự đăng nhập muse.ai (chờ tối đa 5 phút)
//   muse trang-thai [--json]               đã đăng nhập chưa
//   muse video "<mô tả>" [--anh a.png]... [--khung 9:16|16:9|1:1] [--giay 10] [--ra THƯ_MỤC] [--hien] [--json]
//
// Hồ sơ Chrome riêng ở data/trinh-duyet (cookie muse.ai nằm đây, coi như mật khẩu). Mỗi lần chỉ một lệnh chạy (khoá).
// Mã thoát: 0 xong · 2 sai lệnh · 3 chưa đăng nhập · 11 đang bận · 12 hết giờ đăng nhập · 24 không mở được Chrome ·
//           42 Muse trả lời bằng chữ / hết hạn mức · 43 không thấy ô nhập / gửi không được · 44 hết giờ chờ video (có thể đã gửi) ·
//           45 không bật được VPN.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { ipLaMy, nuocCuaMay, accTuId, chromeDangChay, THU_MUC_CHROME, CO_MUSE } from "../acc-ngoai.mjs";

const GOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = process.env.MUSE_DATA_DIR || path.join(GOC, "data");
// Mỗi hồ sơ = một thư mục Chrome riêng = một tài khoản muse.ai. "mac-dinh" giữ thư mục cũ data/trinh-duyet.
let HO_SO = path.join(DATA, "trinh-duyet");
let ACC = null;   // "Acc 05": chạy ẩn một acc của tool Quản lý Chrome
const thuMucHoSo = (id) => (id === "mac-dinh" ? path.join(DATA, "trinh-duyet") : path.join(DATA, "ho-so", id));
const KHOA = path.join(DATA, "muse.lock");
const MUSE_URL = "https://muse.ai/";

const O_NHAP = [
  "textarea[placeholder='Message']",
  "textarea[placeholder*='message' i]",
  "form textarea",
  "div[contenteditable='true'][role='textbox']",
  "textarea",
];
const DANG_XUAT = ["input[type='password']", "a[href*='auth.muse.ai']", "input[placeholder*='email' i]"];
const MAU_HAN_MUC = [/usage limit/i, /weekly limit/i, /weekly video generation limit/i, /limit reached/i, /reached your limit/i, /out of credits/i,
  /upgrade to continue/i, /hết hạn mức/i, /hết lượt/i, /đã đạt giới hạn/i];
// Muse từ chối / chặn vùng: báo ngay, không chờ. (Đo 18/12: "tính năng hiện không khả dụng cho tài khoản ở quốc gia/khu vực của anh")
const MAU_KHU_VUC = [/quốc gia\s*\/?\s*khu vực/i, /không khả dụng/i, /not available (in|for) (your )?(country|region)/i, /isn'?t available in your/i];
const MAU_TU_CHOI = [/chưa tạo được/i, /không thể tạo/i, /không tạo được/i, /can'?t create/i, /cannot create/i, /unable to (create|generate)/i];
// Máy tạo video của Muse quá tải / lỗi phía họ: chưa có video, không trừ token (đo 19/12) ⇒ chờ rồi gửi lại được.
const MAU_QUA_TAI = [/quá tải/i, /lỗi (từ )?(phía )?(máy chủ|hệ thống)/i, /hệ thống[^.]{0,30}(đang )?(bận|lỗi)/i, /overloaded/i, /server error/i, /high demand/i];
const CHO_GUI_LAI = [30, 45, 60];              // giây chờ trước lần gửi lại 1, 2, 3 trở đi (Muse tự mất 2–5 phút mới báo quá tải)
const KIEN_TRI = Number(process.env.MUSE_KIEN_TRI_PHUT || 40) * 60_000;                  // gửi lại vì quá tải trong bấy lâu rồi mới chịu thua
const GUI_HUT = 4;                             // số lần gửi lại khi tin không tới được Muse vì mạng VPN

const MA = { ok: 0, sai: 2, chuaDangNhap: 3, ban: 11, hetGioDangNhap: 12, chrome: 24, traLoiChu: 42, giaoDien: 43, hetGio: 44, vpn: 45 };

class LoiMuse extends Error {
  constructor(ma, loai, chiTiet, goiY = "") { super(chiTiet); this.ma = ma; this.loai = loai; this.goiY = goiY; }
}

// ─── Đối số ───────────────────────────────────────────────────────────────
function docDoiSo(argv) {
  const lenh = argv[0];
  const vitri = [], co = { anh: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json" || a === "--hien") co[a.slice(2)] = true;
    else if (a === "--doi-vpn") co.doi_vpn = true;
    else if (a === "--chi-tai") co.chi_tai = true;
    else if (a === "--do-duong") co.do_duong = true;
    else if (a === "--anh") co.anh.push(argv[++i]);
    else if (a === "--am") co.am = argv[++i];
    else if (["--khung", "--giay", "--ra", "--het-gio", "--ho-so", "--email"].includes(a)) co[a.slice(2).replace("-", "_")] = argv[++i];
    else if (a.startsWith("--")) throw new LoiMuse(MA.sai, "sai-lenh", `Không hiểu cờ ${a}`);
    else vitri.push(a);
  }
  return { lenh, vitri, co };
}

// ─── Khoá: mỗi lúc một lệnh ───────────────────────────────────────────────
function giuKhoa() {
  fs.mkdirSync(DATA, { recursive: true });
  try {
    fs.writeFileSync(KHOA, String(process.pid), { flag: "wx" });
  } catch {
    const pid = Number(fs.readFileSync(KHOA, "utf8"));
    let conSong = false;
    try { process.kill(pid, 0); conSong = true; } catch { /* tiến trình cũ đã chết */ }
    if (conSong) throw new LoiMuse(MA.ban, "ban", `Lệnh muse khác đang chạy (PID ${pid})`, "Chờ lệnh đó xong rồi chạy lại");
    fs.writeFileSync(KHOA, String(process.pid));
  }
  const tha = () => { try { if (fs.readFileSync(KHOA, "utf8") === String(process.pid)) fs.unlinkSync(KHOA); } catch { /* bỏ qua */ } };
  process.on("exit", tha);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { tha(); process.exit(130); });
}

// ─── Chrome ───────────────────────────────────────────────────────────────
// Máy chủ web bấm Dừng: đóng Chrome gọn rồi thoát, nhả khoá và cờ báo cho tool Quản lý Chrome.
let nhanOtp = null;
const choOtp = (ms) => new Promise((ok) => { const hen = setTimeout(() => { nhanOtp = null; ok(""); }, ms); nhanOtp = (m) => { clearTimeout(hen); nhanOtp = null; ok(m); }; });
let ctxDangMo = null, taiLaiCanh = () => {};      // app bấm Tải lại ở một cảnh đang lấy clip: gửi "tai <số cảnh>"
if (process.env.MUSE_NGHE_DUNG) {
  process.stdin.on("data", async (d) => {
    for (const m of String(d).matchAll(/tai (\d)/g)) taiLaiCanh(Number(m[1]));
    for (const m of String(d).matchAll(/otp (\w{4,10})/g)) nhanOtp?.(m[1]);
    if (!/dung/.test(String(d))) return;
    setTimeout(() => process.exit(20), 5000);
    await ctxDangMo?.close().catch(() => {});
    process.exit(20);
  });
  process.stdin.unref?.();
}
async function moChrome(hien, { choCai = false } = {}) {      // choCai: để Chrome tự tải tiện ích theo chính sách máy (mặc định Playwright chặn tải nền)
  fs.mkdirSync(HO_SO, { recursive: true });
  if (ACC) {
    if (chromeDangChay(HO_SO)) throw new LoiMuse(MA.chrome, "chrome-ban", "Chrome của tool Quản lý Chrome đang mở", "Đóng các cửa sổ đó rồi chạy lại");
    fs.writeFileSync(CO_MUSE, String(process.pid));      // tool kia thấy file này thì không mở chen vào
    process.on("exit", () => { try { fs.unlinkSync(CO_MUSE); } catch { /* bỏ qua */ } });
  }
  try {
    return ctxDangMo = await chromium.launchPersistentContext(HO_SO, {
      channel: process.env.MUSE_CHROME_CHANNEL || "chrome",
      headless: !hien,
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
      chromiumSandbox: true,                                   // bỏ cảnh báo --no-sandbox
      ignoreDefaultArgs: ["--disable-extensions", "--enable-automation", ...(choCai ? ["--disable-background-networking", "--disable-component-update"] : [])],  // cho cài tiện ích (VPN) vào hồ sơ
      args: ["--disable-blink-features=AutomationControlled", ...(ACC ? [`--profile-directory=${ACC}`] : [])],
    });
  } catch (e) {
    const dangDung = /ProcessSingleton|user data directory is already in use/i.test(String(e.message));
    throw new LoiMuse(MA.chrome, "chrome", dangDung ? "Hồ sơ Chrome của muse đang mở ở cửa sổ khác" : `Không mở được Chrome: ${e.message.split("\n")[0]}`,
      dangDung ? "Đóng cửa sổ Chrome đăng nhập muse rồi chạy lại" : "Kiểm tra Google Chrome đã cài");
  }
}

async function timMot(page, chon) {
  for (const s of chon) {
    const el = page.locator(s).first();
    if (await el.isVisible().catch(() => false)) return el;
  }
  return null;
}

async function trangThaiDangNhap(page) {
  if (/auth\.muse\.ai|\/login|\/signin/i.test(page.url())) return "chua";
  if (await timMot(page, O_NHAP)) return "roi";
  if (await timMot(page, DANG_XUAT)) return "chua";
  return "chua-ro";
}

async function choTrang(page, giay = 25) {
  const het = Date.now() + giay * 1000;
  while (Date.now() < het) {
    const t = await trangThaiDangNhap(page);
    if (t !== "chua-ro") return t;
    await page.waitForTimeout(1000);
  }
  return "chua-ro";
}

// ─── Lệnh ─────────────────────────────────────────────────────────────────
// Mở Chrome của hồ sơ cho anh tự làm (đăng nhập Muse, cài / bật tiện ích VPN…). Cửa sổ mở tới khi anh tự đóng hết tab
// hoặc quá 5 phút; sau đó mở lại ẩn để kiểm đã đăng nhập chưa.
async function lenhDangNhap({ cuaHang = false, giay = 290 } = {}) {
  const ctx = await moChrome(true);
  let dong = false;
  ctx.on("close", () => { dong = true; });
  try {
    // Đăng nhập Muse phải đang có VPN: Muse gắn khu vực vào phiên lúc đăng nhập (đo 18/12: IP Mỹ mà phiên đăng nhập
    // từ VN vẫn bị "Video generation failed"). Không bật được VPN thì vẫn mở cửa sổ cho anh tự bật.
    await batVpn(ctx).catch(() => {});
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto(MUSE_URL, { waitUntil: "domcontentloaded" });
    if (cuaHang) {             // lệnh "mo": thêm tab Chrome Web Store tìm sẵn VPN
      const p2 = await ctx.newPage();
      await p2.goto("https://chromewebstore.google.com/search/vpn", { waitUntil: "domcontentloaded" }).catch(() => {});
    }
    const het = Date.now() + giay * 1000;
    while (!dong && Date.now() < het && ctx.pages().length) await new Promise((r) => setTimeout(r, 1000));
  } finally {
    await ctx.close().catch(() => {});
  }
  const kq = await kiemTrangThai({});
  if (!kq.dang_nhap && !cuaHang) throw new LoiMuse(MA.hetGioDangNhap, "chua-dang-nhap", "Chưa đăng nhập muse.ai", "Bấm Đăng nhập lại, đăng nhập xong thì tự đóng cửa sổ");
  return { status: "ok", dang_nhap: kq.dang_nhap };
}

// Đăng nhập bằng mail + mã OTP, chạy ẩn; app gửi mã qua stdin ("otp 123456"). Hồ sơ chưa có VPN thì mở cửa sổ cho anh cài trước
// (Chrome 159 không cho tool tự cài tiện ích, đo 20/12), anh đóng cửa sổ là chạy tiếp. Phải nối VPN rồi mới đăng nhập (đo 18/12).
const baoDn = (buoc, them = {}) => console.error(`@@${JSON.stringify({ dn: buoc, ...them })}`);
const O_MA = "input[autocomplete='one-time-code'], input[inputmode='numeric'], input[name*='code' i], input[placeholder*='code' i], input[maxlength='1'], input[maxlength='6']";
async function lenhDangNhapOtp(co) {
  const email = String(co.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new LoiMuse(MA.sai, "sai-lenh", "Mail không hợp lệ");
  if (!coTienIch(VEEPN) && !coTienIch(URBAN_VPN) && !ipLaMy(await nuocCuaMay())) {
    // Máy đã bật chính sách Chrome tự cài VeePN cho mọi hồ sơ (20/12): mở ẩn, chờ Chrome tải xong là có.
    baoDn("cai-vpn");
    const c0 = await moChrome(co.hien, { choCai: true });
    try { for (let i = 0; i < 90 && !coTienIch(VEEPN); i++) await new Promise((r) => setTimeout(r, 1000)); await new Promise((r) => setTimeout(r, 3000)); }
    finally { await c0.close().catch(() => {}); }
    for (let i = 0; i < 20 && chromeDangChay(HO_SO); i++) await new Promise((r) => setTimeout(r, 500));
    if (!coTienIch(VEEPN)) throw new LoiMuse(MA.vpn, "vpn", "Chrome chưa tự cài được VeePN", "Kiểm tra mạng rồi bấm Đăng nhập lại; hoặc bấm Mở Chrome để cài VeePN bằng tay");
  }
  baoDn("mo-muse");
  const ctx = await moChrome(co.hien);
  const dangHien = async (page) => {
    await page.screenshot({ path: path.join(DATA, "dang-nhap-loi.png") }).catch(() => {});
    return page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 200)).catch(() => "");
  };
  try {
    await batVpn(ctx);
    const page = ctx.pages()[0] || await ctx.newPage();
    let t = await moQuaVpn(ctx, page, MUSE_URL, (lan) => baoDn("mo-muse", { lan }));
    if (t !== "roi") {
      const oMail = page.locator("input[placeholder*='email' i]").first();
      if (!await oMail.waitFor({ state: "visible", timeout: 20_000 }).then(() => true, () => false)) throw new LoiMuse(MA.giaoDien, "khong-thay-o-mail", "Không thấy ô nhập mail của Muse", `Muse đang hiện: ${await dangHien(page)}`);
      // Trang Muse nạp xong mới gắn ô này: điền sớm là bị xoá sau ~1 giây (đo 20/12). Chờ, gõ bằng phím, thấy chữ còn nguyên mới gửi.
      await page.waitForTimeout(3000);
      for (let lan = 1; ; lan++) {
        await oMail.click();
        await page.keyboard.press("Control+A");
        await page.keyboard.type(email, { delay: 40 });
        await page.waitForTimeout(1500);
        if ((await oMail.inputValue().catch(() => "")) === email) break;
        if (lan >= 4) throw new LoiMuse(MA.giaoDien, "khong-dien-duoc-mail", "Không điền được mail vào Muse", "Bấm Đăng nhập lại; vẫn lỗi thì bấm Mở Chrome để đăng nhập tay");
      }
      await oMail.locator("xpath=ancestor::form").locator("button[type=submit]").first().click({ timeout: 5000 }).catch(() => oMail.press("Enter"));
      const oMa = page.locator(O_MA).first();
      if (!await oMa.waitFor({ state: "visible", timeout: 40_000 }).then(() => true, () => false)) throw new LoiMuse(MA.giaoDien, "chua-hien-o-ma", "Muse chưa hiện ô nhập mã", `Bấm Mở Chrome để đăng nhập tay. Muse đang hiện: ${await dangHien(page)}`);
      for (let lan = 1; ; lan++) {
        baoDn(lan === 1 ? "cho-otp" : "sai-otp");
        const ma = await choOtp(10 * 60_000);
        if (!ma) throw new LoiMuse(MA.hetGioDangNhap, "het-gio", "Chờ mã quá 10 phút", "Bấm Đăng nhập lại để Muse gửi mã mới");
        baoDn("kiem");
        await oMa.click();
        await page.keyboard.press("Control+A");
        await page.keyboard.type(ma, { delay: 60 });
        await page.keyboard.press("Enter");
        const het = Date.now() + 40_000;
        while (Date.now() < het && (t = await trangThaiDangNhap(page)) !== "roi") await page.waitForTimeout(1000);
        if (t === "roi") break;
        if (lan >= 3 || !await oMa.isVisible().catch(() => false)) throw new LoiMuse(MA.giaoDien, "chua-vao-duoc", "Nhập mã xong nhưng chưa vào được Muse", `Bấm Mở Chrome để làm nốt. Muse đang hiện: ${await dangHien(page)}`);
      }
    }
    return { status: "ok", dang_nhap: true, han_muc: await docHanMuc(page) };
  } finally { await ctx.close().catch(() => {}); }
}

async function lenhTrangThai(co, lan = 1) {
  try { return await kiemTrangThai(co); }
  catch (e) {   // Chrome hồ sơ mới đôi khi tự đóng lần chạy đầu → thử lại một lần
    if (lan < 2 && /has been closed|Target closed/i.test(String(e.message))) return lenhTrangThai(co, lan + 1);
    throw e;
  }
}

// Hạn mức tuần trong Settings → Usage (đo 18/12): nút [data-testid=hatch-dock-more] mở menu, chọn "Settings", khối có
// "Free plan" / "Weekly limit resets on Dec 25" / "25% used". Muse chỉ cho phần trăm, không cho số token.
async function docHanMuc(page) {
  const coKhoi = () => page.getByText(/Weekly limit|% used/i).count();
  try {
    if (!await coKhoi()) {
      await page.locator("[data-testid='hatch-dock-more']").click({ timeout: 10_000 });
      const st = page.getByText("Settings", { exact: true });
      await st.first().waitFor({ timeout: 5000 });
      await st.nth((await st.count()) - 1).click();
      const dung = page.getByText(/% used/i).first();
      if (!await dung.waitFor({ timeout: 4000 }).then(() => true, () => false)) {      // có acc mở ra danh sách mục trước
        await page.getByText("General", { exact: true }).last().click({ timeout: 5000 });
        await dung.waitFor({ timeout: 10_000 });
      }
    }
    const chu = await page.evaluate(() => {
      const el = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && /% used/i.test(e.textContent || ""));
      let c = el;
      for (let i = 0; i < 4 && c; i++) { c = c.parentElement; if (/resets|plan/i.test(c.innerText)) break; }
      return c ? c.innerText : "";
    });
    const pt = chu.match(/(\d+(?:\.\d+)?)\s*%\s*used/i);
    if (!pt) return null;
    const ngay = chu.match(/resets\s+on\s+([A-Za-z]+\s+\d{1,2})/i)?.[1] || null;
    const goi = chu.split("\n").map((t) => t.trim()).find((t) => /plan$/i.test(t)) || null;
    await page.keyboard.press("Escape").catch(() => {});
    return { da_dung: Number(pt[1]), hoi_lai: ngay, goi, luc: Date.now() };
  } catch {
    await page.keyboard.press("Escape").catch(() => {});
    return null;
  }
}

async function kiemTrangThai(co) {
  const ctx = await moChrome(co.hien);
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    const t = await moMuseXem(ctx, page);
    const han_muc = t === "roi" ? await docHanMuc(page) : null;
    return { status: "ok", dang_nhap: t === "roi", trang_thai: t, han_muc };
  } finally {
    await ctx.close().catch(() => {});
  }
}

function soanTinNhan(moTa, soAnh, khung, giay, coAm = false) {
  const dong = ["Dùng Muse Video tạo đúng 1 video (1 clip duy nhất) theo mô tả bên dưới."];
  if (soAnh) dong.push(`${soAnh} ảnh đính kèm là ảnh tham chiếu (nhân vật, sản phẩm, bối cảnh) — giữ đúng như ảnh.`);
  if (coAm) dong.push("File nhạc đính kèm là tiếng của video: dùng nguyên file nhạc này làm âm thanh, người trong video hát nhép khớp khẩu hình với lời hát.");
  dong.push("", moTa.trim(), "", `Aspect ratio ${khung}, about ${giay} seconds.`);
  return dong.join("\n");
}

// Video kết quả trong trang: bỏ video avatar (nằm trong .rounded-full) và video đã có trước khi gửi.
async function videoMoi(page) {
  return page.evaluate(() => [...document.querySelectorAll("video")]
    .filter((v) => !v.closest(".rounded-full") && !v.hasAttribute("data-muse-cu"))
    .map((v) => ({ src: v.currentSrc || v.src || (v.querySelector("source") || {}).src || "", w: v.videoWidth, h: v.videoHeight,
      d: Number.isFinite(v.duration) ? v.duration : 0 })));
}

// Thẻ video Muse trả trong chat (đo 18/12): [data-testid="hatch-chat-attachment-presentation-video"], bên trong có
// [data-hatch-video-wrapper] role=button aria-label "Open animated video <tên>.mp4". Thẻ KHÔNG nạp <video> sẵn; bấm vào mở
// trình xem, trình xem mới tạo <video src="blob:…"> (720×1280, 10 giây). Chỉ lấy thẻ nằm SAU tin nhắn vừa gửi, chưa đánh dấu cũ.
const THE_VIDEO = "[data-testid='hatch-chat-attachment-presentation-video']";
async function theVideoMoi(page, moc) {
  return page.evaluate(({ moc, THE_VIDEO }) => {
    // So bỏ khoảng trắng và dấu câu (lời hát có xuống dòng). Lấy phần tử sâu nhất, nằm sau cùng, có chứa câu đó
    const gon = (x) => String(x || "").replace(/[\s,.;:!?]+/g, ""), can = gon(moc), la = [...document.querySelectorAll("body *")].filter((e) => !/^(SCRIPT|STYLE)$/.test(e.tagName) && gon(e.textContent).includes(can));
    const moc0 = la[la.length - 1];
    if (!moc0) return [];
    return [...document.querySelectorAll(THE_VIDEO)]
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => !c.hasAttribute("data-muse-cu") && (moc0.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING))
      .map(({ c, i }) => ({ i, ten: (c.querySelector("[data-hatch-video-wrapper]")?.getAttribute("aria-label") || "").replace(/^Open animated video\s*/i, "") }));
  }, { moc, THE_VIDEO });
}

// Mở thẻ video trong trình xem và chờ nạp. Đo 19/12: qua VPN miễn phí trình xem quay mãi (chờ 6 phút vẫn quay), tắt VPN thì
// 2 giây là xong. Muse chỉ chặn vùng lúc TẠO video → tắt VPN rồi mới tải; 3 lượt không được mới thử lại qua VPN.
// Có moc thì chỉ tính thẻ nằm sau đúng tin nhắn đó: mở đoạn chat, Muse có lúc hiện thoáng khung chat chính, lấy thẻ cuối là lấy nhầm clip (19/12).
async function choTheVideo(page, giay = 45, moc = "") {
  const het = Date.now() + giay * 1000;
  let n = 0, deu = 0;
  while (Date.now() < het && deu < 3) {
    const m = moc ? await theVideoMoi(page, moc).then((d) => (d.length ? d.at(-1).i + 1 : 0), () => 0) : await page.locator(THE_VIDEO).count().catch(() => 0);
    deu = m && m === n ? deu + 1 : 0;
    n = m;
    await page.waitForTimeout(1000);
  }
  return n;
}
// Lấy hình của thẻ video trong đoạn chat, cho app hiện ngay khi Muse vừa tạo xong. Trả về tên tệp trong data/bia.
// Chép thẳng từ thẻ ảnh; chụp màn hình thì dính ô nhập tin nhắn che lên (19/12).
async function chupThe(page, moc) {
  let b64 = "";
  for (let i = 0; i < 10 && !b64; i++) {
    const t = (await theVideoMoi(page, moc)).at(-1);
    if (t) b64 = await page.locator(THE_VIDEO).nth(t.i).evaluate((c) => {
      const x = [...c.querySelectorAll("img, video, canvas")].find((e) => (e.naturalWidth || e.videoWidth || e.width) > 60);
      if (!x) return "";
      const w = x.naturalWidth || x.videoWidth || x.width, h = x.naturalHeight || x.videoHeight || x.height, v = document.createElement("canvas");
      v.width = Math.min(540, w); v.height = Math.round(h * v.width / w);
      v.getContext("2d").drawImage(x, 0, 0, v.width, v.height);
      return v.toDataURL("image/jpeg", .86).split(",")[1];
    }).catch(() => "");
    if (!b64) await page.waitForTimeout(500);
  }
  if (!b64) return null;
  const ten = `the-${crypto.randomBytes(4).toString("hex")}.jpg`;
  fs.mkdirSync(path.join(DATA, "bia"), { recursive: true });
  fs.writeFileSync(path.join(DATA, "bia", ten), Buffer.from(b64, "base64"));
  return ten;
}
// Mở clip ngay lúc VPN còn bật, tối đa 22 giây. Trang vừa nối lại thì cú bấm bị mất, nên chưa thấy khung xem là bấm lại.
async function moNhanh(page, moc, thoi, giay = 22) {
  const het = Date.now() + giay * 1000;
  await page.bringToFront();
  for (let i = 0; Date.now() < het && !thoi(); i++) {
    const v = (await videoMoi(page)).find((x) => x.src && x.d > 0 && x.w > 0);
    if (v) return v;
    if (i % 5 === 0 && !await page.locator("[role=dialog]").count()) {
      const t = (await theVideoMoi(page, moc)).at(-1);
      if (t) await page.locator(THE_VIDEO).nth(t.i).locator("[data-hatch-video-wrapper]").first().click({ timeout: 3000 }).catch(() => {});
    }
    await page.waitForTimeout(1000);
  }
  throw new Error("chưa lấy được clip lúc VPN bật");
}
async function layVideoTuThe(ctx, page, viTri, { daTatVpn = false, moc = "" } = {}) {
  const nhan = (i) => page.locator(THE_VIDEO).nth(i).locator("[data-hatch-video-wrapper]").first();
  const ten = await nhan(viTri).getAttribute("aria-label").catch(() => null);
  for (let lan = 1; lan <= 5; lan++) {
    try {
      if (lan === 4) await batVpn(ctx, { noiLai: true }).catch(() => {});
      const doi = lan === 1 && !daTatVpn && await tatVpn(ctx);       // đang tắt sẵn thì trang còn dùng được, khỏi tải lại
      if (lan > 1 || doi) {
        await taiLai(page);
        const n = await choTheVideo(page, 45, moc);
        let i = n - 1;
        while (i >= 0 && ten && await nhan(i).getAttribute("aria-label").catch(() => null) !== ten) i--;
        if (i < 0) continue;
        viTri = i;
      }
      await page.bringToFront();                          // tab nằm sau thì Chrome hoãn nạp video
      await nhan(viTri).click({ timeout: 15_000 });
      const het = Date.now() + (lan < 4 ? 25_000 : 60_000);
      while (Date.now() < het) {
        const v = (await videoMoi(page)).find((x) => x.src && x.d > 0 && x.w > 0);
        if (v) return v;
        await page.waitForTimeout(1500);
      }
    } catch (e) {
      if (/has been closed|Target closed/i.test(String(e.message))) throw e;
    }
  }
  throw new LoiMuse(MA.giaoDien, "khong-mo-duoc-video", "Muse đã tạo video nhưng thử 5 lần vẫn không tải về được",
    "Vào muse.ai mở video tải tay; video không mất");
}

// Lệnh tai-video-cuoi: tải video mới nhất trong chat Muse (lấy lại video khi lượt trước hết giờ mà Muse vẫn tạo xong).
async function lenhTaiVideoCuoi(co) {
  const ra = path.resolve(co.ra || path.join(DATA, "video"));
  fs.mkdirSync(ra, { recursive: true });
  const ctx = await moChrome(co.hien);
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    if (await moMuseXem(ctx, page) !== "roi") throw new LoiMuse(MA.chuaDangNhap, "chua-dang-nhap", "Chưa đăng nhập muse.ai", "Bấm Đăng nhập");
    const n = await choTheVideo(page);
    if (!n) throw new LoiMuse(MA.giaoDien, "khong-co-video", "Trong chat Muse chưa có video nào");
    const ten = (await page.locator(THE_VIDEO).nth(n - 1).locator("[data-hatch-video-wrapper]").first().getAttribute("aria-label") || "")
      .replace(/^Open animated video\s*/i, "");
    const v = await layVideoTuThe(ctx, page, n - 1);
    const buf = await taiVideo(page, v.src);
    const tep = path.join(ra, `muse-video-${crypto.randomBytes(4).toString("hex")}.mp4`);
    fs.writeFileSync(tep, buf, { flag: "wx" });
    return { status: "ok", path: tep, bytes: buf.length, format: "mp4", width: v.w, height: v.h, duration_seconds: Math.round(v.d * 10) / 10, ten_muse: ten };
  } finally {
    await ctx.close().catch(() => {});
  }
}

// Chữ trên trang sau tin nhắn vừa gửi (để đọc câu trả lời của Muse).
async function chuSauTinNhan(page, moc) {
  return page.evaluate((moc) => {
    const t = document.querySelector("main")?.innerText || document.body.innerText || "";
    const i = t.lastIndexOf(moc);
    return i < 0 ? "" : t.slice(i + moc.length).trim();
  }, moc);
}

// Đọc blob của video trong trang. Dùng XMLHttpRequest, KHÔNG dùng fetch: muse.ai bọc lại window.fetch, fetch(blob:) báo
// "Failed to fetch" dù đã nhận đủ dữ liệu (đo 18/12).
// Lệnh chạy trong trang không có hạn giờ: trang kẹt là chờ mãi (20/12, cảnh 2 treo 7 phút dù clip đã mở).
const han = (viec, giay, ten) => {
  let hen;
  return Promise.race([viec, new Promise((_, loi) => { hen = setTimeout(() => loi(new Error(`quá ${giay} giây: ${ten}`)), giay * 1000); })]).finally(() => clearTimeout(hen));
};
const ghiTai = (so, chu) => { try { fs.appendFileSync(path.join(DATA, "tai-clip.log"), `[${new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" })}] cảnh ${so}: ${chu}\n`); } catch { /* bỏ qua */ } };
async function taiVideo(page, src) {
  const b64 = await han(page.evaluate((src) => new Promise((ok, loi) => {
    const x = new XMLHttpRequest();
    x.open("GET", src);
    x.responseType = "blob";
    x.onload = () => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(",")[1]);
      r.onerror = () => loi(new Error("không đọc được video"));
      r.readAsDataURL(x.response);
    };
    x.onerror = () => loi(new Error("không tải được video"));
    x.send();
  }), src), 30, "lấy tệp clip");
  return Buffer.from(b64, "base64");
}

// ─── VPN ──────────────────────────────────────────────────────────────────
// Muse chặn tạo video ở VN. Urban VPN (tiện ích) tự ngắt mỗi lần Chrome mở lại ⇒ mỗi lượt tạo video tự bấm kết nối.
// Đo 18/12 (Urban VPN Proxy 5.16.0): popup/index.html có button.play-button, .connection-state "Not connected" → "Connected"
// sau ~6 giây, vị trí giữ lựa chọn cũ (United States). Popup đôi khi mở màn quảng cáo (Rate us / Invite) → bấm X góc trên.
const URBAN_VPN = "eppiocemhmnlbhjplcgkofciiegomcon";

const VEEPN = "majdfhpaihoncoakbjgbdhglocklcgno";
function coTienIch(id) {
  try { return fs.readdirSync(path.join(HO_SO, ACC || "Default", "Extensions", id)).length > 0; } catch { return false; }
}

// Hồ sơ có VPN riêng thì dùng VPN riêng trước: đo 19/12, Muse không mở được qua IP Windscribe cài cho cả máy.
async function batVpn(ctx, { noiLai = false } = {}) {
  const ds = [[VEEPN, batVeepn], [URBAN_VPN, batUrban]].filter(([id]) => coTienIch(id));
  let loi = null;
  for (const [, bat] of ds) {
    try { return await bat(ctx, noiLai); } catch (e) { loi ||= e; }
  }
  if (loi) throw loi;
  if (ipLaMy(await nuocCuaMay())) return { vpn: "ca-may" };
  if (ACC) throw new LoiMuse(MA.vpn, "vpn", "Chưa bật VPN", `Mở ${ACC} từ tool Quản lý Chrome, cài VeePN và chọn United States rồi thử lại`);
  return { vpn: "khong-co" };
}

// VeePN mới cài (đo 20/12): 2 màn giới thiệu (Continue, Start), màn chọn gói (Continue without a plan), bảng mời dùng thử (nút đóng).
// Không bao giờ bấm Start free trial.
async function quaManChao(p) {
  await p.waitForTimeout(2500);
  for (let i = 0; i < 8; i++) {
    const n = p.locator("button.free-step__btn, button.premium-step__btn, button.trial-modal__close").or(p.getByRole("button", { name: "Continue without a plan" })).first();
    if (!await n.count()) { if (await p.locator("button.connect-button").count()) return; await p.waitForTimeout(1000); continue; }
    await n.evaluate((e) => e.click());
    await p.waitForTimeout(1800);
  }
}
// Mặc định VeePN chọn Netherlands. Mở danh sách, mở mục United States (.multi-region-location, xổ ra các thành phố), bấm thành phố đầu (đo 20/12).
async function chonMy(p) {
  await p.locator("button.connect-region__location").first().evaluate((e) => e.click());
  const my = p.locator(".multi-region-location").filter({ has: p.locator(".multi-region-location__country-name", { hasText: /^\s*United States\s*$/ }) }).first();
  await my.waitFor({ state: "attached", timeout: 8000 });
  await my.locator(".multi-region-location__country").first().evaluate((e) => e.click());
  await p.waitForTimeout(1200);
  await my.locator(".location-region-item").first().evaluate((e) => e.click());
  await p.waitForTimeout(2500);
  const ve = p.locator("button.scroll-panel__back-btn").first();
  if (await ve.count()) { await ve.evaluate((e) => e.click()).catch(() => {}); await p.waitForTimeout(1000); }
  return (await p.locator(".connect-region__country").first().innerText({ timeout: 4000 }).catch(() => "")).trim();
}
// VeePN 6.0.2 (đo 19/12): src/popup/popup.html có button.connect-button, thêm lớp connect-button--connected khi đã nối.
async function batVeepn(ctx, noiLai) {
  const p = await ctx.newPage();
  try {
    await p.goto(`chrome-extension://${VEEPN}/src/popup/popup.html`, { waitUntil: "domcontentloaded" });
    const nut = p.locator("button.connect-button").first();
    const bam = () => nut.evaluate((n) => n.click());   // nút có hiệu ứng động, nut.click() chờ mãi không "đứng yên"
    const daNoi = () => p.locator("button.connect-button--connected").count().then((n) => n > 0, () => false);
    await quaManChao(p);
    await nut.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {
      throw new LoiMuse(MA.vpn, "vpn", "Không thấy nút kết nối của VeePN", "Mở Chrome của acc này, mở VeePN xem có bật được không");
    });
    await p.waitForTimeout(2500);              // chờ cửa sổ nạp trạng thái, kẻo bấm nhầm thành tắt
    const nuoc = (await p.locator(".connect-region__country").first().innerText({ timeout: 2000 }).catch(() => "")).trim();
    if (nuoc && !/united states/i.test(nuoc)) {
      const moi = await chonMy(p).catch(() => "");
      if (!/united states/i.test(moi)) throw new LoiMuse(MA.vpn, "vpn", `VeePN đang chọn ${moi || nuoc}`, "Bấm Mở Chrome, mở VeePN đổi sang United States rồi thử lại");
    }
    if (await daNoi()) {
      if (!noiLai) return { vpn: "da-bat" };
      await bam();                       // ngắt rồi nối lại để đổi máy chủ VPN
      for (let i = 0; i < 15 && await daNoi(); i++) await p.waitForTimeout(1000);
      await p.waitForTimeout(1500);
    }
    await bam();
    const het = Date.now() + 40_000;
    while (Date.now() < het) {
      if (await daNoi()) return { vpn: "da-bat" };
      await p.waitForTimeout(1000);
    }
    throw new LoiMuse(MA.vpn, "vpn", "VeePN không kết nối được sau 40 giây", "Mở VeePN đổi vị trí khác ở United States rồi thử lại");
  } finally {
    await p.close().catch(() => {});
  }
}

// Ngắt VPN cài trong hồ sơ. Trả về true nếu vừa ngắt (trang đang mở phải tải lại). Không có VPN hoặc đang tắt: false.
async function tatVpn(ctx) {
  let daNgat = false;
  for (const [id, duong, nut, dangNoi] of [
    [VEEPN, "src/popup/popup.html", "button.connect-button", () => !!document.querySelector("button.connect-button--connected")],
    [URBAN_VPN, "popup/index.html", "button.play-button", () => /^connected/i.test((document.querySelector(".connection-state")?.innerText || "").trim())],
  ]) {
    if (!coTienIch(id)) continue;
    const p = await ctx.newPage();
    try {
      await p.goto(`chrome-extension://${id}/${duong}`, { waitUntil: "domcontentloaded" });
      const n = p.locator(nut).first();
      await n.waitFor({ state: "visible", timeout: 8000 });
      await p.waitForTimeout(1200);
      if (!await p.evaluate(dangNoi)) continue;
      await n.evaluate((e) => e.click());
      for (let i = 0; i < 15 && await p.evaluate(dangNoi); i++) await p.waitForTimeout(700);
      daNgat = true;
    } catch { /* tiện ích đang tắt hoặc hiện màn khác: coi như không bật */ } finally { await p.close().catch(() => {}); }
  }
  return daNgat;
}

async function batUrban(ctx, noiLai) {
  const p = await ctx.newPage();
  try {
    await p.goto(`chrome-extension://${URBAN_VPN}/popup/index.html`, { waitUntil: "domcontentloaded" });
    const trangThai = () => p.locator(".connection-state").first().innerText().then((t) => t.trim()).catch(() => "");
    const nut = p.locator("button.play-button").first();
    for (let i = 0; i < 8 && !(await nut.isVisible().catch(() => false)); i++) {
      await p.waitForTimeout(1000);
      if (await p.locator("text=/rate us|invite your friends|enjoy using/i").count()) await p.mouse.click(270, 24);
    }
    if (/^connected/i.test(await trangThai())) {
      if (!noiLai) return { vpn: "da-bat" };
      await nut.click();                       // ngắt rồi nối lại để đổi máy chủ VPN
      for (let i = 0; i < 15 && /^connected/i.test(await trangThai()); i++) await p.waitForTimeout(1000);
      await p.waitForTimeout(1500);
    }
    if (!await nut.isVisible().catch(() => false))
      throw new LoiMuse(MA.vpn, "vpn", "Không thấy nút kết nối của Urban VPN", "Bấm Mở Chrome, mở Urban VPN xem có bật được không");
    await nut.click();
    const het = Date.now() + 40_000;
    while (Date.now() < het) {
      if (/^connected/i.test(await trangThai())) return { vpn: "da-bat" };
      await p.waitForTimeout(1000);
    }
    throw new LoiMuse(MA.vpn, "vpn", "Urban VPN không kết nối được sau 40 giây", "Bấm Mở Chrome, mở Urban VPN đổi vị trí (United States) rồi thử lại");
  } finally {
    await p.close().catch(() => {});
  }
}

// Mở muse.ai qua VPN; lỗi proxy / đường hầm (VPN miễn phí hay rớt) → nối lại VPN, thử tối đa 3 lần.
// Mở lại muse.ai. Proxy VPN vừa tắt còn sót vài giây → ERR_INVALID_AUTH_CREDENTIALS, chờ rồi mở lại.
async function taiLai(page, url = page.url()) {
  for (let lan = 1; ; lan++) {
    try { return await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 }); } catch (e) {
      if (lan >= 5 || /has been closed|Target closed/i.test(String(e.message))) throw e;
      await page.waitForTimeout(1500);
    }
  }
}
// Mở khung chat mới qua VPN. VeePN báo "đã nối" mà máy chủ chết thì trang không lên (20/12: chờ 4 phút vô ích) ⇒ 25 giây không lên là
// nối lại VPN lấy máy chủ khác. Lúc này chưa gửi gì nên thử lại thoải mái.
async function moQuaVpn(ctx, page, url, bao) {
  for (let lan = 1; ; lan++) {
    const tu = Date.now();
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25_000 });
      const t = await choTrang(page, 15);
      if (t !== "chua-ro") { ghiTai("-", `mở Muse qua VPN mất ${Math.round((Date.now() - tu) / 1000)} giây (lần ${lan})`); return t; }
    } catch (e) { if (/has been closed|Target closed/i.test(String(e.message))) throw e; }
    ghiTai("-", `VPN không mở được Muse sau ${Math.round((Date.now() - tu) / 1000)} giây (lần ${lan})`);
    if (lan >= 8) throw new LoiMuse(MA.vpn, "vpn", "VPN nối được nhưng không mở được Muse", "Mở VeePN đổi vị trí khác ở United States rồi bấm Chạy tiếp, cảnh này chưa tốn lượt");
    bao?.(lan + 1);
    await batVpn(ctx, { noiLai: true }).catch(() => {});
  }
}
// Mở muse.ai chỉ để xem (đăng nhập, token, tải video): không cần VPN. Không vào được mới bật VPN.
async function moMuseXem(ctx, page) {
  try {
    await tatVpn(ctx);
    await taiLai(page, MUSE_URL);
    const t = await choTrang(page);
    if (t !== "chua-ro") return t;
  } catch (e) {
    if (/has been closed|Target closed/i.test(String(e.message))) throw e;
  }
  await batVpn(ctx).catch(() => {});
  await moMuse(ctx, page);
  return choTrang(page);
}
async function moMuse(ctx, page) {
  for (let lan = 1; ; lan++) {
    try {
      await page.goto(MUSE_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
      return;
    } catch (e) {
      const loiMang = /ERR_TUNNEL|ERR_PROXY|INVALID_AUTH|ERR_TIMED_OUT|ERR_CONNECTION|Timeout/i.test(String(e.message));
      if (!loiMang || lan >= 3) {
        if (loiMang) throw new LoiMuse(MA.vpn, "vpn", `Không vào được muse.ai qua VPN (${String(e.message).match(/net::\w+|Timeout/)?.[0] || "lỗi mạng"})`,
          "VPN đang chập chờn — bấm Tạo lại sau ít phút, hoặc Mở Chrome đổi vị trí VPN");
        throw e;
      }
      await batVpn(ctx, { noiLai: true }).catch(() => {});
    }
  }
}

// Đính ảnh / nhạc rồi gửi tin nhắn tạo video; về tới đây là tin ĐÃ gửi.
async function dinhKemVaGui(page, o, { moTa, anh, am = null, khung, giay, tin: tinSan = "" }) {
  if (anh.length || am) {
    const input = page.locator("input[type='file']").first();
    if (!await input.count()) throw new LoiMuse(MA.giaoDien, "khong-thay-o-anh", "Không thấy chỗ đính kèm ảnh trên muse.ai");
    // Đếm đúng ảnh MỚI: trang còn vài hình blob tạm (avatar) hiện rồi mất, so tổng số là đếm hụt (đo 19/12)
    const layAnh = () => page.evaluate(() => [...document.images].map((i) => i.src).filter((x) => /^(blob|data):/.test(x)));
    const truoc = new Set(await layAnh());
    const soMoi = async () => new Set((await layAnh()).filter((x) => !truoc.has(x))).size;
    await input.setInputFiles(am ? [...anh, am] : anh);
    const hetAnh = Date.now() + 30_000;
    while (await soMoi() < anh.length) {
      if (Date.now() > hetAnh) throw new LoiMuse(MA.giaoDien, "anh-chua-len", "Ảnh đính kèm không lên được muse.ai");
      await page.waitForTimeout(500);
    }
    if (am) {                                   // nhạc: chờ tên file hiện trong ô đính kèm (tối đa 60 giây)
      const ten = path.basename(am).replace(/\.[^.]+$/, "");
      const hetAm = Date.now() + 60_000;
      while (!(await page.getByText(ten, { exact: false }).count()) && Date.now() < hetAm) await page.waitForTimeout(500);
      await page.waitForTimeout(3000);
    }
    await page.waitForTimeout(1500);
  }

  const tin = tinSan || soanTinNhan(moTa, anh.length, khung, giay, !!am);
  await o.click();
  await o.fill(tin);
  await page.waitForTimeout(300);
  await o.press("Enter");
  // Xác nhận đã gửi: ô nhập trống. Chưa trống thì thử nút gửi.
  const daGui = async () => !((await o.inputValue().catch(() => o.innerText())) || "").trim();
  let gui = false;
  for (let i = 0; i < 20 && !gui; i++) { await page.waitForTimeout(250); gui = await daGui(); }
  if (!gui) {
    const nut = await timMot(page, ["button[type='submit']", "button[aria-label*='send' i]", "button[aria-label*='gửi' i]"]);
    if (nut) { await nut.click(); for (let i = 0; i < 20 && !gui; i++) { await page.waitForTimeout(250); gui = await daGui(); } }
  }
  if (!gui) throw new LoiMuse(MA.giaoDien, "khong-gui-duoc", "Không gửi được tin nhắn tới Muse");
}

// Mở đoạn chat mới rồi gửi. Ảnh không lên thì chưa gửi gì cả ⇒ tải lại trang, thử thêm 2 lần mà không sợ tốn lượt.
async function guiChatMoi(page, viec) {
  for (let lan = 1; ; lan++) {
    const o = await timMot(page, O_NHAP);
    if (!o) throw new LoiMuse(MA.giaoDien, "khong-thay-o-nhap", "Không thấy ô nhắn tin trên muse.ai");
    try { return await dinhKemVaGui(page, o, viec); } catch (e) {
      if (e.loai !== "anh-chua-len" || lan >= 3) throw e;
      await taiLai(page, `${MUSE_URL}thread/new`);
      await choTrang(page);
    }
  }
}

async function lenhVideo(vitri, co) {
  const moTa = vitri.join(" ").trim();
  if (!moTa) throw new LoiMuse(MA.sai, "sai-lenh", "Thiếu mô tả video", 'muse video "mô tả cảnh"');
  const khung = co.khung || "9:16";
  if (!["9:16", "16:9", "1:1"].includes(khung)) throw new LoiMuse(MA.sai, "sai-lenh", "--khung chỉ nhận 9:16, 16:9, 1:1");
  const giay = Math.max(2, Math.min(60, Number(co.giay) || 10));
  const anh = co.anh.map((a) => path.resolve(a));
  for (const a of anh) {
    if (!fs.existsSync(a)) throw new LoiMuse(MA.sai, "sai-lenh", `Không thấy ảnh ${a}`);
    if (!/\.(png|jpe?g|webp)$/i.test(a)) throw new LoiMuse(MA.sai, "sai-lenh", `Ảnh phải là PNG/JPG/WebP: ${a}`);
  }
  if (anh.length > 4) throw new LoiMuse(MA.sai, "sai-lenh", "Tối đa 4 ảnh tham chiếu");
  const am = co.am ? path.resolve(co.am) : null;
  if (am && !fs.existsSync(am)) throw new LoiMuse(MA.sai, "sai-lenh", `Không thấy file nhạc ${am}`);
  if (am && !/\.(mp3|wav|m4a|aac)$/i.test(am)) throw new LoiMuse(MA.sai, "sai-lenh", `Nhạc phải là MP3/WAV/M4A: ${am}`);
  const ra = path.resolve(co.ra || path.join(DATA, "video"));
  fs.mkdirSync(ra, { recursive: true });
  const hetGio = Math.max(60, Number(co.het_gio) || 600) * 1000;
  const batDau = Date.now();

  const ctx = await moChrome(co.hien);
  try {
    await batVpn(ctx, { noiLai: !!co.doi_vpn });   // --doi-vpn: ngắt rồi nối lại để lấy IP mới (Muse chặn khu vực theo IP)
    const page = ctx.pages()[0] || await ctx.newPage();
    await moMuse(ctx, page);
    const t = await choTrang(page);
    if (t === "chua") throw new LoiMuse(MA.chuaDangNhap, "chua-dang-nhap", "Chưa đăng nhập muse.ai", "Chạy muse dang-nhap");
    const o = await timMot(page, O_NHAP);
    if (!o) throw new LoiMuse(MA.giaoDien, "khong-thay-o-nhap", "Không thấy ô nhắn tin trên muse.ai (giao diện có thể đã đổi)");

    await page.evaluate((THE_VIDEO) => document.querySelectorAll(`video, ${THE_VIDEO}`).forEach((v) => v.setAttribute("data-muse-cu", "1")), THE_VIDEO);

    await dinhKemVaGui(page, o, { moTa, anh, am, khung, giay });
    const daGuiLuc = Date.now();
    const moc = moTa.replace(/\s+/g, " ").trim().slice(-40);

    // Chờ video. Chữ trả lời có câu chặn vùng / từ chối → báo ngay. Không có video mới và chữ đứng yên 120 giây → coi là trả lời chữ.
    // (Không dựa vào chữ "đang tạo": Muse hay nói "em đang tạo…" rồi mới báo lỗi.)
    let chuCu = "", chuDoiLuc = Date.now();
    while (true) {
      let vids = (await videoMoi(page)).filter((v) => v.src);
      let san = vids.find((v) => v.d > 0 && v.w > 0);
      const the = san ? [] : await theVideoMoi(page, moc);
      if (the.length) {
        await page.waitForTimeout(3000);                   // để thẻ vẽ xong
        san = await layVideoTuThe(ctx, page, the[the.length - 1].i);
        vids = [san];
      }
      if (san) {
        await page.waitForTimeout(2000);
        const buf = await taiVideo(page, san.src);
        const tep = path.join(ra, `muse-video-${crypto.randomBytes(4).toString("hex")}.mp4`);
        fs.writeFileSync(tep, buf, { flag: "wx" });
        await page.keyboard.press("Escape").catch(() => {});      // đóng trình xem video
        const han_muc = await docHanMuc(page);
        return { status: "ok", path: tep, bytes: buf.length, format: "mp4", width: san.w, height: san.h,
          duration_seconds: Math.round(san.d * 10) / 10, elapsed_seconds: Math.round((Date.now() - batDau) / 1000), han_muc };
      }
      const chu = await chuSauTinNhan(page, moc);
      const tra = chu.replace(/^[\s\S]*?Aspect ratio[^\n]*\n?/, "").trim();   // bỏ phần đuôi tin nhắn của mình
      if (MAU_HAN_MUC.some((m) => m.test(tra))) {
        const hm = await docHanMuc(page);
        throw Object.assign(new LoiMuse(MA.traLoiChu, "het-han-muc", "Muse báo hết hạn mức", tra.slice(0, 400)), { han_muc: hm });
      }
      if (MAU_KHU_VUC.some((m) => m.test(tra)))
        throw new LoiMuse(MA.traLoiChu, "khu-vuc", "Muse chặn tạo video ở khu vực này — cần bật VPN",
          `Bật VPN (cả máy, hoặc tiện ích VPN cài trong cửa sổ Chrome của hồ sơ này) rồi bấm Tạo lại.\nMuse trả lời: ${tra.slice(0, 400)}`);
      if (MAU_TU_CHOI.some((m) => m.test(tra)) && Date.now() - chuDoiLuc > 8000)
        throw new LoiMuse(MA.traLoiChu, "tu-choi", "Muse không tạo video", tra.slice(0, 500));
      if (chu !== chuCu) { chuCu = chu; chuDoiLuc = Date.now(); }
      if (!vids.length && tra.length > 20 && Date.now() - chuDoiLuc > 300_000)
        throw new LoiMuse(MA.traLoiChu, "tra-loi-chu", "Muse trả lời bằng chữ, không tạo video", tra.slice(0, 600));
      if (Date.now() - daGuiLuc > hetGio)
        throw new LoiMuse(MA.hetGio, "het-gio", "Hết giờ chờ video — tin nhắn ĐÃ gửi", "Vào muse.ai xem, đừng gửi lại ngay kẻo tốn thêm hạn mức");
      await page.waitForTimeout(3000);
    }
  } finally {
    await ctx.close().catch(() => {});
  }
}

// Nhiều cảnh một lượt: một Chrome, một lần nối VPN, mỗi cảnh một Side chat (/thread/new) nên Muse làm song song.
// tệp JSON: [{ so, moTa, anh: [], url? }], có url = cảnh đã gửi từ trước, chỉ chờ và tải về. In tiến độ ra stderr dạng @@{"so":1,"buoc":"dang-tao"|"cho-tai"|"xong"|"loi"}.
// Có ít nhất một cảnh xong ⇒ status ok, cảnh hỏng nằm trong canh[].error. Tắt VPN chỉ khi mọi cảnh đã ngã ngũ.
const baoBuoc = (so, buoc, them = {}) => console.error(`@@${JSON.stringify({ so, buoc, ...them })}`);
const goiLoi = (e) => (e instanceof LoiMuse ? { type: e.loai, detail: e.message, remediation: e.goiY, exit_code: e.ma } : { type: "loi-khac", detail: String(e?.message || e).split("\n")[0], exit_code: 1 });
// Đoạn chữ riêng của một cảnh: câu trong ngoặc kép DÀI NHẤT (lời nói). Câu đầu là tên sản phẩm, cảnh nào cũng có.
const dauRieng = (chu) => [...chu.matchAll(/"([^"]{10,})"/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)[0] || chu.slice(0, 200);
// Mốc nhận ra tin nhắn của cảnh trên trang: lời nói nếu có, không thì câu cuối mô tả.
const mocRieng = (chu) => (/"[^"]{20,}"/.test(chu) ? dauRieng(chu) : chu.slice(-40));
// Tìm trong mấy đoạn chat mới nhất đoạn có đúng lời cảnh này. Trả địa chỉ, "" nếu chắc là không có; không mở được danh sách thì ném lỗi.
async function timDoanChat(page, dau, boQua) {
  await taiLai(page, MUSE_URL);
  if (await choTrang(page) !== "roi") throw new Error("chưa mở được muse.ai");
  const hang = page.locator("[data-testid='hatch-thread-row']");
  await hang.first().waitFor({ state: "visible", timeout: 15_000 });
  await page.waitForTimeout(1500);
  for (let i = 0; i < Math.min(6, await hang.count()); i++) {
    const truoc = page.url();
    await hang.nth(i).click();
    for (let k = 0; k < 20 && page.url() === truoc; k++) await page.waitForTimeout(250);
    await page.waitForTimeout(2500);
    const u = page.url();
    if (!/\/thread\/[0-9a-f-]{20,}/.test(u) || boQua.has(u)) continue;
    if (await page.evaluate((x) => document.body.innerText.replace(/\s+/g, " ").includes(x), dau)) return u;
  }
  return "";
}
async function lenhNhieuVideo([tep], co) {
  if (!tep || !fs.existsSync(tep)) throw new LoiMuse(MA.sai, "sai-lenh", "Thiếu tệp danh sách cảnh");
  const ds = JSON.parse(fs.readFileSync(tep, "utf8"));
  const khung = co.khung || "9:16", giay = Math.max(2, Math.min(60, Number(co.giay) || 10));
  if (!["9:16", "16:9", "1:1"].includes(khung)) throw new LoiMuse(MA.sai, "sai-lenh", "--khung chỉ nhận 9:16, 16:9, 1:1");
  for (const c of ds) for (const a of c.anh || []) if (!fs.existsSync(a)) throw new LoiMuse(MA.sai, "sai-lenh", `Không thấy ảnh ${a}`);
  const ra = path.resolve(co.ra || path.join(DATA, "video"));
  fs.mkdirSync(ra, { recursive: true });
  const hetGio = Math.max(60, Number(co.het_gio) || 600) * 1000, batDau = Date.now();
  let ctx = await moChrome(co.hien);
  try {
    let coVpn = ds.some((c) => !c.url) || !!process.env.MUSE_THU_VPN, nghen = !!co.do_duong;      // nghen: Muse đang quá tải ⇒ chỉ gửi từng cảnh, qua được một cảnh mới gửi tiếp các cảnh khác
    if (coVpn) { for (const c of ds) if (!c.url) baoBuoc(c.so, "noi-vpn"); await batVpn(ctx, { noiLai: !!co.doi_vpn }); } else await tatVpn(ctx);
    const viec = [];
    const catClip = async (v, x) => {
      const buf = await taiVideo(v.page, x.src), bam = crypto.createHash("sha1").update(buf).digest("hex");
      if (viec.some((y) => y !== v && y.bam === bam) || Math.abs(x.d - giay) > 5) throw new LoiMuse(MA.giaoDien, "nham-video", "Clip lấy về không phải của cảnh này", "Bấm Chạy tiếp để lấy lại");
      const tep = path.join(ra, `muse-video-${crypto.randomBytes(4).toString("hex")}.mp4`);
      fs.writeFileSync(tep, buf, { flag: "wx" });
      v.bam = bam; v.path = tep; v.giay = Math.round(x.d * 10) / 10;
      baoBuoc(v.so, "xong", { tep: path.basename(tep) });
    };
    // Cảnh vừa xong: hiện hình, rồi thử lấy clip suốt lúc Muse còn làm cảnh khác. VPN miễn phí hay đứt nên thử lại nhiều lần,
    // mỗi lần tải lại trang cho đường truyền mới. Hết cảnh để chờ thì thôi, tắt VPN lấy một lượt cho nhanh (đo 19/12).
    let thoiXem = false, dangLay = null;
    taiLaiCanh = (so) => {
      const v = viec.find((x) => x.so === so);
      if (!v?.the || v.path) return;
      if (!thoiXem) v.page.goto(v.url).catch(() => {}); else if (dangLay === v) { v.tay = true; v.page.close().catch(() => {}); }
    };
    const xemNgay = async (v) => {
      let bia = null;
      for (let lan = 0; !thoiXem && !v.path; lan++) {
        try {
          if (lan) { await taiLai(v.page, v.url); await choTheVideo(v.page, 20, v.moc); }
          if (!bia && (bia = await chupThe(v.page, v.moc))) baoBuoc(v.so, "cho-tai", { bia });
          await catClip(v, await moNhanh(v.page, v.moc, () => thoiXem));
        } catch (e) { if (daDong(e)) return; await v.page.waitForTimeout(1000).catch(() => {}); }
      }
    };
    const guiCanh = async (v) => {
      await guiChatMoi(v.page, { moTa: v.c.moTa, anh: (v.c.anh || []).slice(0, 4), khung, giay });
      v.guiLuc = v.doiLuc = v.taiLuc = Date.now(); v.chuCu = "";
      baoBuoc(v.so, "dang-tao");
      for (let i = 0; i < 40 && /\/thread\/new/.test(v.page.url()); i++) await v.page.waitForTimeout(500);
      if (/\/thread\/[0-9a-f-]{20,}/.test(v.page.url())) baoBuoc(v.so, "dang-tao", { url: v.page.url() });
      v.chuaCoChat = /\/thread\/new/.test(v.page.url());      // tin vào được thì Muse đổi địa chỉ sang đoạn chat riêng ngay
    };
    const daDong = (e) => /has been closed|Target closed/i.test(String(e.message));
    // Tin có thể chưa tới Muse: lát nữa xem danh sách chat, không có mới gửi lại ⇒ không bao giờ tạo trùng.
    const guiHut = (v, e) => {
      if (co.chi_tai || daDong(e) || ["chua-dang-nhap", "khong-thay-o-anh", "vpn"].includes(e.loai)) throw e;      // --chi-tai: không bao giờ gửi tin mới
      if (++v.hut > GUI_HUT) { v.loi = goiLoi(new LoiMuse(MA.giaoDien, "khong-gui-duoc", "Mạng VPN chập chờn, Muse không nhận được tin nhắn", "Bấm Chạy tiếp để gửi lại, cảnh này chưa tốn lượt")); baoBuoc(v.so, "loi"); return; }
      v.hen = Date.now() + 10_000; v.kiem = true; v.chuaCoChat = false;
      baoBuoc(v.so, "gui-hut", { lan: v.hut });
    };
    for (const c of ds) {
      const chu = c.moTa.replace(/\s+/g, " ").trim();
      const v = { c, so: c.so, lan: 0, hut: 0, cu: new Set(c.boQua || []), moc: mocRieng(chu), dau: dauRieng(chu), chuCu: "", doiLuc: Date.now() };
      viec.push(v);
      try {
        v.page = await ctx.newPage();
        if (nghen && !c.url && viec.length > 1) { v.hen = Date.now(); v.choLuot = true; baoBuoc(v.so, "cho-luot"); continue; }   // dò đường: chờ cảnh đầu ra clip đã
        let t;
        if (c.url) { await taiLai(v.page, c.url); t = await choTrang(v.page); }
        else { baoBuoc(v.so, "noi-vpn"); t = await moQuaVpn(ctx, v.page, `${MUSE_URL}thread/new`, (lan) => baoBuoc(v.so, "noi-vpn", { lan })); }
        if (t === "chua") throw new LoiMuse(MA.chuaDangNhap, "chua-dang-nhap", "Chưa đăng nhập muse.ai", "Đăng nhập lại acc này ở tool Quản lý Chrome");
        if (c.url) { v.guiLuc = v.doiLuc = v.taiLuc = Date.now(); baoBuoc(v.so, "dang-tao"); continue; }
        await guiCanh(v);
      } catch (e) { guiHut(v, e); }
    }
    while (viec.some((v) => !v.loi && !v.the)) {
      for (const v of viec) {
        if (v.loi || v.the) continue;
        try {
          if (v.hen) {
            if (Date.now() < v.hen) continue;
            if (nghen && !v.kiem && viec.some((x) => x !== v && !x.loi && !x.the && !x.hen)) {
              if (!v.choLuot) { v.choLuot = true; baoBuoc(v.so, "cho-luot"); }
              continue;
            }
            v.hen = 0; v.choLuot = false;
            try {
              if (v.kiem) {
                if (v.hut === 2) await batVpn(ctx, { noiLai: true }).catch(() => {});
                const u = await timDoanChat(v.page, v.dau, v.cu);
                v.kiem = false;
                if (u) { v.guiLuc = v.doiLuc = v.taiLuc = Date.now(); v.chuCu = ""; baoBuoc(v.so, "dang-tao", { url: u }); continue; }
              }
              if (!coVpn) { await batVpn(ctx); coVpn = true; }      // lượt này mở lên chỉ để lấy video về, chưa bật VPN
              baoBuoc(v.so, "noi-vpn");
              await moQuaVpn(ctx, v.page, `${MUSE_URL}thread/new`, (lan) => baoBuoc(v.so, "noi-vpn", { lan }));
              await guiCanh(v);
            } catch (e) { guiHut(v, e); }
            continue;
          }
          if ((await theVideoMoi(v.page, v.moc)).length) { 
            v.the = true; nghen = false; v.mat = Date.now() - v.guiLuc; v.url = v.page.url();
            baoBuoc(v.so, "cho-tai");
            v.xem = xemNgay(v);                    // chạy phía sau, vòng này vẫn canh các cảnh còn lại
            continue;
          }
          const chu = await chuSauTinNhan(v.page, v.moc);
          const tra = chu.replace(/^[\s\S]*?Aspect ratio[^\n]*\n?/, "").trim();
          if (co.chi_tai && Date.now() - v.guiLuc > 8000 && [...MAU_HAN_MUC, ...MAU_KHU_VUC, ...MAU_TU_CHOI].some((m) => m.test(tra))) throw new LoiMuse(MA.traLoiChu, "khong-co-clip", "Muse không có clip của cảnh này");
          if (co.chi_tai && Date.now() - v.guiLuc > 90_000) throw new LoiMuse(MA.hetGio, "het-gio", "Muse chưa có clip của cảnh này", "Chờ ít phút rồi bấm Tải lại");
          if (co.chi_tai && [...MAU_HAN_MUC, ...MAU_KHU_VUC, ...MAU_TU_CHOI].some((m) => m.test(tra))) continue;
          if (MAU_HAN_MUC.some((m) => m.test(tra))) throw new LoiMuse(MA.traLoiChu, "het-han-muc", "Muse báo hết hạn mức", tra.slice(0, 400));
          if (MAU_KHU_VUC.some((m) => m.test(tra)) && v.c.url && v.page.url() === v.c.url && !v.cu.size) {   // cảnh của lượt trước, hỏng vì bấm Dừng lúc VPN tắt: gửi mới một lần
            v.cu.add(v.c.url); v.hen = Date.now(); baoBuoc(v.so, "gui-hut", { bo: true }); continue;
          }
          if (MAU_KHU_VUC.some((m) => m.test(tra))) throw new LoiMuse(MA.traLoiChu, "khu-vuc", "Muse chặn tạo video ở khu vực này", tra.slice(0, 400));
          if (MAU_TU_CHOI.some((m) => m.test(tra)) && Date.now() - v.doiLuc > 8000) {
            if (!MAU_QUA_TAI.some((m) => m.test(tra))) throw new LoiMuse(MA.traLoiChu, "tu-choi", "Muse không tạo video", tra.slice(0, 500));
            if (Date.now() - batDau > KIEN_TRI) throw new LoiMuse(MA.traLoiChu, "qua-tai", "Máy tạo video của Muse quá tải suốt 40 phút", "Để lát nữa bấm Chạy tiếp, cảnh lỗi không tốn token");
            v.cu.add(v.page.url()); nghen = true;
            v.hen = Date.now() + CHO_GUI_LAI[Math.min(v.lan++, CHO_GUI_LAI.length - 1)] * 1000;
            baoBuoc(v.so, "cho-lai", { lan: v.lan, den: v.hen });
            continue;
          }
          if (chu !== v.chuCu) { v.chuCu = chu; v.doiLuc = Date.now(); }
          if (v.chuaCoChat) {
            if (/\/thread\/[0-9a-f-]{20,}/.test(v.page.url())) { v.chuaCoChat = false; baoBuoc(v.so, "dang-tao", { url: v.page.url() }); }
            else if (Date.now() - v.guiLuc > 45_000) { guiHut(v, new Error("tin chưa tới Muse")); continue; }
          }
          if (Date.now() - v.guiLuc > hetGio) throw new LoiMuse(MA.hetGio, "het-gio", "Hết giờ chờ video, tin nhắn đã gửi", "Vào muse.ai xem, đừng gửi lại ngay kẻo tốn thêm hạn mức");
          if (Date.now() - Math.max(v.doiLuc, v.taiLuc) > 75_000 && !/\/thread\/new/.test(v.page.url())) {   // VPN hay đứt kết nối ngầm: tải lại trang, Muse vẫn làm tiếp
            v.taiLuc = Date.now();
            await taiLai(v.page).catch(() => {});
            await choTrang(v.page);
          }
        } catch (e) {
          if (/has been closed|Target closed/i.test(String(e.message))) throw e;
          if (e instanceof LoiMuse) { v.loi = goiLoi(e); baoBuoc(v.so, "loi"); }
        }
      }
      await viec[0].page.waitForTimeout(2000);
    }
    if (process.env.MUSE_THU_VPN) await Promise.race([Promise.all(viec.map((v) => v.xem)), new Promise((r) => setTimeout(r, 60_000))]);
    thoiXem = true;
    await Promise.all(viec.map((v) => v.xem));
    const coThe = viec.filter((v) => v.the && !v.path);
    if (coThe.length) {
      // Mở lại Chrome sạch, không VPN: chỉ ngắt VPN thì tab mở sẵn vẫn bám kết nối cũ, trình xem quay mãi (đo 19/12).
      // Mỗi cảnh một thẻ mới, tối đa 60 giây rồi đóng thẻ, sang cảnh sau; cảnh hụt để vòng sau với Chrome mới. Chỉ vòng chót mới thử qua VPN.
      for (const v of viec) v.url ||= v.page?.url();
      const layLai = async (v) => {
        await taiLai(v.page, v.url);
        if (!await choTheVideo(v.page, 25, v.moc)) throw new Error("không thấy thẻ video trong đoạn chat");
        ghiTai(v.so, "thấy thẻ video");
        const x = await moNhanh(v.page, v.moc, () => false, 30);
        ghiTai(v.so, "đã mở clip");
        await catClip(v, x);
      };
      for (let lan = 1; lan <= 4; lan++) {
        const con = coThe.filter((v) => !v.path);
        if (!con.length) break;
        await ctx.close().catch(() => {});
        for (let i = 0; i < 20 && ACC && chromeDangChay(HO_SO); i++) await new Promise((r) => setTimeout(r, 500));
        ctx = await moChrome(co.hien);
        const trang = ctx.pages()[0] || await ctx.newPage();
        if (lan === 4) await batVpn(ctx).catch(() => {}); else if (await tatVpn(ctx)) await trang.waitForTimeout(1500);
        for (const v of con) {
          const tu = Date.now();
          try {
            v.page = await ctx.newPage(); dangLay = v;
            await han(layLai(v), 60, "tải clip"); v.loi = undefined;
            ghiTai(v.so, `xong sau ${Math.round((Date.now() - tu) / 1000)} giây (vòng ${lan}, VPN ${lan === 4 ? "bật" : "tắt"})`);
          } catch (e) {
            ghiTai(v.so, `hụt sau ${Math.round((Date.now() - tu) / 1000)} giây (vòng ${lan}): ${String(e.message).split("\n")[0]}`);
            v.loi = goiLoi(e instanceof LoiMuse ? e : new LoiMuse(MA.giaoDien, "khong-mo-duoc-video", "Muse đã tạo video nhưng thử 4 lần vẫn không tải về được", "Bấm Chạy tiếp để tải lại; video trên Muse không mất"));
          } finally { dangLay = null; await han(v.page.close(), 5, "đóng thẻ").catch(() => {}); }
        }
        if (con.some((v) => v.tay)) { lan--; for (const v of con) v.tay = false; }      // anh tự bấm Tải lại thì không tính vào 4 vòng
        for (const v of viec) v.page = trang;
      }
      for (const v of coThe) if (!v.path) baoBuoc(v.so, "loi");
    }
    const canh = viec.map((v) => ({ so: v.so, path: v.path, duration_seconds: v.giay, muse_giay: v.mat && Math.round(v.mat / 1000), url: v.url || v.page?.url(), error: v.loi }));
    const han_muc = await docHanMuc(viec[0].page);
    const ok = canh.some((c) => c.path);
    return { status: ok ? "ok" : "fail", canh, elapsed_seconds: Math.round((Date.now() - batDau) / 1000), han_muc, ...(ok ? {} : { error: canh.find((c) => c.error).error }) };
  } finally {
    await ctx.close().catch(() => {});
  }
}

// Hỏi Muse bằng chữ (không tạo video): hoi.json = { tin, anh: [] }, tin yêu cầu trả về một JSON. Không cần VPN vì Muse chỉ chặn
// vùng khi tạo video. Trả { tra: <JSON Muse viết> }.
async function lenhHoi([tep], co) {
  if (!tep || !fs.existsSync(tep)) throw new LoiMuse(MA.sai, "sai-lenh", "Thiếu tệp câu hỏi");
  const { tin, anh = [] } = JSON.parse(fs.readFileSync(tep, "utf8"));
  const batDau = Date.now(), moc = tin.replace(/\s+/g, " ").trim().slice(-40);
  const timJson = (t) => { const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a < 0 || b < a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };
  const ctx = await moChrome(co.hien);
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    if (await tatVpn(ctx)) await page.waitForTimeout(1500);
    await taiLai(page, `${MUSE_URL}thread/new`);
    if (await choTrang(page) === "chua") throw new LoiMuse(MA.chuaDangNhap, "chua-dang-nhap", "Chưa đăng nhập muse.ai", "Đăng nhập lại acc này ở tool Quản lý Chrome");
    await guiChatMoi(page, { anh: anh.slice(0, 4), tin });
    let chu = "", doiLuc = Date.now(), tra = null;
    while (!tra) {
      await page.waitForTimeout(1000);
      const moi = await chuSauTinNhan(page, moc);
      if (moi !== chu) { chu = moi; doiLuc = Date.now(); }
      tra = timJson(chu);
      if (tra) break;
      if (MAU_HAN_MUC.some((m) => m.test(chu))) throw new LoiMuse(MA.traLoiChu, "het-han-muc", "Muse báo hết hạn mức", chu.slice(0, 400));
      if (Date.now() - doiLuc > 60_000 || Date.now() - batDau > 200_000) throw new LoiMuse(MA.hetGio, "het-gio", "Muse không trả lời đúng khuôn", chu.slice(0, 400));
    }
    return { status: "ok", tra, elapsed_seconds: Math.round((Date.now() - batDau) / 1000), han_muc: await docHanMuc(page) };
  } finally {
    await ctx.close().catch(() => {});
  }
}

// ─── Chạy ─────────────────────────────────────────────────────────────────
const HUONG_DAN = `muse — tạo video trên muse.ai
  muse dang-nhap [--ho-so muse-2]
  muse mo [--ho-so muse-2]                 mở Chrome của hồ sơ (muse.ai + Chrome Web Store) tới khi tự đóng, tối đa 20 phút
  muse trang-thai [--ho-so muse-2] [--json]
  muse tai-video-cuoi [--ho-so muse-2] [--ra THƯ_MỤC] [--json]   tải video mới nhất trong chat Muse
  muse nhieu-video canh.json [--khung 9:16] [--giay 10] [--ra THƯ_MỤC] [--json]   nhiều cảnh song song, mỗi cảnh một Side chat
  muse hoi hoi.json [--json]   hỏi bằng chữ, hoi.json = { tin, anh: [] }, Muse trả về JSON
  muse video "<mô tả>" [--anh a.png]... [--khung 9:16|16:9|1:1] [--giay 10] [--ra THƯ_MỤC] [--ho-so muse-2] [--hien] [--json]`;

async function main() {
  let json = process.argv.includes("--json");
  try {
    const { lenh, vitri, co } = docDoiSo(process.argv.slice(2));
    json = !!co.json;
    if (co.ho_so !== undefined) {
      if (!/^[a-z0-9-]{1,40}$/.test(co.ho_so)) throw new LoiMuse(MA.sai, "sai-lenh", "--ho-so chỉ gồm chữ thường không dấu, số, gạch nối");
      ACC = accTuId(co.ho_so);
      HO_SO = ACC ? THU_MUC_CHROME : thuMucHoSo(co.ho_so);
      if (ACC && !fs.existsSync(path.join(HO_SO, ACC))) throw new LoiMuse(MA.sai, "sai-lenh", `Không thấy ${ACC} trong tool Quản lý Chrome`);
      if (ACC && ["dang-nhap", "mo", "dang-nhap-otp"].includes(lenh)) throw new LoiMuse(MA.sai, "sai-lenh", `Mở ${ACC} từ tool Quản lý Chrome`);
    }
    if (!lenh || lenh === "--help" || lenh === "help") { console.log(HUONG_DAN); return 0; }
    if (!["dang-nhap", "dang-nhap-otp", "mo", "trang-thai", "video", "nhieu-video", "hoi", "tai-video-cuoi"].includes(lenh)) throw new LoiMuse(MA.sai, "sai-lenh", `Không có lệnh ${lenh}`, HUONG_DAN);
    giuKhoa();
    const kq = lenh === "dang-nhap" ? await lenhDangNhap() : lenh === "mo" ? await lenhDangNhap({ cuaHang: true, giay: 1200 })
      : lenh === "dang-nhap-otp" ? await lenhDangNhapOtp(co)
      : lenh === "nhieu-video" ? await lenhNhieuVideo(vitri, co)
      : lenh === "hoi" ? await lenhHoi(vitri, co)
      : lenh === "tai-video-cuoi" ? await lenhTaiVideoCuoi(co)
      : lenh === "trang-thai" ? await lenhTrangThai(co) : await lenhVideo(vitri, co);
    console.log(json ? JSON.stringify(kq) : (kq.path || (kq.dang_nhap ? "Đã đăng nhập muse.ai" : "Chưa đăng nhập muse.ai")));
    return lenh === "trang-thai" && !kq.dang_nhap ? MA.chuaDangNhap : kq.status === "fail" ? kq.error?.exit_code || 1 : 0;
  } catch (e) {
    const l = e instanceof LoiMuse ? e : new LoiMuse(1, "loi-khac", String(e && e.message || e).split("\n")[0]);
    if (json) console.log(JSON.stringify({ status: "fail", error: { type: l.loai, detail: l.message, remediation: l.goiY, exit_code: l.ma }, ...(e && e.han_muc ? { han_muc: e.han_muc } : {}) }));
    else console.error(`Lỗi: ${l.message}${l.goiY ? `\n${l.goiY}` : ""}`);
    return l.ma;
  }
}

process.exitCode = await main();
