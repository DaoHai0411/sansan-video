// Chuyển SanSan sang máy khác: gói toàn bộ data/ thành MỘT file có mật khẩu, rồi mở ra ở máy mới.
//   node chuyen-may.mjs goi  <file ra>     (mật khẩu ở biến SANSAN_MK)
//   node chuyen-may.mjs nhap <file gói>
// File: "SANSAN01" + muối 16 + iv 12 + nội dung mã hoá AES-256-GCM + tem 16. Nội dung: mồi, rồi từng file [dài đầu][đầu JSON][ruột][sha256], cuối cùng là bảng tổng.
// KHÔNG mang theo: hồ sơ Chrome (cookie bị Chrome khoá theo máy, chép sang không dùng được) và dấu riêng của máy.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const HIEU = Buffer.from("SANSAN01"), MOI = Buffer.from("SANSAN-MO-DUNG!!"), KHUC = 1 << 20;
const BO_THU_MUC = new Set(["trinh-duyet", "ho-so"]), BO_FILE = /^(may\.json|cua-ngoai\.pid|tt-ho-so\.json|khoa-web|known-web)$|\.tmp$/;
const khoaTu = (mk, muoi) => crypto.scryptSync(String(mk).normalize("NFC"), muoi, 32, { N: 1 << 16, r: 8, p: 1, maxmem: 1 << 28 });

export function lietKe(DATA) {
  const ra = [];
  (function di(d, goc) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const n = goc ? `${goc}/${f.name}` : f.name;
      if (f.isDirectory()) { if (goc || !BO_THU_MUC.has(f.name)) di(path.join(d, f.name), n); } else if (f.isFile() && (goc || !BO_FILE.test(f.name))) ra.push(n);
    }
  })(DATA, "");
  return ra.sort();
}

export async function goi({ DATA, ra, mk, tienDo = () => {} }) {
  if (String(mk || "").length < 8) throw new Error("Mật khẩu ít nhất 8 ký tự");
  const ds = lietKe(DATA).map((n) => { const p = path.join(DATA, n), st = fs.statSync(p); return { n, p, t: st.mtimeMs, ruot: !n.includes("/") && st.size < 64 * KHUC ? fs.readFileSync(p) : null, d: st.size }; });
  for (const x of ds) if (x.ruot) x.d = x.ruot.length;      // file số liệu đọc hết một lượt ngay từ đầu, khỏi lệch nhau
  const ch = JSON.parse(ds.find((x) => x.n === "cua-ngoai.json")?.ruot || "null");
  if (ch?.khoa) {                                            // chìa khoá nối VPS và dấu nhận diện VPS đi kèm trong gói
    const k = path.resolve(DATA, ch.khoa); if (!fs.existsSync(k)) throw new Error("Không thấy chìa khoá nối VPS");
    const cu = path.join(DATA, "known-web"); let dau = fs.existsSync(cu) ? fs.readFileSync(cu, "utf8") : "";
    if (!dau) try { dau = execFileSync("ssh-keygen", ["-F", ch.may], { encoding: "utf8", windowsHide: true }).split(/\r?\n/).filter((l) => l && !l.startsWith("#")).join("\n") + "\n"; } catch { throw new Error("Không đọc được dấu nhận diện VPS"); }
    const them = (n, r) => ds.push({ n, ruot: r, d: r.length, t: Date.now() }); them("khoa-web", fs.readFileSync(k)); them("known-web", Buffer.from(dau));
    const m = ds.find((x) => x.n === "cua-ngoai.json"); m.ruot = Buffer.from(JSON.stringify({ ...ch, khoa: "khoa-web" }, null, 1)); m.d = m.ruot.length;
  }
  const tong = ds.reduce((a, x) => a + x.d, 0); fs.mkdirSync(path.dirname(ra), { recursive: true });
  const o = fs.statfsSync(path.dirname(ra)); if (o.bavail * o.bsize < tong * 1.02 + 200 * KHUC) throw new Error(`Ổ đĩa không đủ chỗ, cần ${(tong / 1e9 + .2).toFixed(1)} GB trống`);
  const muoi = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", khoaTu(mk, muoi), iv), tam = `${ra}.dang-goi`, f = await fs.promises.open(tam, "w");
  try {
    const ghi = async (b) => { const x = c.update(b); if (x.length) await f.write(x); };
    const dau = async (d) => { const j = Buffer.from(JSON.stringify(d)), l = Buffer.alloc(4); l.writeUInt32BE(j.length); await ghi(Buffer.concat([l, j])); };
    await f.write(Buffer.concat([HIEU, muoi, iv])); await ghi(MOI); let xong = 0;
    for (const x of ds) {
      await dau({ n: x.n, d: x.d, t: x.t }); const h = crypto.createHash("sha256"); let dem = 0;
      const nhan = async (b) => { h.update(b); dem += b.length; xong += b.length; await ghi(b); tienDo(tong ? xong / tong : 1); };
      if (x.ruot) await nhan(x.ruot); else if (x.d) for await (const b of fs.createReadStream(x.p, { highWaterMark: KHUC, end: x.d - 1 })) await nhan(b);
      if (dem !== x.d) throw new Error(`File ${x.n} đang thay đổi, đóng gói lại`);
      await ghi(h.digest());
    }
    await dau({ het: true, so: ds.length, tong }); const cuoi = c.final(); if (cuoi.length) await f.write(cuoi); await f.write(c.getAuthTag()); await f.sync();
  } catch (e) { await f.close(); fs.rmSync(tam, { force: true }); throw e; }
  await f.close(); fs.renameSync(tam, ra); return { so: ds.length, tong, tep: ra };
}

export async function nhap({ tep, mk, DATA, tienDo = () => {} }) {
  DATA = path.resolve(DATA); const kt = fs.statSync(tep).size, f = await fs.promises.open(tep, "r"), dau = Buffer.alloc(36), tem = Buffer.alloc(16);
  try { await f.read(dau, 0, 36, 0); await f.read(tem, 0, 16, kt - 16); } finally { await f.close(); }
  if (kt < 80 || !dau.subarray(0, 8).equals(HIEU)) throw new Error("Đây không phải file gói của SanSan");
  const cha = path.dirname(DATA); fs.mkdirSync(cha, { recursive: true }); const o = fs.statfsSync(cha); if (o.bavail * o.bsize < kt * 1.02 + 200 * KHUC) throw new Error(`Ổ đĩa không đủ chỗ, cần ${(kt / 1e9 + .2).toFixed(1)} GB trống`);
  const g = crypto.createDecipheriv("aes-256-gcm", khoaTu(mk, dau.subarray(8, 24)), dau.subarray(24, 36)); g.setAuthTag(tem);
  const tam = `${DATA}.dang-nhap`; fs.rmSync(tam, { recursive: true, force: true }); fs.mkdirSync(tam, { recursive: true });
  let dem = 0; const nguon = (async function* () { for await (const b of fs.createReadStream(tep, { start: 36, end: kt - 17, highWaterMark: KHUC })) { dem += b.length; tienDo(dem / kt); yield g.update(b); } yield g.final(); })();
  let kho = Buffer.alloc(0); const them = async () => { let x; try { x = await nguon.next(); } catch { throw new Error("File gói bị hỏng, chép lại rồi thử tiếp"); } if (x.done) throw new Error("File gói bị cụt, chép lại rồi thử tiếp"); return x.value; };
  const lay = async (n) => { while (kho.length < n) kho = Buffer.concat([kho, await them()]); const r = kho.subarray(0, n); kho = kho.subarray(n); return r; };
  try {
    if (!(await lay(MOI.length)).equals(MOI)) throw new Error("Sai mật khẩu");
    let so = 0, tong = 0;
    for (;;) {
      const l = (await lay(4)).readUInt32BE(); if (l > 1e6) throw new Error("File gói bị hỏng, chép lại rồi thử tiếp"); const d = JSON.parse(await lay(l));
      if (d.het) { if (d.so !== so || d.tong !== tong) throw new Error("File gói thiếu dữ liệu"); break; }
      const p = path.resolve(tam, d.n); if (!p.startsWith(tam + path.sep)) throw new Error("File gói không hợp lệ");
      fs.mkdirSync(path.dirname(p), { recursive: true }); const w = await fs.promises.open(p, "w"); let con = d.d;
      try { while (con) { if (!kho.length) kho = await them(); const b = kho.subarray(0, Math.min(con, kho.length)); kho = kho.subarray(b.length); con -= b.length; await w.write(b); } } finally { await w.close(); }
      const bam = Buffer.from(await lay(32)), h = crypto.createHash("sha256"); for await (const b of fs.createReadStream(p, { highWaterMark: KHUC })) h.update(b);      // đọc lại từ đĩa mà so
      if (!h.digest().equals(bam)) throw new Error(`File ${d.n} ghi ra bị sai, thử lại`);
      fs.utimesSync(p, new Date(), new Date(d.t)); so++; tong += d.d;
    }
    for (;;) { let x; try { x = await nguon.next(); } catch { throw new Error("File gói bị hỏng, chép lại rồi thử tiếp"); } if (x.done) break; }      // đọc tới cuối để kiểm tem
    const khoa = path.join(tam, "khoa-web"); if (fs.existsSync(khoa) && process.platform === "win32") execFileSync("icacls", [khoa, "/inheritance:r", "/grant:r", `${os.userInfo().username}:F`], { windowsHide: true, stdio: "ignore" });
    // Hồ sơ Chrome không đi theo, nên acc nào cũng tính là chưa đăng nhập; trang Quản lý sẽ có nút Đăng nhập làm một lượt
    const hs = path.join(tam, "ho-so.json"); if (fs.existsSync(hs)) fs.writeFileSync(path.join(tam, "tt-ho-so.json"), JSON.stringify(Object.fromEntries((JSON.parse(fs.readFileSync(hs, "utf8")).ds || []).map((x) => [x.id, { dang_nhap: false, luc: Date.now() }])), null, 1));
    let cu = null; if (fs.existsSync(DATA)) { cu = `${DATA}-cu-${Date.now()}`; fs.renameSync(DATA, cu); }      // máy đã có dữ liệu thì cất sang bên, không xoá
    fs.renameSync(tam, DATA); return { so, tong, cu };
  } catch (e) { fs.rmSync(tam, { recursive: true, force: true }); throw e; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , lenh, tep] = process.argv, DATA = process.env.MUSE_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "data"), mk = process.env.SANSAN_MK || ""; let cu = -1;
  const tienDo = (x) => { const n = Math.floor(x * 20) * 5; if (n !== cu) { cu = n; process.stdout.write(`\r  ${n}%   `); } };
  try {
    if (!tep || !["goi", "nhap"].includes(lenh)) throw new Error("Cách dùng: node chuyen-may.mjs goi|nhap <file>");
    if (lenh === "nhap" && await fetch(`http://127.0.0.1:${process.env.PORT || 5200}/api/toi`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false)) throw new Error("SanSan đang chạy trên máy này, tắt nó trước đã");
    const r = lenh === "goi" ? await goi({ DATA, ra: path.resolve(tep), mk, tienDo }) : await nhap({ tep: path.resolve(tep), mk, DATA, tienDo });
    console.log(`\r  Đủ ${r.so} file, ${(r.tong / 1e6).toFixed(0)} MB, khớp hết.`); if (r.cu) console.log(`  Dữ liệu cũ cất ở ${r.cu}`);
  } catch (e) { console.error(`\n  LỖI: ${e.message}`); process.exit(1); }
}
